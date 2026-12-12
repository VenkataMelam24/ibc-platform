import uuid
from datetime import date, datetime, time
from decimal import Decimal

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, Numeric, String, Text, Time, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.mixins import TimestampMixin


class Branch(TimestampMixin, Base):
    __tablename__ = "branches"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    code: Mapped[str] = mapped_column(
        String(50),
        unique=True,
        index=True,
        nullable=False,
    )
    address: Mapped[str | None] = mapped_column(Text, nullable=True)
    city: Mapped[str] = mapped_column(
        String(100),
        default="Berlin",
        server_default="Berlin",
        nullable=False,
    )
    country: Mapped[str] = mapped_column(
        String(100),
        default="Germany",
        server_default="Germany",
        nullable=False,
    )
    timezone: Mapped[str] = mapped_column(
        String(100),
        default="Europe/Berlin",
        server_default="Europe/Berlin",
        nullable=False,
    )
    opening_time: Mapped[time | None] = mapped_column(Time, nullable=True)
    closing_time: Mapped[time | None] = mapped_column(Time, nullable=True)
    phone: Mapped[str | None] = mapped_column(String(50), nullable=True)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    google_maps_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    opening_date: Mapped[date | None] = mapped_column(nullable=True)
    monthly_rent: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    monthly_fixed_cost_estimate: Mapped[Decimal | None] = mapped_column(
        Numeric(12, 2),
        nullable=True,
    )
    branch_type: Mapped[str] = mapped_column(
        String(50),
        default="IBC_OPERATED",
        server_default="IBC_OPERATED",
        nullable=False,
    )
    internal_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        server_default="true",
        nullable=False,
    )
    attendance_qr_token: Mapped[str | None] = mapped_column(
        String(128),
        unique=True,
        index=True,
        nullable=True,
    )
    attendance_qr_enabled: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        server_default="true",
        nullable=False,
    )
    attendance_qr_generated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    attendance_qr_rotated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    user_assignments = relationship(
        "UserBranchAssignment",
        back_populates="branch",
        cascade="all, delete-orphan",
    )
    opening_hours = relationship(
        "BranchOpeningHour",
        back_populates="branch",
        cascade="all, delete-orphan",
        order_by="BranchOpeningHour.day_of_week",
    )


class BranchOpeningHour(TimestampMixin, Base):
    __tablename__ = "branch_opening_hours"
    __table_args__ = (
        UniqueConstraint(
            "branch_id",
            "day_of_week",
            name="uq_branch_opening_hours_branch_id_day_of_week",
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
    day_of_week: Mapped[int] = mapped_column(Integer, nullable=False)
    is_closed: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        server_default="false",
        nullable=False,
    )
    opening_time: Mapped[time | None] = mapped_column(Time, nullable=True)
    closing_time: Mapped[time | None] = mapped_column(Time, nullable=True)

    branch = relationship("Branch", back_populates="opening_hours")
