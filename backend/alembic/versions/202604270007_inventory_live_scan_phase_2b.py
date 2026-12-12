"""inventory live scan phase 2b

Revision ID: 202604270007
Revises: 202604270006
Create Date: 2026-04-27
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision: str = "202604270007"
down_revision: str | None = "202604270006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "stock_scan_sessions",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("scan_type", sa.String(length=30), nullable=False),
        sa.Column("status", sa.String(length=30), server_default="IN_PROGRESS", nullable=False),
        sa.Column("started_by_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("cancelled_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("total_items_scanned", sa.Integer(), server_default="0", nullable=False),
        sa.Column("total_items_expected", sa.Integer(), server_default="0", nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["cancelled_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["completed_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["started_by_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_stock_scan_sessions_branch_id", "stock_scan_sessions", ["branch_id"])
    op.create_index("ix_stock_scan_sessions_scan_type", "stock_scan_sessions", ["scan_type"])
    op.create_index("ix_stock_scan_sessions_started_at", "stock_scan_sessions", ["started_at"])
    op.create_index("ix_stock_scan_sessions_status", "stock_scan_sessions", ["status"])

    op.create_table(
        "stock_scans",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("scan_session_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("item_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("barcode", sa.String(length=32), nullable=False),
        sa.Column("quantity_scanned", sa.Numeric(10, 2), server_default="1", nullable=False),
        sa.Column("scan_type", sa.String(length=30), nullable=False),
        sa.Column("scanned_by_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("scanned_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["item_id"], ["inventory_items.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["scan_session_id"], ["stock_scan_sessions.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["scanned_by_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "scan_session_id",
            "item_id",
            name="uq_stock_scans_scan_session_id_item_id",
        ),
    )
    op.create_index("ix_stock_scans_branch_id", "stock_scans", ["branch_id"])
    op.create_index("ix_stock_scans_item_id", "stock_scans", ["item_id"])
    op.create_index("ix_stock_scans_scan_session_id", "stock_scans", ["scan_session_id"])

    op.create_table(
        "branch_stock_levels",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("item_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("current_quantity", sa.Numeric(10, 2), server_default="0", nullable=False),
        sa.Column("last_scan_type", sa.String(length=30), nullable=True),
        sa.Column("last_scanned_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_scanned_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("last_scan_session_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("status", sa.String(length=30), server_default="UNKNOWN", nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["item_id"], ["inventory_items.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["last_scan_session_id"], ["stock_scan_sessions.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["last_scanned_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "branch_id",
            "item_id",
            name="uq_branch_stock_levels_branch_id_item_id",
        ),
    )
    op.create_index("ix_branch_stock_levels_branch_id", "branch_stock_levels", ["branch_id"])
    op.create_index("ix_branch_stock_levels_item_id", "branch_stock_levels", ["item_id"])
    op.create_index("ix_branch_stock_levels_status", "branch_stock_levels", ["status"])


def downgrade() -> None:
    op.drop_index("ix_branch_stock_levels_status", table_name="branch_stock_levels")
    op.drop_index("ix_branch_stock_levels_item_id", table_name="branch_stock_levels")
    op.drop_index("ix_branch_stock_levels_branch_id", table_name="branch_stock_levels")
    op.drop_table("branch_stock_levels")
    op.drop_index("ix_stock_scans_scan_session_id", table_name="stock_scans")
    op.drop_index("ix_stock_scans_item_id", table_name="stock_scans")
    op.drop_index("ix_stock_scans_branch_id", table_name="stock_scans")
    op.drop_table("stock_scans")
    op.drop_index("ix_stock_scan_sessions_status", table_name="stock_scan_sessions")
    op.drop_index("ix_stock_scan_sessions_started_at", table_name="stock_scan_sessions")
    op.drop_index("ix_stock_scan_sessions_scan_type", table_name="stock_scan_sessions")
    op.drop_index("ix_stock_scan_sessions_branch_id", table_name="stock_scan_sessions")
    op.drop_table("stock_scan_sessions")
