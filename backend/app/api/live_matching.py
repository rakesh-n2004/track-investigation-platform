import time
import uuid
from datetime import datetime, timezone
import cv2
import numpy as np
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_current_user, write_log
from app.core.security import sha256_bytes
from app.db.database import get_db
from app.models import (
    Alert,
    Case,
    CctvCamera,
    Evidence,
    FaceEmbedding,
    MissingPersonPhoto,
    PotentialMatch,
    Sighting,
    User,
)
from app.workers.face_matcher import (
    MIN_BLUR_LAPLACIAN,
    MIN_FACE_SIZE_PX,
    SFACE_PATH,
    YUNET_PATH,
    _cosine_sim,
    _cosine_to_display_pct,
    _ensure_models,
    _get_insightface,
    _l2_normalize,
    enhance_low_light,
    extract_reference_embeddings,
    face_blur_score,
    get_active_engine,
)
from app.ws.manager import ws_manager

router = APIRouter(prefix="/api/cctv/live", tags=["Live AI Matching"])

_ref_cache: dict[str, tuple[tuple[str, ...], list[np.ndarray]]] = {}
_alert_cooldown: dict[str, float] = {}
_detector_instance = None
_recognizer_instance = None

ALERT_COOLDOWN_SECONDS = 30.0


def _get_sface_models():
    global _detector_instance, _recognizer_instance
    _ensure_models()
    if _detector_instance is None:
        _detector_instance = cv2.FaceDetectorYN.create(
            str(YUNET_PATH), "", (640, 480), score_threshold=0.72, nms_threshold=0.3, top_k=50
        )
    if _recognizer_instance is None:
        _recognizer_instance = cv2.FaceRecognizerSF.create(str(SFACE_PATH), "")
    return _detector_instance, _recognizer_instance


def _get_cached_ref_features(case_code: str, photo_paths: list[str], engine_name: str) -> list[np.ndarray]:
    key = (engine_name,) + tuple(sorted(photo_paths))
    cached = _ref_cache.get(case_code)
    if cached and cached[0] == key:
        return cached[1]
    feats = extract_reference_embeddings(photo_paths)
    _ref_cache[case_code] = (key, feats)
    return feats


