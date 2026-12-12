"""branch direct procurement: add branch_id to warehouse_vendor_purchase_orders

Revision ID: 202506200001
Revises: 202605200001
Create Date: 2026-06-20 00:00:00.000000
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision: str = "202506200001"
down_revision: str | None = "202605200001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "warehouse_vendor_purchase_orders",
        sa.Column("branch_id", UUID(as_uuid=True), sa.ForeignKey("branches.id", ondelete="RESTRICT"), nullable=True),
    )
    op.create_index(
        "ix_warehouse_vendor_purchase_orders_branch_id",
        "warehouse_vendor_purchase_orders",
        ["branch_id"],
    )


def downgrade() -> None:
    op.drop_index("ix_warehouse_vendor_purchase_orders_branch_id", table_name="warehouse_vendor_purchase_orders")
    op.drop_column("warehouse_vendor_purchase_orders", "branch_id")
