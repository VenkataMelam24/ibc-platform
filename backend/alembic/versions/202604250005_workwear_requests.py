"""workwear requests

Revision ID: 202604250005
Revises: 202604250004
Create Date: 2026-04-25
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "202604250005"
down_revision: str | None = "202604250004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "workwear_requests",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("staff_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("item_type", sa.String(length=100), nullable=False),
        sa.Column("size", sa.String(length=50), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=50), server_default="PENDING", nullable=False),
        sa.Column("reviewed_by_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("review_note", sa.Text(), nullable=True),
        sa.Column("fulfilled_at", sa.DateTime(timezone=True), nullable=True),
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
            ["branch_id"],
            ["branches.id"],
            name=op.f("fk_workwear_requests_branch_id_branches"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["reviewed_by_user_id"],
            ["users.id"],
            name=op.f("fk_workwear_requests_reviewed_by_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["staff_user_id"],
            ["users.id"],
            name=op.f("fk_workwear_requests_staff_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_workwear_requests")),
    )
    op.create_index(
        "ix_workwear_requests_staff_user_id",
        "workwear_requests",
        ["staff_user_id"],
    )
    op.create_index(
        "ix_workwear_requests_branch_id",
        "workwear_requests",
        ["branch_id"],
    )
    op.create_index("ix_workwear_requests_status", "workwear_requests", ["status"])
    op.create_index(
        "ix_workwear_requests_created_at",
        "workwear_requests",
        ["created_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_workwear_requests_created_at", table_name="workwear_requests")
    op.drop_index("ix_workwear_requests_status", table_name="workwear_requests")
    op.drop_index("ix_workwear_requests_branch_id", table_name="workwear_requests")
    op.drop_index("ix_workwear_requests_staff_user_id", table_name="workwear_requests")
    op.drop_table("workwear_requests")
