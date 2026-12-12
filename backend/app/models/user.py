import enum
import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Enum, ForeignKey, Integer, String
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.mixins import TimestampMixin


class UserRole(str, enum.Enum):
    SUPER_ADMIN = "SUPER_ADMIN"
    IBC_ADMIN = "IBC_ADMIN"
    OPERATIONS_MANAGER = "OPERATIONS_MANAGER"
    BRANCH_MANAGER = "BRANCH_MANAGER"
    STAKEHOLDER = "STAKEHOLDER"
    STAFF = "STAFF"


class UserStatus(str, enum.Enum):
    INVITED = "INVITED"
    ACTIVE = "ACTIVE"
    INACTIVE = "INACTIVE"


class User(TimestampMixin, Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    full_name: Mapped[str] = mapped_column(String(255), nullable=False)
    email: Mapped[str] = mapped_column(
        String(255),
        unique=True,
        index=True,
        nullable=False,
    )
    phone: Mapped[str | None] = mapped_column(String(50), nullable=True)
    profile_image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    hashed_password: Mapped[str | None] = mapped_column(String(255), nullable=True)
    role: Mapped[UserRole] = mapped_column(
        Enum(UserRole, name="user_role"),
        nullable=False,
    )
    status: Mapped[UserStatus] = mapped_column(
        Enum(UserStatus, name="user_status"),
        default=UserStatus.INVITED,
        server_default=UserStatus.INVITED.value,
        nullable=False,
    )
    invite_token: Mapped[str | None] = mapped_column(
        String(255),
        index=True,
        nullable=True,
    )
    invite_otp: Mapped[str | None] = mapped_column(String(6), nullable=True)
    invite_expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    invite_accepted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    reset_password_token: Mapped[str | None] = mapped_column(
        String(255),
        index=True,
        nullable=True,
    )
    reset_password_otp: Mapped[str | None] = mapped_column(String(6), nullable=True)
    reset_password_expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    reset_password_used_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    # Wrong invite / password reset codes in a row. At OTP_MAX_FAILED_ATTEMPTS the code is
    # cancelled, so a 6-digit code cannot be guessed by trying them all.
    otp_failed_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    invited_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    last_login_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        server_default="true",
        nullable=False,
    )
    # Claude / Alexa (MCP) access. Super admins always have it; others only when a super admin turns it on.
    mcp_enabled: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        server_default="false",
        nullable=False,
    )

    invited_by_user = relationship(
        "User",
        remote_side=[id],
        foreign_keys=[invited_by_user_id],
    )
    branch_assignments = relationship(
        "UserBranchAssignment",
        back_populates="user",
        cascade="all, delete-orphan",
    )
    audit_logs = relationship("AuditLog", back_populates="actor_user")
    staff_profile = relationship(
        "StaffProfile",
        back_populates="user",
        cascade="all, delete-orphan",
        uselist=False,
    )
