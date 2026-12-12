"""allow the same branch cart product from different vendors

Revision ID: 202606210002
Revises: 202606210001
"""
from alembic import op

revision = "202606210002"
down_revision = "202606210001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_constraint(
        "uq_branch_replenishment_cart_items_cart_id_item_id",
        "branch_replenishment_cart_items",
        type_="unique",
    )
    op.create_unique_constraint(
        "uq_branch_cart_item_product_vendor",
        "branch_replenishment_cart_items",
        ["cart_id", "item_id", "selected_vendor_price_id"],
    )


def downgrade() -> None:
    op.drop_constraint(
        "uq_branch_cart_item_product_vendor",
        "branch_replenishment_cart_items",
        type_="unique",
    )
    op.create_unique_constraint(
        "uq_branch_replenishment_cart_items_cart_id_item_id",
        "branch_replenishment_cart_items",
        ["cart_id", "item_id"],
    )
