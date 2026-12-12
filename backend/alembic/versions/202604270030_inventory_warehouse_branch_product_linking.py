"""inventory warehouse branch product linking

Revision ID: 202604270030
Revises: 202604270029
Create Date: 2026-05-05
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision: str = "202604270030"
down_revision: str | None = "202604270029"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "inventory_items",
        sa.Column("is_branch_visible", sa.Boolean(), server_default="true", nullable=False),
    )
    op.add_column(
        "inventory_items",
        sa.Column("is_warehouse_only", sa.Boolean(), server_default="false", nullable=False),
    )
    op.create_index(
        "ix_inventory_items_is_branch_visible",
        "inventory_items",
        ["is_branch_visible"],
    )
    op.create_index(
        "ix_inventory_items_is_warehouse_only",
        "inventory_items",
        ["is_warehouse_only"],
    )

    op.add_column(
        "warehouse_products",
        sa.Column("product_code", sa.String(length=32), nullable=True),
    )
    op.add_column(
        "warehouse_products",
        sa.Column("create_in_branch_inventory", sa.Boolean(), server_default="false", nullable=False),
    )
    op.add_column(
        "warehouse_products",
        sa.Column("branch_inventory_item_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_index(
        "ix_warehouse_products_product_code",
        "warehouse_products",
        ["product_code"],
        unique=True,
    )
    op.create_index(
        "ix_warehouse_products_create_in_branch_inventory",
        "warehouse_products",
        ["create_in_branch_inventory"],
    )
    op.create_index(
        "ix_warehouse_products_branch_inventory_item_id",
        "warehouse_products",
        ["branch_inventory_item_id"],
    )
    op.create_foreign_key(
        "fk_warehouse_products_branch_inventory_item_id_inventory_items",
        "warehouse_products",
        "inventory_items",
        ["branch_inventory_item_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint(
        "fk_warehouse_products_branch_inventory_item_id_inventory_items",
        "warehouse_products",
        type_="foreignkey",
    )
    op.drop_index("ix_warehouse_products_branch_inventory_item_id", table_name="warehouse_products")
    op.drop_index("ix_warehouse_products_create_in_branch_inventory", table_name="warehouse_products")
    op.drop_index("ix_warehouse_products_product_code", table_name="warehouse_products")
    op.drop_column("warehouse_products", "branch_inventory_item_id")
    op.drop_column("warehouse_products", "create_in_branch_inventory")
    op.drop_column("warehouse_products", "product_code")

    op.drop_index("ix_inventory_items_is_warehouse_only", table_name="inventory_items")
    op.drop_index("ix_inventory_items_is_branch_visible", table_name="inventory_items")
    op.drop_column("inventory_items", "is_warehouse_only")
    op.drop_column("inventory_items", "is_branch_visible")
