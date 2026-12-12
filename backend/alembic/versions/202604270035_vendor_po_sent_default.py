"""vendor po sent default

Revision ID: 202604270035
Revises: 202604270034
Create Date: 2026-05-08
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = "202604270035"
down_revision: str | None = "202604270034"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        """
        UPDATE warehouse_vendor_purchase_orders
        SET status = 'SENT'
        WHERE status = 'DRAFT'
        """
    )
    op.alter_column(
        "warehouse_vendor_purchase_orders",
        "status",
        existing_type=sa.String(length=30),
        server_default="SENT",
        existing_nullable=False,
    )


def downgrade() -> None:
    op.alter_column(
        "warehouse_vendor_purchase_orders",
        "status",
        existing_type=sa.String(length=30),
        server_default="DRAFT",
        existing_nullable=False,
    )
