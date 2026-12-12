"""inventory replenishment waiting arrival

Revision ID: 202604270016
Revises: 202604270015
Create Date: 2026-04-27
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = "202604270016"
down_revision: str | None = "202604270015"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "branch_replenishment_cart_items",
        sa.Column("waiting_for_arrival_units", sa.Integer(), server_default="0", nullable=False),
    )
    op.add_column(
        "branch_replenishment_cart_items",
        sa.Column("waiting_for_arrival_quantity", sa.Numeric(10, 2), server_default="0", nullable=False),
    )
    op.add_column(
        "branch_replenishment_cart_items",
        sa.Column("effective_quantity", sa.Numeric(10, 2), server_default="0", nullable=False),
    )
    op.add_column(
        "branch_replenishment_cart_items",
        sa.Column("waiting_order_refs", sa.JSON(), nullable=True),
    )
    op.execute(
        """
        UPDATE branch_replenishment_cart_items
        SET effective_quantity = COALESCE(current_quantity, 0)
        WHERE effective_quantity = 0
        """
    )


def downgrade() -> None:
    op.drop_column("branch_replenishment_cart_items", "waiting_order_refs")
    op.drop_column("branch_replenishment_cart_items", "effective_quantity")
    op.drop_column("branch_replenishment_cart_items", "waiting_for_arrival_quantity")
    op.drop_column("branch_replenishment_cart_items", "waiting_for_arrival_units")
