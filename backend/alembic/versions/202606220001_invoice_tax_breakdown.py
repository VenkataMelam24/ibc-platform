"""store invoice tax rate breakdowns

Revision ID: 202606220001
Revises: 202606210002
"""

from alembic import op
import sqlalchemy as sa


revision = "202606220001"
down_revision = "202606210002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "warehouse_vendor_invoices",
        sa.Column("tax_breakdown", sa.JSON(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("warehouse_vendor_invoices", "tax_breakdown")
