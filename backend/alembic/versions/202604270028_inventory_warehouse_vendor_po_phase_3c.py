"""inventory warehouse vendor po phase 3c

Revision ID: 202604270028
Revises: 202604270027
Create Date: 2026-05-05
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision: str = "202604270028"
down_revision: str | None = "202604270027"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "warehouse_vendor_purchase_orders",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("po_number", sa.String(length=64), nullable=False),
        sa.Column("vendor_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_by_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("status", sa.String(length=30), server_default="DRAFT", nullable=False),
        sa.Column("currency", sa.String(length=3), server_default="EUR", nullable=False),
        sa.Column("total_value", sa.Numeric(12, 2), server_default="0", nullable=False),
        sa.Column("total_quantity", sa.Integer(), server_default="0", nullable=False),
        sa.Column("item_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["created_by_id"], ["users.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["vendor_id"], ["inventory_vendors.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("po_number"),
    )
    op.create_index(
        "ix_warehouse_vendor_purchase_orders_po_number",
        "warehouse_vendor_purchase_orders",
        ["po_number"],
    )
    op.create_index(
        "ix_warehouse_vendor_purchase_orders_vendor_id",
        "warehouse_vendor_purchase_orders",
        ["vendor_id"],
    )
    op.create_index(
        "ix_warehouse_vendor_purchase_orders_status",
        "warehouse_vendor_purchase_orders",
        ["status"],
    )
    op.create_index(
        "ix_warehouse_vendor_purchase_orders_created_at",
        "warehouse_vendor_purchase_orders",
        ["created_at"],
    )

    op.create_table(
        "warehouse_vendor_purchase_order_items",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("purchase_order_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("warehouse_product_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("vendor_price_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("product_name_snapshot", sa.String(length=255), nullable=False),
        sa.Column("display_name_snapshot", sa.String(length=255), nullable=True),
        sa.Column("pack_type_snapshot", sa.String(length=50), nullable=False),
        sa.Column("quantity_per_pack_snapshot", sa.Numeric(10, 2), nullable=False),
        sa.Column("quantity_unit_snapshot", sa.String(length=30), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("unit_price", sa.Numeric(12, 2), nullable=False),
        sa.Column("currency", sa.String(length=3), server_default="EUR", nullable=False),
        sa.Column("line_total", sa.Numeric(12, 2), nullable=False),
        sa.Column("received_quantity", sa.Integer(), server_default="0", nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["purchase_order_id"], ["warehouse_vendor_purchase_orders.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["vendor_price_id"], ["inventory_vendor_product_prices.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["warehouse_product_id"], ["warehouse_products.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_warehouse_vendor_purchase_order_items_purchase_order_id",
        "warehouse_vendor_purchase_order_items",
        ["purchase_order_id"],
    )
    op.create_index(
        "ix_warehouse_vendor_purchase_order_items_warehouse_product_id",
        "warehouse_vendor_purchase_order_items",
        ["warehouse_product_id"],
    )
    op.create_index(
        "ix_warehouse_vendor_purchase_order_items_vendor_price_id",
        "warehouse_vendor_purchase_order_items",
        ["vendor_price_id"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_warehouse_vendor_purchase_order_items_vendor_price_id",
        table_name="warehouse_vendor_purchase_order_items",
    )
    op.drop_index(
        "ix_warehouse_vendor_purchase_order_items_warehouse_product_id",
        table_name="warehouse_vendor_purchase_order_items",
    )
    op.drop_index(
        "ix_warehouse_vendor_purchase_order_items_purchase_order_id",
        table_name="warehouse_vendor_purchase_order_items",
    )
    op.drop_table("warehouse_vendor_purchase_order_items")
    op.drop_index(
        "ix_warehouse_vendor_purchase_orders_created_at",
        table_name="warehouse_vendor_purchase_orders",
    )
    op.drop_index(
        "ix_warehouse_vendor_purchase_orders_status",
        table_name="warehouse_vendor_purchase_orders",
    )
    op.drop_index(
        "ix_warehouse_vendor_purchase_orders_vendor_id",
        table_name="warehouse_vendor_purchase_orders",
    )
    op.drop_index(
        "ix_warehouse_vendor_purchase_orders_po_number",
        table_name="warehouse_vendor_purchase_orders",
    )
    op.drop_table("warehouse_vendor_purchase_orders")
