"""inventory scan variance consumed phase 2l

Revision ID: 202604270020
Revises: 202604270019
Create Date: 2026-04-27
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision: str = "202604270020"
down_revision: str | None = "202604270019"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "inventory_consumed_units",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("item_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("inventory_unit_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("unit_barcode", sa.String(length=64), nullable=False),
        sa.Column("scan_session_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("scan_type", sa.String(length=30), nullable=False),
        sa.Column("consumed_by_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["consumed_by_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["inventory_unit_id"], ["inventory_units.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["item_id"], ["inventory_items.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["scan_session_id"], ["stock_scan_sessions.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("inventory_unit_id", name="uq_inventory_consumed_units_inventory_unit_id"),
    )
    op.create_index("ix_inventory_consumed_units_branch_id", "inventory_consumed_units", ["branch_id"])
    op.create_index("ix_inventory_consumed_units_item_id", "inventory_consumed_units", ["item_id"])
    op.create_index("ix_inventory_consumed_units_inventory_unit_id", "inventory_consumed_units", ["inventory_unit_id"])
    op.create_index("ix_inventory_consumed_units_unit_barcode", "inventory_consumed_units", ["unit_barcode"])
    op.create_index("ix_inventory_consumed_units_scan_session_id", "inventory_consumed_units", ["scan_session_id"])
    op.create_index("ix_inventory_consumed_units_consumed_at", "inventory_consumed_units", ["consumed_at"])
    op.create_index("ix_inventory_consumed_units_scan_type", "inventory_consumed_units", ["scan_type"])

    op.create_table(
        "inventory_scan_variances",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("scan_session_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("scan_type", sa.String(length=30), nullable=False),
        sa.Column("status", sa.String(length=30), server_default="PENDING", nullable=False),
        sa.Column("item_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("expected_units", sa.Integer(), nullable=False),
        sa.Column("scanned_units", sa.Integer(), nullable=False),
        sa.Column("missing_units", sa.Integer(), nullable=False),
        sa.Column("expected_quantity", sa.Numeric(10, 2), nullable=False),
        sa.Column("scanned_quantity", sa.Numeric(10, 2), nullable=False),
        sa.Column("missing_quantity", sa.Numeric(10, 2), nullable=False),
        sa.Column("confirmed_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["confirmed_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["item_id"], ["inventory_items.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["scan_session_id"], ["stock_scan_sessions.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_inventory_scan_variances_branch_id", "inventory_scan_variances", ["branch_id"])
    op.create_index("ix_inventory_scan_variances_scan_session_id", "inventory_scan_variances", ["scan_session_id"])
    op.create_index("ix_inventory_scan_variances_item_id", "inventory_scan_variances", ["item_id"])
    op.create_index("ix_inventory_scan_variances_status", "inventory_scan_variances", ["status"])

    op.create_table(
        "inventory_scan_variance_missing_units",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("variance_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("item_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("inventory_unit_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("unit_barcode", sa.String(length=64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["inventory_unit_id"], ["inventory_units.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["item_id"], ["inventory_items.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["variance_id"], ["inventory_scan_variances.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "variance_id",
            "inventory_unit_id",
            name="uq_inventory_scan_variance_missing_units_variance_unit",
        ),
    )
    op.create_index(
        "ix_inventory_scan_variance_missing_units_variance_id",
        "inventory_scan_variance_missing_units",
        ["variance_id"],
    )
    op.create_index("ix_inventory_scan_variance_missing_units_branch_id", "inventory_scan_variance_missing_units", ["branch_id"])
    op.create_index("ix_inventory_scan_variance_missing_units_item_id", "inventory_scan_variance_missing_units", ["item_id"])
    op.create_index("ix_inventory_scan_variance_missing_units_unit_barcode", "inventory_scan_variance_missing_units", ["unit_barcode"])
    op.create_index(
        "ix_inventory_scan_variance_missing_units_inventory_unit_id",
        "inventory_scan_variance_missing_units",
        ["inventory_unit_id"],
    )


def downgrade() -> None:
    op.drop_index("ix_inventory_scan_variance_missing_units_inventory_unit_id", table_name="inventory_scan_variance_missing_units")
    op.drop_index("ix_inventory_scan_variance_missing_units_unit_barcode", table_name="inventory_scan_variance_missing_units")
    op.drop_index("ix_inventory_scan_variance_missing_units_item_id", table_name="inventory_scan_variance_missing_units")
    op.drop_index("ix_inventory_scan_variance_missing_units_branch_id", table_name="inventory_scan_variance_missing_units")
    op.drop_index("ix_inventory_scan_variance_missing_units_variance_id", table_name="inventory_scan_variance_missing_units")
    op.drop_table("inventory_scan_variance_missing_units")

    op.drop_index("ix_inventory_scan_variances_status", table_name="inventory_scan_variances")
    op.drop_index("ix_inventory_scan_variances_item_id", table_name="inventory_scan_variances")
    op.drop_index("ix_inventory_scan_variances_scan_session_id", table_name="inventory_scan_variances")
    op.drop_index("ix_inventory_scan_variances_branch_id", table_name="inventory_scan_variances")
    op.drop_table("inventory_scan_variances")

    op.drop_index("ix_inventory_consumed_units_scan_type", table_name="inventory_consumed_units")
    op.drop_index("ix_inventory_consumed_units_consumed_at", table_name="inventory_consumed_units")
    op.drop_index("ix_inventory_consumed_units_scan_session_id", table_name="inventory_consumed_units")
    op.drop_index("ix_inventory_consumed_units_unit_barcode", table_name="inventory_consumed_units")
    op.drop_index("ix_inventory_consumed_units_inventory_unit_id", table_name="inventory_consumed_units")
    op.drop_index("ix_inventory_consumed_units_item_id", table_name="inventory_consumed_units")
    op.drop_index("ix_inventory_consumed_units_branch_id", table_name="inventory_consumed_units")
    op.drop_table("inventory_consumed_units")
