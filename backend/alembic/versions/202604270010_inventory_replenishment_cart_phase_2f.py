"""inventory replenishment cart phase 2f

Revision ID: 202604270010
Revises: 202604270009
Create Date: 2026-04-27
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision: str = "202604270010"
down_revision: str | None = "202604270009"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "branch_replenishment_carts",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("status", sa.String(length=30), nullable=False),
        sa.Column("generated_from_scan_session_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("generated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("reviewed_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("cleared_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("cleared_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["cleared_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(
            ["generated_from_scan_session_id"],
            ["stock_scan_sessions.id"],
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(["reviewed_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_branch_replenishment_carts_branch_id", "branch_replenishment_carts", ["branch_id"])
    op.create_index("ix_branch_replenishment_carts_generated_at", "branch_replenishment_carts", ["generated_at"])
    op.create_index("ix_branch_replenishment_carts_status", "branch_replenishment_carts", ["status"])

    op.create_table(
        "branch_replenishment_cart_items",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("cart_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("item_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("trigger_type", sa.String(length=30), nullable=False),
        sa.Column("stock_status", sa.String(length=30), nullable=True),
        sa.Column("current_quantity", sa.Numeric(10, 2), nullable=False),
        sa.Column("min_stock", sa.Numeric(10, 2), nullable=True),
        sa.Column("reorder_point", sa.Numeric(10, 2), nullable=True),
        sa.Column("max_stock", sa.Numeric(10, 2), nullable=True),
        sa.Column("pack_size", sa.Numeric(10, 2), nullable=False),
        sa.Column("unit", sa.String(length=30), nullable=False),
        sa.Column("suggested_units", sa.Integer(), nullable=False),
        sa.Column("manager_units", sa.Integer(), nullable=False),
        sa.Column("covered_quantity", sa.Numeric(10, 2), nullable=False),
        sa.Column("item_note", sa.Text(), nullable=True),
        sa.Column("is_removed", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("removed_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("removed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["cart_id"], ["branch_replenishment_carts.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["item_id"], ["inventory_items.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["removed_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "cart_id",
            "item_id",
            name="uq_branch_replenishment_cart_items_cart_id_item_id",
        ),
    )
    op.create_index("ix_branch_replenishment_cart_items_branch_id", "branch_replenishment_cart_items", ["branch_id"])
    op.create_index("ix_branch_replenishment_cart_items_cart_id", "branch_replenishment_cart_items", ["cart_id"])
    op.create_index("ix_branch_replenishment_cart_items_item_id", "branch_replenishment_cart_items", ["item_id"])
    op.create_index("ix_branch_replenishment_cart_items_trigger_type", "branch_replenishment_cart_items", ["trigger_type"])


def downgrade() -> None:
    op.drop_index("ix_branch_replenishment_cart_items_trigger_type", table_name="branch_replenishment_cart_items")
    op.drop_index("ix_branch_replenishment_cart_items_item_id", table_name="branch_replenishment_cart_items")
    op.drop_index("ix_branch_replenishment_cart_items_cart_id", table_name="branch_replenishment_cart_items")
    op.drop_index("ix_branch_replenishment_cart_items_branch_id", table_name="branch_replenishment_cart_items")
    op.drop_table("branch_replenishment_cart_items")
    op.drop_index("ix_branch_replenishment_carts_status", table_name="branch_replenishment_carts")
    op.drop_index("ix_branch_replenishment_carts_generated_at", table_name="branch_replenishment_carts")
    op.drop_index("ix_branch_replenishment_carts_branch_id", table_name="branch_replenishment_carts")
    op.drop_table("branch_replenishment_carts")
