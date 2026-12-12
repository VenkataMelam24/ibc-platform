"""inventory branch ledger consumption phase 2h

Revision ID: 202604270013
Revises: 202604270012
Create Date: 2026-04-27
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision: str = "202604270013"
down_revision: str | None = "202604270012"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("stock_scan_sessions", sa.Column("business_date", sa.Date(), nullable=True))
    op.create_table(
        "branch_inventory_daily_ledgers",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("business_date", sa.Date(), nullable=False),
        sa.Column("opening_scan_session_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("closing_scan_session_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("initial_load_scan_session_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("opening_completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("closing_completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("opening_completed_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("closing_completed_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("total_opening_units", sa.Integer(), server_default="0", nullable=False),
        sa.Column("total_added_units", sa.Integer(), server_default="0", nullable=False),
        sa.Column("total_closing_units", sa.Integer(), server_default="0", nullable=False),
        sa.Column("total_consumed_units", sa.Integer(), server_default="0", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["closing_completed_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["closing_scan_session_id"], ["stock_scan_sessions.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["initial_load_scan_session_id"], ["stock_scan_sessions.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["opening_completed_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["opening_scan_session_id"], ["stock_scan_sessions.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "branch_id",
            "business_date",
            name="uq_branch_inventory_daily_ledgers_branch_date",
        ),
    )
    op.create_index(
        "ix_branch_inventory_daily_ledgers_branch_id",
        "branch_inventory_daily_ledgers",
        ["branch_id"],
    )
    op.create_index(
        "ix_branch_inventory_daily_ledgers_business_date",
        "branch_inventory_daily_ledgers",
        ["business_date"],
    )
    op.create_table(
        "branch_inventory_daily_usage",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("ledger_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("business_date", sa.Date(), nullable=False),
        sa.Column("item_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("opening_units", sa.Integer(), server_default="0", nullable=False),
        sa.Column("added_units", sa.Integer(), server_default="0", nullable=False),
        sa.Column("closing_units", sa.Integer(), server_default="0", nullable=False),
        sa.Column("consumed_units", sa.Integer(), server_default="0", nullable=False),
        sa.Column("pack_size", sa.Numeric(10, 2), nullable=False),
        sa.Column("unit", sa.String(length=30), nullable=False),
        sa.Column("opening_quantity", sa.Numeric(10, 2), server_default="0", nullable=False),
        sa.Column("added_quantity", sa.Numeric(10, 2), server_default="0", nullable=False),
        sa.Column("closing_quantity", sa.Numeric(10, 2), server_default="0", nullable=False),
        sa.Column("consumed_quantity", sa.Numeric(10, 2), server_default="0", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["item_id"], ["inventory_items.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["ledger_id"], ["branch_inventory_daily_ledgers.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "ledger_id",
            "item_id",
            name="uq_branch_inventory_daily_usage_ledger_item",
        ),
    )
    op.create_index(
        "ix_branch_inventory_daily_usage_branch_id",
        "branch_inventory_daily_usage",
        ["branch_id"],
    )
    op.create_index(
        "ix_branch_inventory_daily_usage_business_date",
        "branch_inventory_daily_usage",
        ["business_date"],
    )
    op.create_index(
        "ix_branch_inventory_daily_usage_item_id",
        "branch_inventory_daily_usage",
        ["item_id"],
    )


def downgrade() -> None:
    op.drop_index("ix_branch_inventory_daily_usage_item_id", table_name="branch_inventory_daily_usage")
    op.drop_index("ix_branch_inventory_daily_usage_business_date", table_name="branch_inventory_daily_usage")
    op.drop_index("ix_branch_inventory_daily_usage_branch_id", table_name="branch_inventory_daily_usage")
    op.drop_table("branch_inventory_daily_usage")
    op.drop_index("ix_branch_inventory_daily_ledgers_business_date", table_name="branch_inventory_daily_ledgers")
    op.drop_index("ix_branch_inventory_daily_ledgers_branch_id", table_name="branch_inventory_daily_ledgers")
    op.drop_table("branch_inventory_daily_ledgers")
    op.drop_column("stock_scan_sessions", "business_date")
