"""quantity stock mode: delivery confirmation fields on vendor receiving

Revision ID: 202612100003
Revises: 202612100002
"""

from alembic import op
import sqlalchemy as sa


revision = "202612100003"
down_revision = "202612100002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # A quantity-mode delivery is confirmed (by voice or in the app) instead of labelled.
    op.add_column("warehouse_vendor_receiving_sessions", sa.Column("confirmed_via", sa.String(20), nullable=True))
    op.add_column("warehouse_vendor_receiving_sessions", sa.Column("device_name", sa.String(120), nullable=True))
    op.add_column("warehouse_vendor_receiving_sessions", sa.Column("spoken_text", sa.Text(), nullable=True))
    # Exact amounts in the item's unit (kg, L, pcs); the pack counts stay as they are.
    op.add_column("warehouse_vendor_receiving_lines", sa.Column("expected_amount", sa.Numeric(12, 3), nullable=True))
    op.add_column("warehouse_vendor_receiving_lines", sa.Column("received_amount", sa.Numeric(12, 3), nullable=True))


def downgrade() -> None:
    op.drop_column("warehouse_vendor_receiving_lines", "received_amount")
    op.drop_column("warehouse_vendor_receiving_lines", "expected_amount")
    op.drop_column("warehouse_vendor_receiving_sessions", "spoken_text")
    op.drop_column("warehouse_vendor_receiving_sessions", "device_name")
    op.drop_column("warehouse_vendor_receiving_sessions", "confirmed_via")
