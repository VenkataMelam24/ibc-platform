"""inventory packing flow phase 2i

Revision ID: 202604270017
Revises: 202604270016
Create Date: 2026-04-27
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision: str = "202604270017"
down_revision: str | None = "202604270016"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("inventory_orders", sa.Column("packed_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("inventory_orders", sa.Column("packed_by_id", postgresql.UUID(as_uuid=True), nullable=True))
    op.add_column("inventory_orders", sa.Column("master_barcode", sa.String(length=120), nullable=True))
    op.add_column("inventory_orders", sa.Column("packing_shortage_reason", sa.Text(), nullable=True))
    op.create_foreign_key(
        "fk_inventory_orders_packed_by_id_users",
        "inventory_orders",
        "users",
        ["packed_by_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index("ix_inventory_orders_master_barcode", "inventory_orders", ["master_barcode"], unique=True)

    op.add_column("inventory_order_items", sa.Column("packed_units", sa.Integer(), server_default="0", nullable=False))
    op.add_column("inventory_order_items", sa.Column("packed_quantity", sa.Numeric(10, 2), server_default="0", nullable=False))
    op.add_column("inventory_order_items", sa.Column("shortage_units", sa.Integer(), server_default="0", nullable=False))
    op.add_column("inventory_order_items", sa.Column("shortage_quantity", sa.Numeric(10, 2), server_default="0", nullable=False))
    op.add_column(
        "inventory_order_items",
        sa.Column("packing_status", sa.String(length=30), server_default="SUBMITTED", nullable=False),
    )

    op.create_table(
        "inventory_packing_sessions",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("order_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("status", sa.String(length=30), server_default="IN_PROGRESS", nullable=False),
        sa.Column("started_by_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("is_shortage_close", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("shortage_reason", sa.Text(), nullable=True),
        sa.Column("master_barcode", sa.String(length=120), nullable=True),
        sa.Column("package_number", sa.Integer(), server_default="1", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["completed_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["order_id"], ["inventory_orders.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["started_by_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("master_barcode"),
    )
    op.create_index("ix_inventory_packing_sessions_order_id", "inventory_packing_sessions", ["order_id"])
    op.create_index("ix_inventory_packing_sessions_branch_id", "inventory_packing_sessions", ["branch_id"])
    op.create_index("ix_inventory_packing_sessions_status", "inventory_packing_sessions", ["status"])
    op.create_index("ix_inventory_packing_sessions_master_barcode", "inventory_packing_sessions", ["master_barcode"])

    op.create_table(
        "inventory_packed_units",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("packing_session_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("order_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("order_item_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("item_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("inventory_unit_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("unit_barcode", sa.String(length=64), nullable=False),
        sa.Column("scanned_by_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("scanned_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["inventory_unit_id"], ["inventory_units.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["item_id"], ["inventory_items.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["order_id"], ["inventory_orders.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["order_item_id"], ["inventory_order_items.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["packing_session_id"], ["inventory_packing_sessions.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["scanned_by_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("packing_session_id", "inventory_unit_id", name="uq_inventory_packed_units_session_unit"),
        sa.UniqueConstraint("order_id", "inventory_unit_id", name="uq_inventory_packed_units_order_unit"),
    )
    op.create_index("ix_inventory_packed_units_packing_session_id", "inventory_packed_units", ["packing_session_id"])
    op.create_index("ix_inventory_packed_units_order_id", "inventory_packed_units", ["order_id"])
    op.create_index("ix_inventory_packed_units_order_item_id", "inventory_packed_units", ["order_item_id"])
    op.create_index("ix_inventory_packed_units_item_id", "inventory_packed_units", ["item_id"])
    op.create_index("ix_inventory_packed_units_unit_barcode", "inventory_packed_units", ["unit_barcode"])
    op.create_index("ix_inventory_packed_units_inventory_unit_id", "inventory_packed_units", ["inventory_unit_id"])


def downgrade() -> None:
    op.drop_index("ix_inventory_packed_units_inventory_unit_id", table_name="inventory_packed_units")
    op.drop_index("ix_inventory_packed_units_unit_barcode", table_name="inventory_packed_units")
    op.drop_index("ix_inventory_packed_units_item_id", table_name="inventory_packed_units")
    op.drop_index("ix_inventory_packed_units_order_item_id", table_name="inventory_packed_units")
    op.drop_index("ix_inventory_packed_units_order_id", table_name="inventory_packed_units")
    op.drop_index("ix_inventory_packed_units_packing_session_id", table_name="inventory_packed_units")
    op.drop_table("inventory_packed_units")
    op.drop_index("ix_inventory_packing_sessions_master_barcode", table_name="inventory_packing_sessions")
    op.drop_index("ix_inventory_packing_sessions_status", table_name="inventory_packing_sessions")
    op.drop_index("ix_inventory_packing_sessions_branch_id", table_name="inventory_packing_sessions")
    op.drop_index("ix_inventory_packing_sessions_order_id", table_name="inventory_packing_sessions")
    op.drop_table("inventory_packing_sessions")
    op.drop_column("inventory_order_items", "packing_status")
    op.drop_column("inventory_order_items", "shortage_quantity")
    op.drop_column("inventory_order_items", "shortage_units")
    op.drop_column("inventory_order_items", "packed_quantity")
    op.drop_column("inventory_order_items", "packed_units")
    op.drop_index("ix_inventory_orders_master_barcode", table_name="inventory_orders")
    op.drop_constraint("fk_inventory_orders_packed_by_id_users", "inventory_orders", type_="foreignkey")
    op.drop_column("inventory_orders", "packing_shortage_reason")
    op.drop_column("inventory_orders", "master_barcode")
    op.drop_column("inventory_orders", "packed_by_id")
    op.drop_column("inventory_orders", "packed_at")
