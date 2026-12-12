"""users.mcp_enabled: Claude/Alexa access is off unless a super admin turns it on

Revision ID: 202612120001
Revises: 202612110001
"""

import sqlalchemy as sa
from alembic import op

revision = "202612120001"
down_revision = "202612110001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("mcp_enabled", sa.Boolean(), server_default="false", nullable=False))


def downgrade() -> None:
    op.drop_column("users", "mcp_enabled")
