"""warehouse vendor procurement setup

Revision ID: 202604270024
Revises: 202604270023
Create Date: 2026-04-27
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision: str = "202604270024"
down_revision: str | None = "202604270023"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "inventory_vendors",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("vendor_name", sa.String(length=255), nullable=False),
        sa.Column("contact_person", sa.String(length=255), nullable=True),
        sa.Column("phone", sa.String(length=50), nullable=True),
        sa.Column("email", sa.String(length=255), nullable=True),
        sa.Column("address", sa.Text(), nullable=True),
        sa.Column("tax_number", sa.String(length=100), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("updated_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["created_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["updated_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_inventory_vendors_vendor_name", "inventory_vendors", ["vendor_name"])
    op.create_index("ix_inventory_vendors_is_active", "inventory_vendors", ["is_active"])

    op.create_table(
        "inventory_vendor_product_prices",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("vendor_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("item_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("unit_price", sa.Numeric(12, 2), nullable=False),
        sa.Column("currency", sa.String(length=3), server_default="EUR", nullable=False),
        sa.Column("min_order_quantity", sa.Numeric(10, 2), nullable=True),
        sa.Column("lead_time_days", sa.Integer(), nullable=True),
        sa.Column("effective_from", sa.Date(), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("updated_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["created_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["item_id"], ["inventory_items.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["updated_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["vendor_id"], ["inventory_vendors.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "vendor_id",
            "item_id",
            name="uq_inventory_vendor_product_prices_vendor_item",
        ),
    )
    op.create_index(
        "ix_inventory_vendor_product_prices_vendor_id",
        "inventory_vendor_product_prices",
        ["vendor_id"],
    )
    op.create_index(
        "ix_inventory_vendor_product_prices_item_id",
        "inventory_vendor_product_prices",
        ["item_id"],
    )
    op.create_index(
        "ix_inventory_vendor_product_prices_is_active",
        "inventory_vendor_product_prices",
        ["is_active"],
    )
    op.create_index(
        "ix_inventory_vendor_product_prices_updated_at",
        "inventory_vendor_product_prices",
        ["updated_at"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_inventory_vendor_product_prices_updated_at",
        table_name="inventory_vendor_product_prices",
    )
    op.drop_index(
        "ix_inventory_vendor_product_prices_is_active",
        table_name="inventory_vendor_product_prices",
    )
    op.drop_index(
        "ix_inventory_vendor_product_prices_item_id",
        table_name="inventory_vendor_product_prices",
    )
    op.drop_index(
        "ix_inventory_vendor_product_prices_vendor_id",
        table_name="inventory_vendor_product_prices",
    )
    op.drop_table("inventory_vendor_product_prices")
    op.drop_index("ix_inventory_vendors_is_active", table_name="inventory_vendors")
    op.drop_index("ix_inventory_vendors_vendor_name", table_name="inventory_vendors")
    op.drop_table("inventory_vendors")
