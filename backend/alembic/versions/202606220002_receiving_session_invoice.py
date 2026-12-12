"""link receiving sessions to the invoice used

Revision ID: 202606220002
Revises: 202606220001
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "202606220002"
down_revision = "202606220001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "warehouse_vendor_receiving_sessions",
        sa.Column("invoice_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_foreign_key(
        "fk_vendor_receiving_session_invoice",
        "warehouse_vendor_receiving_sessions",
        "warehouse_vendor_invoices",
        ["invoice_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index(
        "ix_warehouse_vendor_receiving_sessions_invoice_id",
        "warehouse_vendor_receiving_sessions",
        ["invoice_id"],
    )
    # Historical sessions did not record the chosen invoice. The last invoice
    # uploaded before receipt is the one that the receiving wizard was using.
    op.execute(
        """
        UPDATE warehouse_vendor_receiving_sessions AS receiving
        SET invoice_id = (
            SELECT invoice.id
            FROM warehouse_vendor_invoices AS invoice
            WHERE invoice.purchase_order_id = receiving.purchase_order_id
              AND invoice.created_at <= receiving.received_at
            ORDER BY invoice.created_at DESC, invoice.id DESC
            LIMIT 1
        )
        WHERE receiving.invoice_id IS NULL
        """
    )


def downgrade() -> None:
    op.drop_index(
        "ix_warehouse_vendor_receiving_sessions_invoice_id",
        table_name="warehouse_vendor_receiving_sessions",
    )
    op.drop_constraint(
        "fk_vendor_receiving_session_invoice",
        "warehouse_vendor_receiving_sessions",
        type_="foreignkey",
    )
    op.drop_column("warehouse_vendor_receiving_sessions", "invoice_id")
