"""inventory unit barcodes phase 2c

Revision ID: 202604270008
Revises: 202604270007
Create Date: 2026-04-27
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision: str = "202604270008"
down_revision: str | None = "202604270007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "inventory_items",
        sa.Column("last_sequence_number", sa.Integer(), server_default="0", nullable=False),
    )

    op.create_table(
        "inventory_batches",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("batch_number", sa.String(length=50), nullable=False),
        sa.Column("item_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("quantity_received", sa.Integer(), nullable=False),
        sa.Column("unit_barcode_start", sa.String(length=64), nullable=False),
        sa.Column("unit_barcode_end", sa.String(length=64), nullable=False),
        sa.Column("sequence_start", sa.Integer(), nullable=False),
        sa.Column("sequence_end", sa.Integer(), nullable=False),
        sa.Column("received_date", sa.Date(), nullable=False),
        sa.Column("expiry_date", sa.Date(), nullable=True),
        sa.Column("received_by_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("labels_printed", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("labels_printed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["item_id"], ["inventory_items.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["received_by_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("batch_number"),
    )
    op.create_index("ix_inventory_batches_batch_number", "inventory_batches", ["batch_number"], unique=True)
    op.create_index("ix_inventory_batches_expiry_date", "inventory_batches", ["expiry_date"])
    op.create_index("ix_inventory_batches_item_id", "inventory_batches", ["item_id"])
    op.create_index("ix_inventory_batches_received_date", "inventory_batches", ["received_date"])

    op.create_table(
        "inventory_units",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("unit_barcode", sa.String(length=64), nullable=False),
        sa.Column("product_barcode", sa.String(length=32), nullable=False),
        sa.Column("item_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("sequence_number", sa.Integer(), nullable=False),
        sa.Column("batch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("status", sa.String(length=30), nullable=False),
        sa.Column("current_location", sa.String(length=30), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("received_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("received_by_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("expiry_date", sa.Date(), nullable=True),
        sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("consumed_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("retired_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("retired_reason", sa.String(length=255), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["batch_id"], ["inventory_batches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["consumed_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["item_id"], ["inventory_items.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["received_by_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("item_id", "sequence_number", name="uq_inventory_units_item_id_sequence_number"),
        sa.UniqueConstraint("unit_barcode"),
    )
    op.create_index("ix_inventory_units_batch_id", "inventory_units", ["batch_id"])
    op.create_index("ix_inventory_units_branch_id", "inventory_units", ["branch_id"])
    op.create_index("ix_inventory_units_current_location", "inventory_units", ["current_location"])
    op.create_index("ix_inventory_units_expiry_date", "inventory_units", ["expiry_date"])
    op.create_index("ix_inventory_units_item_id", "inventory_units", ["item_id"])
    op.create_index("ix_inventory_units_product_barcode", "inventory_units", ["product_barcode"])
    op.create_index("ix_inventory_units_status", "inventory_units", ["status"])
    op.create_index("ix_inventory_units_unit_barcode", "inventory_units", ["unit_barcode"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_inventory_units_unit_barcode", table_name="inventory_units")
    op.drop_index("ix_inventory_units_status", table_name="inventory_units")
    op.drop_index("ix_inventory_units_product_barcode", table_name="inventory_units")
    op.drop_index("ix_inventory_units_item_id", table_name="inventory_units")
    op.drop_index("ix_inventory_units_expiry_date", table_name="inventory_units")
    op.drop_index("ix_inventory_units_current_location", table_name="inventory_units")
    op.drop_index("ix_inventory_units_branch_id", table_name="inventory_units")
    op.drop_index("ix_inventory_units_batch_id", table_name="inventory_units")
    op.drop_table("inventory_units")
    op.drop_index("ix_inventory_batches_received_date", table_name="inventory_batches")
    op.drop_index("ix_inventory_batches_item_id", table_name="inventory_batches")
    op.drop_index("ix_inventory_batches_expiry_date", table_name="inventory_batches")
    op.drop_index("ix_inventory_batches_batch_number", table_name="inventory_batches")
    op.drop_table("inventory_batches")
    op.drop_column("inventory_items", "last_sequence_number")
