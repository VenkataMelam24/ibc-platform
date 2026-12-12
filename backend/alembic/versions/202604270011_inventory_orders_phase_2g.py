"""inventory orders phase 2g

Revision ID: 202604270011
Revises: 202604270010
Create Date: 2026-04-27
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision: str = "202604270011"
down_revision: str | None = "202604270010"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "inventory_orders",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("order_number", sa.String(length=50), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("source_cart_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("status", sa.String(length=30), server_default="SUBMITTED", nullable=False),
        sa.Column("submitted_by_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["source_cart_id"], ["branch_replenishment_carts.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["submitted_by_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("order_number"),
    )
    op.create_index("ix_inventory_orders_order_number", "inventory_orders", ["order_number"])
    op.create_index("ix_inventory_orders_branch_id", "inventory_orders", ["branch_id"])
    op.create_index("ix_inventory_orders_status", "inventory_orders", ["status"])
    op.create_index("ix_inventory_orders_submitted_at", "inventory_orders", ["submitted_at"])

    op.create_table(
        "inventory_order_items",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("order_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("item_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("source_cart_item_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("item_name_snapshot", sa.String(length=255), nullable=False),
        sa.Column("pack_description_snapshot", sa.String(length=255), nullable=True),
        sa.Column("pack_size", sa.Numeric(10, 2), nullable=False),
        sa.Column("unit", sa.String(length=30), nullable=False),
        sa.Column("requested_units", sa.Integer(), nullable=False),
        sa.Column("requested_quantity", sa.Numeric(10, 2), nullable=False),
        sa.Column("current_branch_quantity", sa.Numeric(10, 2), nullable=True),
        sa.Column("reorder_point", sa.Numeric(10, 2), nullable=True),
        sa.Column("max_stock", sa.Numeric(10, 2), nullable=True),
        sa.Column("trigger_type", sa.String(length=30), nullable=True),
        sa.Column("item_note", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=30), server_default="SUBMITTED", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["item_id"], ["inventory_items.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["order_id"], ["inventory_orders.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["source_cart_item_id"],
            ["branch_replenishment_cart_items.id"],
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "order_id",
            "item_id",
            name="uq_inventory_order_items_order_id_item_id",
        ),
    )
    op.create_index("ix_inventory_order_items_order_id", "inventory_order_items", ["order_id"])
    op.create_index("ix_inventory_order_items_branch_id", "inventory_order_items", ["branch_id"])
    op.create_index("ix_inventory_order_items_item_id", "inventory_order_items", ["item_id"])
    op.create_index("ix_inventory_order_items_status", "inventory_order_items", ["status"])


def downgrade() -> None:
    op.drop_index("ix_inventory_order_items_status", table_name="inventory_order_items")
    op.drop_index("ix_inventory_order_items_item_id", table_name="inventory_order_items")
    op.drop_index("ix_inventory_order_items_branch_id", table_name="inventory_order_items")
    op.drop_index("ix_inventory_order_items_order_id", table_name="inventory_order_items")
    op.drop_table("inventory_order_items")
    op.drop_index("ix_inventory_orders_submitted_at", table_name="inventory_orders")
    op.drop_index("ix_inventory_orders_status", table_name="inventory_orders")
    op.drop_index("ix_inventory_orders_branch_id", table_name="inventory_orders")
    op.drop_index("ix_inventory_orders_order_number", table_name="inventory_orders")
    op.drop_table("inventory_orders")
