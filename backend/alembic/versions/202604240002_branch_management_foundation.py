"""branch management foundation

Revision ID: 202604240002
Revises: 202604240001
Create Date: 2026-04-24
"""

from collections.abc import Sequence
import uuid

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "202604240002"
down_revision: str | None = "202604240001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("branches", sa.Column("phone", sa.String(length=50), nullable=True))
    op.add_column("branches", sa.Column("email", sa.String(length=255), nullable=True))
    op.add_column("branches", sa.Column("google_maps_url", sa.Text(), nullable=True))
    op.add_column("branches", sa.Column("opening_date", sa.Date(), nullable=True))
    op.add_column(
        "branches",
        sa.Column("monthly_rent", sa.Numeric(precision=12, scale=2), nullable=True),
    )
    op.add_column(
        "branches",
        sa.Column(
            "monthly_fixed_cost_estimate",
            sa.Numeric(precision=12, scale=2),
            nullable=True,
        ),
    )
    op.add_column(
        "branches",
        sa.Column(
            "branch_type",
            sa.String(length=50),
            server_default="IBC_OPERATED",
            nullable=False,
        ),
    )
    op.add_column("branches", sa.Column("internal_notes", sa.Text(), nullable=True))

    op.create_table(
        "branch_opening_hours",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("day_of_week", sa.Integer(), nullable=False),
        sa.Column("is_closed", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("opening_time", sa.Time(), nullable=True),
        sa.Column("closing_time", sa.Time(), nullable=True),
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
            name=op.f("fk_branch_opening_hours_branch_id_branches"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_branch_opening_hours")),
        sa.UniqueConstraint(
            "branch_id",
            "day_of_week",
            name="uq_branch_opening_hours_branch_id_day_of_week",
        ),
    )
    branch_opening_hours = sa.table(
        "branch_opening_hours",
        sa.column("id"),
        sa.column("branch_id"),
        sa.column("day_of_week"),
        sa.column("is_closed"),
    )
    branch_ids = op.get_bind().execute(sa.text("SELECT id FROM branches")).scalars().all()
    if branch_ids:
        op.bulk_insert(
            branch_opening_hours,
            [
                {
                    "id": uuid.uuid4(),
                    "branch_id": branch_id,
                    "day_of_week": day_of_week,
                    "is_closed": False,
                }
                for branch_id in branch_ids
                for day_of_week in range(1, 8)
            ],
        )


def downgrade() -> None:
    op.drop_table("branch_opening_hours")
    op.drop_column("branches", "internal_notes")
    op.drop_column("branches", "branch_type")
    op.drop_column("branches", "monthly_fixed_cost_estimate")
    op.drop_column("branches", "monthly_rent")
    op.drop_column("branches", "opening_date")
    op.drop_column("branches", "google_maps_url")
    op.drop_column("branches", "email")
    op.drop_column("branches", "phone")
