"""warehouse auto reorder cart

Revision ID: 202604270039
Revises: 202604270038
Create Date: 2026-05-10
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = "202604270039"
down_revision: str | None = "202604270038"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "warehouse_procurement_cart_items",
        sa.Column("source", sa.String(length=50), server_default="manual", nullable=False),
    )
    op.add_column(
        "warehouse_procurement_cart_items",
        sa.Column("generated_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index(
        "ix_warehouse_procurement_cart_items_source",
        "warehouse_procurement_cart_items",
        ["source"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_warehouse_procurement_cart_items_source",
        table_name="warehouse_procurement_cart_items",
    )
    op.drop_column("warehouse_procurement_cart_items", "generated_at")
    op.drop_column("warehouse_procurement_cart_items", "source")
