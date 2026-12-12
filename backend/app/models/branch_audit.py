import enum
import uuid
from datetime import date, datetime, time
from decimal import Decimal

from sqlalchemy import Date, DateTime, Enum, ForeignKey, Integer, Numeric, String, Text, Time, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.mixins import TimestampMixin


class BranchAuditResult(str, enum.Enum):
    PASS = "PASS"
    FAIL = "FAIL"
    NEEDS_ATTENTION = "NEEDS_ATTENTION"
    NOT_CHECKED = "NOT_CHECKED"


class BranchAuditScoreLabel(str, enum.Enum):
    EXCELLENT = "EXCELLENT"
    GOOD = "GOOD"
    NEEDS_IMPROVEMENT = "NEEDS_IMPROVEMENT"
    CRITICAL_ATTENTION = "CRITICAL_ATTENTION"


class BranchAuditStatus(str, enum.Enum):
    SUBMITTED = "SUBMITTED"
    REVIEWED = "REVIEWED"
    ACTION_REQUIRED = "ACTION_REQUIRED"
    RESOLVED = "RESOLVED"


class BranchAuditReport(TimestampMixin, Base):
    __tablename__ = "branch_audit_reports"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    branch_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branches.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    submitted_by_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    audit_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    audit_time: Mapped[time] = mapped_column(Time, nullable=False)
    overall_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    total_items: Mapped[int] = mapped_column(Integer, nullable=False)
    passed_items: Mapped[int] = mapped_column(Integer, nullable=False)
    failed_items: Mapped[int] = mapped_column(Integer, nullable=False)
    needs_attention_items: Mapped[int] = mapped_column(Integer, nullable=False)
    not_checked_items: Mapped[int] = mapped_column(Integer, nullable=False)
    score_percentage: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    score_label: Mapped[BranchAuditScoreLabel] = mapped_column(
        Enum(BranchAuditScoreLabel, name="branch_audit_score_label"),
        nullable=False,
        index=True,
    )
    status: Mapped[BranchAuditStatus] = mapped_column(
        Enum(BranchAuditStatus, name="branch_audit_status"),
        default=BranchAuditStatus.SUBMITTED,
        server_default=BranchAuditStatus.SUBMITTED.value,
        nullable=False,
        index=True,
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
    review_notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    branch = relationship("Branch")
    submitted_by_user = relationship("User", foreign_keys=[submitted_by_user_id])
    reviewed_by_user = relationship("User", foreign_keys=[reviewed_by_user_id])
    answers = relationship(
        "BranchAuditAnswer",
        back_populates="audit_report",
        cascade="all, delete-orphan",
    )
    section_notes = relationship(
        "BranchAuditSectionNote",
        back_populates="audit_report",
        cascade="all, delete-orphan",
    )


class BranchAuditAnswer(Base):
    __tablename__ = "branch_audit_answers"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    audit_report_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branch_audit_reports.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    section_key: Mapped[str] = mapped_column(String(100), nullable=False)
    section_title: Mapped[str] = mapped_column(String(255), nullable=False)
    item_key: Mapped[str] = mapped_column(String(100), nullable=False)
    item_label: Mapped[str] = mapped_column(String(255), nullable=False)
    result: Mapped[BranchAuditResult] = mapped_column(
        Enum(BranchAuditResult, name="branch_audit_result"),
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    audit_report = relationship("BranchAuditReport", back_populates="answers")


class BranchAuditSectionNote(Base):
    __tablename__ = "branch_audit_section_notes"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    audit_report_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("branch_audit_reports.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    section_key: Mapped[str] = mapped_column(String(100), nullable=False)
    section_title: Mapped[str] = mapped_column(String(255), nullable=False)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    audit_report = relationship("BranchAuditReport", back_populates="section_notes")
