"""add profile image url to users

Revision ID: 202605190001
Revises: 202604270041
Create Date: 2026-05-19
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = "202605190001"
down_revision: str | None = "202604270041"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    column_names = {column["name"] for column in inspector.get_columns("users")}
    if "profile_image_url" not in column_names:
        op.add_column(
            "users",
            sa.Column("profile_image_url", sa.String(length=500), nullable=True),
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    column_names = {column["name"] for column in inspector.get_columns("users")}
    if "profile_image_url" in column_names:
        op.drop_column("users", "profile_image_url")
