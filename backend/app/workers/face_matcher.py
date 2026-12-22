import subprocess
import uuid
from datetime import datetime, timezone
from pathlib import Path
import cv2
import imageio_ffmpeg
import numpy as np

from app.core.config import settings
from app.core.security import sha256_bytes
from app.db.database import SessionLocal
from app.models import (
    Alert,
    Case,
    CctvCamera,
    Evidence,
    FaceEmbedding,
    InvestigationLog,
    MissingPersonPhoto,
    PotentialMatch,
    Sighting,
    VideoRecord,
)

MODELS_DIR = Path(__file__).resolve().parents[2] / "models_cv"
YUNET_PATH = MODELS_DIR / "face_detection_yunet_2023mar.onnx"
SFACE_PATH = MODELS_DIR / "face_recognition_sface_2021dec.onnx"

# Tuned stricter thresholds for lower false positives
SFACE_MATCH_THRESHOLD = 0.42
ARCFACE_MATCH_THRESHOLD = 0.40
MIN_FACE_SIZE_PX = 42
MIN_BLUR_LAPLACIAN = 28.0
HIGH_CONF_BONUS = 0.10  # Single-frame bypass for very strong matches

# Try loading InsightFace (RetinaFace + ArcFace 512-D) if installed
_insight_app = None
_insight_checked = False


def _get_insightface():
    global _insight_app, _insight_checked
    if _insight_checked:
        return _insight_app
    _insight_checked = True
    try:
        from insightface.app import FaceAnalysis  # type: ignore

        app = FaceAnalysis(name="buffalo_l", providers=["CPUExecutionProvider"])
        app.prepare(ctx_id=-1, det_size=(640, 640))
        _insight_app = app
    except Exception:
        _insight_app = None
    return _insight_app


def get_active_engine() -> tuple[str, float]:
    if _get_insightface() is not None:
        return "arcface_buffalo_l", ARCFACE_MATCH_THRESHOLD
    return "sface_enhanced", SFACE_MATCH_THRESHOLD


# Backwards-compatible exports used by live_matching.py
COSINE_MATCH_THRESHOLD = SFACE_MATCH_THRESHOLD


def _ensure_models() -> None:
    if not YUNET_PATH.exists() or not SFACE_PATH.exists():
        raise RuntimeError("YuNet or SFace model files are missing inside backend/models_cv/.")


def _cosine_to_display_pct(cosine_score: float) -> float:
    return round(max(0.0, min(100.0, ((cosine_score + 0.05) / 0.80) * 100.0)), 1)


def _l2_normalize(vec: np.ndarray) -> np.ndarray:
    v = vec.astype(np.float32).reshape(-1)
    n = np.linalg.norm(v)
    return v / n if n > 1e-9 else v


def _cosine_sim(a: np.ndarray, b: np.ndarray) -> float:
    return float(np.dot(_l2_normalize(a), _l2_normalize(b)))


def enhance_low_light(frame: np.ndarray) -> np.ndarray:
    """CLAHE luminance normalization for dim/backlit CCTV footage."""
    lab = cv2.cvtColor(frame, cv2.COLOR_BGR2LAB)
    l_ch, a_ch, b_ch = cv2.split(lab)
    clahe = cv2.createCLAHE(clipLimit=1.8, tileGridSize=(8, 8))
    l_norm = clahe.apply(l_ch)
    return cv2.cvtColor(cv2.merge((l_norm, a_ch, b_ch)), cv2.COLOR_LAB2BGR)


def face_blur_score(frame: np.ndarray, bbox: tuple[int, int, int, int]) -> float:
    x, y, bw, bh = bbox
    fh, fw = frame.shape[:2]
    x1, y1 = max(0, x), max(0, y)
    x2, y2 = min(fw, x + bw), min(fh, y + bh)
    if x2 - x1 < 12 or y2 - y1 < 12:
        return 0.0
    gray = cv2.cvtColor(frame[y1:y2, x1:x2], cv2.COLOR_BGR2GRAY)
    return float(cv2.Laplacian(gray, cv2.CV_64F).var())


