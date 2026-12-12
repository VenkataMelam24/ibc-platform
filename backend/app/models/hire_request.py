import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.mixins import TimestampMixin


class HireRequest(TimestampMixin, Base):
    __tablename__ = "hire_requests"
    __table_args__ = (
        Index("ix_hire_requests_branch_id", "branch_id"),
        Index("ix_hire_requests_branch_manager_id", "branch_manager_id"),
        Index("ix_hire_requests_candidate_email", "candidate_email"),
        Index("ix_hire_requests_created_by_id", "created_by_id"),
        Index("ix_hire_requests_created_user_id", "created_user_id"),
        Index("ix_hire_requests_source", "source"),
        Index("ix_hire_requests_status", "status"),
        Index("ix_hire_requests_created_at", "created_at"),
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
    branch_manager_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=True,
    )
    source: Mapped[str] = mapped_column(
        String(50),
        default="BRANCH_REQUEST",
        server_default="BRANCH_REQUEST",
        nullable=False,
    )
    created_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_by_role: Mapped[str | None] = mapped_column(String(50), nullable=True)
    candidate_name: Mapped[str] = mapped_column(String(255), nullable=False)
    candidate_email: Mapped[str] = mapped_column(String(255), nullable=False)
    candidate_phone: Mapped[str | None] = mapped_column(String(50), nullable=True)
    status: Mapped[str] = mapped_column(String(50), nullable=False)
    ops_manager_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    ops_decision_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    ops_reviewed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    admin_actioned_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    admin_actioned_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    created_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    generated_invite_link: Mapped[str | None] = mapped_column(Text, nullable=True)
    generated_otp: Mapped[str | None] = mapped_column(String(20), nullable=True)

    branch = relationship("Branch")
    branch_manager = relationship("User", foreign_keys=[branch_manager_id])
    created_by = relationship("User", foreign_keys=[created_by_id])
    ops_manager = relationship("User", foreign_keys=[ops_manager_id])
    admin_user = relationship("User", foreign_keys=[admin_actioned_by])
    created_user = relationship("User", foreign_keys=[created_user_id])
