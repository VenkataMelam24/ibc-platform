import uuid
from datetime import date, datetime, time

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Index, Numeric, String, Text, Time, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.mixins import TimestampMixin


class ShiftConfig(TimestampMixin, Base):
    __tablename__ = "shift_configs"
    __table_args__ = (
        UniqueConstraint(
            "branch_id",
            "role_name",
            "day_type",
            name="uq_shift_configs_branch_role_day_type",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    branch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="CASCADE"),
        nullable=False,
    )
    role_name: Mapped[str] = mapped_column(String(100), nullable=False)
    day_type: Mapped[str] = mapped_column(String(20), nullable=False)
    default_start_time: Mapped[time] = mapped_column(Time, nullable=False)
    default_end_time: Mapped[time] = mapped_column(Time, nullable=False)
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        server_default="true",
        nullable=False,
    )
    updated_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    branch = relationship("Branch")
    updated_by_user = relationship("User", foreign_keys=[updated_by])


class RosterEntry(TimestampMixin, Base):
    __tablename__ = "roster_entries"
    __table_args__ = (
        Index("ix_roster_entries_branch_id", "branch_id"),
        Index("ix_roster_entries_week_start", "week_start"),
        Index("ix_roster_entries_staff_id", "staff_id"),
        Index("ix_roster_entries_status", "status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    branch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="CASCADE"),
        nullable=False,
    )
    week_start: Mapped[date] = mapped_column(Date, nullable=False)
    day_of_week: Mapped[str] = mapped_column(String(3), nullable=False)
    role_name: Mapped[str] = mapped_column(String(100), nullable=False)
    staff_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    shift_start: Mapped[time] = mapped_column(Time, nullable=False)
    shift_end: Mapped[time] = mapped_column(Time, nullable=False)
    hours: Mapped[float] = mapped_column(Numeric(6, 2), nullable=False)
    status: Mapped[str] = mapped_column(
        String(50),
        default="DRAFT",
        server_default="DRAFT",
        nullable=False,
    )
    created_by: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    updated_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    published_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    published_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    branch = relationship("Branch")
    staff = relationship("User", foreign_keys=[staff_id])
    created_by_user = relationship("User", foreign_keys=[created_by])
    updated_by_user = relationship("User", foreign_keys=[updated_by])
    published_by_user = relationship("User", foreign_keys=[published_by])


class RosterCoverRequest(TimestampMixin, Base):
    __tablename__ = "roster_cover_requests"
    __table_args__ = (
        Index("ix_roster_cover_requests_source_branch_id", "source_branch_id"),
        Index("ix_roster_cover_requests_target_branch_id", "target_branch_id"),
        Index("ix_roster_cover_requests_roster_entry_id", "roster_entry_id"),
        Index("ix_roster_cover_requests_requested_staff_id", "requested_staff_id"),
        Index("ix_roster_cover_requests_status", "status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    source_branch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="CASCADE"),
        nullable=False,
    )
    target_branch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="CASCADE"),
        nullable=False,
    )
    roster_entry_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("roster_entries.id", ondelete="CASCADE"),
        nullable=False,
    )
    requested_staff_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    original_staff_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    role_name: Mapped[str] = mapped_column(String(100), nullable=False)
    week_start: Mapped[date] = mapped_column(Date, nullable=False)
    day_of_week: Mapped[str] = mapped_column(String(3), nullable=False)
    shift_start: Mapped[time] = mapped_column(Time, nullable=False)
    shift_end: Mapped[time] = mapped_column(Time, nullable=False)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    requested_by_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(
        String(50),
        default="PENDING",
        server_default="PENDING",
        nullable=False,
    )
    staff_decision: Mapped[str | None] = mapped_column(String(20), nullable=True)
    staff_decision_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    staff_decision_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    home_manager_decision: Mapped[str | None] = mapped_column(String(20), nullable=True)
    home_manager_decision_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    home_manager_decision_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    home_manager_decision_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    ops_decision: Mapped[str | None] = mapped_column(String(20), nullable=True)
    ops_decision_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    ops_decision_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    ops_decision_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    applied_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    source_branch = relationship("Branch", foreign_keys=[source_branch_id])
    target_branch = relationship("Branch", foreign_keys=[target_branch_id])
    roster_entry = relationship("RosterEntry")
    requested_staff = relationship("User", foreign_keys=[requested_staff_id])
    original_staff = relationship("User", foreign_keys=[original_staff_id])
    requested_by = relationship("User", foreign_keys=[requested_by_id])
    home_manager_decision_user = relationship("User", foreign_keys=[home_manager_decision_by])
    ops_decision_user = relationship("User", foreign_keys=[ops_decision_by])
