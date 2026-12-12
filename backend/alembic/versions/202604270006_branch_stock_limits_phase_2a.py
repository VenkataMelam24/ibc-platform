"""branch stock limits phase 2a

Revision ID: 202604270006
Revises: 202604270005
Create Date: 2026-04-27
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision: str = "202604270006"
down_revision: str | None = "202604270005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "branch_stock_limits",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("item_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("min_stock", sa.Numeric(10, 2), nullable=False),
        sa.Column("reorder_point", sa.Numeric(10, 2), nullable=False),
        sa.Column("max_stock", sa.Numeric(10, 2), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("created_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("updated_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["branch_id"], ["branches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["created_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["item_id"], ["inventory_items.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["updated_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "item_id",
            "branch_id",
            name="uq_branch_stock_limits_item_id_branch_id",
        ),
    )
    op.create_index(
        "ix_branch_stock_limits_branch_id",
        "branch_stock_limits",
        ["branch_id"],
    )
    op.create_index(
        "ix_branch_stock_limits_item_id",
        "branch_stock_limits",
        ["item_id"],
    )


def downgrade() -> None:
    op.drop_index("ix_branch_stock_limits_item_id", table_name="branch_stock_limits")
    op.drop_index("ix_branch_stock_limits_branch_id", table_name="branch_stock_limits")
    op.drop_table("branch_stock_limits")
