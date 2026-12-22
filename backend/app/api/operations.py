import asyncio
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path
from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_current_user, write_log
from app.core.security import decode_access_token, sha256_bytes
from app.db.database import get_db
from app.models import (
    Alert,
    Case,
    CctvCamera,
    DetectedPerson,
    Evidence,
    FaceEmbedding,
    InvestigationLog,
    MissingPersonPhoto,
    PotentialMatch,
    Sighting,
    User,
    UserSession,
    VideoRecord,
)
from app.workers.face_matcher import run_face_match_and_annotate
from app.workers.video_processor import process_video_async
from app.ws.manager import ws_manager

router = APIRouter(tags=["Operations"])


class CaseStatusUpdate(BaseModel):
    status: str


class CameraCreate(BaseModel):
    camera_code: str
    name: str
    location: str
    zone: str = ""
    lat: float = 0.0
    lng: float = 0.0
    stream_type: str = "rtsp"
    rtsp_url: str = ""


class AlertReviewRequest(BaseModel):
    status: str
    notes: str = ""


def _verify_query_token(token: str, db: Session) -> User:
    payload = decode_access_token(token)
    if not payload:
        raise HTTPException(status_code=401, detail="Invalid token.")
    jti = payload.get("jti")
    user_id = payload.get("sub")
    if not jti or not user_id:
        raise HTTPException(status_code=401, detail="Malformed token.")
    sess = db.query(UserSession).filter(UserSession.jti == jti, UserSession.is_revoked.is_(False)).first()
    if not sess:
        raise HTTPException(status_code=401, detail="Session revoked.")
    user = db.query(User).filter(User.id == user_id, User.is_active.is_(True)).first()
    if not user:
        raise HTTPException(status_code=401, detail="User not found.")
    return user


def _safe_unlink(path_str: str | None) -> None:
    if not path_str or path_str.startswith("db://"):
        return
    try:
        p = Path(path_str)
        if p.exists() and p.is_file():
            p.unlink()
    except Exception:
        pass


@router.get("/api/overview")
def get_overview(auth: tuple[User, str] = Depends(get_current_user), db: Session = Depends(get_db)):
    cases = db.query(Case).all()
    cameras = db.query(CctvCamera).all()
    alerts = db.query(Alert).all()
    sightings = db.query(Sighting).all()
    return {
        "totalCases": len(cases),
        "activeInvestigations": sum(1 for c in cases if c.status in {"open", "under_investigation", "escalated"}),
        "pendingReviews": sum(1 for c in cases if c.status == "pending_review"),
        "potentialSightings": len(sightings),
        "unreviewedAlerts": sum(1 for a in alerts if a.status == "unreviewed"),
        "onlineCameras": sum(1 for cam in cameras if cam.status == "online"),
        "totalCameras": len(cameras),
    }


