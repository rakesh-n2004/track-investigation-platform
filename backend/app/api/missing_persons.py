import io
import re
from datetime import datetime, timezone
from pathlib import Path
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from sqlalchemy.orm import Session
import pymupdf

from app.core.config import settings
from app.core.deps import get_current_user, write_log
from app.core.security import sha256_bytes
from app.db.database import get_db
from app.models import (
    Alert,
    Case,
    DetectedPerson,
    Evidence,
    FaceEmbedding,
    MissingPerson,
    MissingPersonPhoto,
    PotentialMatch,
    Sighting,
    User,
    VideoRecord,
)
from app.ws.manager import ws_manager

router = APIRouter(tags=["Missing Persons & Registration PDF"])


def _safe_unlink(path_str: str | None) -> None:
    if not path_str or path_str.startswith("db://"):
        return
    try:
        p = Path(path_str)
        if p.exists() and p.is_file():
            p.unlink()
    except Exception:
        pass


class MissingPersonCreate(BaseModel):
    registration_source: str = "manual"
    verification_status: str = "verified"
    human_verified: bool = True

    full_name: str = Field(min_length=1, max_length=160)
    age: int = 0
    gender: str = "Unknown"
    date_of_birth: str = ""
    height_cm: int = 0
    weight_kg: int = 0
    blood_group: str = ""
    languages: list[str] = Field(default_factory=list)

    complexion: str = ""
    hair_color: str = ""
    hair_style: str = ""
    eye_color: str = ""
    identifying_marks: str = ""
    scars: str = ""
    tattoos: str = ""
    additional_characteristics: str = ""

    last_seen_date: str = ""
    last_seen_time: str = ""
    last_seen_location: str = Field(min_length=1, max_length=255)
    district: str = ""
    state: str = ""
    clothing: str = ""
    accompanied_by: str = ""

    reporting_name: str = ""
    reporting_relationship: str = ""
    reporting_phone: str = ""
    reporting_alt_phone: str = ""
    reporting_email: str = ""
    reporting_address: str = ""

    circumstances: str = ""
    possible_locations: list[str] = Field(default_factory=list)
    police_complaint_status: str = "pending"
    police_station: str = ""
    fir_number: str = "PENDING"


def _draw_section_pdf(c: canvas.Canvas, title: str, sections: list[tuple[str, list[str]]]):
    w, h = A4
    c.setFont("Helvetica-Bold", 13)
    c.drawString(40, h - 46, title)
    c.setFont("Helvetica", 8.5)
    c.drawString(40, h - 62, "TRACK Missing Person Investigation Platform  |  Fill clearly and upload for officer review.")
    c.line(40, h - 70, w - 40, h - 70)
    y = h - 94
    for heading, lines in sections:
        c.setFont("Helvetica-Bold", 10)
        c.drawString(40, y, heading)
        y -= 6
        c.line(40, y, w - 40, y)
        y -= 16
        c.setFont("Helvetica", 9)
        for line in lines:
            c.drawString(40, y, line)
            y -= 20
        y -= 10
    c.setFont("Helvetica", 8)
    c.drawString(40, 30, "Extracted data is never accepted without manual Investigation Officer verification.")


