"""branch timezone

Revision ID: 202604270003
Revises: 202604270002
Create Date: 2026-04-27
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa


revision: str = "202604270003"
down_revision: str | None = "202604270002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "branches",
        sa.Column(
            "timezone",
            sa.String(length=100),
            server_default="Europe/Berlin",
            nullable=False,
        ),
    )
    op.execute("UPDATE branches SET timezone = 'Europe/Berlin' WHERE timezone IS NULL")


def downgrade() -> None:
    op.drop_column("branches", "timezone")
