"""direct hire requests

Revision ID: 202604250003
Revises: 202604250002
Create Date: 2026-04-25
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "202604250003"
down_revision: str | None = "202604250002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "hire_requests",
        sa.Column(
            "source",
            sa.String(length=50),
            server_default="BRANCH_REQUEST",
            nullable=False,
        ),
    )
    op.add_column(
        "hire_requests",
        sa.Column("created_by_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.add_column(
        "hire_requests",
        sa.Column("created_by_role", sa.String(length=50), nullable=True),
    )
    op.create_foreign_key(
        op.f("fk_hire_requests_created_by_id_users"),
        "hire_requests",
        "users",
        ["created_by_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.alter_column(
        "hire_requests",
        "branch_manager_id",
        existing_type=postgresql.UUID(as_uuid=True),
        nullable=True,
    )
    op.create_index(
        "ix_hire_requests_created_by_id",
        "hire_requests",
        ["created_by_id"],
    )
    op.create_index(
        "ix_hire_requests_created_user_id",
        "hire_requests",
        ["created_user_id"],
    )
    op.create_index("ix_hire_requests_source", "hire_requests", ["source"])


def downgrade() -> None:
    op.drop_index("ix_hire_requests_source", table_name="hire_requests")
    op.drop_index("ix_hire_requests_created_user_id", table_name="hire_requests")
    op.drop_index("ix_hire_requests_created_by_id", table_name="hire_requests")
    op.alter_column(
        "hire_requests",
        "branch_manager_id",
        existing_type=postgresql.UUID(as_uuid=True),
        nullable=False,
    )
    op.drop_constraint(
        op.f("fk_hire_requests_created_by_id_users"),
        "hire_requests",
        type_="foreignkey",
    )
    op.drop_column("hire_requests", "created_by_role")
    op.drop_column("hire_requests", "created_by_id")
    op.drop_column("hire_requests", "source")
