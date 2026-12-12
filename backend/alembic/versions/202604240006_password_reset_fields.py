"""password reset fields

Revision ID: 202604240006
Revises: 202604240005
Create Date: 2026-04-24
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa


revision: str = "202604240006"
down_revision: str | None = "202604240005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("reset_password_token", sa.String(length=255), nullable=True),
    )
    op.add_column(
        "users",
        sa.Column("reset_password_otp", sa.String(length=6), nullable=True),
    )
    op.add_column(
        "users",
        sa.Column(
            "reset_password_expires_at",
            sa.DateTime(timezone=True),
            nullable=True,
        ),
    )
    op.add_column(
        "users",
        sa.Column("reset_password_used_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index(
        op.f("ix_users_reset_password_token"),
        "users",
        ["reset_password_token"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_users_reset_password_token"), table_name="users")
    op.drop_column("users", "reset_password_used_at")
    op.drop_column("users", "reset_password_expires_at")
    op.drop_column("users", "reset_password_otp")
    op.drop_column("users", "reset_password_token")
