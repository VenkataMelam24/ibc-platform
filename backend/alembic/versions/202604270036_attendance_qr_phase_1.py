"""attendance qr phase 1

Revision ID: 202604270036
Revises: 202604270035
Create Date: 2026-05-08
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision: str = "202604270036"
down_revision: str | None = "202604270035"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "branches",
        sa.Column("attendance_qr_token", sa.String(length=128), nullable=True),
    )
    op.add_column(
        "branches",
        sa.Column(
            "attendance_qr_enabled",
            sa.Boolean(),
            server_default=sa.text("true"),
            nullable=False,
        ),
    )
    op.add_column(
        "branches",
        sa.Column("attendance_qr_generated_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "branches",
        sa.Column("attendance_qr_rotated_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index(
        "ix_branches_attendance_qr_token",
        "branches",
        ["attendance_qr_token"],
        unique=True,
    )
    op.execute(
        """
        UPDATE branches
        SET attendance_qr_token = md5(random()::text || clock_timestamp()::text || id::text),
            attendance_qr_generated_at = now()
        WHERE attendance_qr_token IS NULL
        """
    )

    op.add_column(
        "staff_attendance_logs",
        sa.Column("roster_entry_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_index(
        "ix_staff_attendance_logs_roster_entry_id",
        "staff_attendance_logs",
        ["roster_entry_id"],
    )
    op.create_foreign_key(
        "fk_staff_attendance_logs_roster_entry_id_roster_entries",
        "staff_attendance_logs",
        "roster_entries",
        ["roster_entry_id"],
        ["id"],
        ondelete="SET NULL",
    )

    op.add_column(
        "staff_manual_signin_requests",
        sa.Column("roster_entry_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.add_column(
        "staff_manual_signin_requests",
        sa.Column(
            "request_type",
            sa.String(length=50),
            server_default="SIGN_IN",
            nullable=False,
        ),
    )
    op.create_index(
        "ix_staff_manual_signin_requests_roster_entry_id",
        "staff_manual_signin_requests",
        ["roster_entry_id"],
    )
    op.create_foreign_key(
        "fk_staff_manual_signin_requests_roster_entry_id_roster_entries",
        "staff_manual_signin_requests",
        "roster_entries",
        ["roster_entry_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint(
        "fk_staff_manual_signin_requests_roster_entry_id_roster_entries",
        "staff_manual_signin_requests",
        type_="foreignkey",
    )
    op.drop_index(
        "ix_staff_manual_signin_requests_roster_entry_id",
        table_name="staff_manual_signin_requests",
    )
    op.drop_column("staff_manual_signin_requests", "request_type")
    op.drop_column("staff_manual_signin_requests", "roster_entry_id")

    op.drop_constraint(
        "fk_staff_attendance_logs_roster_entry_id_roster_entries",
        "staff_attendance_logs",
        type_="foreignkey",
    )
    op.drop_index(
        "ix_staff_attendance_logs_roster_entry_id",
        table_name="staff_attendance_logs",
    )
    op.drop_column("staff_attendance_logs", "roster_entry_id")

    op.drop_index("ix_branches_attendance_qr_token", table_name="branches")
    op.drop_column("branches", "attendance_qr_rotated_at")
    op.drop_column("branches", "attendance_qr_generated_at")
    op.drop_column("branches", "attendance_qr_enabled")
    op.drop_column("branches", "attendance_qr_token")
