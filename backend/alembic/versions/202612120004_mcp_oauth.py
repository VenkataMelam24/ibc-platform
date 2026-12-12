"""OAuth sign-in for the MCP endpoint (claude.ai / Claude Desktop custom connectors)

Revision ID: 202612120004
Revises: 202612120003
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "202612120004"
down_revision = "202612120003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "mcp_oauth_clients",
        sa.Column("client_id", sa.String(length=64), primary_key=True),
        sa.Column("client_name", sa.String(length=200), nullable=True),
        sa.Column("client_info", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_table(
        "mcp_oauth_authorizations",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "client_id",
            sa.String(length=64),
            sa.ForeignKey("mcp_oauth_clients.client_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("redirect_uri", sa.Text(), nullable=False),
        sa.Column("redirect_uri_provided_explicitly", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("code_challenge", sa.String(length=128), nullable=False),
        sa.Column("scopes", sa.JSON(), nullable=False),
        sa.Column("state", sa.Text(), nullable=True),
        sa.Column("resource", sa.Text(), nullable=True),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=True),
        sa.Column("code_hash", sa.String(length=64), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_mcp_oauth_authorizations_client_id", "mcp_oauth_authorizations", ["client_id"])
    op.create_index("ix_mcp_oauth_authorizations_code_hash", "mcp_oauth_authorizations", ["code_hash"], unique=True)

    op.add_column("mcp_access_tokens", sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(
        "mcp_access_tokens",
        sa.Column(
            "oauth_client_id",
            sa.String(length=64),
            sa.ForeignKey("mcp_oauth_clients.client_id", ondelete="CASCADE"),
            nullable=True,
        ),
    )
    op.add_column("mcp_access_tokens", sa.Column("refresh_token_hash", sa.String(length=64), nullable=True))
    op.add_column("mcp_access_tokens", sa.Column("refresh_expires_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("mcp_access_tokens", sa.Column("scopes", sa.String(length=200), nullable=True))
    op.add_column("mcp_access_tokens", sa.Column("resource", sa.Text(), nullable=True))
    op.create_index("ix_mcp_access_tokens_oauth_client_id", "mcp_access_tokens", ["oauth_client_id"])
    op.create_index("ix_mcp_access_tokens_refresh_token_hash", "mcp_access_tokens", ["refresh_token_hash"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_mcp_access_tokens_refresh_token_hash", table_name="mcp_access_tokens")
    op.drop_index("ix_mcp_access_tokens_oauth_client_id", table_name="mcp_access_tokens")
    for column in ("resource", "scopes", "refresh_expires_at", "refresh_token_hash", "oauth_client_id", "expires_at"):
        op.drop_column("mcp_access_tokens", column)
    op.drop_table("mcp_oauth_authorizations")
    op.drop_table("mcp_oauth_clients")
