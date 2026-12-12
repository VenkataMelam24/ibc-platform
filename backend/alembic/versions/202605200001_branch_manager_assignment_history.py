"""branch manager assignment history

Revision ID: 202605200001
Revises: 202605190001
Create Date: 2026-05-20
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision: str = "202605200001"
down_revision: str | None = "202605190001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "branch_manager_assignment_history",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "role_type",
            sa.String(length=50),
            server_default="PRIMARY_MANAGER",
            nullable=False,
        ),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("end_date", sa.Date(), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("assigned_by_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("assigned_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ended_by_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(["assigned_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["ended_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_branch_manager_assignment_history_branch_id",
        "branch_manager_assignment_history",
        ["branch_id"],
    )
    op.create_index(
        "ix_branch_manager_assignment_history_is_active",
        "branch_manager_assignment_history",
        ["is_active"],
    )
    op.create_index(
        "ix_branch_manager_assignment_history_start_date",
        "branch_manager_assignment_history",
        ["start_date"],
    )
    op.create_index(
        "ix_branch_manager_assignment_history_user_id",
        "branch_manager_assignment_history",
        ["user_id"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_branch_manager_assignment_history_user_id",
        table_name="branch_manager_assignment_history",
    )
    op.drop_index(
        "ix_branch_manager_assignment_history_start_date",
        table_name="branch_manager_assignment_history",
    )
    op.drop_index(
        "ix_branch_manager_assignment_history_is_active",
        table_name="branch_manager_assignment_history",
    )
    op.drop_index(
        "ix_branch_manager_assignment_history_branch_id",
        table_name="branch_manager_assignment_history",
    )
    op.drop_table("branch_manager_assignment_history")
