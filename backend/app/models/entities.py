import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_id() -> str:
    return str(uuid.uuid4())


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    badge_number: Mapped[str] = mapped_column(String(40), unique=True, index=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(180), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    designation: Mapped[str] = mapped_column(String(60), default="Investigation Officer")
    unit: Mapped[str] = mapped_column(String(120), default="")
    phone: Mapped[str] = mapped_column(String(40), default="")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    sessions: Mapped[list["UserSession"]] = relationship(back_populates="user", cascade="all, delete-orphan")


class UserSession(Base):
    __tablename__ = "user_sessions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    jti: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    is_revoked: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    user: Mapped["User"] = relationship(back_populates="sessions")


class MissingPerson(Base):
    __tablename__ = "missing_persons"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    environment_mode: Mapped[str] = mapped_column(String(20), default="operational", index=True)
    registration_source: Mapped[str] = mapped_column(String(20), default="manual")  # pdf | manual
    verification_status: Mapped[str] = mapped_column(String(30), default="pending_review")  # pending_review | verified

    # Section A: Personal Details
    full_name: Mapped[str] = mapped_column(String(160), index=True, nullable=False)
    age: Mapped[int] = mapped_column(Integer, default=0)
    gender: Mapped[str] = mapped_column(String(20), default="Unknown")
    date_of_birth: Mapped[str] = mapped_column(String(20), default="")
    height_cm: Mapped[int] = mapped_column(Integer, default=0)
    weight_kg: Mapped[int] = mapped_column(Integer, default=0)
    blood_group: Mapped[str] = mapped_column(String(12), default="")
    languages: Mapped[list] = mapped_column(JSON, default=list)

    # Section B: Physical Identification
    complexion: Mapped[str] = mapped_column(String(60), default="")
    hair_color: Mapped[str] = mapped_column(String(60), default="")
    hair_style: Mapped[str] = mapped_column(String(80), default="")
    eye_color: Mapped[str] = mapped_column(String(60), default="")
    identifying_marks: Mapped[str] = mapped_column(Text, default="")
    scars: Mapped[str] = mapped_column(Text, default="")
    tattoos: Mapped[str] = mapped_column(Text, default="")
    additional_characteristics: Mapped[str] = mapped_column(Text, default="")

    # Section C: Last-Seen Information
    last_seen_date: Mapped[str] = mapped_column(String(20), default="")
    last_seen_time: Mapped[str] = mapped_column(String(20), default="")
    last_seen_location: Mapped[str] = mapped_column(String(255), default="")
    district: Mapped[str] = mapped_column(String(120), default="", index=True)
    state: Mapped[str] = mapped_column(String(120), default="")
    clothing: Mapped[str] = mapped_column(Text, default="")
    accompanied_by: Mapped[str] = mapped_column(String(160), default="")

    # Section E: Reporting Person
    reporting_name: Mapped[str] = mapped_column(String(160), default="")
    reporting_relationship: Mapped[str] = mapped_column(String(80), default="")
    reporting_phone: Mapped[str] = mapped_column(String(40), default="")
    reporting_alt_phone: Mapped[str] = mapped_column(String(40), default="")
    reporting_email: Mapped[str] = mapped_column(String(180), default="")
    reporting_address: Mapped[str] = mapped_column(Text, default="")

    # Section F: Additional Information
    circumstances: Mapped[str] = mapped_column(Text, default="")
    possible_locations: Mapped[list] = mapped_column(JSON, default=list)
    police_complaint_status: Mapped[str] = mapped_column(String(20), default="pending")
    police_station: Mapped[str] = mapped_column(String(160), default="")
    fir_number: Mapped[str] = mapped_column(String(80), default="PENDING", index=True)

    created_by: Mapped[str | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    photos: Mapped[list["MissingPersonPhoto"]] = relationship(back_populates="missing_person", cascade="all, delete-orphan")
    case: Mapped["Case | None"] = relationship(back_populates="missing_person", uselist=False)


class MissingPersonPhoto(Base):
    __tablename__ = "missing_person_photos"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    missing_person_id: Mapped[str] = mapped_column(ForeignKey("missing_persons.id", ondelete="CASCADE"), index=True)
    evidence_id: Mapped[str | None] = mapped_column(ForeignKey("evidence.id"), nullable=True)
    category: Mapped[str] = mapped_column(String(30), default="recent")  # recent | older | full_body | identification
    storage_path: Mapped[str] = mapped_column(String(500), nullable=False)
    captured_date: Mapped[str] = mapped_column(String(20), default="")
    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    missing_person: Mapped["MissingPerson"] = relationship(back_populates="photos")


class Case(Base):
    __tablename__ = "cases"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    case_code: Mapped[str] = mapped_column(String(40), unique=True, index=True, nullable=False)
    environment_mode: Mapped[str] = mapped_column(String(20), default="operational", index=True)
    missing_person_id: Mapped[str] = mapped_column(ForeignKey("missing_persons.id", ondelete="CASCADE"), unique=True)
    status: Mapped[str] = mapped_column(String(30), default="open", index=True)
    priority: Mapped[str] = mapped_column(String(20), default="medium", index=True)
    assigned_officer_id: Mapped[str | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    missing_person: Mapped["MissingPerson"] = relationship(back_populates="case")


class CctvCamera(Base):
    __tablename__ = "cctv_cameras"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    camera_code: Mapped[str] = mapped_column(String(40), unique=True, index=True, nullable=False)
    environment_mode: Mapped[str] = mapped_column(String(20), default="operational", index=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    location: Mapped[str] = mapped_column(String(255), nullable=False)
    zone: Mapped[str] = mapped_column(String(120), default="")
    lat: Mapped[float] = mapped_column(Float, default=0.0)
    lng: Mapped[float] = mapped_column(Float, default=0.0)
    stream_type: Mapped[str] = mapped_column(String(20), default="rtsp")  # rtsp | webcam | simulated_dev
    rtsp_url: Mapped[str] = mapped_column(String(500), default="")
    status: Mapped[str] = mapped_column(String(20), default="offline")
    resolution: Mapped[str] = mapped_column(String(40), default="1920x1080")
    fps: Mapped[int] = mapped_column(Integer, default=0)
    detection_status: Mapped[str] = mapped_column(String(20), default="idle")
    last_processed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class VideoRecord(Base):
    __tablename__ = "video_records"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    environment_mode: Mapped[str] = mapped_column(String(20), default="operational", index=True)
    case_id: Mapped[str | None] = mapped_column(ForeignKey("cases.id"), nullable=True, index=True)
    camera_id: Mapped[str | None] = mapped_column(ForeignKey("cctv_cameras.id"), nullable=True, index=True)
    evidence_id: Mapped[str | None] = mapped_column(ForeignKey("evidence.id"), nullable=True)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    storage_path: Mapped[str] = mapped_column(String(500), nullable=False)
    duration_sec: Mapped[float] = mapped_column(Float, default=0.0)
    resolution: Mapped[str] = mapped_column(String(40), default="Pending")
    fps: Mapped[float] = mapped_column(Float, default=0.0)
    file_size_mb: Mapped[float] = mapped_column(Float, default=0.0)
    stage: Mapped[str] = mapped_column(String(30), default="queued", index=True)
    progress_percent: Mapped[int] = mapped_column(Integer, default=0)
    frames_extracted: Mapped[int] = mapped_column(Integer, default=0)
    persons_detected: Mapped[int] = mapped_column(Integer, default=0)
    faces_detected: Mapped[int] = mapped_column(Integer, default=0)
    candidate_count: Mapped[int] = mapped_column(Integer, default=0)
    error_message: Mapped[str] = mapped_column(Text, default="")
    recorded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    uploaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class DetectedPerson(Base):
    __tablename__ = "detected_persons"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    video_record_id: Mapped[str | None] = mapped_column(ForeignKey("video_records.id", ondelete="CASCADE"), nullable=True, index=True)
    camera_id: Mapped[str | None] = mapped_column(ForeignKey("cctv_cameras.id"), nullable=True)
    frame_number: Mapped[int] = mapped_column(Integer, default=0)
    timestamp_sec: Mapped[float] = mapped_column(Float, default=0.0)
    bbox_json: Mapped[dict] = mapped_column(JSON, default=dict)
    crop_evidence_id: Mapped[str | None] = mapped_column(ForeignKey("evidence.id"), nullable=True)
    attributes_json: Mapped[dict] = mapped_column(JSON, default=dict)
    detected_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class FaceEmbedding(Base):
    __tablename__ = "face_embeddings"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    source_type: Mapped[str] = mapped_column(String(30), nullable=False)  # reference_photo | detected_person
    source_id: Mapped[str] = mapped_column(String(36), index=True, nullable=False)
    model_version: Mapped[str] = mapped_column(String(60), default="arcface")
    embedding_json: Mapped[list] = mapped_column(JSON, default=list)
    quality_score: Mapped[float] = mapped_column(Float, default=0.0)
    blur_score: Mapped[float] = mapped_column(Float, default=0.0)
    pose_angle: Mapped[str] = mapped_column(String(80), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class PotentialMatch(Base):
    __tablename__ = "potential_matches"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    candidate_code: Mapped[str] = mapped_column(String(40), unique=True, index=True, nullable=False)
    environment_mode: Mapped[str] = mapped_column(String(20), default="operational", index=True)
    case_id: Mapped[str] = mapped_column(ForeignKey("cases.id", ondelete="CASCADE"), index=True)
    detected_person_id: Mapped[str | None] = mapped_column(ForeignKey("detected_persons.id"), nullable=True)
    facial_similarity: Mapped[float | None] = mapped_column(Float, nullable=True)
    age_compatibility: Mapped[str] = mapped_column(String(30), default="insufficient_data")
    clothing_match: Mapped[str] = mapped_column(String(30), default="unknown")
    location_relevance: Mapped[str] = mapped_column(String(30), default="low")
    time_compatibility: Mapped[str] = mapped_column(String(30), default="compatible")
    rank_score: Mapped[float] = mapped_column(Float, default=0.0)
    explanation_json: Mapped[dict] = mapped_column(JSON, default=dict)
    review_status: Mapped[str] = mapped_column(String(30), default="unreviewed")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Sighting(Base):
    __tablename__ = "sightings"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    sighting_code: Mapped[str] = mapped_column(String(40), unique=True, index=True, nullable=False)
    environment_mode: Mapped[str] = mapped_column(String(20), default="operational", index=True)
    case_id: Mapped[str] = mapped_column(ForeignKey("cases.id", ondelete="CASCADE"), index=True)
    camera_id: Mapped[str | None] = mapped_column(ForeignKey("cctv_cameras.id"), nullable=True)
    match_id: Mapped[str | None] = mapped_column(ForeignKey("potential_matches.id"), nullable=True)
    evidence_id: Mapped[str | None] = mapped_column(ForeignKey("evidence.id"), nullable=True)
    location: Mapped[str] = mapped_column(String(255), default="")
    lat: Mapped[float] = mapped_column(Float, default=0.0)
    lng: Mapped[float] = mapped_column(Float, default=0.0)
    observed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    verification_status: Mapped[str] = mapped_column(String(30), default="unreviewed")
    similarity_score: Mapped[float] = mapped_column(Float, default=0.0)


class Alert(Base):
    __tablename__ = "alerts"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    alert_code: Mapped[str] = mapped_column(String(40), unique=True, index=True, nullable=False)
    environment_mode: Mapped[str] = mapped_column(String(20), default="operational", index=True)
    case_id: Mapped[str] = mapped_column(ForeignKey("cases.id", ondelete="CASCADE"), index=True)
    match_id: Mapped[str | None] = mapped_column(ForeignKey("potential_matches.id"), nullable=True)
    camera_id: Mapped[str | None] = mapped_column(ForeignKey("cctv_cameras.id"), nullable=True)
    location: Mapped[str] = mapped_column(String(255), default="")
    similarity_score: Mapped[float] = mapped_column(Float, default=0.0)
    priority: Mapped[str] = mapped_column(String(20), default="medium", index=True)
    status: Mapped[str] = mapped_column(String(30), default="unreviewed", index=True)
    reviewed_by_id: Mapped[str | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    reviewer_notes: Mapped[str] = mapped_column(Text, default="")
    observed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Evidence(Base):
    __tablename__ = "evidence"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    evidence_code: Mapped[str] = mapped_column(String(40), unique=True, index=True, nullable=False)
    environment_mode: Mapped[str] = mapped_column(String(20), default="operational", index=True)
    case_id: Mapped[str | None] = mapped_column(ForeignKey("cases.id"), nullable=True, index=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    evidence_type: Mapped[str] = mapped_column(String(40), default="document")
    is_original: Mapped[bool] = mapped_column(Boolean, default=True)
    parent_evidence_id: Mapped[str | None] = mapped_column(ForeignKey("evidence.id"), nullable=True)
    storage_path: Mapped[str] = mapped_column(String(500), nullable=False)
    mime_type: Mapped[str] = mapped_column(String(120), default="application/octet-stream")
    file_size_bytes: Mapped[int] = mapped_column(Integer, default=0)
    sha256_hash: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    integrity_status: Mapped[str] = mapped_column(String(20), default="verified")
    uploaded_by_id: Mapped[str | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    access_count: Mapped[int] = mapped_column(Integer, default=0)
    captured_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    uploaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class InvestigationLog(Base):
    __tablename__ = "investigation_logs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    actor_id: Mapped[str | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    actor_label: Mapped[str] = mapped_column(String(160), nullable=False)
    action: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    entity_type: Mapped[str] = mapped_column(String(60), nullable=False)
    entity_code: Mapped[str] = mapped_column(String(80), default="")
    details: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    user_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    severity: Mapped[str] = mapped_column(String(20), default="info")
    is_read: Mapped[bool] = mapped_column(Boolean, default=False)
    link_to: Mapped[str] = mapped_column(String(120), default="/")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)