def _extract_sface_tta(img: np.ndarray, recognizer) -> np.ndarray | None:
    h, w = img.shape[:2]
    det = cv2.FaceDetectorYN.create(
        str(YUNET_PATH), "", (w, h), score_threshold=0.6, nms_threshold=0.3, top_k=50
    )
    _, faces = det.detect(img)
    if faces is None or len(faces) == 0:
        return None
    best = max(faces, key=lambda f: f[2] * f[3])
    aligned = recognizer.alignCrop(img, best)
    f1 = _l2_normalize(recognizer.feature(aligned))
    flipped = cv2.flip(aligned, 1)
    f2 = _l2_normalize(recognizer.feature(flipped))
    return _l2_normalize(f1 + f2)


def extract_reference_embeddings(image_paths: list[str]) -> list[np.ndarray]:
    """Extracts L2-normalized reference embeddings + centroid fusion (ArcFace if installed, else SFace+TTA)."""
    insight = _get_insightface()
    raw_feats: list[np.ndarray] = []

    if insight is not None:
        for img_path in image_paths:
            img = cv2.imread(img_path)
            if img is None:
                continue
            faces = insight.get(img)
            if not faces:
                faces = insight.get(enhance_low_light(img))
            if not faces:
                continue
            best = max(faces, key=lambda f: (f.bbox[2] - f.bbox[0]) * (f.bbox[3] - f.bbox[1]))
            raw_feats.append(_l2_normalize(best.embedding))
    else:
        _ensure_models()
        recognizer = cv2.FaceRecognizerSF.create(str(SFACE_PATH), "")
        for img_path in image_paths:
            img = cv2.imread(img_path)
            if img is None:
                continue
            feat = _extract_sface_tta(img, recognizer)
            if feat is None:
                feat = _extract_sface_tta(enhance_low_light(img), recognizer)
            if feat is not None:
                raw_feats.append(feat)

    # Add averaged centroid embedding when multiple reference photos exist
    if len(raw_feats) >= 2:
        centroid = _l2_normalize(np.mean(np.stack(raw_feats, axis=0), axis=0))
        raw_feats.append(centroid)
    return raw_feats


def _load_sface_models(input_size: tuple[int, int]):
    _ensure_models()
    detector = cv2.FaceDetectorYN.create(
        str(YUNET_PATH), "", input_size, score_threshold=0.72, nms_threshold=0.3, top_k=5000
    )
    recognizer = cv2.FaceRecognizerSF.create(str(SFACE_PATH), "")
    return detector, recognizer


