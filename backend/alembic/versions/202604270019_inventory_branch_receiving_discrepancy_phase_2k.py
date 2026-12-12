"""inventory branch receiving discrepancy phase 2k

Revision ID: 202604270019
Revises: 202604270018
Create Date: 2026-04-27
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision: str = "202604270019"
down_revision: str | None = "202604270018"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "inventory_receiving_sessions",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("order_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("dispatch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("master_barcode", sa.String(length=120), nullable=False),
        sa.Column("status", sa.String(length=30), server_default="IN_PROGRESS", nullable=False),
        sa.Column("started_by_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("is_discrepancy_close", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("missing_reason", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["completed_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["dispatch_id"], ["inventory_dispatches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["order_id"], ["inventory_orders.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["started_by_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_inventory_receiving_sessions_order_id", "inventory_receiving_sessions", ["order_id"])
    op.create_index("ix_inventory_receiving_sessions_dispatch_id", "inventory_receiving_sessions", ["dispatch_id"])
    op.create_index("ix_inventory_receiving_sessions_branch_id", "inventory_receiving_sessions", ["branch_id"])
    op.create_index("ix_inventory_receiving_sessions_status", "inventory_receiving_sessions", ["status"])
    op.create_index("ix_inventory_receiving_sessions_master_barcode", "inventory_receiving_sessions", ["master_barcode"])

    op.create_table(
        "inventory_received_units",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("receiving_session_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("order_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("dispatch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("item_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("inventory_unit_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("unit_barcode", sa.String(length=64), nullable=False),
        sa.Column("received_by_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("received_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["dispatch_id"], ["inventory_dispatches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["inventory_unit_id"], ["inventory_units.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["item_id"], ["inventory_items.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["order_id"], ["inventory_orders.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["received_by_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["receiving_session_id"], ["inventory_receiving_sessions.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("receiving_session_id", "inventory_unit_id", name="uq_inventory_received_units_session_unit"),
        sa.UniqueConstraint("order_id", "inventory_unit_id", name="uq_inventory_received_units_order_unit"),
    )
    op.create_index(
        "ix_inventory_received_units_receiving_session_id",
        "inventory_received_units",
        ["receiving_session_id"],
    )
    op.create_index("ix_inventory_received_units_order_id", "inventory_received_units", ["order_id"])
    op.create_index("ix_inventory_received_units_dispatch_id", "inventory_received_units", ["dispatch_id"])
    op.create_index("ix_inventory_received_units_branch_id", "inventory_received_units", ["branch_id"])
    op.create_index("ix_inventory_received_units_item_id", "inventory_received_units", ["item_id"])
    op.create_index("ix_inventory_received_units_unit_barcode", "inventory_received_units", ["unit_barcode"])
    op.create_index("ix_inventory_received_units_inventory_unit_id", "inventory_received_units", ["inventory_unit_id"])

    op.create_table(
        "inventory_receiving_discrepancy_cases",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("case_number", sa.String(length=50), nullable=False),
        sa.Column("order_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("dispatch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("receiving_session_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("status", sa.String(length=30), server_default="OPEN", nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("expected_units", sa.Integer(), nullable=False),
        sa.Column("received_units", sa.Integer(), nullable=False),
        sa.Column("missing_units", sa.Integer(), nullable=False),
        sa.Column("created_by_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("resolved_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("resolution_note", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["created_by_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["dispatch_id"], ["inventory_dispatches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["order_id"], ["inventory_orders.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["receiving_session_id"], ["inventory_receiving_sessions.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["resolved_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("case_number", name="uq_inventory_receiving_discrepancy_cases_case_number"),
    )
    op.create_index(
        "ix_inventory_receiving_discrepancy_cases_case_number",
        "inventory_receiving_discrepancy_cases",
        ["case_number"],
    )
    op.create_index(
        "ix_inventory_receiving_discrepancy_cases_order_id",
        "inventory_receiving_discrepancy_cases",
        ["order_id"],
    )
    op.create_index(
        "ix_inventory_receiving_discrepancy_cases_branch_id",
        "inventory_receiving_discrepancy_cases",
        ["branch_id"],
    )
    op.create_index(
        "ix_inventory_receiving_discrepancy_cases_status",
        "inventory_receiving_discrepancy_cases",
        ["status"],
    )
    op.create_index(
        "ix_inventory_receiving_discrepancy_cases_created_at",
        "inventory_receiving_discrepancy_cases",
        ["created_at"],
    )

    op.create_table(
        "inventory_receiving_missing_units",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("discrepancy_case_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("receiving_session_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("order_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("dispatch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("item_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("inventory_unit_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("unit_barcode", sa.String(length=64), nullable=False),
        sa.Column("item_name_snapshot", sa.String(length=255), nullable=False),
        sa.Column("marked_missing_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["discrepancy_case_id"], ["inventory_receiving_discrepancy_cases.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["dispatch_id"], ["inventory_dispatches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["inventory_unit_id"], ["inventory_units.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["item_id"], ["inventory_items.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["order_id"], ["inventory_orders.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["receiving_session_id"], ["inventory_receiving_sessions.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "discrepancy_case_id",
            "inventory_unit_id",
            name="uq_inventory_receiving_missing_units_case_unit",
        ),
        sa.UniqueConstraint("order_id", "inventory_unit_id", name="uq_inventory_receiving_missing_units_order_unit"),
    )
    op.create_index(
        "ix_inventory_receiving_missing_units_case_id",
        "inventory_receiving_missing_units",
        ["discrepancy_case_id"],
    )
    op.create_index("ix_inventory_receiving_missing_units_order_id", "inventory_receiving_missing_units", ["order_id"])
    op.create_index("ix_inventory_receiving_missing_units_branch_id", "inventory_receiving_missing_units", ["branch_id"])
    op.create_index("ix_inventory_receiving_missing_units_item_id", "inventory_receiving_missing_units", ["item_id"])
    op.create_index(
        "ix_inventory_receiving_missing_units_unit_barcode",
        "inventory_receiving_missing_units",
        ["unit_barcode"],
    )
    op.create_index(
        "ix_inventory_receiving_missing_units_inventory_unit_id",
        "inventory_receiving_missing_units",
        ["inventory_unit_id"],
    )

    op.add_column("inventory_orders", sa.Column("received_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("inventory_orders", sa.Column("received_by_id", postgresql.UUID(as_uuid=True), nullable=True))
    op.add_column("inventory_orders", sa.Column("discrepancy_case_id", postgresql.UUID(as_uuid=True), nullable=True))
    op.add_column("inventory_orders", sa.Column("receiving_missing_reason", sa.Text(), nullable=True))
    op.create_foreign_key(
        "fk_inventory_orders_received_by_id_users",
        "inventory_orders",
        "users",
        ["received_by_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_foreign_key(
        "fk_inventory_orders_discrepancy_case_id",
        "inventory_orders",
        "inventory_receiving_discrepancy_cases",
        ["discrepancy_case_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index("ix_inventory_orders_received_at", "inventory_orders", ["received_at"])
    op.create_index("ix_inventory_orders_discrepancy_case_id", "inventory_orders", ["discrepancy_case_id"])


def downgrade() -> None:
    op.drop_index("ix_inventory_orders_discrepancy_case_id", table_name="inventory_orders")
    op.drop_index("ix_inventory_orders_received_at", table_name="inventory_orders")
    op.drop_constraint("fk_inventory_orders_discrepancy_case_id", "inventory_orders", type_="foreignkey")
    op.drop_constraint("fk_inventory_orders_received_by_id_users", "inventory_orders", type_="foreignkey")
    op.drop_column("inventory_orders", "receiving_missing_reason")
    op.drop_column("inventory_orders", "discrepancy_case_id")
    op.drop_column("inventory_orders", "received_by_id")
    op.drop_column("inventory_orders", "received_at")

    op.drop_index("ix_inventory_receiving_missing_units_inventory_unit_id", table_name="inventory_receiving_missing_units")
    op.drop_index("ix_inventory_receiving_missing_units_unit_barcode", table_name="inventory_receiving_missing_units")
    op.drop_index("ix_inventory_receiving_missing_units_item_id", table_name="inventory_receiving_missing_units")
    op.drop_index("ix_inventory_receiving_missing_units_branch_id", table_name="inventory_receiving_missing_units")
    op.drop_index("ix_inventory_receiving_missing_units_order_id", table_name="inventory_receiving_missing_units")
    op.drop_index("ix_inventory_receiving_missing_units_case_id", table_name="inventory_receiving_missing_units")
    op.drop_table("inventory_receiving_missing_units")

    op.drop_index("ix_inventory_receiving_discrepancy_cases_created_at", table_name="inventory_receiving_discrepancy_cases")
    op.drop_index("ix_inventory_receiving_discrepancy_cases_status", table_name="inventory_receiving_discrepancy_cases")
    op.drop_index("ix_inventory_receiving_discrepancy_cases_branch_id", table_name="inventory_receiving_discrepancy_cases")
    op.drop_index("ix_inventory_receiving_discrepancy_cases_order_id", table_name="inventory_receiving_discrepancy_cases")
    op.drop_index("ix_inventory_receiving_discrepancy_cases_case_number", table_name="inventory_receiving_discrepancy_cases")
    op.drop_table("inventory_receiving_discrepancy_cases")

    op.drop_index("ix_inventory_received_units_inventory_unit_id", table_name="inventory_received_units")
    op.drop_index("ix_inventory_received_units_unit_barcode", table_name="inventory_received_units")
    op.drop_index("ix_inventory_received_units_item_id", table_name="inventory_received_units")
    op.drop_index("ix_inventory_received_units_branch_id", table_name="inventory_received_units")
    op.drop_index("ix_inventory_received_units_dispatch_id", table_name="inventory_received_units")
    op.drop_index("ix_inventory_received_units_order_id", table_name="inventory_received_units")
    op.drop_index("ix_inventory_received_units_receiving_session_id", table_name="inventory_received_units")
    op.drop_table("inventory_received_units")

    op.drop_index("ix_inventory_receiving_sessions_master_barcode", table_name="inventory_receiving_sessions")
    op.drop_index("ix_inventory_receiving_sessions_status", table_name="inventory_receiving_sessions")
    op.drop_index("ix_inventory_receiving_sessions_branch_id", table_name="inventory_receiving_sessions")
    op.drop_index("ix_inventory_receiving_sessions_dispatch_id", table_name="inventory_receiving_sessions")
    op.drop_index("ix_inventory_receiving_sessions_order_id", table_name="inventory_receiving_sessions")
    op.drop_table("inventory_receiving_sessions")
