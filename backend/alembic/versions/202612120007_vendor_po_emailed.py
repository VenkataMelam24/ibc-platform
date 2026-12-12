"""warehouse_vendor_purchase_orders: when the PO was emailed to the vendor, and to whom

Revision ID: 202612120007
Revises: 202612120006
"""

import sqlalchemy as sa
from alembic import op

revision = "202612120007"
down_revision = "202612120006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("warehouse_vendor_purchase_orders", sa.Column("vendor_emailed_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("warehouse_vendor_purchase_orders", sa.Column("vendor_emailed_to", sa.String(length=255), nullable=True))


def downgrade() -> None:
    op.drop_column("warehouse_vendor_purchase_orders", "vendor_emailed_to")
    op.drop_column("warehouse_vendor_purchase_orders", "vendor_emailed_at")
