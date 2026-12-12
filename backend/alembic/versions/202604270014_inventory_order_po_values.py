"""inventory order po values

Revision ID: 202604270014
Revises: 202604270013
Create Date: 2026-04-27
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = "202604270014"
down_revision: str | None = "202604270013"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "inventory_orders",
        sa.Column("total_po_value", sa.Numeric(12, 2), server_default="0", nullable=False),
    )
    op.add_column(
        "inventory_orders",
        sa.Column("currency", sa.String(length=3), server_default="EUR", nullable=False),
    )
    op.add_column(
        "inventory_order_items",
        sa.Column("unit_price", sa.Numeric(10, 2), nullable=True),
    )
    op.add_column(
        "inventory_order_items",
        sa.Column("line_total", sa.Numeric(12, 2), server_default="0", nullable=False),
    )
    op.add_column(
        "inventory_order_items",
        sa.Column("currency", sa.String(length=3), server_default="EUR", nullable=False),
    )


def downgrade() -> None:
    op.drop_column("inventory_order_items", "currency")
    op.drop_column("inventory_order_items", "line_total")
    op.drop_column("inventory_order_items", "unit_price")
    op.drop_column("inventory_orders", "currency")
    op.drop_column("inventory_orders", "total_po_value")
