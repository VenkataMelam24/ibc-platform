"""inventory consumption reversal

Revision ID: 202604270021
Revises: 202604270020
Create Date: 2026-04-27
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision: str = "202604270021"
down_revision: str | None = "202604270020"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "inventory_consumed_units",
        sa.Column("reversed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "inventory_consumed_units",
        sa.Column("reversed_by_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.add_column(
        "inventory_consumed_units",
        sa.Column("reversal_reason", sa.Text(), nullable=True),
    )
    op.create_foreign_key(
        "fk_inventory_consumed_units_reversed_by_id_users",
        "inventory_consumed_units",
        "users",
        ["reversed_by_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index(
        "ix_inventory_consumed_units_reversed_at",
        "inventory_consumed_units",
        ["reversed_at"],
    )

    op.create_table(
        "inventory_consumption_reversals",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("consumed_unit_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("inventory_unit_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("unit_barcode", sa.String(length=64), nullable=False),
        sa.Column("from_branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("restored_branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("reversed_by_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("reversed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["consumed_unit_id"], ["inventory_consumed_units.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["from_branch_id"], ["branches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["inventory_unit_id"], ["inventory_units.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["restored_branch_id"], ["branches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["reversed_by_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "consumed_unit_id",
            name="uq_inventory_consumption_reversals_consumed_unit_id",
        ),
    )
    op.create_index(
        "ix_inventory_consumption_reversals_consumed_unit_id",
        "inventory_consumption_reversals",
        ["consumed_unit_id"],
    )
    op.create_index(
        "ix_inventory_consumption_reversals_inventory_unit_id",
        "inventory_consumption_reversals",
        ["inventory_unit_id"],
    )
    op.create_index(
        "ix_inventory_consumption_reversals_unit_barcode",
        "inventory_consumption_reversals",
        ["unit_barcode"],
    )
    op.create_index(
        "ix_inventory_consumption_reversals_from_branch_id",
        "inventory_consumption_reversals",
        ["from_branch_id"],
    )
    op.create_index(
        "ix_inventory_consumption_reversals_restored_branch_id",
        "inventory_consumption_reversals",
        ["restored_branch_id"],
    )
    op.create_index(
        "ix_inventory_consumption_reversals_reversed_at",
        "inventory_consumption_reversals",
        ["reversed_at"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_inventory_consumption_reversals_reversed_at",
        table_name="inventory_consumption_reversals",
    )
    op.drop_index(
        "ix_inventory_consumption_reversals_restored_branch_id",
        table_name="inventory_consumption_reversals",
    )
    op.drop_index(
        "ix_inventory_consumption_reversals_from_branch_id",
        table_name="inventory_consumption_reversals",
    )
    op.drop_index(
        "ix_inventory_consumption_reversals_unit_barcode",
        table_name="inventory_consumption_reversals",
    )
    op.drop_index(
        "ix_inventory_consumption_reversals_inventory_unit_id",
        table_name="inventory_consumption_reversals",
    )
    op.drop_index(
        "ix_inventory_consumption_reversals_consumed_unit_id",
        table_name="inventory_consumption_reversals",
    )
    op.drop_table("inventory_consumption_reversals")

    op.drop_index("ix_inventory_consumed_units_reversed_at", table_name="inventory_consumed_units")
    op.drop_constraint(
        "fk_inventory_consumed_units_reversed_by_id_users",
        "inventory_consumed_units",
        type_="foreignkey",
    )
    op.drop_column("inventory_consumed_units", "reversal_reason")
    op.drop_column("inventory_consumed_units", "reversed_by_id")
    op.drop_column("inventory_consumed_units", "reversed_at")
