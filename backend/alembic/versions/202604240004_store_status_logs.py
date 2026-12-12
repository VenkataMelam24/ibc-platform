"""store status logs

Revision ID: 202604240004
Revises: 202604240003
Create Date: 2026-04-24
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "202604240004"
down_revision: str | None = "202604240003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    store_status_action = postgresql.ENUM(
        "OPENED",
        "CLOSED",
        name="store_status_action",
        create_type=False,
    )
    postgresql.ENUM(
        "OPENED",
        "CLOSED",
        name="store_status_action",
    ).create(op.get_bind(), checkfirst=True)

    op.create_table(
        "store_status_logs",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("action", store_status_action, nullable=False),
        sa.Column(
            "action_time",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("performed_by_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["branch_id"],
            ["branches.id"],
            name=op.f("fk_store_status_logs_branch_id_branches"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["performed_by_user_id"],
            ["users.id"],
            name=op.f("fk_store_status_logs_performed_by_user_id_users"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_store_status_logs")),
    )
    op.create_index(
        "ix_store_status_logs_branch_action_time",
        "store_status_logs",
        ["branch_id", "action_time"],
    )


def downgrade() -> None:
    op.drop_index("ix_store_status_logs_branch_action_time", table_name="store_status_logs")
    op.drop_table("store_status_logs")
    postgresql.ENUM(name="store_status_action").drop(op.get_bind(), checkfirst=True)
