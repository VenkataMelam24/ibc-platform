"""alexa_devices (pairing an Echo to a user) and alexa_conversations (Claude history per session)

Revision ID: 202612120003
Revises: 202612120002
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "202612120003"
down_revision = "202612120002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "alexa_devices",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("device_id", sa.String(length=512), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=True),
        sa.Column("name", sa.String(length=100), nullable=True),
        sa.Column("pairing_code", sa.String(length=6), nullable=True),
        sa.Column("pairing_expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("linked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_alexa_devices_device_id", "alexa_devices", ["device_id"], unique=True)
    op.create_index("ix_alexa_devices_user_id", "alexa_devices", ["user_id"])
    op.create_index("ix_alexa_devices_pairing_code", "alexa_devices", ["pairing_code"])
    op.create_table(
        "alexa_conversations",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("session_id", sa.String(length=512), nullable=False),
        sa.Column("device_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("alexa_devices.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("messages", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_alexa_conversations_session_id", "alexa_conversations", ["session_id"], unique=True)
    op.create_index("ix_alexa_conversations_device_id", "alexa_conversations", ["device_id"])
    op.create_index("ix_alexa_conversations_user_id", "alexa_conversations", ["user_id"])


def downgrade() -> None:
    op.drop_table("alexa_conversations")
    op.drop_table("alexa_devices")
