"""inventory dispatch phase 2j

Revision ID: 202604270018
Revises: 202604270017
Create Date: 2026-04-27
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision: str = "202604270018"
down_revision: str | None = "202604270017"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "inventory_dispatches",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("order_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("packing_session_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("master_barcode", sa.String(length=120), nullable=False),
        sa.Column("status", sa.String(length=30), server_default="IN_TRANSIT", nullable=False),
        sa.Column("dispatched_by_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("dispatched_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("delivery_person_name", sa.String(length=255), nullable=True),
        sa.Column("expected_delivery_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("dispatch_note", sa.Text(), nullable=True),
        sa.Column("received_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("received_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["dispatched_by_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["order_id"], ["inventory_orders.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["packing_session_id"], ["inventory_packing_sessions.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["received_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("master_barcode", name="uq_inventory_dispatches_master_barcode"),
        sa.UniqueConstraint("order_id", name="uq_inventory_dispatches_order_id"),
    )
    op.create_index("ix_inventory_dispatches_order_id", "inventory_dispatches", ["order_id"])
    op.create_index("ix_inventory_dispatches_branch_id", "inventory_dispatches", ["branch_id"])
    op.create_index("ix_inventory_dispatches_status", "inventory_dispatches", ["status"])
    op.create_index("ix_inventory_dispatches_master_barcode", "inventory_dispatches", ["master_barcode"])
    op.create_index("ix_inventory_dispatches_dispatched_at", "inventory_dispatches", ["dispatched_at"])

    op.add_column("inventory_orders", sa.Column("dispatched_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("inventory_orders", sa.Column("dispatched_by_id", postgresql.UUID(as_uuid=True), nullable=True))
    op.add_column("inventory_orders", sa.Column("dispatch_id", postgresql.UUID(as_uuid=True), nullable=True))
    op.add_column("inventory_orders", sa.Column("expected_delivery_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("inventory_orders", sa.Column("delivery_person_name", sa.String(length=255), nullable=True))
    op.add_column("inventory_orders", sa.Column("dispatch_note", sa.Text(), nullable=True))
    op.create_foreign_key(
        "fk_inventory_orders_dispatched_by_id_users",
        "inventory_orders",
        "users",
        ["dispatched_by_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_foreign_key(
        "fk_inventory_orders_dispatch_id_inventory_dispatches",
        "inventory_orders",
        "inventory_dispatches",
        ["dispatch_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index("ix_inventory_orders_dispatch_id", "inventory_orders", ["dispatch_id"])
    op.create_index("ix_inventory_orders_dispatched_at", "inventory_orders", ["dispatched_at"])


def downgrade() -> None:
    op.drop_index("ix_inventory_orders_dispatched_at", table_name="inventory_orders")
    op.drop_index("ix_inventory_orders_dispatch_id", table_name="inventory_orders")
    op.drop_constraint("fk_inventory_orders_dispatch_id_inventory_dispatches", "inventory_orders", type_="foreignkey")
    op.drop_constraint("fk_inventory_orders_dispatched_by_id_users", "inventory_orders", type_="foreignkey")
    op.drop_column("inventory_orders", "dispatch_note")
    op.drop_column("inventory_orders", "delivery_person_name")
    op.drop_column("inventory_orders", "expected_delivery_at")
    op.drop_column("inventory_orders", "dispatch_id")
    op.drop_column("inventory_orders", "dispatched_by_id")
    op.drop_column("inventory_orders", "dispatched_at")

    op.drop_index("ix_inventory_dispatches_dispatched_at", table_name="inventory_dispatches")
    op.drop_index("ix_inventory_dispatches_master_barcode", table_name="inventory_dispatches")
    op.drop_index("ix_inventory_dispatches_status", table_name="inventory_dispatches")
    op.drop_index("ix_inventory_dispatches_branch_id", table_name="inventory_dispatches")
    op.drop_index("ix_inventory_dispatches_order_id", table_name="inventory_dispatches")
    op.drop_table("inventory_dispatches")
