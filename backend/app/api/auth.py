import uuid
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session
from app.core.config import settings
from app.core.deps import get_current_user, write_log
from app.core.security import create_access_token, hash_password, verify_password
from app.db.database import get_db
from app.models import User, UserSession

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


class RegisterOfficerRequest(BaseModel):
    badge_number: str = Field(min_length=2, max_length=40)
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    unit: str = ""
    phone: str = ""


class LoginRequest(BaseModel):
    identifier: str  # badge number or email
    password: str


class ProfileUpdateRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: str = ""
    unit: str = ""


class PasswordChangeRequest(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


def serialize_user(u: User) -> dict:
    return {
        "id": u.id,
        "badgeNumber": u.badge_number,
        "fullName": u.full_name,
        "email": u.email,
        "designation": u.designation,
        "unit": u.unit,
        "phone": u.phone,
        "lastLoginAt": u.last_login_at.isoformat() if u.last_login_at else None,
    }


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register_officer(payload: RegisterOfficerRequest, db: Session = Depends(get_db)):
    badge = payload.badge_number.strip().upper()
    email = payload.email.strip().lower()
    if db.query(User).filter((User.badge_number == badge) | (User.email == email)).first():
        raise HTTPException(status_code=400, detail="Badge number or email is already registered.")

    user = User(
        badge_number=badge,
        full_name=payload.full_name.strip(),
        email=email,
        password_hash=hash_password(payload.password),
        designation="Investigation Officer",
        unit=payload.unit.strip(),
        phone=payload.phone.strip(),
    )
    db.add(user)
    db.flush()
    write_log(db, user, "OFFICER_REGISTERED", "user", badge, "Created Investigation Officer account.")
    db.commit()
    db.refresh(user)
    return {"officer": serialize_user(user)}


@router.post("/login")
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    ident = payload.identifier.strip()
    user = (
        db.query(User)
        .filter((User.badge_number == ident.upper()) | (User.email == ident.lower()))
        .first()
    )
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials.")

    now = datetime.now(timezone.utc)
    jti = uuid.uuid4().hex
    expires = now + timedelta(minutes=settings.JWT_EXPIRE_MINUTES)
    db.add(UserSession(user_id=user.id, jti=jti, expires_at=expires))
    user.last_login_at = now
    write_log(db, user, "OFFICER_LOGIN", "session", user.badge_number, "Signed in via API.")
    db.commit()
    db.refresh(user)

    token = create_access_token(user.id, {"jti": jti, "badge": user.badge_number})
    return {"accessToken": token, "tokenType": "bearer", "officer": serialize_user(user)}


@router.post("/logout")
def logout(auth: tuple[User, str] = Depends(get_current_user), db: Session = Depends(get_db)):
    user, jti = auth
    session_row = db.query(UserSession).filter(UserSession.jti == jti).first()
    if session_row:
        session_row.is_revoked = True
    write_log(db, user, "OFFICER_LOGOUT", "session", user.badge_number, "Session revoked.")
    db.commit()
    return {"message": "Signed out."}


@router.get("/me")
def me(auth: tuple[User, str] = Depends(get_current_user)):
    user, _ = auth
    return {"officer": serialize_user(user)}


@router.put("/me")
def update_me(
    payload: ProfileUpdateRequest,
    auth: tuple[User, str] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user, _ = auth
    user.full_name = payload.full_name.strip()
    user.email = payload.email.strip().lower()
    user.phone = payload.phone.strip()
    user.unit = payload.unit.strip()
    write_log(db, user, "PROFILE_UPDATED", "user", user.badge_number, "Updated profile details.")
    db.commit()
    db.refresh(user)
    return {"officer": serialize_user(user)}


@router.post("/change-password")
def change_password(
    payload: PasswordChangeRequest,
    auth: tuple[User, str] = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user, _ = auth
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(status_code=400, detail="Current password is incorrect.")
    user.password_hash = hash_password(payload.new_password)
    write_log(db, user, "PASSWORD_CHANGED", "user", user.badge_number, "Officer password updated (Argon2).")
    db.commit()
    return {"message": "Password updated successfully."}