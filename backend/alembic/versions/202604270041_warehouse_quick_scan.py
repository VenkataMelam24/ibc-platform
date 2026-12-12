"""warehouse quick scan

Revision ID: 202604270041
Revises: 202604270040
Create Date: 2026-05-11
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision: str = "202604270041"
down_revision: str | None = "202604270040"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "warehouse_stock_count_sessions",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("status", sa.String(length=30), server_default="IN_PROGRESS", nullable=False),
        sa.Column("started_by_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("total_items_expected", sa.Integer(), server_default="0", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["started_by_id"], ["users.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_warehouse_stock_count_sessions_branch_id",
        "warehouse_stock_count_sessions",
        ["branch_id"],
    )
    op.create_index(
        "ix_warehouse_stock_count_sessions_status",
        "warehouse_stock_count_sessions",
        ["status"],
    )
    op.create_index(
        "ix_warehouse_stock_count_sessions_started_at",
        "warehouse_stock_count_sessions",
        ["started_at"],
    )
    op.create_index(
        "ix_warehouse_stock_count_sessions_started_by_id",
        "warehouse_stock_count_sessions",
        ["started_by_id"],
    )

    op.create_table(
        "warehouse_stock_count_scans",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("session_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("barcode", sa.String(length=64), nullable=False),
        sa.Column("stock_unit_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("warehouse_product_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("scanned_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("scanned_by_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("scan_status", sa.String(length=30), nullable=False),
        sa.Column("message", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["scanned_by_id"], ["users.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["session_id"], ["warehouse_stock_count_sessions.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["stock_unit_id"], ["inventory_units.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["warehouse_product_id"], ["warehouse_products.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_warehouse_stock_count_scans_barcode",
        "warehouse_stock_count_scans",
        ["barcode"],
    )
    op.create_index(
        "ix_warehouse_stock_count_scans_scan_status",
        "warehouse_stock_count_scans",
        ["scan_status"],
    )
    op.create_index(
        "ix_warehouse_stock_count_scans_scanned_at",
        "warehouse_stock_count_scans",
        ["scanned_at"],
    )
    op.create_index(
        "ix_warehouse_stock_count_scans_session_id",
        "warehouse_stock_count_scans",
        ["session_id"],
    )
    op.create_index(
        "ix_warehouse_stock_count_scans_stock_unit_id",
        "warehouse_stock_count_scans",
        ["stock_unit_id"],
    )
    op.create_index(
        "ix_warehouse_stock_count_scans_warehouse_product_id",
        "warehouse_stock_count_scans",
        ["warehouse_product_id"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_warehouse_stock_count_scans_warehouse_product_id",
        table_name="warehouse_stock_count_scans",
    )
    op.drop_index(
        "ix_warehouse_stock_count_scans_stock_unit_id",
        table_name="warehouse_stock_count_scans",
    )
    op.drop_index(
        "ix_warehouse_stock_count_scans_session_id",
        table_name="warehouse_stock_count_scans",
    )
    op.drop_index(
        "ix_warehouse_stock_count_scans_scanned_at",
        table_name="warehouse_stock_count_scans",
    )
    op.drop_index(
        "ix_warehouse_stock_count_scans_scan_status",
        table_name="warehouse_stock_count_scans",
    )
    op.drop_index(
        "ix_warehouse_stock_count_scans_barcode",
        table_name="warehouse_stock_count_scans",
    )
    op.drop_table("warehouse_stock_count_scans")
    op.drop_index(
        "ix_warehouse_stock_count_sessions_started_by_id",
        table_name="warehouse_stock_count_sessions",
    )
    op.drop_index(
        "ix_warehouse_stock_count_sessions_started_at",
        table_name="warehouse_stock_count_sessions",
    )
    op.drop_index(
        "ix_warehouse_stock_count_sessions_status",
        table_name="warehouse_stock_count_sessions",
    )
    op.drop_index(
        "ix_warehouse_stock_count_sessions_branch_id",
        table_name="warehouse_stock_count_sessions",
    )
    op.drop_table("warehouse_stock_count_sessions")