@router.get("/api/cases")
def list_cases(auth: tuple[User, str] = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(Case).order_by(Case.updated_at.desc()).all()
    out = []
    for c in rows:
        mp = c.missing_person
        out.append(
            {
                "id": c.id,
                "caseCode": c.case_code,
                "environmentMode": c.environment_mode,
                "missingPersonId": c.missing_person_id,
                "missingPersonName": mp.full_name if mp else "",
                "age": mp.age if mp else 0,
                "lastSeenLocation": mp.last_seen_location if mp else "",
                "district": mp.district if mp else "",
                "lastSeenDate": mp.last_seen_date if mp else "",
                "status": c.status,
                "priority": c.priority,
                "assignedOfficer": "",
                "sightingsCount": db.query(Sighting).filter(Sighting.case_id == c.id).count(),
                "unreviewedAlertsCount": db.query(Alert).filter(Alert.case_id == c.id, Alert.status == "unreviewed").count(),
                "videosCount": db.query(VideoRecord).filter(VideoRecord.case_id == c.id).count(),
                "updatedAt": c.updated_at.isoformat(),
            }
        )
    return {"items": out}


@router.patch("/api/cases/{case_code}/status")
def update_case_status(
    case_code: str,
    payload: CaseStatusUpdate,
    auth: tuple[User, str] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user, _ = auth
    row = db.query(Case).filter(Case.case_code == case_code).first()
    if not row:
        raise HTTPException(status_code=404, detail="Case not found.")
    row.status = payload.status
    write_log(db, user, "CASE_STATUS_UPDATED", "case", case_code, f"Status changed to {payload.status}.")
    db.commit()
    return {"caseCode": case_code, "status": row.status}


@router.post("/api/missing-persons/{case_code}/photos", status_code=201)
async def upload_reference_photo(
    case_code: str,
    file: UploadFile = File(...),
    category: str = Form("recent"),
    auth: tuple[User, str] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user, _ = auth
    case = db.query(Case).filter(Case.case_code == case_code).first()
    if not case:
        raise HTTPException(status_code=404, detail="Case not found.")
    raw = await file.read()
    digest = sha256_bytes(raw)
    clean_name = re.sub(r"[^a-zA-Z0-9._-]", "_", file.filename or "reference.jpg")
    target = settings.originals_dir / f"ref_{case_code}_{digest[:10]}_{clean_name}"
    target.write_bytes(raw)

    evd = Evidence(
        evidence_code=f"EVD-{uuid.uuid4().hex[:6].upper()}",
        environment_mode=settings.ENVIRONMENT_MODE,
        case_id=case.id,
        title=f"Reference Photo ({category}) — {clean_name}",
        evidence_type="reference_photo",
        is_original=True,
        storage_path=str(target),
        mime_type=file.content_type or "image/jpeg",
        file_size_bytes=len(raw),
        sha256_hash=digest,
        integrity_status="verified",
        uploaded_by_id=user.id,
    )
    db.add(evd)
    db.flush()

    photo = MissingPersonPhoto(
        missing_person_id=case.missing_person_id,
        evidence_id=evd.id,
        category=category,
        storage_path=str(target),
        captured_date=datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        notes=clean_name,
    )
    db.add(photo)
    write_log(db, user, "REF_PHOTO_UPLOADED", "case", case_code, f"Uploaded reference photo {clean_name} (SHA-256 verified).")
    db.commit()
    return {"id": photo.id, "evidenceCode": evd.evidence_code, "filename": clean_name}


@router.get("/api/missing-persons/{case_code}/photos")
def list_reference_photos(
    case_code: str,
    auth: tuple[User, str] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    case = db.query(Case).filter(Case.case_code == case_code).first()
    if not case:
        raise HTTPException(status_code=404, detail="Case not found.")
    rows = (
        db.query(MissingPersonPhoto)
        .filter(MissingPersonPhoto.missing_person_id == case.missing_person_id)
        .order_by(MissingPersonPhoto.created_at.desc())
        .all()
    )
    return {
        "items": [
            {
                "id": r.id,
                "category": r.category,
                "filename": r.notes or Path(r.storage_path).name,
                "capturedDate": r.captured_date,
                "evidenceId": r.evidence_id,
            }
            for r in rows
        ]
    }


@router.get("/api/missing-persons/{case_code}/photos/{photo_id}/image")
def get_reference_photo_image(
    case_code: str,
    photo_id: str,
    token: str = Query(...),
    db: Session = Depends(get_db),
):
    _verify_query_token(token, db)
    photo = db.query(MissingPersonPhoto).filter(MissingPersonPhoto.id == photo_id).first()
    if not photo or not Path(photo.storage_path).exists():
        raise HTTPException(status_code=404, detail="Photo file not found.")
    return FileResponse(photo.storage_path)


@router.delete("/api/missing-persons/{case_code}/photos/{photo_id}")
def delete_reference_photo(
    case_code: str,
    photo_id: str,
    auth: tuple[User, str] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user, _ = auth
    photo = db.query(MissingPersonPhoto).filter(MissingPersonPhoto.id == photo_id).first()
    if not photo:
        raise HTTPException(status_code=404, detail="Reference photo not found.")
    path_str = photo.storage_path
    evd_id = photo.evidence_id
    fname = photo.notes or Path(path_str).name
    db.delete(photo)
    db.flush()
    if evd_id:
        evd = db.query(Evidence).filter(Evidence.id == evd_id).first()
        if evd:
            db.delete(evd)
    write_log(db, user, "REF_PHOTO_DELETED", "case", case_code, f"Removed reference photo {fname}.")
    db.commit()
    _safe_unlink(path_str)
    return {"deleted": True, "filename": fname}


@router.get("/api/cctv/live/cameras")
def list_cameras(auth: tuple[User, str] = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(CctvCamera).order_by(CctvCamera.created_at.desc()).all()
    return {
        "items": [
            {
                "id": cam.id,
                "cameraCode": cam.camera_code,
                "environmentMode": cam.environment_mode,
                "name": cam.name,
                "location": cam.location,
                "zone": cam.zone,
                "lat": cam.lat,
                "lng": cam.lng,
                "streamType": cam.stream_type,
                "status": cam.status,
                "resolution": cam.resolution,
                "fps": cam.fps,
                "lastProcessedAt": cam.last_processed_at.isoformat() if cam.last_processed_at else None,
                "detectionStatus": cam.detection_status,
            }
            for cam in rows
        ]
    }


@router.post("/api/cctv/live/cameras", status_code=201)
async def create_camera(
    payload: CameraCreate,
    auth: tuple[User, str] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user, _ = auth
    code = payload.camera_code.strip().upper()
    if db.query(CctvCamera).filter(CctvCamera.camera_code == code).first():
        raise HTTPException(status_code=400, detail="Camera ID already exists.")
    cam = CctvCamera(
        camera_code=code,
        environment_mode=settings.ENVIRONMENT_MODE,
        name=payload.name.strip(),
        location=payload.location.strip(),
        zone=payload.zone.strip(),
        lat=payload.lat,
        lng=payload.lng,
        stream_type=payload.stream_type,
        rtsp_url=payload.rtsp_url.strip(),
        status="offline",
        detection_status="idle",
    )
    db.add(cam)
    write_log(db, user, "CAMERA_ADDED", "camera", code, f"Registered camera {cam.name} ({cam.stream_type}).")
    db.commit()
    db.refresh(cam)
    await ws_manager.broadcast("camera.status", {"cameraCode": cam.camera_code, "status": cam.status})
    return {"id": cam.id, "cameraCode": cam.camera_code}


@router.delete("/api/cctv/live/cameras/{camera_id}")
async def delete_camera(
    camera_id: str,
    auth: tuple[User, str] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user, _ = auth
    cam = db.query(CctvCamera).filter(CctvCamera.id == camera_id).first()
    if not cam:
        raise HTTPException(status_code=404, detail="Camera not found.")

    code = cam.camera_code
    name = cam.name

    # Unlink references safely so historical evidence/cases remain intact
    db.query(VideoRecord).filter(VideoRecord.camera_id == cam.id).update({"camera_id": None}, synchronize_session=False)
    db.query(DetectedPerson).filter(DetectedPerson.camera_id == cam.id).update({"camera_id": None}, synchronize_session=False)
    db.query(Sighting).filter(Sighting.camera_id == cam.id).update({"camera_id": None}, synchronize_session=False)
    db.query(Alert).filter(Alert.camera_id == cam.id).update({"camera_id": None}, synchronize_session=False)

    db.delete(cam)
    write_log(db, user, "CAMERA_DELETED", "camera", code, f"Deleted registered camera '{name}'.")
    db.commit()
    await ws_manager.broadcast("camera.deleted", {"cameraId": camera_id, "cameraCode": code})
    return {"deleted": True, "cameraCode": code}


@router.get("/api/cctv/historical")
def list_videos(auth: tuple[User, str] = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(VideoRecord).order_by(VideoRecord.uploaded_at.desc()).all()
    out = []
    for v in rows:
        case = db.query(Case).filter(Case.id == v.case_id).first() if v.case_id else None
        cam = db.query(CctvCamera).filter(CctvCamera.id == v.camera_id).first() if v.camera_id else None
        evd = db.query(Evidence).filter(Evidence.id == v.evidence_id).first() if v.evidence_id else None
        ann = (
            db.query(Evidence)
            .filter(Evidence.parent_evidence_id == v.evidence_id, Evidence.evidence_type == "annotated_video")
            .order_by(Evidence.uploaded_at.desc())
            .first()
            if v.evidence_id
            else None
        )
        ref_count = (
            db.query(MissingPersonPhoto)
            .filter(MissingPersonPhoto.missing_person_id == case.missing_person_id)
            .count()
            if case
            else 0
        )
        out.append(
            {
                "id": v.id,
                "environmentMode": v.environment_mode,
                "caseCode": case.case_code if case else "",
                "cameraCode": cam.camera_code if cam else "",
                "cameraLocation": cam.location if cam else "",
                "filename": v.filename,
                "durationSec": v.duration_sec,
                "resolution": v.resolution,
                "fps": v.fps,
                "fileSizeMb": v.file_size_mb,
                "recordedAt": v.recorded_at.isoformat() if v.recorded_at else v.uploaded_at.isoformat(),
                "uploadedAt": v.uploaded_at.isoformat(),
                "stage": v.stage,
                "progressPercent": v.progress_percent,
                "framesExtracted": v.frames_extracted,
                "personsDetected": v.persons_detected,
                "facesDetected": v.faces_detected,
                "candidateCount": v.candidate_count,
                "sha256": evd.sha256_hash if evd else "",
                "hasAnnotatedVideo": bool(ann and Path(ann.storage_path).exists()),
                "referencePhotoCount": ref_count,
                "errorMessage": v.error_message or "",
            }
        )
    return {"items": out}


@router.post("/api/cctv/historical/upload", status_code=201)
async def upload_video(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    case_code: str = Form(...),
    camera_code: str = Form(...),
    auth: tuple[User, str] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user, _ = auth
    case = db.query(Case).filter(Case.case_code == case_code).first()
    cam = db.query(CctvCamera).filter(CctvCamera.camera_code == camera_code).first()
    if not case or not cam:
        raise HTTPException(status_code=400, detail="Valid case_code and camera_code are required.")

    raw = await file.read()
    digest = sha256_bytes(raw)
    clean_name = re.sub(r"[^a-zA-Z0-9._-]", "_", file.filename or "recording.mp4")
    target = settings.originals_dir / f"vid_{digest[:12]}_{clean_name}"
    target.write_bytes(raw)

    evd = Evidence(
        evidence_code=f"EVD-{uuid.uuid4().hex[:6].upper()}",
        environment_mode=settings.ENVIRONMENT_MODE,
        case_id=case.id,
        title=f"CCTV Source — {clean_name}",
        evidence_type="video",
        is_original=True,
        storage_path=str(target),
        mime_type=file.content_type or "video/mp4",
        file_size_bytes=len(raw),
        sha256_hash=digest,
        integrity_status="verified",
        uploaded_by_id=user.id,
    )
    db.add(evd)
    db.flush()

    vid = VideoRecord(
        environment_mode=settings.ENVIRONMENT_MODE,
        case_id=case.id,
        camera_id=cam.id,
        evidence_id=evd.id,
        filename=clean_name,
        storage_path=str(target),
        file_size_mb=round(len(raw) / (1024 * 1024), 2),
        stage="queued",
        progress_percent=0,
        recorded_at=datetime.now(timezone.utc),
    )
    db.add(vid)
    write_log(db, user, "VIDEO_UPLOADED", "video", evd.evidence_code, f"Uploaded {clean_name} (SHA-256 verified).")
    db.commit()
    db.refresh(vid)

    background_tasks.add_task(process_video_async, vid.id)
    await ws_manager.broadcast("job.progress", {"videoId": vid.id, "stage": "queued", "progressPercent": 0})
    return {"id": vid.id, "evidenceCode": evd.evidence_code, "sha256": digest, "stage": "queued"}


@router.delete("/api/cctv/historical/{video_id}")
async def delete_video(
    video_id: str,
    auth: tuple[User, str] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user, _ = auth
    vid = db.query(VideoRecord).filter(VideoRecord.id == video_id).first()
    if not vid:
        raise HTTPException(status_code=404, detail="Video recording not found.")

    filename = vid.filename
    orig_evd_id = vid.evidence_id
    orig_path = vid.storage_path

    all_matches = db.query(PotentialMatch).all()
    linked_match_ids = [
        m.id for m in all_matches if (m.explanation_json or {}).get("videoId") == video_id
    ]
    if linked_match_ids:
        db.query(Alert).filter(Alert.match_id.in_(linked_match_ids)).delete(synchronize_session=False)
        db.query(Sighting).filter(Sighting.match_id.in_(linked_match_ids)).delete(synchronize_session=False)
        db.query(FaceEmbedding).filter(FaceEmbedding.source_id.in_(linked_match_ids)).delete(synchronize_session=False)
        db.query(PotentialMatch).filter(PotentialMatch.id.in_(linked_match_ids)).delete(synchronize_session=False)

    db.query(DetectedPerson).filter(DetectedPerson.video_record_id == video_id).delete(synchronize_session=False)

    paths_to_remove: list[str] = [orig_path]
    if orig_evd_id:
        derived_evds = db.query(Evidence).filter(Evidence.parent_evidence_id == orig_evd_id).all()
        derived_ids = [e.id for e in derived_evds]
        for e in derived_evds:
            paths_to_remove.append(e.storage_path)
        if derived_ids:
            db.query(Sighting).filter(Sighting.evidence_id.in_(derived_ids)).update(
                {"evidence_id": None}, synchronize_session=False
            )
            db.query(Evidence).filter(Evidence.id.in_(derived_ids)).delete(synchronize_session=False)

    db.delete(vid)
    db.flush()
    if orig_evd_id:
        orig_evd = db.query(Evidence).filter(Evidence.id == orig_evd_id).first()
        if orig_evd:
            paths_to_remove.append(orig_evd.storage_path)
            db.delete(orig_evd)

    write_log(db, user, "VIDEO_DELETED", "video", filename, "Deleted recording, derived outputs, and linked leads.")
    db.commit()

    for p in set(paths_to_remove):
        _safe_unlink(p)

    await ws_manager.broadcast("video.deleted", {"videoId": video_id})
    return {"deleted": True, "filename": filename}


async def _match_task_async(video_id: str) -> None:
    loop = asyncio.get_running_loop()

    def emit(vid: str, stage: str, pct: int):
        asyncio.run_coroutine_threadsafe(
            ws_manager.broadcast("job.progress", {"videoId": vid, "stage": stage, "progressPercent": pct}),
            loop,
        )

    try:
        res = await asyncio.to_thread(run_face_match_and_annotate, video_id, emit)
        await ws_manager.broadcast("match.completed", {"videoId": video_id, **res})
    except Exception:
        await ws_manager.broadcast("job.progress", {"videoId": video_id, "stage": "failed", "progressPercent": 0})


@router.post("/api/cctv/historical/{video_id}/match")
async def run_match_for_video(
    video_id: str,
    background_tasks: BackgroundTasks,
    auth: tuple[User, str] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    vid = db.query(VideoRecord).filter(VideoRecord.id == video_id).first()
    if not vid:
        raise HTTPException(status_code=404, detail="Video not found.")
    case = db.query(Case).filter(Case.id == vid.case_id).first() if vid.case_id else None
    if not case:
        raise HTTPException(status_code=400, detail="No case linked to video.")
    photos_count = (
        db.query(MissingPersonPhoto)
        .filter(MissingPersonPhoto.missing_person_id == case.missing_person_id)
        .count()
    )
    if photos_count == 0:
        raise HTTPException(
            status_code=400,
            detail="Upload a reference photograph for this case before running face matching.",
        )

    vid.stage = "matching"
    vid.progress_percent = 20
    vid.error_message = ""
    db.commit()
    background_tasks.add_task(_match_task_async, vid.id)
    return {"id": vid.id, "stage": "matching"}


@router.get("/api/cctv/historical/{video_id}/annotated")
def stream_annotated_video(
    video_id: str,
    token: str = Query(...),
    db: Session = Depends(get_db),
):
    _verify_query_token(token, db)
    vid = db.query(VideoRecord).filter(VideoRecord.id == video_id).first()
    if not vid or not vid.evidence_id:
        raise HTTPException(status_code=404, detail="Video not found.")
    ann = (
        db.query(Evidence)
        .filter(Evidence.parent_evidence_id == vid.evidence_id, Evidence.evidence_type == "annotated_video")
        .order_by(Evidence.uploaded_at.desc())
        .first()
    )
    if not ann or not Path(ann.storage_path).exists():
        raise HTTPException(status_code=404, detail="Annotated video not generated yet.")
    return FileResponse(ann.storage_path, media_type="video/mp4", filename=f"annotated_{vid.filename}")


@router.get("/api/alerts")
def list_alerts(auth: tuple[User, str] = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(Alert).order_by(Alert.created_at.desc()).all()
    out = []
    for a in rows:
        case = db.query(Case).filter(Case.id == a.case_id).first()
        cam = db.query(CctvCamera).filter(CctvCamera.id == a.camera_id).first() if a.camera_id else None
        match = db.query(PotentialMatch).filter(PotentialMatch.id == a.match_id).first() if a.match_id else None
        out.append(
            {
                "id": a.id,
                "alertCode": a.alert_code,
                "environmentMode": a.environment_mode,
                "caseCode": case.case_code if case else "",
                "candidateCode": match.candidate_code if match else "",
                "cameraCode": cam.camera_code if cam else "",
                "location": a.location,
                "observedAt": a.observed_at.isoformat(),
                "similarityScore": a.similarity_score,
                "priority": a.priority,
                "status": a.status,
                "reviewerNotes": a.reviewer_notes,
            }
        )
    return {"items": out}


@router.patch("/api/alerts/{alert_id}/review")
async def review_alert(
    alert_id: str,
    payload: AlertReviewRequest,
    auth: tuple[User, str] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user, _ = auth
    row = db.query(Alert).filter(Alert.id == alert_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Alert not found.")
    row.status = payload.status
    row.reviewer_notes = payload.notes
    row.reviewed_by_id = user.id
    row.reviewed_at = datetime.now(timezone.utc)
    write_log(db, user, "ALERT_REVIEWED", "alert", row.alert_code, f"Marked {payload.status}. {payload.notes}".strip())
    db.commit()
    await ws_manager.broadcast("alert.updated", {"alertId": row.id, "status": row.status})
    return {"id": row.id, "status": row.status}


@router.get("/api/evidence")
def list_evidence(auth: tuple[User, str] = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(Evidence).order_by(Evidence.uploaded_at.desc()).all()
    out = []
    for e in rows:
        case = db.query(Case).filter(Case.id == e.case_id).first() if e.case_id else None
        out.append(
            {
                "id": e.id,
                "evidenceCode": e.evidence_code,
                "environmentMode": e.environment_mode,
                "caseCode": case.case_code if case else "",
                "title": e.title,
                "type": e.evidence_type,
                "isOriginal": e.is_original,
                "capturedAt": e.captured_at.isoformat(),
                "uploadedAt": e.uploaded_at.isoformat(),
                "fileSize": f"{e.file_size_bytes / 1024:.1f} KB" if e.file_size_bytes < 1024 * 1024 else f"{e.file_size_bytes / (1024 * 1024):.2f} MB",
                "mimeType": e.mime_type,
                "sha256": e.sha256_hash,
                "integrityStatus": e.integrity_status,
                "accessCount": e.access_count,
            }
        )
    return {"items": out}


@router.get("/api/sightings")
def list_sightings(auth: tuple[User, str] = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(Sighting).order_by(Sighting.observed_at.asc()).all()
    out = []
    for s in rows:
        case = db.query(Case).filter(Case.id == s.case_id).first()
        cam = db.query(CctvCamera).filter(CctvCamera.id == s.camera_id).first() if s.camera_id else None
        match = db.query(PotentialMatch).filter(PotentialMatch.id == s.match_id).first() if s.match_id else None
        evd = db.query(Evidence).filter(Evidence.id == s.evidence_id).first() if s.evidence_id else None
        out.append(
            {
                "id": s.id,
                "sightingCode": s.sighting_code,
                "environmentMode": s.environment_mode,
                "caseCode": case.case_code if case else "",
                "cameraCode": cam.camera_code if cam else "",
                "location": s.location,
                "lat": s.lat,
                "lng": s.lng,
                "observedAt": s.observed_at.isoformat(),
                "matchCode": match.candidate_code if match else "",
                "evidenceCode": evd.evidence_code if evd else "",
                "verificationStatus": s.verification_status,
                "similarityScore": s.similarity_score,
            }
        )
    return {"items": out}


@router.get("/api/matching")
def list_matches(auth: tuple[User, str] = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(PotentialMatch).order_by(PotentialMatch.rank_score.desc()).all()
    out = []
    for m in rows:
        case = db.query(Case).filter(Case.id == m.case_id).first()
        mp = case.missing_person if case else None
        expl = m.explanation_json or {}
        out.append(
            {
                "id": m.id,
                "candidateCode": m.candidate_code,
                "environmentMode": m.environment_mode,
                "caseCode": case.case_code if case else "",
                "missingPersonName": mp.full_name if mp else "",
                "cameraCode": expl.get("cameraCode", ""),
                "cameraLocation": expl.get("cameraLocation", ""),
                "observedAt": m.created_at.isoformat(),
                "videoId": expl.get("videoId"),
                "timestampSec": expl.get("timestampSec"),
                "rankScore": m.rank_score,
                "imageQuality": "medium",
                "blurScore": 0.0,
                "poseAngle": "YuNet aligned",
                "assessmentLabel": "Potential match lead — officer review required",
                "factors": {
                    "facialSimilarityPercent": m.facial_similarity,
                    "ageCompatibility": m.age_compatibility,
                    "clothingMatch": m.clothing_match,
                    "locationRelevance": m.location_relevance,
                    "timeCompatibility": m.time_compatibility,
                    "summaryExplanation": expl.get("summary", ""),
                },
                "reviewStatus": m.review_status,
                "referencePhotoPath": expl.get("referencePhotoPath", ""),
                "candidateCropPath": expl.get("candidateCropPath", ""),
            }
        )
    return {"items": out}


@router.get("/api/matching/{match_id}/image/{kind}")
def get_match_image(
    match_id: str,
    kind: str,
    token: str = Query(...),
    db: Session = Depends(get_db),
):
    _verify_query_token(token, db)
    m = db.query(PotentialMatch).filter(PotentialMatch.id == match_id).first()
    if not m:
        raise HTTPException(status_code=404, detail="Match not found.")
    expl = m.explanation_json or {}
    path_str = expl.get("referencePhotoPath") if kind == "reference" else expl.get("candidateCropPath")
    if not path_str or not Path(path_str).exists():
        raise HTTPException(status_code=404, detail="Image not found.")
    return FileResponse(path_str, media_type="image/jpeg")


@router.get("/api/logs")
def list_logs(auth: tuple[User, str] = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(InvestigationLog).order_by(InvestigationLog.created_at.desc()).limit(100).all()
    return {
        "items": [
            {
                "id": l.id,
                "timestamp": l.created_at.isoformat(),
                "actor": l.actor_label,
                "action": l.action,
                "entityType": l.entity_type,
                "entityCode": l.entity_code,
                "details": l.details,
            }
            for l in rows
        ]
    }