"""notification recipients v1

Revision ID: 202604250001
Revises: 202604240008
Create Date: 2026-04-25
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "202604250001"
down_revision: str | None = "202604240008"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "notification_recipients",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("notification_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("recipient_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("is_read", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["notification_id"],
            ["notifications.id"],
            name=op.f("fk_notification_recipients_notification_id_notifications"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["recipient_user_id"],
            ["users.id"],
            name=op.f("fk_notification_recipients_recipient_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_notification_recipients")),
        sa.UniqueConstraint(
            "notification_id",
            "recipient_user_id",
            name="uq_notification_recipients_notification_user",
        ),
    )
    op.create_index(
        "ix_notification_recipients_recipient_user_id",
        "notification_recipients",
        ["recipient_user_id"],
    )
    op.create_index(
        "ix_notification_recipients_is_read",
        "notification_recipients",
        ["is_read"],
    )
    op.create_index(
        "ix_notification_recipients_created_at",
        "notification_recipients",
        ["created_at"],
    )
    op.create_index(
        "ix_notification_recipients_notification_id",
        "notification_recipients",
        ["notification_id"],
    )

    op.execute(
        sa.text(
            """
            INSERT INTO notification_recipients (
                id,
                notification_id,
                recipient_user_id,
                is_read,
                read_at,
                created_at,
                updated_at
            )
            SELECT
                md5(random()::text || clock_timestamp()::text)::uuid,
                n.id,
                n.recipient_user_id,
                n.is_read,
                n.read_at,
                n.created_at,
                n.updated_at
            FROM notifications n
            JOIN users u ON u.id = n.recipient_user_id
            WHERE n.recipient_user_id IS NOT NULL
              AND u.status = 'ACTIVE'
              AND u.is_active IS TRUE
            ON CONFLICT (notification_id, recipient_user_id) DO NOTHING
            """,
        ),
    )
    op.execute(
        sa.text(
            """
            INSERT INTO notification_recipients (
                id,
                notification_id,
                recipient_user_id,
                is_read,
                read_at,
                created_at,
                updated_at
            )
            SELECT DISTINCT
                md5(random()::text || clock_timestamp()::text)::uuid,
                n.id,
                u.id,
                n.is_read,
                n.read_at,
                n.created_at,
                n.updated_at
            FROM notifications n
            JOIN users u
              ON u.role IN ('SUPER_ADMIN', 'IBC_ADMIN')
             AND u.status = 'ACTIVE'
             AND u.is_active IS TRUE
            WHERE n.recipient_user_id IS NULL
            ON CONFLICT (notification_id, recipient_user_id) DO NOTHING
            """,
        ),
    )
    op.execute(
        sa.text(
            """
            INSERT INTO notification_recipients (
                id,
                notification_id,
                recipient_user_id,
                is_read,
                read_at,
                created_at,
                updated_at
            )
            SELECT DISTINCT
                md5(random()::text || clock_timestamp()::text)::uuid,
                n.id,
                u.id,
                n.is_read,
                n.read_at,
                n.created_at,
                n.updated_at
            FROM notifications n
            JOIN user_branch_assignments uba ON uba.branch_id = n.branch_id
            JOIN users u
              ON u.id = uba.user_id
             AND u.role IN ('OPERATIONS_MANAGER', 'BRANCH_MANAGER', 'STAKEHOLDER')
             AND u.status = 'ACTIVE'
             AND u.is_active IS TRUE
            WHERE n.recipient_user_id IS NULL
              AND n.branch_id IS NOT NULL
            ON CONFLICT (notification_id, recipient_user_id) DO NOTHING
            """,
        ),
    )

    op.drop_index(op.f("ix_notifications_recipient_user_id"), table_name="notifications")
    op.drop_index(op.f("ix_notifications_is_read"), table_name="notifications")
    op.drop_constraint(
        op.f("fk_notifications_recipient_user_id_users"),
        "notifications",
        type_="foreignkey",
    )
    op.drop_column("notifications", "recipient_user_id")
    op.drop_column("notifications", "is_read")
    op.drop_column("notifications", "read_at")


def downgrade() -> None:
    op.add_column(
        "notifications",
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "notifications",
        sa.Column(
            "is_read",
            sa.Boolean(),
            server_default="false",
            nullable=False,
        ),
    )
    op.add_column(
        "notifications",
        sa.Column("recipient_user_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_foreign_key(
        op.f("fk_notifications_recipient_user_id_users"),
        "notifications",
        "users",
        ["recipient_user_id"],
        ["id"],
        ondelete="CASCADE",
    )
    op.create_index(
        op.f("ix_notifications_is_read"),
        "notifications",
        ["is_read"],
    )
    op.create_index(
        op.f("ix_notifications_recipient_user_id"),
        "notifications",
        ["recipient_user_id"],
    )
    op.execute(
        sa.text(
            """
            UPDATE notifications n
            SET
                recipient_user_id = nr.recipient_user_id,
                is_read = nr.is_read,
                read_at = nr.read_at
            FROM notification_recipients nr
            WHERE nr.notification_id = n.id
              AND nr.id = (
                  SELECT nr2.id
                  FROM notification_recipients nr2
                  WHERE nr2.notification_id = n.id
                  ORDER BY nr2.created_at ASC
                  LIMIT 1
              )
            """,
        ),
    )
    op.drop_index(
        "ix_notification_recipients_notification_id",
        table_name="notification_recipients",
    )
    op.drop_index(
        "ix_notification_recipients_created_at",
        table_name="notification_recipients",
    )
    op.drop_index(
        "ix_notification_recipients_is_read",
        table_name="notification_recipients",
    )
    op.drop_index(
        "ix_notification_recipients_recipient_user_id",
        table_name="notification_recipients",
    )
    op.drop_table("notification_recipients")
