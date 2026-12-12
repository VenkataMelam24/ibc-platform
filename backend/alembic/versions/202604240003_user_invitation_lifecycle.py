"""user invitation lifecycle

Revision ID: 202604240003
Revises: 202604240002
Create Date: 2026-04-24
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "202604240003"
down_revision: str | None = "202604240002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'IBC_ADMIN'")
    user_status = postgresql.ENUM(
        "INVITED",
        "ACTIVE",
        "INACTIVE",
        name="user_status",
    )
    user_status.create(op.get_bind(), checkfirst=True)

    op.alter_column("users", "hashed_password", nullable=True)
    op.add_column(
        "users",
        sa.Column(
            "status",
            user_status,
            server_default="ACTIVE",
            nullable=False,
        ),
    )
    op.add_column("users", sa.Column("invite_token", sa.String(length=255), nullable=True))
    op.add_column("users", sa.Column("invite_otp", sa.String(length=6), nullable=True))
    op.add_column(
        "users",
        sa.Column("invite_expires_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "users",
        sa.Column("invite_accepted_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "users",
        sa.Column("invited_by_user_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.add_column(
        "users",
        sa.Column("last_login_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index(op.f("ix_users_invite_token"), "users", ["invite_token"], unique=False)
    op.create_foreign_key(
        op.f("fk_users_invited_by_user_id_users"),
        "users",
        "users",
        ["invited_by_user_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint(op.f("fk_users_invited_by_user_id_users"), "users", type_="foreignkey")
    op.drop_index(op.f("ix_users_invite_token"), table_name="users")
    op.drop_column("users", "last_login_at")
    op.drop_column("users", "invited_by_user_id")
    op.drop_column("users", "invite_accepted_at")
    op.drop_column("users", "invite_expires_at")
    op.drop_column("users", "invite_otp")
    op.drop_column("users", "invite_token")
    op.drop_column("users", "status")
    op.alter_column("users", "hashed_password", nullable=False)
    postgresql.ENUM(name="user_status").drop(op.get_bind(), checkfirst=True)
