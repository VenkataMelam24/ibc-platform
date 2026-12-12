"""vendor receiving session phase 3d

Revision ID: 202604270029
Revises: 202604270028
Create Date: 2026-05-05
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision: str = "202604270029"
down_revision: str | None = "202604270028"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "warehouse_vendor_receiving_sessions",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("purchase_order_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("vendor_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("received_by_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("status", sa.String(length=30), server_default="PENDING_LABELS", nullable=False),
        sa.Column("received_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["purchase_order_id"], ["warehouse_vendor_purchase_orders.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["vendor_id"], ["inventory_vendors.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["received_by_id"], ["users.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_warehouse_vendor_receiving_sessions_purchase_order_id",
        "warehouse_vendor_receiving_sessions",
        ["purchase_order_id"],
    )
    op.create_index(
        "ix_warehouse_vendor_receiving_sessions_vendor_id",
        "warehouse_vendor_receiving_sessions",
        ["vendor_id"],
    )
    op.create_index(
        "ix_warehouse_vendor_receiving_sessions_status",
        "warehouse_vendor_receiving_sessions",
        ["status"],
    )
    op.create_index(
        "ix_warehouse_vendor_receiving_sessions_received_at",
        "warehouse_vendor_receiving_sessions",
        ["received_at"],
    )

    op.create_table(
        "warehouse_vendor_receiving_lines",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("receiving_session_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("purchase_order_item_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("warehouse_product_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("quantity_received", sa.Integer(), nullable=False),
        sa.Column("expiry_date", sa.Date(), nullable=True),
        sa.Column("batch_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(
            ["receiving_session_id"], ["warehouse_vendor_receiving_sessions.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["purchase_order_item_id"], ["warehouse_vendor_purchase_order_items.id"], ondelete="RESTRICT"
        ),
        sa.ForeignKeyConstraint(["warehouse_product_id"], ["warehouse_products.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["batch_id"], ["inventory_batches.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_warehouse_vendor_receiving_lines_session_id",
        "warehouse_vendor_receiving_lines",
        ["receiving_session_id"],
    )
    op.create_index(
        "ix_warehouse_vendor_receiving_lines_po_item_id",
        "warehouse_vendor_receiving_lines",
        ["purchase_order_item_id"],
    )
    op.create_index(
        "ix_warehouse_vendor_receiving_lines_warehouse_product_id",
        "warehouse_vendor_receiving_lines",
        ["warehouse_product_id"],
    )
    op.create_index(
        "ix_warehouse_vendor_receiving_lines_batch_id",
        "warehouse_vendor_receiving_lines",
        ["batch_id"],
    )


def downgrade() -> None:
    op.drop_index("ix_warehouse_vendor_receiving_lines_batch_id", table_name="warehouse_vendor_receiving_lines")
    op.drop_index(
        "ix_warehouse_vendor_receiving_lines_warehouse_product_id", table_name="warehouse_vendor_receiving_lines"
    )
    op.drop_index("ix_warehouse_vendor_receiving_lines_po_item_id", table_name="warehouse_vendor_receiving_lines")
    op.drop_index("ix_warehouse_vendor_receiving_lines_session_id", table_name="warehouse_vendor_receiving_lines")
    op.drop_table("warehouse_vendor_receiving_lines")

    op.drop_index(
        "ix_warehouse_vendor_receiving_sessions_received_at", table_name="warehouse_vendor_receiving_sessions"
    )
    op.drop_index("ix_warehouse_vendor_receiving_sessions_status", table_name="warehouse_vendor_receiving_sessions")
    op.drop_index("ix_warehouse_vendor_receiving_sessions_vendor_id", table_name="warehouse_vendor_receiving_sessions")
    op.drop_index(
        "ix_warehouse_vendor_receiving_sessions_purchase_order_id", table_name="warehouse_vendor_receiving_sessions"
    )
    op.drop_table("warehouse_vendor_receiving_sessions")
