"""stock scan units phase 2e

Revision ID: 202604270009
Revises: 202604270008
Create Date: 2026-04-27
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision: str = "202604270009"
down_revision: str | None = "202604270008"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "stock_scan_units",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("scan_session_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("item_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("inventory_unit_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("unit_barcode", sa.String(length=64), nullable=False),
        sa.Column("scan_type", sa.String(length=30), nullable=False),
        sa.Column("scanned_by_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("scanned_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["inventory_unit_id"], ["inventory_units.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["item_id"], ["inventory_items.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["scan_session_id"], ["stock_scan_sessions.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["scanned_by_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "scan_session_id",
            "inventory_unit_id",
            name="uq_stock_scan_units_scan_session_id_inventory_unit_id",
        ),
        sa.UniqueConstraint(
            "scan_session_id",
            "unit_barcode",
            name="uq_stock_scan_units_scan_session_id_unit_barcode",
        ),
    )
    op.create_index("ix_stock_scan_units_branch_id", "stock_scan_units", ["branch_id"])
    op.create_index("ix_stock_scan_units_inventory_unit_id", "stock_scan_units", ["inventory_unit_id"])
    op.create_index("ix_stock_scan_units_item_id", "stock_scan_units", ["item_id"])
    op.create_index("ix_stock_scan_units_scan_session_id", "stock_scan_units", ["scan_session_id"])
    op.create_index("ix_stock_scan_units_unit_barcode", "stock_scan_units", ["unit_barcode"])


def downgrade() -> None:
    op.drop_index("ix_stock_scan_units_unit_barcode", table_name="stock_scan_units")
    op.drop_index("ix_stock_scan_units_scan_session_id", table_name="stock_scan_units")
    op.drop_index("ix_stock_scan_units_item_id", table_name="stock_scan_units")
    op.drop_index("ix_stock_scan_units_inventory_unit_id", table_name="stock_scan_units")
    op.drop_index("ix_stock_scan_units_branch_id", table_name="stock_scan_units")
    op.drop_table("stock_scan_units")
