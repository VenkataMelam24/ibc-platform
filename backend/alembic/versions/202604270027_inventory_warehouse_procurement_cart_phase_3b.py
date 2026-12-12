"""inventory warehouse procurement cart phase 3b

Revision ID: 202604270027
Revises: 202604270026
Create Date: 2026-04-27
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision: str = "202604270027"
down_revision: str | None = "202604270026"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "warehouse_procurement_carts",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("status", sa.String(length=30), server_default="ACTIVE", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_warehouse_procurement_carts_user_id",
        "warehouse_procurement_carts",
        ["user_id"],
    )
    op.create_index(
        "ix_warehouse_procurement_carts_status",
        "warehouse_procurement_carts",
        ["status"],
    )

    op.create_table(
        "warehouse_procurement_cart_items",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("cart_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("warehouse_product_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("vendor_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("vendor_price_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("unit_price", sa.Numeric(12, 2), nullable=False),
        sa.Column("currency", sa.String(length=3), server_default="EUR", nullable=False),
        sa.Column("line_total", sa.Numeric(12, 2), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["cart_id"], ["warehouse_procurement_carts.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["vendor_id"], ["inventory_vendors.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["vendor_price_id"], ["inventory_vendor_product_prices.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["warehouse_product_id"], ["warehouse_products.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "cart_id",
            "warehouse_product_id",
            "vendor_id",
            name="uq_warehouse_procurement_cart_item_product_vendor",
        ),
    )
    op.create_index(
        "ix_warehouse_procurement_cart_items_cart_id",
        "warehouse_procurement_cart_items",
        ["cart_id"],
    )
    op.create_index(
        "ix_warehouse_procurement_cart_items_warehouse_product_id",
        "warehouse_procurement_cart_items",
        ["warehouse_product_id"],
    )
    op.create_index(
        "ix_warehouse_procurement_cart_items_vendor_id",
        "warehouse_procurement_cart_items",
        ["vendor_id"],
    )
    op.create_index(
        "ix_warehouse_procurement_cart_items_vendor_price_id",
        "warehouse_procurement_cart_items",
        ["vendor_price_id"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_warehouse_procurement_cart_items_vendor_price_id",
        table_name="warehouse_procurement_cart_items",
    )
    op.drop_index(
        "ix_warehouse_procurement_cart_items_vendor_id",
        table_name="warehouse_procurement_cart_items",
    )
    op.drop_index(
        "ix_warehouse_procurement_cart_items_warehouse_product_id",
        table_name="warehouse_procurement_cart_items",
    )
    op.drop_index(
        "ix_warehouse_procurement_cart_items_cart_id",
        table_name="warehouse_procurement_cart_items",
    )
    op.drop_table("warehouse_procurement_cart_items")
    op.drop_index("ix_warehouse_procurement_carts_status", table_name="warehouse_procurement_carts")
    op.drop_index("ix_warehouse_procurement_carts_user_id", table_name="warehouse_procurement_carts")
    op.drop_table("warehouse_procurement_carts")
