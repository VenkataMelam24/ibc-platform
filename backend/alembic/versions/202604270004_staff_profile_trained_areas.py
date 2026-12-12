"""staff profile trained areas

Revision ID: 202604270004
Revises: 202604270003
Create Date: 2026-04-27
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = "202604270004"
down_revision: str | None = "202604270003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("staff_profiles", sa.Column("trained_areas", sa.JSON(), nullable=True))
    op.execute(
        """
        UPDATE staff_profiles
        SET trained_areas = json_build_array(trained_area)
        WHERE trained_area IS NOT NULL
          AND trained_area <> ''
          AND trained_areas IS NULL
        """,
    )


def downgrade() -> None:
    op.drop_column("staff_profiles", "trained_areas")
