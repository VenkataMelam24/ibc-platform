"""inventory_orders: cancellation columns that were in the model but never in a migration

The model had cancelled_by_id / cancelled_at / cancellation_reason on InventoryOrder, but no
migration created them, so a database built from migrations (the Azure dev DB) failed with
"column inventory_orders.cancellation_reason does not exist" (e.g. the replenishment cart).
IF NOT EXISTS keeps this safe on databases that already have them (older local ones).

Revision ID: 202612120006
Revises: 202612120005
"""

from alembic import op

revision = "202612120006"
down_revision = "202612120005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        "ALTER TABLE inventory_orders "
        "ADD COLUMN IF NOT EXISTS cancelled_by_id UUID REFERENCES users(id) ON DELETE SET NULL, "
        "ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMP WITH TIME ZONE, "
        "ADD COLUMN IF NOT EXISTS cancellation_reason TEXT"
    )


def downgrade() -> None:
    op.execute(
        "ALTER TABLE inventory_orders "
        "DROP COLUMN IF EXISTS cancellation_reason, "
        "DROP COLUMN IF EXISTS cancelled_at, "
        "DROP COLUMN IF EXISTS cancelled_by_id"
    )
