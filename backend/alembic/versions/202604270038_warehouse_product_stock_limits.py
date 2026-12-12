"""warehouse product stock limits

Revision ID: 202604270038
Revises: 202604270037
Create Date: 2026-05-10
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = "202604270038"
down_revision: str | None = "202604270037"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "warehouse_products",
        sa.Column("min_stock", sa.Numeric(10, 2), nullable=True),
    )
    op.add_column(
        "warehouse_products",
        sa.Column("reorder_point", sa.Numeric(10, 2), nullable=True),
    )
    op.add_column(
        "warehouse_products",
        sa.Column("max_stock", sa.Numeric(10, 2), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("warehouse_products", "max_stock")
    op.drop_column("warehouse_products", "reorder_point")
    op.drop_column("warehouse_products", "min_stock")