@router.get("/api/registration-pdf/blank")
def download_blank_pdf():
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    _draw_section_pdf(
        c,
        "MISSING PERSON REGISTRATION FORM (PAGE 1 OF 2)",
        [
            (
                "SECTION A: PERSONAL DETAILS",
                [
                    "Full Name: _______________________________________________________",
                    "Age: __________   Gender: ______________   Date of Birth: _______________",
                    "Height (cm): ___________   Weight (kg): ___________   Blood Group: ________",
                    "Languages: _______________________________________________________",
                ],
            ),
            (
                "SECTION B: PHYSICAL IDENTIFICATION",
                [
                    "Complexion: ____________________   Hair Colour: _______________________",
                    "Hair Style: _____________________   Eye Colour: ________________________",
                    "Identifying Marks: _________________________________________________",
                    "Scars: ___________________________________________________________",
                    "Tattoos: _________________________________________________________",
                    "Additional Characteristics: __________________________________________",
                ],
            ),
            (
                "SECTION C: LAST-SEEN INFORMATION",
                [
                    "Last-Seen Date (YYYY-MM-DD): _________________   Time (24h): ___________",
                    "Last-Seen Location: _______________________________________________",
                    "District: _________________________   State: _________________________",
                    "Clothing: ________________________________________________________",
                    "Accompanied By: __________________________________________________",
                ],
            ),
        ],
    )
    c.showPage()
    _draw_section_pdf(
        c,
        "MISSING PERSON REGISTRATION FORM (PAGE 2 OF 2)",
        [
            (
                "SECTION D: PHOTOGRAPHS",
                [
                    "[ ] Recent Photograph       [ ] Older Photograph",
                    "[ ] Full-Body Photograph    [ ] Additional Identification Photograph",
                ],
            ),
            (
                "SECTION E: REPORTING PERSON",
                [
                    "Reporting Name: ________________________   Relationship: _______________",
                    "Contact Number: ________________________   Alternative: ________________",
                    "Email: ___________________________________________________________",
                    "Address: _________________________________________________________",
                ],
            ),
            (
                "SECTION F: ADDITIONAL INFORMATION",
                [
                    "Circumstances: ___________________________________________________",
                    "Possible Locations: ________________________________________________",
                    "Police Complaint Status:  [ ] Filed   [ ] Pending   [ ] Not Filed",
                    "Police Station: _____________________   FIR Number: __________________",
                ],
            ),
        ],
    )
    c.save()
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/pdf",
        headers={"Content-Disposition": "attachment; filename=TRACK_Missing_Person_Registration_Form.pdf"},
    )


def _extract_field(text: str, label: str) -> str:
    pattern = rf"{re.escape(label)}\s*:\s*([^\n]+)"
    m = re.search(pattern, text, flags=re.IGNORECASE)
    if not m:
        return ""
    val = m.group(1).strip()
    return re.sub(r"_+", "", val).strip()