def _transcode_h264(raw_path: Path, out_path: Path) -> None:
    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
    cmd = [
        ffmpeg_exe, "-y", "-i", str(raw_path),
        "-c:v", "libx264", "-preset", "fast", "-crf", "23",
        "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(out_path),
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def run_face_match_and_annotate(video_id: str, progress_cb=None) -> dict:
    db = SessionLocal()
    try:
        video = db.query(VideoRecord).filter(VideoRecord.id == video_id).first()
        if not video:
            raise RuntimeError("Video record not found.")

        def emit(stage: str, pct: int):
            video.stage = stage
            video.progress_percent = pct
            db.commit()
            if progress_cb:
                progress_cb(video.id, stage, pct)

        case = db.query(Case).filter(Case.id == video.case_id).first() if video.case_id else None
        if not case:
            raise RuntimeError("No case linked to this video.")
        cam = db.query(CctvCamera).filter(CctvCamera.id == video.camera_id).first() if video.camera_id else None

        photos = (
            db.query(MissingPersonPhoto)
            .filter(MissingPersonPhoto.missing_person_id == case.missing_person_id)
            .all()
        )
        if not photos:
            raise RuntimeError("No reference photograph attached to this Missing Person profile yet.")

        engine_name, threshold = get_active_engine()
        emit("extracting_features", 30)
        ref_features = extract_reference_embeddings([p.storage_path for p in photos])
        if not ref_features:
            raise RuntimeError("Could not detect a clear face in the profile reference photo(s).")

        src_path = Path(video.storage_path)
        if not src_path.exists():
            raise RuntimeError("Original video file not found in storage.")

        cap = cv2.VideoCapture(str(src_path))
        if not cap.isOpened():
            raise RuntimeError("Could not open video file.")

        fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        orig_w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 640)
        orig_h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 480)

        # Higher max width (1280) preserves distant CCTV face detail
        if orig_w > 1280:
            scale = 1280.0 / orig_w
            w, h = 1280, int(orig_h * scale)
        else:
            w, h = orig_w, orig_h
        w -= w % 2
        h -= h % 2

        insight = _get_insightface()
        detector, recognizer = (None, None) if insight else _load_sface_models((w, h))

        tmp_raw = settings.derived_dir / f"tmp_raw_{video.id[:8]}_{uuid.uuid4().hex[:6]}.mp4"
        final_out = settings.derived_dir / f"annotated_{video.id[:8]}_{uuid.uuid4().hex[:6]}.mp4"
        writer = cv2.VideoWriter(str(tmp_raw), cv2.VideoWriter_fourcc(*"mp4v"), fps, (w, h))

        detect_every = max(1, int(round(fps / 5)))  # ~5 scans/sec
        last_annotations: list[tuple[int, int, int, int, float]] = []
        consecutive_hits = 0

        emit("matching", 55)
        frame_idx = 0
        best_cosine = -1.0
        best_frame_img: np.ndarray | None = None
        best_bbox: tuple[int, int, int, int] | None = None
        best_ts = 0.0
        best_blur = 0.0
        total_faces_seen = 0
        matched_frames = 0

        while True:
            ret, frame = cap.read()
            if not ret:
                break
            if frame.shape[1] != w or frame.shape[0] != h:
                frame = cv2.resize(frame, (w, h))

            if frame_idx % detect_every == 0:
                proc_frame = enhance_low_light(frame)
                candidates_this_step: list[tuple[int, int, int, int, float]] = []

                if insight is not None:
                    detected = insight.get(proc_frame)
                    for df in detected:
                        x1, y1, x2, y2 = map(int, df.bbox[:4])
                        bw, bh = max(1, x2 - x1), max(1, y2 - y1)
                        if min(bw, bh) < MIN_FACE_SIZE_PX:
                            continue
                        blur = face_blur_score(frame, (x1, y1, bw, bh))
                        if blur < MIN_BLUR_LAPLACIAN:
                            continue
                        total_faces_seen += 1
                        score = max(_cosine_sim(rf, df.embedding) for rf in ref_features)
                        if score > best_cosine:
                            best_cosine = score
                            best_frame_img = frame.copy()
                            best_bbox = (x1, y1, bw, bh)
                            best_ts = frame_idx / fps
                            best_blur = blur
                        if score >= threshold:
                            candidates_this_step.append((x1, y1, bw, bh, score))
                else:
                    detector.setInputSize((w, h))
                    _, faces = detector.detect(proc_frame)
                    if faces is not None:
                        for f in faces:
                            x, y, bw, bh = int(f[0]), int(f[1]), int(f[2]), int(f[3])
                            if min(bw, bh) < MIN_FACE_SIZE_PX:
                                continue
                            blur = face_blur_score(frame, (x, y, bw, bh))
                            if blur < MIN_BLUR_LAPLACIAN:
                                continue
                            total_faces_seen += 1
                            aligned = recognizer.alignCrop(proc_frame, f)
                            feat = _l2_normalize(recognizer.feature(aligned))
                            score = max(_cosine_sim(rf, feat) for rf in ref_features)
                            if score > best_cosine:
                                best_cosine = score
                                best_frame_img = frame.copy()
                                best_bbox = (x, y, bw, bh)
                                best_ts = frame_idx / fps
                                best_blur = blur
                            if score >= threshold:
                                candidates_this_step.append((x, y, bw, bh, score))

                # Temporal anti-flicker: confirm across consecutive detections or strong single hit
                if candidates_this_step:
                    consecutive_hits += 1
                    top_score = max(c[4] for c in candidates_this_step)
                    if consecutive_hits >= 2 or top_score >= (threshold + HIGH_CONF_BONUS):
                        last_annotations = candidates_this_step
                        matched_frames += len(candidates_this_step)
                    else:
                        last_annotations = []
                else:
                    consecutive_hits = 0
                    last_annotations = []

            # Draw GREEN square box ONLY on verified match lead
            for (x, y, bw, bh, score) in last_annotations:
                x1, y1 = max(0, x), max(0, y)
                x2, y2 = min(w - 1, x + bw), min(h - 1, y + bh)
                pct = _cosine_to_display_pct(score)
                color = (0, 220, 60)
                label = f"MATCH LEAD {pct:.0f}% (REVIEW)"
                cv2.rectangle(frame, (x1, y1), (x2, y2), color, 3)
                ty = max(18, y1 - 8)
                (tw, th), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.5, 2)
                cv2.rectangle(frame, (x1, ty - th - 6), (x1 + tw + 8, ty + 4), color, -1)
                cv2.putText(frame, label, (x1 + 4, ty - 1), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 0), 2)

            writer.write(frame)
            frame_idx += 1

        cap.release()
        writer.release()

        _transcode_h264(tmp_raw, final_out)
        if tmp_raw.exists():
            tmp_raw.unlink()

        raw_bytes = final_out.read_bytes()
        digest = sha256_bytes(raw_bytes)

        ann_evd = Evidence(
            evidence_code=f"EVD-{uuid.uuid4().hex[:6].upper()}",
            environment_mode=video.environment_mode,
            case_id=case.id,
            title=f"Annotated Match Video ({engine_name}) — {video.filename}",
            evidence_type="annotated_video",
            is_original=False,
            parent_evidence_id=video.evidence_id,
            storage_path=str(final_out),
            mime_type="video/mp4",
            file_size_bytes=len(raw_bytes),
            sha256_hash=digest,
            integrity_status="verified",
            captured_at=datetime.now(timezone.utc),
        )
        db.add(ann_evd)
        db.flush()

        video.faces_detected = total_faces_seen
        video.duration_sec = round((total_frames / fps) if fps > 0 else 0.0, 2)
        video.resolution = f"{w}x{h}"
        video.fps = round(fps, 2)

        match_found = matched_frames > 0 and best_cosine >= threshold and best_frame_img is not None and best_bbox is not None
        created_match_code = None

        if match_found and best_frame_img is not None and best_bbox is not None:
            bx, by, bw, bh = best_bbox
            pad = 24
            cx1, cy1 = max(0, bx - pad), max(0, by - pad)
            cx2, cy2 = min(w, bx + bw + pad), min(h, by + bh + pad)
            crop = best_frame_img[cy1:cy2, cx1:cx2]
            ok, buf = cv2.imencode(".jpg", crop)
            crop_bytes = buf.tobytes() if ok else b""
            crop_hash = sha256_bytes(crop_bytes)
            crop_path = settings.derived_dir / f"match_crop_{video.id[:8]}_{crop_hash[:8]}.jpg"
            crop_path.write_bytes(crop_bytes)

            crop_evd = Evidence(
                evidence_code=f"EVD-{uuid.uuid4().hex[:6].upper()}",
                environment_mode=video.environment_mode,
                case_id=case.id,
                title=f"Best Match Face Crop — {video.filename} @ {best_ts:.1f}s ({engine_name})",
                evidence_type="detection_frame",
                is_original=False,
                parent_evidence_id=video.evidence_id,
                storage_path=str(crop_path),
                mime_type="image/jpeg",
                file_size_bytes=len(crop_bytes),
                sha256_hash=crop_hash,
                integrity_status="verified",
                captured_at=datetime.now(timezone.utc),
            )
            db.add(crop_evd)
            db.flush()

            sim_pct = _cosine_to_display_pct(best_cosine)
            created_match_code = f"CAND-{uuid.uuid4().hex[:5].upper()}"
            pm = PotentialMatch(
                candidate_code=created_match_code,
                environment_mode=video.environment_mode,
                case_id=case.id,
                facial_similarity=sim_pct,
                age_compatibility="possible",
                clothing_match="unknown",
                location_relevance="high",
                time_compatibility="compatible",
                rank_score=sim_pct,
                explanation_json={
                    "summary": (
                        f"Engine: {engine_name} | cosine={best_cosine:.3f} (threshold {threshold}) | "
                        f"sharpness={best_blur:.1f} | {matched_frames} confirmed hits. "
                        f"Similarity score is NOT a probability of identity — human verification required."
                    ),
                    "engine": engine_name,
                    "cosineScore": round(best_cosine, 4),
                    "blurScore": round(best_blur, 1),
                    "timestampSec": round(best_ts, 2),
                    "videoId": video.id,
                    "referencePhotoPath": photos[0].storage_path,
                    "candidateCropPath": str(crop_path),
                    "cameraCode": cam.camera_code if cam else "",
                    "cameraLocation": cam.location if cam else "",
                },
                review_status="unreviewed",
            )
            db.add(pm)
            db.flush()

            db.add(
                Sighting(
                    sighting_code=f"SGT-{uuid.uuid4().hex[:5].upper()}",
                    environment_mode=video.environment_mode,
                    case_id=case.id,
                    camera_id=cam.id if cam else None,
                    match_id=pm.id,
                    evidence_id=crop_evd.id,
                    location=cam.location if cam else "",
                    lat=cam.lat if cam else 0.0,
                    lng=cam.lng if cam else 0.0,
                    observed_at=datetime.now(timezone.utc),
                    verification_status="unreviewed",
                    similarity_score=sim_pct,
                )
            )
            db.add(
                Alert(
                    alert_code=f"ALT-{uuid.uuid4().hex[:5].upper()}",
                    environment_mode=video.environment_mode,
                    case_id=case.id,
                    match_id=pm.id,
                    camera_id=cam.id if cam else None,
                    location=cam.location if cam else "",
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
                    quality_score=round(min(1.0, max(0.0, best_cosine)), 3),
                    blur_score=round(best_blur, 1),
                    pose_angle=f"{engine_name} aligned",
                )
            )
            video.candidate_count = 1
        else:
            video.candidate_count = 0

        db.add(
            InvestigationLog(
                actor_label=f"AI Face Matcher ({engine_name})",
                action="FACE_MATCH_COMPLETED",
                entity_type="video",
                entity_code=video.filename,
                details=(
                    f"Best cosine={best_cosine:.3f} (threshold {threshold}, sharpness={best_blur:.1f}). "
                    + (f"Confirmed lead {created_match_code} at {best_ts:.1f}s." if match_found else "No confirmed match crossed threshold.")
                ),
            )
        )
        emit("completed", 100)
        return {
            "engine": engine_name,
            "matchFound": match_found,
            "bestCosine": round(best_cosine, 4),
            "candidateCode": created_match_code,
            "annotatedEvidenceCode": ann_evd.evidence_code,
            "timestampSec": round(best_ts, 2),
        }
    except Exception as exc:
        db.rollback()
        video = db.query(VideoRecord).filter(VideoRecord.id == video_id).first()
        if video:
            video.stage = "failed"
            video.error_message = str(exc)
            db.add(
                InvestigationLog(
                    actor_label="AI Face Matcher",
                    action="FACE_MATCH_FAILED",
                    entity_type="video",
                    entity_code=video.filename,
                    details=str(exc),
                )
            )
            db.commit()
        raise
    finally:
        db.close()