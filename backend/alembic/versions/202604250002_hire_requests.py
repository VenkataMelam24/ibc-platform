"""hire requests

Revision ID: 202604250002
Revises: 202604250001
Create Date: 2026-04-25
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "202604250002"
down_revision: str | None = "202604250001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "hire_requests",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("branch_manager_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("candidate_name", sa.String(length=255), nullable=False),
        sa.Column("candidate_email", sa.String(length=255), nullable=False),
        sa.Column("candidate_phone", sa.String(length=50), nullable=True),
        sa.Column("status", sa.String(length=50), nullable=False),
        sa.Column("ops_manager_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("ops_decision_note", sa.Text(), nullable=True),
        sa.Column("ops_reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("admin_actioned_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("admin_actioned_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("generated_invite_link", sa.Text(), nullable=True),
        sa.Column("generated_otp", sa.String(length=20), nullable=True),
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
            ["admin_actioned_by"],
            ["users.id"],
            name=op.f("fk_hire_requests_admin_actioned_by_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["branch_id"],
            ["branches.id"],
            name=op.f("fk_hire_requests_branch_id_branches"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["branch_manager_id"],
            ["users.id"],
            name=op.f("fk_hire_requests_branch_manager_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["created_user_id"],
            ["users.id"],
            name=op.f("fk_hire_requests_created_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["ops_manager_id"],
            ["users.id"],
            name=op.f("fk_hire_requests_ops_manager_id_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_hire_requests")),
    )
    op.create_index("ix_hire_requests_branch_id", "hire_requests", ["branch_id"])
    op.create_index(
        "ix_hire_requests_branch_manager_id",
        "hire_requests",
        ["branch_manager_id"],
    )
    op.create_index(
        "ix_hire_requests_candidate_email",
        "hire_requests",
        ["candidate_email"],
    )
    op.create_index("ix_hire_requests_status", "hire_requests", ["status"])
    op.create_index("ix_hire_requests_created_at", "hire_requests", ["created_at"])


def downgrade() -> None:
    op.drop_index("ix_hire_requests_created_at", table_name="hire_requests")
    op.drop_index("ix_hire_requests_status", table_name="hire_requests")
    op.drop_index("ix_hire_requests_candidate_email", table_name="hire_requests")
    op.drop_index("ix_hire_requests_branch_manager_id", table_name="hire_requests")
    op.drop_index("ix_hire_requests_branch_id", table_name="hire_requests")
    op.drop_table("hire_requests")
