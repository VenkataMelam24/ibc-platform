"""backfill vendor price inventory item links

Revision ID: 202604270033
Revises: 202604270032
Create Date: 2026-05-08
"""

from collections.abc import Sequence

from alembic import op


revision: str = "202604270033"
down_revision: str | None = "202604270032"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Safe path 1: vendor price -> warehouse product -> explicit branch inventory item.
    op.execute(
        """
        UPDATE inventory_vendor_product_prices AS price
        SET item_id = product.branch_inventory_item_id
        FROM warehouse_products AS product
        WHERE price.item_id IS NULL
          AND price.warehouse_product_id = product.id
          AND product.branch_inventory_item_id IS NOT NULL
          AND NOT EXISTS (
              SELECT 1
              FROM inventory_vendor_product_prices AS conflict
              WHERE conflict.vendor_id = price.vendor_id
                AND conflict.item_id = product.branch_inventory_item_id
                AND conflict.id <> price.id
          )
        """
    )

    # Safe path 2: exact warehouse product code -> inventory item barcode.
    op.execute(
        """
        UPDATE inventory_vendor_product_prices AS price
        SET item_id = item.id
        FROM warehouse_products AS product
        JOIN inventory_items AS item
          ON item.barcode = product.product_code
        WHERE price.item_id IS NULL
          AND price.warehouse_product_id = product.id
          AND product.product_code IS NOT NULL
          AND NOT EXISTS (
              SELECT 1
              FROM inventory_vendor_product_prices AS conflict
              WHERE conflict.vendor_id = price.vendor_id
                AND conflict.item_id = item.id
                AND conflict.id <> price.id
          )
        """
    )


def downgrade() -> None:
    # Data backfill only. Do not remove links that may have since been used by receiving.
    pass
