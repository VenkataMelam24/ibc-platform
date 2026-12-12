"""branch item onboarding

Revision ID: 202604270022
Revises: 202604270021
Create Date: 2026-04-27
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision: str = "202604270022"
down_revision: str | None = "202604270021"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "branch_inventory_item_onboarding",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("item_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("stock_limit_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("status", sa.String(length=30), nullable=False),
        sa.Column("created_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("resolved_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("resolution_note", sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["created_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["item_id"], ["inventory_items.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["resolved_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["stock_limit_id"], ["branch_stock_limits.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_branch_inventory_item_onboarding_branch_id",
        "branch_inventory_item_onboarding",
        ["branch_id"],
    )
    op.create_index(
        "ix_branch_inventory_item_onboarding_item_id",
        "branch_inventory_item_onboarding",
        ["item_id"],
    )
    op.create_index(
        "ix_branch_inventory_item_onboarding_status",
        "branch_inventory_item_onboarding",
        ["status"],
    )
    op.create_index(
        "ix_branch_inventory_item_onboarding_created_at",
        "branch_inventory_item_onboarding",
        ["created_at"],
    )

    op.add_column(
        "stock_scan_sessions",
        sa.Column("expected_item_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.add_column(
        "stock_scan_sessions",
        sa.Column("onboarding_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_foreign_key(
        "fk_stock_scan_sessions_expected_item_id_inventory_items",
        "stock_scan_sessions",
        "inventory_items",
        ["expected_item_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_foreign_key(
        "fk_stock_scan_sessions_onboarding_id_branch_item_onboarding",
        "stock_scan_sessions",
        "branch_inventory_item_onboarding",
        ["onboarding_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index(
        "ix_stock_scan_sessions_expected_item_id",
        "stock_scan_sessions",
        ["expected_item_id"],
    )
    op.create_index(
        "ix_stock_scan_sessions_onboarding_id",
        "stock_scan_sessions",
        ["onboarding_id"],
    )


def downgrade() -> None:
    op.drop_index("ix_stock_scan_sessions_onboarding_id", table_name="stock_scan_sessions")
    op.drop_index("ix_stock_scan_sessions_expected_item_id", table_name="stock_scan_sessions")
    op.drop_constraint(
        "fk_stock_scan_sessions_onboarding_id_branch_item_onboarding",
        "stock_scan_sessions",
        type_="foreignkey",
    )
    op.drop_constraint(
        "fk_stock_scan_sessions_expected_item_id_inventory_items",
        "stock_scan_sessions",
        type_="foreignkey",
    )
    op.drop_column("stock_scan_sessions", "onboarding_id")
    op.drop_column("stock_scan_sessions", "expected_item_id")

    op.drop_index(
        "ix_branch_inventory_item_onboarding_created_at",
        table_name="branch_inventory_item_onboarding",
    )
    op.drop_index(
        "ix_branch_inventory_item_onboarding_status",
        table_name="branch_inventory_item_onboarding",
    )
    op.drop_index(
        "ix_branch_inventory_item_onboarding_item_id",
        table_name="branch_inventory_item_onboarding",
    )
    op.drop_index(
        "ix_branch_inventory_item_onboarding_branch_id",
        table_name="branch_inventory_item_onboarding",
    )
    op.drop_table("branch_inventory_item_onboarding")
