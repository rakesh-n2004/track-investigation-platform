import io
from datetime import datetime, timezone
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas
from sqlalchemy.orm import Session

from app.core.deps import write_log
from app.core.security import decode_access_token
from app.db.database import get_db
from app.models import (
    Alert,
    Case,
    MissingPersonPhoto,
    PotentialMatch,
    Sighting,
    User,
    UserSession,
    VideoRecord,
)

router = APIRouter(prefix="/api/reports", tags=["Reports"])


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


def _safe_draw_image(c: canvas.Canvas, path_str: str | None, x: float, y: float, w: float, h: float, label: str) -> None:
    c.setStrokeColor(colors.HexColor("#CBD5E1"))
    c.setFillColor(colors.HexColor("#F8FAFC"))
    c.rect(x, y, w, h, stroke=1, fill=1)
    if path_str and Path(path_str).exists():
        try:
            img = ImageReader(path_str)
            c.drawImage(img, x + 2, y + 2, width=w - 4, height=h - 4, preserveAspectRatio=True, anchor="c")
        except Exception:
            c.setFillColor(colors.HexColor("#64748B"))
            c.setFont("Helvetica", 7)
            c.drawCentredString(x + w / 2, y + h / 2, "Preview unavailable")
    else:
        c.setFillColor(colors.HexColor("#64748B"))
        c.setFont("Helvetica", 7)
        c.drawCentredString(x + w / 2, y + h / 2, "No image")
    c.setFillColor(colors.HexColor("#334155"))
    c.setFont("Helvetica-Bold", 7)
    c.drawCentredString(x + w / 2, y - 9, label)


def _section_heading(c: canvas.Canvas, y: float, title: str, tag: str | None = None, tag_color: str = "#D97706") -> float:
    w, _ = A4
    if y < 110:
        c.showPage()
        y = A4[1] - 50
    c.setFillColor(colors.HexColor("#0B1220"))
    c.setFont("Helvetica-Bold", 10)
    c.drawString(40, y, title)
    if tag:
        c.setFillColor(colors.HexColor(tag_color))
        c.setFont("Helvetica-Bold", 7.5)
        c.drawRightString(w - 40, y, tag)
    c.setStrokeColor(colors.HexColor("#CBD5E1"))
    c.line(40, y - 5, w - 40, y - 5)
    c.setFillColor(colors.HexColor("#1E293B"))
    return y - 18


