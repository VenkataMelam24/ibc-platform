"""roster cover requests

Revision ID: 202604270002
Revises: 202604270001
Create Date: 2026-04-27
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "202604270002"
down_revision: str | None = "202604270001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "roster_cover_requests",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("source_branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("target_branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("roster_entry_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("requested_staff_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("original_staff_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("role_name", sa.String(length=100), nullable=False),
        sa.Column("week_start", sa.Date(), nullable=False),
        sa.Column("day_of_week", sa.String(length=3), nullable=False),
        sa.Column("shift_start", sa.Time(), nullable=False),
        sa.Column("shift_end", sa.Time(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("requested_by_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("status", sa.String(length=50), server_default="PENDING", nullable=False),
        sa.Column("staff_decision", sa.String(length=20), nullable=True),
        sa.Column("staff_decision_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("staff_decision_note", sa.Text(), nullable=True),
        sa.Column("home_manager_decision", sa.String(length=20), nullable=True),
        sa.Column("home_manager_decision_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("home_manager_decision_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("home_manager_decision_note", sa.Text(), nullable=True),
        sa.Column("ops_decision", sa.String(length=20), nullable=True),
        sa.Column("ops_decision_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("ops_decision_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("ops_decision_note", sa.Text(), nullable=True),
        sa.Column("applied_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["home_manager_decision_by"],
            ["users.id"],
            name=op.f("fk_roster_cover_requests_home_manager_decision_by_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["ops_decision_by"],
            ["users.id"],
            name=op.f("fk_roster_cover_requests_ops_decision_by_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["original_staff_id"],
            ["users.id"],
            name=op.f("fk_roster_cover_requests_original_staff_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["requested_by_id"],
            ["users.id"],
            name=op.f("fk_roster_cover_requests_requested_by_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["requested_staff_id"],
            ["users.id"],
            name=op.f("fk_roster_cover_requests_requested_staff_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["roster_entry_id"],
            ["roster_entries.id"],
            name=op.f("fk_roster_cover_requests_roster_entry_id_roster_entries"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["source_branch_id"],
            ["branches.id"],
            name=op.f("fk_roster_cover_requests_source_branch_id_branches"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["target_branch_id"],
            ["branches.id"],
            name=op.f("fk_roster_cover_requests_target_branch_id_branches"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_roster_cover_requests")),
    )
    op.create_index(
        "ix_roster_cover_requests_source_branch_id",
        "roster_cover_requests",
        ["source_branch_id"],
    )
    op.create_index(
        "ix_roster_cover_requests_target_branch_id",
        "roster_cover_requests",
        ["target_branch_id"],
    )
    op.create_index(
        "ix_roster_cover_requests_roster_entry_id",
        "roster_cover_requests",
        ["roster_entry_id"],
    )
    op.create_index(
        "ix_roster_cover_requests_requested_staff_id",
        "roster_cover_requests",
        ["requested_staff_id"],
    )
    op.create_index(
        "ix_roster_cover_requests_status",
        "roster_cover_requests",
        ["status"],
    )


def downgrade() -> None:
    op.drop_index("ix_roster_cover_requests_status", table_name="roster_cover_requests")
    op.drop_index(
        "ix_roster_cover_requests_requested_staff_id",
        table_name="roster_cover_requests",
    )
    op.drop_index(
        "ix_roster_cover_requests_roster_entry_id",
        table_name="roster_cover_requests",
    )
    op.drop_index(
        "ix_roster_cover_requests_target_branch_id",
        table_name="roster_cover_requests",
    )
    op.drop_index(
        "ix_roster_cover_requests_source_branch_id",
        table_name="roster_cover_requests",
    )
    op.drop_table("roster_cover_requests")
