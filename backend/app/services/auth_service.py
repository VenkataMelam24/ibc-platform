from datetime import UTC, datetime, timedelta
import secrets

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import hash_password
from app.models.audit_log import AuditLog
from app.models.user import User, UserStatus
from app.schemas.auth import ForgotPasswordResponse, VerifyResetOtpResponse
from app.services.email_service import codes_on_screen, email_enabled, send_password_reset_email


PASSWORD_RESET_EXPIRY_MINUTES = 15
OTP_MAX_FAILED_ATTEMPTS = 5
PASSWORD_RESET_GENERIC_MESSAGE = (
    "If an account exists for this email, we have emailed it a 6-digit code. "
    "Check your inbox (and spam)."
)


def request_password_reset(db: Session, email: str) -> ForgotPasswordResponse:
    user = db.scalar(select(User).where(User.email == email))
    if user is None or user.status != UserStatus.ACTIVE or not user.is_active:
        return ForgotPasswordResponse(message=PASSWORD_RESET_GENERIC_MESSAGE)

    otp = _generate_otp()
    reset_token = secrets.token_urlsafe(32)
    user.reset_password_otp = otp
    user.reset_password_token = reset_token
    user.reset_password_expires_at = datetime.now(UTC) + timedelta(
        minutes=PASSWORD_RESET_EXPIRY_MINUTES,
    )
    user.reset_password_used_at = None
    user.otp_failed_attempts = 0
    reset_link = f"{settings.FRONTEND_BASE_URL}/forgot-password?token={reset_token}"
    on_screen = codes_on_screen()
    delivery = "email" if email_enabled() else ("development_screen" if on_screen else "not_sent")
    _write_auth_audit_log(
        db,
        user,
        "password_reset.requested",
        {"delivery": delivery},
    )
    db.commit()

    if delivery == "email":
        send_password_reset_email(
            to=user.email,
            full_name=user.full_name,
            otp=otp,
            link=reset_link,
            minutes=PASSWORD_RESET_EXPIRY_MINUTES,
        )
    if not on_screen:
        # The code goes only to the user's inbox. Returning it here would let anyone who knows
        # an email address reset that account's password.
        return ForgotPasswordResponse(message=PASSWORD_RESET_GENERIC_MESSAGE)
    return ForgotPasswordResponse(
        message=PASSWORD_RESET_GENERIC_MESSAGE,
        reset_token=reset_token,
        otp=otp,
        reset_link=reset_link,
    )


def verify_password_reset_otp(
    db: Session,
    email: str,
    otp: str,
) -> VerifyResetOtpResponse:
    _get_valid_password_reset_user(db, email, otp)
    return VerifyResetOtpResponse(
        reset_allowed=True,
        message="OTP verified. You can now set a new password.",
    )


def reset_password_with_otp(
    db: Session,
    email: str,
    otp: str,
    new_password: str,
    confirm_password: str,
) -> dict[str, str]:
    if new_password != confirm_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password and confirm password do not match",
        )
    if len(new_password) < 8:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password must be at least 8 characters long",
        )

    user = _get_valid_password_reset_user(db, email, otp)
    user.hashed_password = hash_password(new_password)
    user.reset_password_used_at = datetime.now(UTC)
    user.reset_password_otp = None
    user.reset_password_token = None
    user.reset_password_expires_at = None
    _write_auth_audit_log(db, user, "password_reset.completed", {})
    db.commit()
    return {"message": "Password reset successfully. You can now login."}


def _get_valid_password_reset_user(db: Session, email: str, otp: str) -> User:
    user = db.scalar(
        select(User).where(
            User.email == email,
            User.reset_password_otp == otp,
            User.status == UserStatus.ACTIVE,
            User.is_active.is_(True),
        ),
    )
    if user is None:
        _count_wrong_reset_code(db, email)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid password reset details",
        )
    if user.reset_password_used_at is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password reset OTP has already been used",
        )
    if (
        user.reset_password_expires_at is None
        or user.reset_password_expires_at < datetime.now(UTC)
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password reset OTP has expired",
        )
    return user


def _count_wrong_reset_code(db: Session, email: str) -> None:
    """A wrong code for an account with a pending reset counts; at the limit the code is
    cancelled and the user has to ask for a new one."""
    user = db.scalar(select(User).where(User.email == email, User.reset_password_otp.is_not(None)))
    if user is None:
        return
    user.otp_failed_attempts = (user.otp_failed_attempts or 0) + 1
    if user.otp_failed_attempts >= OTP_MAX_FAILED_ATTEMPTS:
        user.reset_password_otp = None
        user.reset_password_token = None
        user.reset_password_expires_at = None
        _write_auth_audit_log(db, user, "password_reset.code_cancelled", {"reason": "too_many_wrong_codes"})
    db.commit()


def _generate_otp() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def _write_auth_audit_log(
    db: Session,
    user: User,
    action: str,
    metadata: dict,
) -> None:
    db.add(
        AuditLog(
            actor_user_id=user.id,
            action=action,
            entity_type="user",
            entity_id=str(user.id),
            metadata_json=metadata,
        ),
    )