@router.get("/{case_code}/pdf")
def export_case_report_pdf(
    case_code: str,
    token: str = Query(...),
    db: Session = Depends(get_db),
):
    user = _verify_query_token(token, db)
    case = db.query(Case).filter(Case.case_code == case_code).first()
    if not case:
        raise HTTPException(status_code=404, detail="Case not found.")

    mp = case.missing_person
    photos = (
        db.query(MissingPersonPhoto)
        .filter(MissingPersonPhoto.missing_person_id == case.missing_person_id)
        .order_by(MissingPersonPhoto.created_at.desc())
        .all()
    )
    videos = db.query(VideoRecord).filter(VideoRecord.case_id == case.id).order_by(VideoRecord.uploaded_at.desc()).all()
    matches = db.query(PotentialMatch).filter(PotentialMatch.case_id == case.id).order_by(PotentialMatch.rank_score.desc()).all()
    sightings = db.query(Sighting).filter(Sighting.case_id == case.id).order_by(Sighting.observed_at.asc()).all()
    alerts = db.query(Alert).filter(Alert.case_id == case.id).order_by(Alert.created_at.desc()).all()

    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    w, h = A4

    # Dark Navy Enterprise Header Banner
    c.setFillColor(colors.HexColor("#0B1220"))
    c.rect(0, h - 78, w, 78, stroke=0, fill=1)
    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 14)
    c.drawString(40, h - 34, "TRACK — OFFICIAL INVESTIGATION CASE REPORT")
    c.setFont("Helvetica", 9)
    c.setFillColor(colors.HexColor("#CBD5E1"))
    c.drawString(40, h - 52, f"Case ID: {case.case_code}   |   Status: {case.status.upper()}   |   Priority: {case.priority.upper()}")
    c.drawString(
        40,
        h - 66,
        f"Prepared By: {user.full_name} ({user.badge_number})   |   Generated: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}",
    )

    y = h - 102

    # Section 1: Missing Person Profile + Embedded Reference Photo
    y = _section_heading(c, y, "1. MISSING PERSON PROFILE", "VERIFIED CASE RECORD", "#059669")
    ref_path = photos[0].storage_path if photos else None
    _safe_draw_image(c, ref_path, w - 135, y - 95, 95, 100, "REFERENCE PHOTO")

    c.setFont("Helvetica", 9)
    profile_lines = [
        f"Full Name: {mp.full_name if mp else '—'}",
        f"Age / Gender: {mp.age if mp else '—'} yrs  |  {mp.gender if mp else '—'}  |  DOB: {mp.date_of_birth if mp else '—'}",
        f"Height / Weight / Blood: {mp.height_cm if mp else '—'} cm  |  {mp.weight_kg if mp else '—'} kg  |  {mp.blood_group if mp else '—'}",
        f"Last Seen: {mp.last_seen_location if mp else '—'} ({mp.last_seen_date if mp else ''} {mp.last_seen_time if mp else ''})",
        f"District / State: {mp.district if mp else '—'}, {mp.state if mp else '—'}",
        f"Clothing: {(mp.clothing or '—')[:72]}",
        f"Marks / Scars / Tattoos: {(mp.identifying_marks or '—')} / {(mp.scars or '—')} / {(mp.tattoos or '—')}",
        f"Reporting Person: {mp.reporting_name if mp else '—'} ({mp.reporting_relationship if mp else '—'})  |  {mp.reporting_phone if mp else '—'}",
        f"Police Station / FIR: {mp.police_station if mp else '—'}  |  FIR: {mp.fir_number if mp else 'PENDING'}",
    ]
    for line in profile_lines:
        c.drawString(40, y, line[:78])
        y -= 13
    y = min(y - 14, h - 245)

    # Section 2: CCTV Analysis Summary
    y = _section_heading(c, y, "2. HISTORICAL CCTV ANALYSIS SUMMARY", "SYSTEM RECORD", "#2563EB")
    c.setFont("Helvetica", 8.5)
    if not videos:
        c.drawString(40, y, "No historical CCTV recordings linked to this case.")
        y -= 16
    else:
        for v in videos[:8]:
            c.drawString(
                40,
                y,
                f"- {v.filename[:38]}  |  {v.resolution}  |  Stage: {v.stage.upper()} ({v.progress_percent}%)  |  Faces: {v.faces_detected}  |  Leads: {v.candidate_count}",
            )
            y -= 13
    y -= 10

    # Section 3: AI-Generated Matching Results (with Side-by-Side Embedded Crops!)
    y = _section_heading(c, y, "3. AI FACIAL & MULTIMODAL MATCHING LEADS", "AI-GENERATED (NOT PROOF OF IDENTITY)", "#D97706")
    if not matches:
        c.setFont("Helvetica", 8.5)
        c.drawString(40, y, "No potential matching leads generated yet.")
        y -= 18
    else:
        for m in matches[:4]:
            if y < 130:
                c.showPage()
                y = h - 50
            expl = m.explanation_json or {}
            _safe_draw_image(c, expl.get("referencePhotoPath"), 40, y - 66, 62, 66, "REF")
            _safe_draw_image(c, expl.get("candidateCropPath"), 112, y - 66, 62, 66, "MATCH CROP")
            c.setFont("Helvetica-Bold", 9)
            c.setFillColor(colors.HexColor("#0F172A"))
            c.drawString(186, y - 10, f"Candidate {m.candidate_code}  |  Similarity: {m.facial_similarity or 0:.1f}%  |  Rank: {m.rank_score:.1f}/100")
            c.setFont("Helvetica", 8)
            c.setFillColor(colors.HexColor("#334155"))
            c.drawString(186, y - 24, f"Camera: {expl.get('cameraCode', '—')}  |  Location: {str(expl.get('cameraLocation', '—'))[:48]}")
            c.drawString(186, y - 37, f"Factors: Age={m.age_compatibility}, Clothing={m.clothing_match}, Loc={m.location_relevance}, Time={m.time_compatibility}")
            summary = str(expl.get("summary", ""))
            c.drawString(186, y - 50, summary[:72])
            if len(summary) > 72:
                c.drawString(186, y - 62, summary[72:144])
            y -= 86

    # Section 4: Geographical Observations
    y = _section_heading(c, y, "4. GEOGRAPHICAL OBSERVATIONS (DISCRETE LEADS — NOT ROUTES)", "AI-GENERATED LEADS", "#D97706")
    c.setFont("Helvetica", 8.5)
    if not sightings:
        c.drawString(40, y, "No geographical sighting observations recorded.")
        y -= 16
    else:
        for s in sightings[:10]:
            if y < 70:
                c.showPage()
                y = h - 50
            c.drawString(
                40,
                y,
                f"- {s.sighting_code}  |  {s.observed_at.strftime('%Y-%m-%d %H:%M UTC')}  |  ({s.lat:.4f}, {s.lng:.4f})  |  {s.location[:42]}  |  Sim: {s.similarity_score:.1f}%",
            )
            y -= 13
    y -= 10

    # Section 5: Human Review Decisions
    y = _section_heading(c, y, "5. INVESTIGATOR REVIEW DECISIONS", "HUMAN-REVIEWED DECISIONS", "#059669")
    c.setFont("Helvetica", 8.5)
    if not alerts:
        c.drawString(40, y, "No alerts recorded for this case.")
        y -= 16
    else:
        for a in alerts[:10]:
            if y < 70:
                c.showPage()
                y = h - 50
            reviewer = "Pending officer review"
            if a.reviewed_by_id:
                rev_user = db.query(User).filter(User.id == a.reviewed_by_id).first()
                reviewer = f"{rev_user.full_name} ({rev_user.badge_number})" if rev_user else "Officer"
            c.drawString(
                40,
                y,
                f"- {a.alert_code}  |  Priority: {a.priority.upper()}  |  Decision: {a.status.upper()}  |  Sim: {a.similarity_score:.1f}%  |  By: {reviewer}",
            )
            y -= 13

    # Footer disclaimer
    c.setStrokeColor(colors.HexColor("#E2E8F0"))
    c.line(40, 42, w - 40, 42)
    c.setFont("Helvetica", 7.5)
    c.setFillColor(colors.HexColor("#64748B"))
    c.drawString(
        40,
        28,
        "CONFIDENTIAL — AI similarity scores are investigative leads, NOT identity probabilities. Human verification is mandatory.",
    )

    c.save()
    buf.seek(0)
    write_log(db, user, "REPORT_EXPORTED_PDF", "report", case.case_code, "Generated official ReportLab PDF with embedded photos.")
    db.commit()

    return StreamingResponse(
        buf,
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename=TRACK_Report_{case.case_code}.pdf"},
    )