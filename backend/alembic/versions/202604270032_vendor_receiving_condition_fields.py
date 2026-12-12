"""vendor receiving condition fields

Revision ID: 202604270032
Revises: 202604270031
Create Date: 2026-05-08
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = "202604270032"
down_revision: str | None = "202604270031"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "warehouse_vendor_receiving_lines",
        sa.Column("rejected_quantity", sa.Integer(), server_default="0", nullable=False),
    )
    op.add_column(
        "warehouse_vendor_receiving_lines",
        sa.Column("rejection_reason", sa.String(length=80), nullable=True),
    )
    op.add_column(
        "warehouse_vendor_receiving_lines",
        sa.Column("rejection_note", sa.Text(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("warehouse_vendor_receiving_lines", "rejection_note")
    op.drop_column("warehouse_vendor_receiving_lines", "rejection_reason")
    op.drop_column("warehouse_vendor_receiving_lines", "rejected_quantity")
