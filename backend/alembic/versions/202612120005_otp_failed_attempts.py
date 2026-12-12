"""users.otp_failed_attempts: cancel an invite / password reset code after too many wrong tries

Revision ID: 202612120005
Revises: 202612120004
"""

import sqlalchemy as sa
from alembic import op

revision = "202612120005"
down_revision = "202612120004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("otp_failed_attempts", sa.Integer(), nullable=False, server_default="0"))


def downgrade() -> None:
    op.drop_column("users", "otp_failed_attempts")