@router.post("/api/registration-pdf/extract")
async def extract_registration_pdf(
    file: UploadFile = File(...),
    auth: tuple[User, str] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user, _ = auth
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are accepted.")

    raw = await file.read()
    digest = sha256_bytes(raw)
    storage_name = f"pdf_{digest[:16]}_{re.sub(r'[^a-zA-Z0-9._-]', '_', file.filename)}"
    target = settings.originals_dir / storage_name
    target.write_bytes(raw)

    doc = pymupdf.open(stream=raw, filetype="pdf")
    full_text = "\n".join(page.get_text("text") for page in doc)
    doc.close()

    extracted = {
        "full_name": _extract_field(full_text, "Full Name"),
        "age": _extract_field(full_text, "Age"),
        "gender": _extract_field(full_text, "Gender"),
        "date_of_birth": _extract_field(full_text, "Date of Birth"),
        "height_cm": _extract_field(full_text, "Height (cm)"),
        "weight_kg": _extract_field(full_text, "Weight (kg)"),
        "blood_group": _extract_field(full_text, "Blood Group"),
        "languages": _extract_field(full_text, "Languages"),
        "complexion": _extract_field(full_text, "Complexion"),
        "hair_color": _extract_field(full_text, "Hair Colour"),
        "hair_style": _extract_field(full_text, "Hair Style"),
        "eye_color": _extract_field(full_text, "Eye Colour"),
        "identifying_marks": _extract_field(full_text, "Identifying Marks"),
        "scars": _extract_field(full_text, "Scars"),
        "tattoos": _extract_field(full_text, "Tattoos"),
        "last_seen_date": _extract_field(full_text, "Last-Seen Date"),
        "last_seen_location": _extract_field(full_text, "Last-Seen Location"),
        "district": _extract_field(full_text, "District"),
        "state": _extract_field(full_text, "State"),
        "clothing": _extract_field(full_text, "Clothing"),
        "reporting_name": _extract_field(full_text, "Reporting Name"),
        "reporting_relationship": _extract_field(full_text, "Relationship"),
        "reporting_phone": _extract_field(full_text, "Contact Number"),
        "reporting_email": _extract_field(full_text, "Email"),
        "police_station": _extract_field(full_text, "Police Station"),
        "fir_number": _extract_field(full_text, "FIR Number"),
    }

    required_keys = ["full_name", "last_seen_date", "last_seen_location", "district", "reporting_name", "reporting_phone"]
    missing_fields = [k for k in required_keys if not extracted.get(k)]

    write_log(db, user, "PDF_EXTRACTED", "document", file.filename, f"Extracted text via PyMuPDF (SHA-256: {digest[:12]}...). Pending human review.")
    db.commit()

    return {
        "filename": file.filename,
        "sha256": digest,
        "ocrUsed": len(full_text.strip()) < 20,
        "note": "Scanned/image-only PDF detected — OCR (Tesseract) recommended." if len(full_text.strip()) < 20 else "Text extracted via PyMuPDF.",
        "verificationRequired": True,
        "missingFields": missing_fields,
        "extractedFields": extracted,
    }


@router.get("/api/missing-persons")
def list_missing_persons(
    auth: tuple[User, str] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.query(MissingPerson).order_by(MissingPerson.created_at.desc()).all()
    out = []
    for m in rows:
        latest_photo = (
            db.query(MissingPersonPhoto)
            .filter(MissingPersonPhoto.missing_person_id == m.id)
            .order_by(MissingPersonPhoto.created_at.desc())
            .first()
        )
        out.append(
            {
                "id": m.id,
                "caseCode": m.case.case_code if m.case else None,
                "primaryPhotoId": latest_photo.id if latest_photo else None,
                "environmentMode": m.environment_mode,
                "registrationSource": m.registration_source,
                "verificationStatus": m.verification_status,
                "fullName": m.full_name,
                "age": m.age,
                "gender": m.gender,
                "dateOfBirth": m.date_of_birth,
                "lastSeenDate": m.last_seen_date,
                "lastSeenTime": m.last_seen_time,
                "lastSeenLocation": m.last_seen_location,
                "district": m.district,
                "state": m.state,
                "firNumber": m.fir_number,
                "createdAt": m.created_at.isoformat(),
            }
        )
    return {"items": out}


@router.get("/api/missing-persons/{mp_id}")
def get_missing_person(
    mp_id: str,
    auth: tuple[User, str] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    m = db.query(MissingPerson).filter(MissingPerson.id == mp_id).first()
    if not m:
        raise HTTPException(status_code=404, detail="Missing person profile not found.")
    photos = (
        db.query(MissingPersonPhoto)
        .filter(MissingPersonPhoto.missing_person_id == m.id)
        .order_by(MissingPersonPhoto.created_at.desc())
        .all()
    )
    return {
        "id": m.id,
        "caseCode": m.case.case_code if m.case else None,
        "full_name": m.full_name,
        "age": m.age,
        "gender": m.gender,
        "date_of_birth": m.date_of_birth,
        "height_cm": m.height_cm,
        "weight_kg": m.weight_kg,
        "blood_group": m.blood_group,
        "languages": m.languages or [],
        "complexion": m.complexion,
        "hair_color": m.hair_color,
        "hair_style": m.hair_style,
        "eye_color": m.eye_color,
        "identifying_marks": m.identifying_marks,
        "scars": m.scars,
        "tattoos": m.tattoos,
        "additional_characteristics": m.additional_characteristics,
        "last_seen_date": m.last_seen_date,
        "last_seen_time": m.last_seen_time,
        "last_seen_location": m.last_seen_location,
        "district": m.district,
        "state": m.state,
        "clothing": m.clothing,
        "accompanied_by": m.accompanied_by,
        "reporting_name": m.reporting_name,
        "reporting_relationship": m.reporting_relationship,
        "reporting_phone": m.reporting_phone,
        "reporting_alt_phone": m.reporting_alt_phone,
        "reporting_email": m.reporting_email,
        "reporting_address": m.reporting_address,
        "circumstances": m.circumstances,
        "possible_locations": m.possible_locations or [],
        "police_complaint_status": m.police_complaint_status,
        "police_station": m.police_station,
        "fir_number": m.fir_number,
        "photos": [
            {
                "id": p.id,
                "category": p.category,
                "filename": p.notes or Path(p.storage_path).name,
                "capturedDate": p.captured_date,
            }
            for p in photos
        ],
    }


@router.put("/api/missing-persons/{mp_id}")
def update_missing_person(
    mp_id: str,
    payload: MissingPersonCreate,
    auth: tuple[User, str] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user, _ = auth
    m = db.query(MissingPerson).filter(MissingPerson.id == mp_id).first()
    if not m:
        raise HTTPException(status_code=404, detail="Missing person profile not found.")

    m.full_name = payload.full_name.strip()
    m.age = payload.age
    m.gender = payload.gender
    m.date_of_birth = payload.date_of_birth
    m.height_cm = payload.height_cm
    m.weight_kg = payload.weight_kg
    m.blood_group = payload.blood_group
    m.languages = payload.languages
    m.complexion = payload.complexion
    m.hair_color = payload.hair_color
    m.hair_style = payload.hair_style
    m.eye_color = payload.eye_color
    m.identifying_marks = payload.identifying_marks
    m.scars = payload.scars
    m.tattoos = payload.tattoos
    m.additional_characteristics = payload.additional_characteristics
    m.last_seen_date = payload.last_seen_date
    m.last_seen_time = payload.last_seen_time
    m.last_seen_location = payload.last_seen_location.strip()
    m.district = payload.district
    m.state = payload.state
    m.clothing = payload.clothing
    m.accompanied_by = payload.accompanied_by
    m.reporting_name = payload.reporting_name
    m.reporting_relationship = payload.reporting_relationship
    m.reporting_phone = payload.reporting_phone
    m.reporting_alt_phone = payload.reporting_alt_phone
    m.reporting_email = payload.reporting_email
    m.reporting_address = payload.reporting_address
    m.circumstances = payload.circumstances
    m.possible_locations = payload.possible_locations
    m.police_complaint_status = payload.police_complaint_status
    m.police_station = payload.police_station
    m.fir_number = payload.fir_number or "PENDING"

    if m.case:
        m.case.priority = "high" if (0 < payload.age < 18 or payload.age >= 65) else "medium"
        m.case.updated_at = datetime.now(timezone.utc)

    write_log(
        db,
        user,
        "MP_UPDATED",
        "case",
        m.case.case_code if m.case else m.id,
        f"Updated missing person profile for '{m.full_name}'.",
    )
    db.commit()
    return {"updated": True, "id": m.id, "caseCode": m.case.case_code if m.case else None}


@router.post("/api/missing-persons", status_code=201)
def create_missing_person(
    payload: MissingPersonCreate,
    auth: tuple[User, str] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user, _ = auth
    if payload.registration_source == "pdf" and not payload.human_verified:
        raise HTTPException(status_code=400, detail="PDF-extracted records require explicit officer verification.")

    mp = MissingPerson(
        environment_mode=settings.ENVIRONMENT_MODE,
        registration_source=payload.registration_source,
        verification_status="verified" if payload.human_verified else "pending_review",
        full_name=payload.full_name.strip(),
        age=payload.age,
        gender=payload.gender,
        date_of_birth=payload.date_of_birth,
        height_cm=payload.height_cm,
        weight_kg=payload.weight_kg,
        blood_group=payload.blood_group,
        languages=payload.languages,
        complexion=payload.complexion,
        hair_color=payload.hair_color,
        hair_style=payload.hair_style,
        eye_color=payload.eye_color,
        identifying_marks=payload.identifying_marks,
        scars=payload.scars,
        tattoos=payload.tattoos,
        additional_characteristics=payload.additional_characteristics,
        last_seen_date=payload.last_seen_date,
        last_seen_time=payload.last_seen_time,
        last_seen_location=payload.last_seen_location,
        district=payload.district,
        state=payload.state,
        clothing=payload.clothing,
        accompanied_by=payload.accompanied_by,
        reporting_name=payload.reporting_name,
        reporting_relationship=payload.reporting_relationship,
        reporting_phone=payload.reporting_phone,
        reporting_alt_phone=payload.reporting_alt_phone,
        reporting_email=payload.reporting_email,
        reporting_address=payload.reporting_address,
        circumstances=payload.circumstances,
        possible_locations=payload.possible_locations,
        police_complaint_status=payload.police_complaint_status,
        police_station=payload.police_station,
        fir_number=payload.fir_number or "PENDING",
        created_by=user.id,
    )
    db.add(mp)
    db.flush()

    year = datetime.now(timezone.utc).year
    count = db.query(Case).count() + 1
    case_code = f"MP-{year}-{count:04d}"
    while db.query(Case).filter(Case.case_code == case_code).first():
        count += 1
        case_code = f"MP-{year}-{count:04d}"

    priority = "high" if (0 < payload.age < 18 or payload.age >= 65) else "medium"
    case = Case(
        case_code=case_code,
        environment_mode=settings.ENVIRONMENT_MODE,
        missing_person_id=mp.id,
        status="open" if payload.human_verified else "pending_review",
        priority=priority,
        assigned_officer_id=user.id,
    )
    db.add(case)
    db.flush()

    raw_meta = f"{case_code}|{mp.full_name}|{mp.last_seen_location}".encode("utf-8")
    evd_count = db.query(Evidence).count() + 1
    evd_code = f"EVD-{evd_count:04d}"
    while db.query(Evidence).filter(Evidence.evidence_code == evd_code).first():
        evd_count += 1
        evd_code = f"EVD-{evd_count:04d}"

    db.add(
        Evidence(
            evidence_code=evd_code,
            environment_mode=settings.ENVIRONMENT_MODE,
            case_id=case.id,
            title=f"Registration Record ({mp.registration_source.upper()}) — {mp.full_name}",
            evidence_type="document",
            is_original=True,
            storage_path="db://missing_persons/" + mp.id,
            mime_type="application/json",
            file_size_bytes=len(raw_meta),
            sha256_hash=sha256_bytes(raw_meta),
            integrity_status="verified",
            uploaded_by_id=user.id,
        )
    )

    write_log(db, user, "MP_REGISTERED", "case", case_code, f"Registered {mp.full_name} via {mp.registration_source}.")
    db.commit()
    return {"caseCode": case_code, "missingPersonId": mp.id}


@router.delete("/api/missing-persons/{mp_id}")
async def delete_missing_person(
    mp_id: str,
    auth: tuple[User, str] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user, _ = auth
    mp = db.query(MissingPerson).filter(MissingPerson.id == mp_id).first()
    if not mp:
        raise HTTPException(status_code=404, detail="Missing person profile not found.")

    mp_name = mp.full_name
    case = mp.case
    case_code = case.case_code if case else ""
    paths_to_remove: list[str] = []

    photos = db.query(MissingPersonPhoto).filter(MissingPersonPhoto.missing_person_id == mp.id).all()
    for ph in photos:
        paths_to_remove.append(ph.storage_path)
        db.delete(ph)
    db.flush()

    if case:
        match_ids = [m.id for m in db.query(PotentialMatch).filter(PotentialMatch.case_id == case.id).all()]
        if match_ids:
            db.query(FaceEmbedding).filter(FaceEmbedding.source_id.in_(match_ids)).delete(synchronize_session=False)
        db.query(Alert).filter(Alert.case_id == case.id).delete(synchronize_session=False)
        db.query(Sighting).filter(Sighting.case_id == case.id).delete(synchronize_session=False)
        db.query(PotentialMatch).filter(PotentialMatch.case_id == case.id).delete(synchronize_session=False)

        videos = db.query(VideoRecord).filter(VideoRecord.case_id == case.id).all()
        vid_ids = [v.id for v in videos]
        if vid_ids:
            db.query(DetectedPerson).filter(DetectedPerson.video_record_id.in_(vid_ids)).delete(synchronize_session=False)
        for v in videos:
            paths_to_remove.append(v.storage_path)
            db.delete(v)
        db.flush()

        evds = db.query(Evidence).filter(Evidence.case_id == case.id).all()
        for e in evds:
            paths_to_remove.append(e.storage_path)
        db.query(Evidence).filter(Evidence.case_id == case.id, Evidence.is_original.is_(False)).delete(synchronize_session=False)
        db.query(Evidence).filter(Evidence.case_id == case.id).delete(synchronize_session=False)

        db.delete(case)
        db.flush()

    db.delete(mp)
    write_log(
        db,
        user,
        "MP_DELETED",
        "missing_person",
        case_code or mp_id,
        f"Deleted missing person profile '{mp_name}' and all linked case records/evidence.",
    )
    db.commit()

    for p in set(paths_to_remove):
        _safe_unlink(p)

    await ws_manager.broadcast("missing_person.deleted", {"id": mp_id, "caseCode": case_code})
    return {"deleted": True, "fullName": mp_name, "caseCode": case_code}