"""backfill inventory order po values

Revision ID: 202604270015
Revises: 202604270014
Create Date: 2026-04-27
"""

from collections.abc import Sequence

from alembic import op


revision: str = "202604270015"
down_revision: str | None = "202604270014"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        """
        UPDATE inventory_order_items AS order_item
        SET
            unit_price = COALESCE(NULLIF(order_item.unit_price, 0), item.price_per_unit, 0),
            currency = COALESCE(NULLIF(order_item.currency, ''), item.currency, 'EUR'),
            line_total = order_item.requested_units
                * COALESCE(NULLIF(order_item.unit_price, 0), item.price_per_unit, 0)
        FROM inventory_items AS item
        WHERE order_item.item_id = item.id
          AND (
              order_item.unit_price IS NULL
              OR order_item.unit_price = 0
              OR order_item.line_total IS NULL
              OR order_item.line_total = 0
          )
        """
    )
    op.execute(
        """
        UPDATE inventory_orders AS inventory_order
        SET
            total_po_value = totals.total_po_value,
            currency = COALESCE(NULLIF(inventory_order.currency, ''), totals.currency, 'EUR')
        FROM (
            SELECT
                order_id,
                COALESCE(SUM(line_total), 0) AS total_po_value,
                COALESCE(MAX(currency), 'EUR') AS currency
            FROM inventory_order_items
            GROUP BY order_id
        ) AS totals
        WHERE inventory_order.id = totals.order_id
          AND (
              inventory_order.total_po_value IS NULL
              OR inventory_order.total_po_value = 0
          )
        """
    )


def downgrade() -> None:
    pass
