from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session
from app.core.security import decode_access_token
from app.db.database import get_db
from app.models import InvestigationLog, User, UserSession

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> tuple[User, str]:
    if not credentials:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")
    payload = decode_access_token(credentials.credentials)
    if not payload:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token.")
    user_id = payload.get("sub")
    jti = payload.get("jti")
    if not user_id or not jti:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Malformed token.")

    session_row = (
        db.query(UserSession)
        .filter(UserSession.jti == jti, UserSession.is_revoked.is_(False))
        .first()
    )
    if not session_row:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session has been revoked.")

    user = db.query(User).filter(User.id == user_id, User.is_active.is_(True)).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Officer account not found.")
    return user, jti


def write_log(
    db: Session,
    actor: User | None,
    action: str,
    entity_type: str,
    entity_code: str = "",
    details: str = "",
) -> None:
    label = f"{actor.full_name} ({actor.badge_number})" if actor else "System"
    db.add(
        InvestigationLog(
            actor_id=actor.id if actor else None,
            actor_label=label,
            action=action,
            entity_type=entity_type,
            entity_code=entity_code,
            details=details,
        )
    )