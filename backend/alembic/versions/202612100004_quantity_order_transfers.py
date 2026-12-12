"""quantity stock mode: warehouse -> branch orders in amounts

Revision ID: 202612100004
Revises: 202612100003
"""

from alembic import op
import sqlalchemy as sa


revision = "202612100004"
down_revision = "202612100003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # What the branch confirmed it received, in the item's unit.
    op.add_column("inventory_order_items", sa.Column("received_quantity", sa.Numeric(12, 3), nullable=True))
    # A quantity-mode receipt is confirmed (by voice or in the app) instead of scanned.
    op.add_column("inventory_receiving_sessions", sa.Column("confirmed_via", sa.String(20), nullable=True))
    op.add_column("inventory_receiving_sessions", sa.Column("device_name", sa.String(120), nullable=True))
    op.add_column("inventory_receiving_sessions", sa.Column("spoken_text", sa.Text(), nullable=True))
    # Item by item: expected, received and missing amounts; and how head office settled it.
    op.add_column("inventory_receiving_discrepancy_cases", sa.Column("quantity_lines", sa.JSON(), nullable=True))
    op.add_column("inventory_receiving_discrepancy_cases", sa.Column("resolution_type", sa.String(30), nullable=True))


def downgrade() -> None:
    op.drop_column("inventory_receiving_discrepancy_cases", "resolution_type")
    op.drop_column("inventory_receiving_discrepancy_cases", "quantity_lines")
    op.drop_column("inventory_receiving_sessions", "spoken_text")
    op.drop_column("inventory_receiving_sessions", "device_name")
    op.drop_column("inventory_receiving_sessions", "confirmed_via")
    op.drop_column("inventory_order_items", "received_quantity")
