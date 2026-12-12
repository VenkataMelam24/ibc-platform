"""discrepancy branch scan request

Revision ID: 202604270023
Revises: 202604270022
Create Date: 2026-04-27
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision: str = "202604270023"
down_revision: str | None = "202604270022"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "inventory_receiving_discrepancy_cases",
        sa.Column("branch_scan_requested_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "inventory_receiving_discrepancy_cases",
        sa.Column("branch_scan_requested_by_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.add_column(
        "inventory_receiving_discrepancy_cases",
        sa.Column("branch_scan_reason_type", sa.String(length=40), nullable=True),
    )
    op.add_column(
        "inventory_receiving_discrepancy_cases",
        sa.Column("branch_scan_reason_note", sa.Text(), nullable=True),
    )
    op.create_foreign_key(
        "fk_receiving_discrepancy_branch_scan_requested_by",
        "inventory_receiving_discrepancy_cases",
        "users",
        ["branch_scan_requested_by_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index(
        "ix_inv_recv_disc_branch_scan_requested_at",
        "inventory_receiving_discrepancy_cases",
        ["branch_scan_requested_at"],
    )

    op.add_column(
        "inventory_receiving_missing_units",
        sa.Column("status", sa.String(length=30), server_default="MISSING", nullable=False),
    )
    op.add_column(
        "inventory_receiving_missing_units",
        sa.Column("restored_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "inventory_receiving_missing_units",
        sa.Column("restored_by_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_foreign_key(
        "fk_receiving_missing_units_restored_by",
        "inventory_receiving_missing_units",
        "users",
        ["restored_by_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index(
        "ix_inventory_receiving_missing_units_status",
        "inventory_receiving_missing_units",
        ["status"],
    )
    op.create_index(
        "ix_inventory_receiving_missing_units_restored_at",
        "inventory_receiving_missing_units",
        ["restored_at"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_inventory_receiving_missing_units_restored_at",
        table_name="inventory_receiving_missing_units",
    )
    op.drop_index(
        "ix_inventory_receiving_missing_units_status",
        table_name="inventory_receiving_missing_units",
    )
    op.drop_constraint(
        "fk_receiving_missing_units_restored_by",
        "inventory_receiving_missing_units",
        type_="foreignkey",
    )
    op.drop_column("inventory_receiving_missing_units", "restored_by_id")
    op.drop_column("inventory_receiving_missing_units", "restored_at")
    op.drop_column("inventory_receiving_missing_units", "status")

    op.drop_index(
        "ix_inv_recv_disc_branch_scan_requested_at",
        table_name="inventory_receiving_discrepancy_cases",
    )
    op.drop_constraint(
        "fk_receiving_discrepancy_branch_scan_requested_by",
        "inventory_receiving_discrepancy_cases",
        type_="foreignkey",
    )
    op.drop_column("inventory_receiving_discrepancy_cases", "branch_scan_reason_note")
    op.drop_column("inventory_receiving_discrepancy_cases", "branch_scan_reason_type")
    op.drop_column("inventory_receiving_discrepancy_cases", "branch_scan_requested_by_id")
    op.drop_column("inventory_receiving_discrepancy_cases", "branch_scan_requested_at")
