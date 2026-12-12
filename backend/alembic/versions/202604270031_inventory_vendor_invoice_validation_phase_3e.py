"""inventory vendor invoice validation phase 3e

Revision ID: 202604270031
Revises: 202604270030
Create Date: 2026-05-05
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision: str = "202604270031"
down_revision: str | None = "202604270030"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "warehouse_vendor_invoices",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("purchase_order_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("vendor_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("uploaded_by_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("file_name", sa.String(length=255), nullable=False),
        sa.Column("file_path", sa.Text(), nullable=True),
        sa.Column("mime_type", sa.String(length=120), nullable=True),
        sa.Column("status", sa.String(length=30), server_default="UPLOADED", nullable=False),
        sa.Column("invoice_number", sa.String(length=120), nullable=True),
        sa.Column("invoice_date", sa.Date(), nullable=True),
        sa.Column("supplier_name", sa.String(length=255), nullable=True),
        sa.Column("subtotal", sa.Numeric(12, 2), nullable=True),
        sa.Column("tax_total", sa.Numeric(12, 2), nullable=True),
        sa.Column("grand_total", sa.Numeric(12, 2), nullable=True),
        sa.Column("currency", sa.String(length=3), server_default="EUR", nullable=False),
        sa.Column("raw_ocr_json", sa.JSON(), nullable=True),
        sa.Column("validation_summary", sa.JSON(), nullable=True),
        sa.Column("validated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("validated_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["purchase_order_id"], ["warehouse_vendor_purchase_orders.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["vendor_id"], ["inventory_vendors.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["uploaded_by_id"], ["users.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["validated_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_warehouse_vendor_invoices_purchase_order_id", "warehouse_vendor_invoices", ["purchase_order_id"])
    op.create_index("ix_warehouse_vendor_invoices_vendor_id", "warehouse_vendor_invoices", ["vendor_id"])
    op.create_index("ix_warehouse_vendor_invoices_status", "warehouse_vendor_invoices", ["status"])
    op.create_index("ix_warehouse_vendor_invoices_created_at", "warehouse_vendor_invoices", ["created_at"])

    op.create_table(
        "warehouse_vendor_invoice_lines",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("invoice_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("purchase_order_item_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("warehouse_product_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("invoice_product_name", sa.String(length=255), nullable=False),
        sa.Column("matched_product_name", sa.String(length=255), nullable=True),
        sa.Column("quantity", sa.Numeric(12, 3), nullable=True),
        sa.Column("unit_price", sa.Numeric(12, 2), nullable=True),
        sa.Column("line_total", sa.Numeric(12, 2), nullable=True),
        sa.Column("currency", sa.String(length=3), server_default="EUR", nullable=False),
        sa.Column("match_status", sa.String(length=30), server_default="UNMATCHED", nullable=False),
        sa.Column("mismatch_reasons", sa.JSON(), nullable=True),
        sa.Column("manual_resolution", sa.JSON(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["invoice_id"], ["warehouse_vendor_invoices.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["purchase_order_item_id"], ["warehouse_vendor_purchase_order_items.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["warehouse_product_id"], ["warehouse_products.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_warehouse_vendor_invoice_lines_invoice_id", "warehouse_vendor_invoice_lines", ["invoice_id"])
    op.create_index("ix_warehouse_vendor_invoice_lines_purchase_order_item_id", "warehouse_vendor_invoice_lines", ["purchase_order_item_id"])
    op.create_index("ix_warehouse_vendor_invoice_lines_warehouse_product_id", "warehouse_vendor_invoice_lines", ["warehouse_product_id"])
    op.create_index("ix_warehouse_vendor_invoice_lines_match_status", "warehouse_vendor_invoice_lines", ["match_status"])


def downgrade() -> None:
    op.drop_index("ix_warehouse_vendor_invoice_lines_match_status", table_name="warehouse_vendor_invoice_lines")
    op.drop_index("ix_warehouse_vendor_invoice_lines_warehouse_product_id", table_name="warehouse_vendor_invoice_lines")
    op.drop_index("ix_warehouse_vendor_invoice_lines_purchase_order_item_id", table_name="warehouse_vendor_invoice_lines")
    op.drop_index("ix_warehouse_vendor_invoice_lines_invoice_id", table_name="warehouse_vendor_invoice_lines")
    op.drop_table("warehouse_vendor_invoice_lines")
    op.drop_index("ix_warehouse_vendor_invoices_created_at", table_name="warehouse_vendor_invoices")
    op.drop_index("ix_warehouse_vendor_invoices_status", table_name="warehouse_vendor_invoices")
    op.drop_index("ix_warehouse_vendor_invoices_vendor_id", table_name="warehouse_vendor_invoices")
    op.drop_index("ix_warehouse_vendor_invoices_purchase_order_id", table_name="warehouse_vendor_invoices")
    op.drop_table("warehouse_vendor_invoices")
