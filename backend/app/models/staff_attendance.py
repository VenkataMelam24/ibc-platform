import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.mixins import TimestampMixin


class StaffManualSigninRequest(TimestampMixin, Base):
    __tablename__ = "staff_manual_signin_requests"
    __table_args__ = (
        Index("ix_staff_manual_signin_requests_staff_user_id", "staff_user_id"),
        Index("ix_staff_manual_signin_requests_branch_id", "branch_id"),
        Index("ix_staff_manual_signin_requests_roster_entry_id", "roster_entry_id"),
        Index("ix_staff_manual_signin_requests_status", "status"),
        Index("ix_staff_manual_signin_requests_requested_at", "requested_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    staff_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    branch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="CASCADE"),
        nullable=False,
    )
    requested_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
    )
    roster_entry_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("roster_entries.id", ondelete="SET NULL"),
        nullable=True,
    )
    request_type: Mapped[str] = mapped_column(
        String(50),
        default="SIGN_IN",
        server_default="SIGN_IN",
        nullable=False,
    )
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(
        String(50),
        default="PENDING",
        server_default="PENDING",
        nullable=False,
    )
    reviewed_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    review_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_attendance_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("staff_attendance_logs.id", ondelete="SET NULL", use_alter=True),
        nullable=True,
    )

    staff_user = relationship("User", foreign_keys=[staff_user_id])
    branch = relationship("Branch")
    roster_entry = relationship("RosterEntry")
    reviewed_by_user = relationship("User", foreign_keys=[reviewed_by_user_id])
    created_attendance = relationship(
        "StaffAttendanceLog",
        foreign_keys=[created_attendance_id],
        post_update=True,
    )


class StaffAttendanceLog(TimestampMixin, Base):
    __tablename__ = "staff_attendance_logs"
    __table_args__ = (
        Index("ix_staff_attendance_logs_staff_user_id", "staff_user_id"),
        Index("ix_staff_attendance_logs_branch_id", "branch_id"),
        Index("ix_staff_attendance_logs_roster_entry_id", "roster_entry_id"),
        Index("ix_staff_attendance_logs_sign_in_time", "sign_in_time"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    staff_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    branch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="CASCADE"),
        nullable=False,
    )
    roster_entry_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("roster_entries.id", ondelete="SET NULL"),
        nullable=True,
    )
    sign_in_time: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    sign_out_time: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    sign_in_method: Mapped[str | None] = mapped_column(String(50), nullable=True)
    sign_out_method: Mapped[str | None] = mapped_column(String(50), nullable=True)
    early_sign_in: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        server_default="false",
        nullable=False,
    )
    early_sign_out: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        server_default="false",
        nullable=False,
    )
    early_sign_in_confirmed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    early_sign_out_confirmed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    approved_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    manual_request_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("staff_manual_signin_requests.id", ondelete="SET NULL"),
        nullable=True,
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    staff_user = relationship("User", foreign_keys=[staff_user_id])
    branch = relationship("Branch")
    roster_entry = relationship("RosterEntry")
    approved_by_user = relationship("User", foreign_keys=[approved_by_user_id])
    manual_request = relationship(
        "StaffManualSigninRequest",
        foreign_keys=[manual_request_id],
    )
