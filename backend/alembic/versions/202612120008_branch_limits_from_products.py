"""Give branch stock limits to products a Branch Manager set up (warehouse mode off)

Until now a Branch Manager's product setup saved min / reorder / max on the product only, while
Live Inventory and low-stock status read the branch's own limits, so they showed "Not set". For
each such product (linked to a branch inventory item, all three limits set, created by a Branch
Manager), add the limits for that manager's branches where the branch has none yet.

Revision ID: 202612120008
Revises: 202612120007
"""

from alembic import op

revision = "202612120008"
down_revision = "202612120007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        INSERT INTO branch_stock_limits
            (id, item_id, branch_id, min_stock, reorder_point, max_stock, is_active, created_by_id, updated_by_id)
        SELECT gen_random_uuid(), wp.branch_inventory_item_id, uba.branch_id,
               wp.min_stock, wp.reorder_point, wp.max_stock, true, wp.created_by_id, wp.created_by_id
        FROM warehouse_products wp
        JOIN users u ON u.id = wp.created_by_id AND u.role = 'BRANCH_MANAGER'
        JOIN user_branch_assignments uba ON uba.user_id = u.id
        WHERE wp.branch_inventory_item_id IS NOT NULL
          AND wp.min_stock IS NOT NULL AND wp.reorder_point IS NOT NULL AND wp.max_stock IS NOT NULL
          AND NOT EXISTS (
              SELECT 1 FROM branch_stock_limits bsl
              WHERE bsl.item_id = wp.branch_inventory_item_id AND bsl.branch_id = uba.branch_id
          )
        """
    )


def downgrade() -> None:
    # Data repair only; the limits are kept (removing them would bring "Not set" back).
    pass
