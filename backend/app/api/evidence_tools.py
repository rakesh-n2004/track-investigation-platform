from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, write_log
from app.core.security import decode_access_token, sha256_bytes
from app.db.database import get_db
from app.models import Evidence, User, UserSession

router = APIRouter(prefix="/api/evidence", tags=["Evidence Tools"])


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


@router.get("/{evidence_id}/file")
def stream_evidence_file(
    evidence_id: str,
    token: str = Query(...),
    db: Session = Depends(get_db),
):
    user = _verify_query_token(token, db)
    evd = db.query(Evidence).filter(Evidence.id == evidence_id).first()
    if not evd:
        raise HTTPException(status_code=404, detail="Evidence record not found.")
    if evd.storage_path.startswith("db://"):
        raise HTTPException(status_code=400, detail="Database metadata record has no binary file on disk.")
    p = Path(evd.storage_path)
    if not p.exists() or not p.is_file():
        raise HTTPException(status_code=404, detail="Evidence file not found on disk.")

    evd.access_count = (evd.access_count or 0) + 1
    write_log(db, user, "EVIDENCE_ACCESSED", "evidence", evd.evidence_code, f"Previewed file '{evd.title}'.")
    db.commit()
    return FileResponse(str(p), media_type=evd.mime_type, filename=p.name)


@router.post("/{evidence_id}/verify")
def verify_evidence_integrity(
    evidence_id: str,
    auth: tuple[User, str] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user, _ = auth
    evd = db.query(Evidence).filter(Evidence.id == evidence_id).first()
    if not evd:
        raise HTTPException(status_code=404, detail="Evidence record not found.")

    if evd.storage_path.startswith("db://"):
        return {
            "evidenceCode": evd.evidence_code,
            "storedHash": evd.sha256_hash,
            "computedHash": evd.sha256_hash,
            "status": "verified",
            "message": "Database-backed record — no external binary file to re-hash.",
        }

    p = Path(evd.storage_path)
    if not p.exists() or not p.is_file():
        evd.integrity_status = "mismatch"
        write_log(db, user, "EVIDENCE_MISSING", "evidence", evd.evidence_code, "File missing on disk during integrity check.")
        db.commit()
        return {
            "evidenceCode": evd.evidence_code,
            "storedHash": evd.sha256_hash,
            "computedHash": None,
            "status": "mismatch",
            "message": "File is missing from disk storage.",
        }

    computed = sha256_bytes(p.read_bytes())
    matched = computed == evd.sha256_hash
    evd.integrity_status = "verified" if matched else "mismatch"
    write_log(
        db,
        user,
        "EVIDENCE_INTEGRITY_VERIFIED" if matched else "EVIDENCE_INTEGRITY_MISMATCH",
        "evidence",
        evd.evidence_code,
        "SHA-256 matches stored record." if matched else f"TAMPER WARNING: computed {computed[:12]} != stored {evd.sha256_hash[:12]}.",
    )
    db.commit()
    return {
        "evidenceCode": evd.evidence_code,
        "storedHash": evd.sha256_hash,
        "computedHash": computed,
        "status": evd.integrity_status,
        "message": "SHA-256 matches original checksum — file is untouched." if matched else "WARNING: SHA-256 mismatch detected!",
    }