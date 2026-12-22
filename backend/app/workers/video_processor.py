import asyncio
import uuid
from datetime import datetime, timezone
from pathlib import Path
import cv2
import numpy as np

from app.core.config import settings
from app.core.security import sha256_bytes
from app.db.database import SessionLocal
from app.models import DetectedPerson, Evidence, InvestigationLog, VideoRecord
from app.ws.manager import ws_manager


def _next_evidence_code(db) -> str:
    return f"EVD-{uuid.uuid4().hex[:6].upper()}"


def _save_derived_crop(
    db,
    video: VideoRecord,
    frame: np.ndarray,
    bbox: tuple[int, int, int, int],
    label: str,
    timestamp_sec: float,
) -> Evidence | None:
    x, y, w, h = bbox
    fh, fw = frame.shape[:2]
    x1, y1 = max(0, x), max(0, y)
    x2, y2 = min(fw, x + w), min(fh, y + h)
    if x2 <= x1 or y2 <= y1:
        return None
    crop = frame[y1:y2, x1:x2]
    ok, buf = cv2.imencode(".jpg", crop)
    if not ok:
        return None
    raw = buf.tobytes()
    digest = sha256_bytes(raw)
    fname = f"derived_{label}_{video.id[:8]}_{int(timestamp_sec * 1000)}_{digest[:8]}.jpg"
    out_path = settings.derived_dir / fname
    out_path.write_bytes(raw)

    evd = Evidence(
        evidence_code=_next_evidence_code(db),
        environment_mode=video.environment_mode,
        case_id=video.case_id,
        title=f"Detected {label.title()} Frame — {video.filename} @ {timestamp_sec:.1f}s (Processed Copy)",
        evidence_type="detection_frame",
        is_original=False,
        parent_evidence_id=video.evidence_id,
        storage_path=str(out_path),
        mime_type="image/jpeg",
        file_size_bytes=len(raw),
        sha256_hash=digest,
        integrity_status="verified",
        captured_at=datetime.now(timezone.utc),
    )
    db.add(evd)
    db.flush()
    return evd


def _detect_people_in_frame(frame: np.ndarray, detector_mode: str, detector_obj) -> list[tuple[int, int, int, int]]:
    if detector_mode == "yolo":
        results = detector_obj(frame, classes=[0], verbose=False)
        boxes: list[tuple[int, int, int, int]] = []
        for r in results:
            for b in r.boxes.xyxy.cpu().numpy():
                x1, y1, x2, y2 = map(int, b[:4])
                boxes.append((x1, y1, max(1, x2 - x1), max(1, y2 - y1)))
        return boxes

    if detector_mode == "hog":
        rects, _ = detector_obj.detectMultiScale(frame, winStride=(8, 8), padding=(8, 8), scale=1.05)
        return [(int(x), int(y), int(w), int(h)) for (x, y, w, h) in rects]

    # OpenCV Haar cascade fallback (fullbody + upperbody)
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    hits: list[tuple[int, int, int, int]] = []
    for cascade in detector_obj:
        if cascade is None or cascade.empty():
            continue
        rects = cascade.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=3, minSize=(36, 36))
        for (x, y, w, h) in rects:
            hits.append((int(x), int(y), int(w), int(h)))
    return hits


def _load_person_detector():
    # 1. Try YOLOv8 if installed
    try:
        from ultralytics import YOLO  # type: ignore

        return "yolo", YOLO("yolov8n.pt")
    except Exception:
        pass

    # 2. Try OpenCV HOG if available in this cv2 build
    if hasattr(cv2, "HOGDescriptor") and hasattr(cv2, "HOGDescriptor_getDefaultPeopleDetector"):
        hog = cv2.HOGDescriptor()
        hog.setSVMDetector(cv2.HOGDescriptor_getDefaultPeopleDetector())
        return "hog", hog

    # 3. Built-in OpenCV Haar cascades (fullbody + upperbody)
    cascades = []
    if hasattr(cv2, "CascadeClassifier") and hasattr(cv2, "data"):
        for xml in ("haarcascade_fullbody.xml", "haarcascade_upperbody.xml"):
            p = Path(cv2.data.haarcascades) / xml
            if p.exists():
                cascades.append(cv2.CascadeClassifier(str(p)))
    return "haar", cascades


def _load_face_cascades():
    cascades = []
    if hasattr(cv2, "CascadeClassifier") and hasattr(cv2, "data"):
        for xml in ("haarcascade_frontalface_default.xml", "haarcascade_profileface.xml"):
            p = Path(cv2.data.haarcascades) / xml
            if p.exists():
                c = cv2.CascadeClassifier(str(p))
                if not c.empty():
                    cascades.append(c)
    return cascades


