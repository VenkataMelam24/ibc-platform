"""store selected vendor price on branch cart items

Revision ID: 202606210001
Revises: e3921d50efbb
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "202606210001"
down_revision = "e3921d50efbb"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "branch_replenishment_cart_items",
        sa.Column("selected_vendor_price_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_foreign_key(
        "fk_branch_cart_item_selected_vendor_price",
        "branch_replenishment_cart_items",
        "inventory_vendor_product_prices",
        ["selected_vendor_price_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint("fk_branch_cart_item_selected_vendor_price", "branch_replenishment_cart_items", type_="foreignkey")
    op.drop_column("branch_replenishment_cart_items", "selected_vendor_price_id")
