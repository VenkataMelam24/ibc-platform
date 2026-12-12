"""quantity stock mode: stock ledger and balances

Revision ID: 202612100002
Revises: 202612100001
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "202612100002"
down_revision = "202612100001"
branch_labels = None
depends_on = None

LOCATION_CHECK = (
    "(location_type = 'WAREHOUSE' AND branch_id IS NULL) "
    "OR (location_type = 'BRANCH' AND branch_id IS NOT NULL)"
)


def upgrade() -> None:
    op.create_table(
        "stock_movements",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("location_type", sa.String(20), nullable=False),
        sa.Column(
            "branch_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("branches.id", ondelete="RESTRICT"),
            nullable=True,
        ),
        sa.Column(
            "item_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("inventory_items.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("quantity", sa.Numeric(12, 3), nullable=False),
        sa.Column("movement_type", sa.String(30), nullable=False),
        sa.Column(
            "vendor_po_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("warehouse_vendor_purchase_orders.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "invoice_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("warehouse_vendor_invoices.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "inventory_order_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("inventory_orders.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "reverses_movement_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("stock_movements.id", ondelete="RESTRICT"),
            nullable=True,
        ),
        sa.Column("source", sa.String(20), nullable=False),
        sa.Column(
            "actor_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("device_name", sa.String(100), nullable=True),
        sa.Column("spoken_text", sa.Text(), nullable=True),
        sa.Column("expiry_date", sa.Date(), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(LOCATION_CHECK, name="location"),
        sa.CheckConstraint("quantity <> 0", name="quantity_nonzero"),
    )
    op.create_index(
        "ix_stock_movements_location_item",
        "stock_movements",
        ["location_type", "branch_id", "item_id"],
    )
    op.create_index("ix_stock_movements_created_at", "stock_movements", ["created_at"])
    op.create_index(
        "ux_stock_movements_one_undo",
        "stock_movements",
        ["reverses_movement_id"],
        unique=True,
        postgresql_where=sa.text("reverses_movement_id IS NOT NULL"),
    )

    op.create_table(
        "stock_balances",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("location_type", sa.String(20), nullable=False),
        sa.Column(
            "branch_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("branches.id", ondelete="RESTRICT"),
            nullable=True,
        ),
        sa.Column(
            "item_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("inventory_items.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("quantity", sa.Numeric(12, 3), nullable=False, server_default="0"),
        sa.Column("last_counted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "last_counted_by_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(LOCATION_CHECK, name="location"),
    )
    op.create_index(
        "ux_stock_balances_location_item",
        "stock_balances",
        ["location_type", "branch_id", "item_id"],
        unique=True,
        postgresql_nulls_not_distinct=True,
    )


def downgrade() -> None:
    op.drop_index("ux_stock_balances_location_item", table_name="stock_balances")
    op.drop_table("stock_balances")
    op.drop_index("ux_stock_movements_one_undo", table_name="stock_movements")
    op.drop_index("ix_stock_movements_created_at", table_name="stock_movements")
    op.drop_index("ix_stock_movements_location_item", table_name="stock_movements")
    op.drop_table("stock_movements")