def _run_cv_sync(video_id: str, progress_cb) -> None:
    db = SessionLocal()
    try:
        video = db.query(VideoRecord).filter(VideoRecord.id == video_id).first()
        if not video:
            return

        def set_stage(stage: str, pct: int):
            video.stage = stage
            video.progress_percent = pct
            db.commit()
            progress_cb(video.id, stage, pct)

        # Stage 1: Validate video
        set_stage("validating", 10)
        path = Path(video.storage_path)
        if not path.exists():
            raise RuntimeError("Video file not found in storage.")

        cap = cv2.VideoCapture(str(path))
        if not cap.isOpened():
            raise RuntimeError("OpenCV could not open this video file. Ensure it is a valid MP4/AVI/MKV.")

        fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
        height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
        duration_sec = (total_frames / fps) if fps > 0 else 0.0

        video.fps = round(fps, 2)
        video.resolution = f"{width}x{height}"
        video.duration_sec = round(duration_sec, 2)
        video.error_message = ""
        db.commit()

        # Sample ~1 frame per second (cap at 60 frames)
        step = max(1, int(round(fps)))
        if total_frames > 0 and (total_frames // step) > 60:
            step = max(step, total_frames // 60)

        # Stage 2: Extract frames
        set_stage("extracting_frames", 25)
        sampled: list[tuple[int, float, np.ndarray]] = []
        idx = 0
        while True:
            ret, frame = cap.read()
            if not ret:
                break
            if idx % step == 0:
                if frame.shape[1] > 960:
                    scale = 960.0 / frame.shape[1]
                    frame = cv2.resize(frame, (960, int(frame.shape[0] * scale)))
                sampled.append((idx, idx / fps, frame))
                if len(sampled) >= 60:
                    break
            idx += 1
        cap.release()

        video.frames_extracted = len(sampled)
        db.commit()

        # Stage 3: Person detection
        set_stage("detecting_persons", 50)
        detector_mode, detector_obj = _load_person_detector()
        person_hits = 0
        saved_crops = 0

        for f_num, ts, frame in sampled:
            boxes = _detect_people_in_frame(frame, detector_mode, detector_obj)
            for bbox in boxes:
                person_hits += 1
                crop_evd_id = None
                if saved_crops < 12:
                    evd = _save_derived_crop(db, video, frame, bbox, "person", ts)
                    if evd:
                        crop_evd_id = evd.id
                        saved_crops += 1
                x, y, w, h = bbox
                db.add(
                    DetectedPerson(
                        video_record_id=video.id,
                        camera_id=video.camera_id,
                        frame_number=f_num,
                        timestamp_sec=round(ts, 2),
                        bbox_json={"x": x, "y": y, "w": w, "h": h, "detector": detector_mode},
                        crop_evidence_id=crop_evd_id,
                        attributes_json={"kind": "person"},
                    )
                )
        video.persons_detected = person_hits
        db.commit()

        # Stage 4: Face detection
        set_stage("detecting_faces", 75)
        face_cascades = _load_face_cascades()
        face_hits = 0
        saved_face_crops = 0
        for f_num, ts, frame in sampled:
            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            for cascade in face_cascades:
                faces = cascade.detectMultiScale(gray, scaleFactor=1.12, minNeighbors=4, minSize=(30, 30))
                for (x, y, w, h) in faces:
                    face_hits += 1
                    if saved_face_crops < 12:
                        _save_derived_crop(db, video, frame, (int(x), int(y), int(w), int(h)), "face", ts)
                        saved_face_crops += 1
        video.faces_detected = face_hits
        db.commit()

        # Stage 5: Ready (Phase 3 will add ArcFace embeddings & matching)
        set_stage("extracting_features", 90)
        video.candidate_count = 0
        video.error_message = ""
        db.add(
            InvestigationLog(
                actor_label=f"AI Video Pipeline ({detector_mode.upper()})",
                action="VIDEO_ANALYSED",
                entity_type="video",
                entity_code=video.filename,
                details=(
                    f"Extracted {video.frames_extracted} frames, detected {video.persons_detected} person "
                    f"regions and {video.faces_detected} face regions (detector: {detector_mode})."
                ),
            )
        )
        set_stage("completed", 100)
    except Exception as exc:
        db.rollback()
        video = db.query(VideoRecord).filter(VideoRecord.id == video_id).first()
        if video:
            video.stage = "failed"
            video.error_message = str(exc)
            db.add(
                InvestigationLog(
                    actor_label="AI Video Pipeline",
                    action="VIDEO_FAILED",
                    entity_type="video",
                    entity_code=video.filename,
                    details=f"Processing failed: {exc}",
                )
            )
            db.commit()
            progress_cb(video.id, "failed", 0)
    finally:
        db.close()


async def process_video_async(video_id: str) -> None:
    loop = asyncio.get_running_loop()

    def emit(vid: str, stage: str, pct: int):
        asyncio.run_coroutine_threadsafe(
            ws_manager.broadcast("job.progress", {"videoId": vid, "stage": stage, "progressPercent": pct}),
            loop,
        )

    await asyncio.to_thread(_run_cv_sync, video_id, emit)