"""Pairing Alexa devices with IBC users.

A device Alexa has not seen before gets a 6-digit code that Alexa reads out. The user enters it in
the IBC app (Profile > Connect Alexa) and from then on the device acts as that user. Unlinking in
the app stops it at once.
"""

import secrets
from datetime import UTC, datetime, timedelta
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.alexa import AlexaDevice
from app.models.audit_log import AuditLog
from app.models.user import User, UserStatus

PAIRING_TTL = timedelta(minutes=10)
MAX_FAILED_PAIRS = 5  # per user per 15 minutes, so codes cannot be guessed


def _now() -> datetime:
    return datetime.now(UTC)


def _audit(db: Session, user: User | None, action: str, device: AlexaDevice | None, data: dict) -> None:
    db.add(
        AuditLog(
            actor_user_id=user.id if user else None,
            action=action,
            entity_type="alexa_device",
            entity_id=str(device.id) if device else None,
            metadata_json={"source": "alexa", **data},
        )
    )


def device_user(db: Session, device: AlexaDevice) -> User | None:
    """The active user this device acts as, or None."""
    if device.user_id is None:
        return None
    user = db.get(User, device.user_id)
    if user is None or not user.is_active or user.status != UserStatus.ACTIVE:
        return None
    return user


def get_or_create_device(db: Session, device_id: str) -> AlexaDevice:
    device = db.scalar(select(AlexaDevice).where(AlexaDevice.device_id == device_id))
    if device is None:
        device = AlexaDevice(device_id=device_id)
        db.add(device)
        db.flush()
    return device


def pairing_code_for(db: Session, device: AlexaDevice) -> str:
    """A current pairing code for an unlinked device (a new one when the old one expired)."""
    if device.pairing_code and device.pairing_expires_at and device.pairing_expires_at > _now():
        return device.pairing_code
    while True:
        code = f"{secrets.randbelow(1_000_000):06d}"
        taken = db.scalar(
            select(AlexaDevice.id).where(AlexaDevice.pairing_code == code, AlexaDevice.pairing_expires_at > _now())
        )
        if taken is None:
            break
    device.pairing_code = code
    device.pairing_expires_at = _now() + PAIRING_TTL
    db.flush()
    return code


def pair_device(db: Session, user: User, code: str, name: str | None) -> AlexaDevice:
    code = (code or "").strip().replace(" ", "")
    recent_failures = db.scalar(
        select(func.count(AuditLog.id)).where(
            AuditLog.actor_user_id == user.id,
            AuditLog.action == "alexa.pair_failed",
            AuditLog.created_at > _now() - timedelta(minutes=15),
        )
    )
    if recent_failures >= MAX_FAILED_PAIRS:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many wrong codes. Try again in 15 minutes.")
    device = None
    if len(code) == 6 and code.isdigit():
        device = db.scalar(
            select(AlexaDevice).where(
                AlexaDevice.pairing_code == code,
                AlexaDevice.pairing_expires_at > _now(),
                AlexaDevice.user_id.is_(None),
            )
        )
    if device is None:
        _audit(db, user, "alexa.pair_failed", None, {})
        db.commit()
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "That code is wrong or expired. Say \"Alexa, open i. b. c. kitchen\" to hear a new one.",
        )
    device.user_id = user.id
    device.name = (name or "").strip()[:100] or "Alexa"
    device.linked_at = _now()
    device.pairing_code = None
    device.pairing_expires_at = None
    _audit(db, user, "alexa.paired", device, {"name": device.name})
    db.commit()
    db.refresh(device)
    return device


def list_my_devices(db: Session, user: User) -> list[AlexaDevice]:
    return list(
        db.scalars(select(AlexaDevice).where(AlexaDevice.user_id == user.id).order_by(AlexaDevice.linked_at.desc()))
    )


def unlink_device(db: Session, user: User, device_pk: UUID) -> None:
    device = db.get(AlexaDevice, device_pk)
    if device is None or device.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Alexa device not found.")
    device.user_id = None
    device.linked_at = None
    _audit(db, user, "alexa.unlinked", device, {"name": device.name})
    db.commit()
