"""warehouse master inventory setup

Revision ID: 202604270025
Revises: 202604270024
Create Date: 2026-04-27
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision: str = "202604270025"
down_revision: str | None = "202604270024"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "warehouse_products",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("product_name", sa.String(length=255), nullable=False),
        sa.Column("display_name", sa.String(length=255), nullable=False),
        sa.Column("pack_type", sa.String(length=50), nullable=False),
        sa.Column("quantity_per_pack", sa.Numeric(10, 2), nullable=False),
        sa.Column("quantity_unit", sa.String(length=30), nullable=False),
        sa.Column("category", sa.String(length=100), nullable=True),
        sa.Column("image_url", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("created_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("updated_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["created_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["updated_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("display_name"),
    )
    op.create_index("ix_warehouse_products_product_name", "warehouse_products", ["product_name"])
    op.create_index("ix_warehouse_products_display_name", "warehouse_products", ["display_name"])
    op.create_index("ix_warehouse_products_is_active", "warehouse_products", ["is_active"])

    op.create_table(
        "warehouse_product_aliases",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("product_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("alias_name", sa.String(length=255), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("created_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("updated_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["created_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["product_id"], ["warehouse_products.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["updated_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "product_id",
            "alias_name",
            name="uq_warehouse_product_alias_product_alias",
        ),
    )
    op.create_index(
        "ix_warehouse_product_aliases_product_id",
        "warehouse_product_aliases",
        ["product_id"],
    )
    op.create_index(
        "ix_warehouse_product_aliases_alias_name",
        "warehouse_product_aliases",
        ["alias_name"],
    )
    op.create_index(
        "ix_warehouse_product_aliases_is_active",
        "warehouse_product_aliases",
        ["is_active"],
    )

    op.alter_column(
        "inventory_vendor_product_prices",
        "item_id",
        existing_type=postgresql.UUID(as_uuid=True),
        nullable=True,
    )
    op.add_column(
        "inventory_vendor_product_prices",
        sa.Column("warehouse_product_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_foreign_key(
        "fk_inventory_vendor_prices_warehouse_product_id",
        "inventory_vendor_product_prices",
        "warehouse_products",
        ["warehouse_product_id"],
        ["id"],
        ondelete="CASCADE",
    )
    op.create_unique_constraint(
        "uq_inventory_vendor_product_prices_vendor_warehouse_product",
        "inventory_vendor_product_prices",
        ["vendor_id", "warehouse_product_id"],
    )
    op.create_index(
        "ix_inventory_vendor_product_prices_warehouse_product_id",
        "inventory_vendor_product_prices",
        ["warehouse_product_id"],
    )

    op.create_table(
        "inventory_vendor_price_history",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("vendor_price_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("warehouse_product_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("vendor_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("old_price", sa.Numeric(12, 2), nullable=True),
        sa.Column("new_price", sa.Numeric(12, 2), nullable=False),
        sa.Column("currency", sa.String(length=3), nullable=False),
        sa.Column("source", sa.String(length=40), nullable=False),
        sa.Column("changed_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("changed_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["changed_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(
            ["vendor_price_id"],
            ["inventory_vendor_product_prices.id"],
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(["vendor_id"], ["inventory_vendors.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["warehouse_product_id"],
            ["warehouse_products.id"],
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_inventory_vendor_price_history_vendor_price_id",
        "inventory_vendor_price_history",
        ["vendor_price_id"],
    )
    op.create_index(
        "ix_inventory_vendor_price_history_warehouse_product_id",
        "inventory_vendor_price_history",
        ["warehouse_product_id"],
    )
    op.create_index(
        "ix_inventory_vendor_price_history_vendor_id",
        "inventory_vendor_price_history",
        ["vendor_id"],
    )
    op.create_index(
        "ix_inventory_vendor_price_history_changed_at",
        "inventory_vendor_price_history",
        ["changed_at"],
    )
    op.create_index(
        "ix_inventory_vendor_price_history_source",
        "inventory_vendor_price_history",
        ["source"],
    )


def downgrade() -> None:
    op.drop_index("ix_inventory_vendor_price_history_source", table_name="inventory_vendor_price_history")
    op.drop_index("ix_inventory_vendor_price_history_changed_at", table_name="inventory_vendor_price_history")
    op.drop_index("ix_inventory_vendor_price_history_vendor_id", table_name="inventory_vendor_price_history")
    op.drop_index(
        "ix_inventory_vendor_price_history_warehouse_product_id",
        table_name="inventory_vendor_price_history",
    )
    op.drop_index(
        "ix_inventory_vendor_price_history_vendor_price_id",
        table_name="inventory_vendor_price_history",
    )
    op.drop_table("inventory_vendor_price_history")

    op.drop_index(
        "ix_inventory_vendor_product_prices_warehouse_product_id",
        table_name="inventory_vendor_product_prices",
    )
    op.drop_constraint(
        "uq_inventory_vendor_product_prices_vendor_warehouse_product",
        "inventory_vendor_product_prices",
        type_="unique",
    )
    op.drop_constraint(
        "fk_inventory_vendor_prices_warehouse_product_id",
        "inventory_vendor_product_prices",
        type_="foreignkey",
    )
    op.drop_column("inventory_vendor_product_prices", "warehouse_product_id")
    op.alter_column(
        "inventory_vendor_product_prices",
        "item_id",
        existing_type=postgresql.UUID(as_uuid=True),
        nullable=False,
    )

    op.drop_index("ix_warehouse_product_aliases_is_active", table_name="warehouse_product_aliases")
    op.drop_index("ix_warehouse_product_aliases_alias_name", table_name="warehouse_product_aliases")
    op.drop_index("ix_warehouse_product_aliases_product_id", table_name="warehouse_product_aliases")
    op.drop_table("warehouse_product_aliases")

    op.drop_index("ix_warehouse_products_is_active", table_name="warehouse_products")
    op.drop_index("ix_warehouse_products_display_name", table_name="warehouse_products")
    op.drop_index("ix_warehouse_products_product_name", table_name="warehouse_products")
    op.drop_table("warehouse_products")
