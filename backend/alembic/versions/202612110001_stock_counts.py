"""quantity stock mode: recon counts

Revision ID: 202612110001
Revises: 202612100004
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "202612110001"
down_revision = "202612100004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "stock_counts",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("location_type", sa.String(20), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("branches.id", ondelete="RESTRICT"), nullable=True),
        sa.Column("item_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("inventory_items.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("expected_quantity", sa.Numeric(12, 3), nullable=False),
        sa.Column("counted_quantity", sa.Numeric(12, 3), nullable=False),
        sa.Column("difference", sa.Numeric(12, 3), nullable=False),
        sa.Column("difference_percent", sa.Numeric(8, 2), nullable=True),
        sa.Column("alerted", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("movement_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("stock_movements.id", ondelete="RESTRICT"), nullable=True),
        sa.Column("source", sa.String(20), nullable=False, server_default="APP"),
        sa.Column("actor_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("device_name", sa.String(100), nullable=True),
        sa.Column("spoken_text", sa.Text(), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint(
            "(location_type = 'WAREHOUSE' AND branch_id IS NULL) OR (location_type = 'BRANCH' AND branch_id IS NOT NULL)",
            name="location",
        ),
    )
    op.create_index("ix_stock_counts_location_created", "stock_counts", ["location_type", "branch_id", "created_at"])


def downgrade() -> None:
    op.drop_index("ix_stock_counts_location_created", table_name="stock_counts")
    op.drop_table("stock_counts")
