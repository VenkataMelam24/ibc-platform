"""staff availability

Revision ID: 202604240005
Revises: 202604240004
Create Date: 2026-04-24
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "202604240005"
down_revision: str | None = "202604240004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "staff_availability",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("staff_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("week_start_date", sa.Date(), nullable=False),
        sa.Column("day_of_week", sa.Integer(), nullable=False),
        sa.Column("is_available", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("preferred_start_time", sa.Time(), nullable=True),
        sa.Column("preferred_end_time", sa.Time(), nullable=True),
        sa.Column(
            "is_day_off_requested",
            sa.Boolean(),
            server_default="false",
            nullable=False,
        ),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=True),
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
            name=op.f("fk_staff_availability_branch_id_branches"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["staff_user_id"],
            ["users.id"],
            name=op.f("fk_staff_availability_staff_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_staff_availability")),
        sa.UniqueConstraint(
            "staff_user_id",
            "branch_id",
            "week_start_date",
            "day_of_week",
            name="uq_staff_availability_staff_branch_week_day",
        ),
    )
    op.create_index(
        "ix_staff_availability_branch_week",
        "staff_availability",
        ["branch_id", "week_start_date"],
    )
    op.create_index(
        "ix_staff_availability_staff_week",
        "staff_availability",
        ["staff_user_id", "week_start_date"],
    )


def downgrade() -> None:
    op.drop_index("ix_staff_availability_staff_week", table_name="staff_availability")
    op.drop_index("ix_staff_availability_branch_week", table_name="staff_availability")
    op.drop_table("staff_availability")
