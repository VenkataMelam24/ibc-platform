"""mcp_access_tokens.kind: CLAUDE (full tools) or ALEXA (voice tools only)

Revision ID: 202612120002
Revises: 202612120001
"""

import sqlalchemy as sa
from alembic import op

revision = "202612120002"
down_revision = "202612120001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "mcp_access_tokens",
        sa.Column("kind", sa.String(length=20), server_default="CLAUDE", nullable=False),
    )


def downgrade() -> None:
    op.drop_column("mcp_access_tokens", "kind")
