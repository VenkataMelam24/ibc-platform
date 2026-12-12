"""vendor po draft to sent

Revision ID: 202604270034
Revises: 202604270033
Create Date: 2026-05-08
"""

from collections.abc import Sequence

from alembic import op


revision: str = "202604270034"
down_revision: str | None = "202604270033"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        """
        UPDATE warehouse_vendor_purchase_orders
        SET status = 'SENT'
        WHERE status = 'DRAFT'
        """
    )


def downgrade() -> None:
    # Do not downgrade business state from SENT back to DRAFT.
    pass
