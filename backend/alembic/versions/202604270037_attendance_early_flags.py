"""attendance early flags

Revision ID: 202604270037
Revises: 202604270036
Create Date: 2026-05-08
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = "202604270037"
down_revision: str | None = "202604270036"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "staff_attendance_logs",
        sa.Column(
            "early_sign_in",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
    )
    op.add_column(
        "staff_attendance_logs",
        sa.Column(
            "early_sign_out",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
    )
    op.add_column(
        "staff_attendance_logs",
        sa.Column("early_sign_in_confirmed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "staff_attendance_logs",
        sa.Column("early_sign_out_confirmed_at", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("staff_attendance_logs", "early_sign_out_confirmed_at")
    op.drop_column("staff_attendance_logs", "early_sign_in_confirmed_at")
    op.drop_column("staff_attendance_logs", "early_sign_out")
    op.drop_column("staff_attendance_logs", "early_sign_in")