@router.post("/detect-frame")
async def detect_live_frame(
    file: UploadFile = File(...),
    case_code: str = Form("ALL"),
    camera_code: str = Form(""),
    auth: tuple[User, str] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user, _ = auth
    t0 = time.perf_counter()
    engine_name, threshold = get_active_engine()
    insight = _get_insightface()

    if not case_code or case_code.upper() == "ALL":
        target_cases = db.query(Case).filter(Case.status.notin_(["closed", "resolved"])).all()
    else:
        single = db.query(Case).filter(Case.case_code == case_code).first()
        if not single:
            raise HTTPException(status_code=404, detail="Selected case not found.")
        target_cases = [single]

    watchlist: list[tuple[Case, str, str, list[np.ndarray]]] = []
    for c in target_cases:
        photos = (
            db.query(MissingPersonPhoto)
            .filter(MissingPersonPhoto.missing_person_id == c.missing_person_id)
            .all()
        )
        if not photos:
            continue
        paths = [p.storage_path for p in photos]
        feats = _get_cached_ref_features(c.case_code, paths, engine_name)
        if not feats:
            continue
        name = c.missing_person.full_name if c.missing_person else c.case_code
        watchlist.append((c, name, paths[0], feats))

    if not watchlist:
        raise HTTPException(
            status_code=400,
            detail="No active missing person profile has a clear uploaded reference photo yet.",
        )

    raw = await file.read()
    arr = np.frombuffer(raw, dtype=np.uint8)
    frame = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if frame is None:
        raise HTTPException(status_code=400, detail="Invalid frame image.")

    fh, fw = frame.shape[:2]
    proc = enhance_low_light(frame)

    matches_out: list[dict] = []
    per_case_best: dict[str, tuple[Case, str, str, float, tuple[int, int, int, int]]] = {}
    overall_best = -1.0

    # Extract candidate faces + embeddings using ArcFace (preferred) or SFace fallback
    detected_items: list[tuple[int, int, int, int, np.ndarray]] = []
    if insight is not None:
        for df in insight.get(proc):
            x1, y1, x2, y2 = map(int, df.bbox[:4])
            bw, bh = max(1, x2 - x1), max(1, y2 - y1)
            if min(bw, bh) < MIN_FACE_SIZE_PX:
                continue
            if face_blur_score(frame, (x1, y1, bw, bh)) < MIN_BLUR_LAPLACIAN:
                continue
            detected_items.append((x1, y1, bw, bh, _l2_normalize(df.embedding)))
    else:
        detector, recognizer = _get_sface_models()
        detector.setInputSize((fw, fh))
        _, faces = detector.detect(proc)
        if faces is not None:
            for f in faces:
                x, y, bw, bh = int(f[0]), int(f[1]), int(f[2]), int(f[3])
                if min(bw, bh) < MIN_FACE_SIZE_PX:
                    continue
                if face_blur_score(frame, (x, y, bw, bh)) < MIN_BLUR_LAPLACIAN:
                    continue
                aligned = recognizer.alignCrop(proc, f)
                feat = _l2_normalize(recognizer.feature(aligned))
                detected_items.append((x, y, bw, bh, feat))

    for (x, y, bw, bh, feat) in detected_items:
        best_entry = None
        best_face_score = -1.0
        for (c, person_name, primary_path, ref_feats) in watchlist:
            score = max(_cosine_sim(rf, feat) for rf in ref_feats)
            if score > best_face_score:
                best_face_score = score
                best_entry = (c, person_name, primary_path)

        if best_face_score > overall_best:
            overall_best = best_face_score

        if best_entry is not None and best_face_score >= threshold:
            mc, mname, mpath = best_entry
            pct = _cosine_to_display_pct(best_face_score)
            matches_out.append(
                {
                    "x": max(0, x),
                    "y": max(0, y),
                    "w": max(1, bw),
                    "h": max(1, bh),
                    "caseCode": mc.case_code,
                    "personName": mname,
                    "cosine": round(best_face_score, 4),
                    "similarityPct": pct,
                }
            )
            prev = per_case_best.get(mc.case_code)
            if not prev or best_face_score > prev[3]:
                per_case_best[mc.case_code] = (mc, mname, mpath, best_face_score, (x, y, bw, bh))

    cam = None
    if camera_code.strip():
        cam = db.query(CctvCamera).filter(CctvCamera.camera_code == camera_code.strip().upper()).first()
        if cam:
            cam.status = "online"
            cam.detection_status = "active"
            cam.last_processed_at = datetime.now(timezone.utc)
            cam.resolution = f"{fw}x{fh}"

    created_alerts: list[str] = []
    now_mono = time.monotonic()

    for ccode, (mc, mname, ref_path, bscore, (bx, by, bw, bh)) in per_case_best.items():
        cd_key = f"{ccode}:{camera_code or 'webcam'}"
        if now_mono - _alert_cooldown.get(cd_key, 0.0) < ALERT_COOLDOWN_SECONDS:
            continue
        _alert_cooldown[cd_key] = now_mono

        pad = 24
        x1, y1 = max(0, bx - pad), max(0, by - pad)
        x2, y2 = min(fw, bx + bw + pad), min(fh, by + bh + pad)
        crop = frame[y1:y2, x1:x2]
        ok, buf = cv2.imencode(".jpg", crop)
        crop_bytes = buf.tobytes() if ok else raw
        crop_hash = sha256_bytes(crop_bytes)
        crop_path = settings.derived_dir / f"live_match_{ccode}_{crop_hash[:8]}.jpg"
        crop_path.write_bytes(crop_bytes)

        sim_pct = _cosine_to_display_pct(bscore)
        evd = Evidence(
            evidence_code=f"EVD-{uuid.uuid4().hex[:6].upper()}",
            environment_mode=settings.ENVIRONMENT_MODE,
            case_id=mc.id,
            title=f"Live Match Frame ({engine_name}) — {mname}",
            evidence_type="detection_frame",
            is_original=False,
            storage_path=str(crop_path),
            mime_type="image/jpeg",
            file_size_bytes=len(crop_bytes),
            sha256_hash=crop_hash,
            integrity_status="verified",
            uploaded_by_id=user.id,
            captured_at=datetime.now(timezone.utc),
        )
        db.add(evd)
        db.flush()

        cand_code = f"CAND-{uuid.uuid4().hex[:5].upper()}"
        pm = PotentialMatch(
            candidate_code=cand_code,
            environment_mode=settings.ENVIRONMENT_MODE,
            case_id=mc.id,
            facial_similarity=sim_pct,
            age_compatibility="possible",
            clothing_match="unknown",
            location_relevance="high",
            time_compatibility="compatible",
            rank_score=sim_pct,
            explanation_json={
                "summary": (
                    f"Engine: {engine_name} | live cosine={bscore:.3f} (threshold {threshold}). "
                    f"Requires human verification."
                ),
                "engine": engine_name,
                "cosineScore": round(bscore, 4),
                "referencePhotoPath": ref_path,
                "candidateCropPath": str(crop_path),
                "cameraCode": cam.camera_code if cam else "LIVE-WEBCAM",
                "cameraLocation": cam.location if cam else "Live Local Camera",
            },
            review_status="unreviewed",
        )
        db.add(pm)
        db.flush()

        db.add(
            Sighting(
                sighting_code=f"SGT-{uuid.uuid4().hex[:5].upper()}",
                environment_mode=settings.ENVIRONMENT_MODE,
                case_id=mc.id,
                camera_id=cam.id if cam else None,
                match_id=pm.id,
                evidence_id=evd.id,
                location=cam.location if cam else "Live Local Camera",
                lat=cam.lat if cam else 0.0,
                lng=cam.lng if cam else 0.0,
                observed_at=datetime.now(timezone.utc),
                verification_status="unreviewed",
                similarity_score=sim_pct,
            )
        )

        alt_code = f"ALT-{uuid.uuid4().hex[:5].upper()}"
        db.add(
            Alert(
                alert_code=alt_code,
                environment_mode=settings.ENVIRONMENT_MODE,
                case_id=mc.id,
                match_id=pm.id,
                camera_id=cam.id if cam else None,
                location=cam.location if cam else "Live Local Camera",
                similarity_score=sim_pct,
                priority="critical" if sim_pct >= 75 else "high",
                status="unreviewed",
                observed_at=datetime.now(timezone.utc),
            )
        )
        db.add(
            FaceEmbedding(
                source_type="detected_person",
                source_id=pm.id,
                model_version=engine_name,
                embedding_json=[],
                quality_score=round(min(1.0, max(0.0, bscore)), 3),
                blur_score=0.0,
                pose_angle=engine_name,
            )
        )
        write_log(
            db,
            user,
            "LIVE_ALERT_GENERATED",
            "alert",
            alt_code,
            f"Live {engine_name} match lead for {mname} ({ccode}) — cosine {bscore:.3f}, sim {sim_pct}%.",
        )
        created_alerts.append(f"{alt_code} ({mname})")

    db.commit()
    if created_alerts:
        await ws_manager.broadcast("alert.created", {"alerts": created_alerts})

    elapsed_ms = round((time.perf_counter() - t0) * 1000, 1)
    return {
        "engine": engine_name,
        "frameWidth": fw,
        "frameHeight": fh,
        "watchlistCount": len(watchlist),
        "matches": matches_out,
        "bestCosine": round(overall_best, 4) if overall_best >= 0 else None,
        "alertCreated": len(created_alerts) > 0,
        "alertCode": ", ".join(created_alerts) if created_alerts else None,
        "latencyMs": elapsed_ms,
    }