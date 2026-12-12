"""staff attendance

Revision ID: 202604250006
Revises: 202604250005
Create Date: 2026-04-25
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "202604250006"
down_revision: str | None = "202604250005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "staff_manual_signin_requests",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("staff_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("requested_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=50), server_default="PENDING", nullable=False),
        sa.Column("reviewed_by_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("review_note", sa.Text(), nullable=True),
        sa.Column("created_attendance_id", postgresql.UUID(as_uuid=True), nullable=True),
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
            ["branch_id"],
            ["branches.id"],
            name=op.f("fk_staff_manual_signin_requests_branch_id_branches"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["reviewed_by_user_id"],
            ["users.id"],
            name=op.f("fk_staff_manual_signin_requests_reviewed_by_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["staff_user_id"],
            ["users.id"],
            name=op.f("fk_staff_manual_signin_requests_staff_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_staff_manual_signin_requests")),
    )
    op.create_table(
        "staff_attendance_logs",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("staff_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("sign_in_time", sa.DateTime(timezone=True), nullable=True),
        sa.Column("sign_out_time", sa.DateTime(timezone=True), nullable=True),
        sa.Column("sign_in_method", sa.String(length=50), nullable=True),
        sa.Column("sign_out_method", sa.String(length=50), nullable=True),
        sa.Column("approved_by_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("manual_request_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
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
            ["approved_by_user_id"],
            ["users.id"],
            name=op.f("fk_staff_attendance_logs_approved_by_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["branch_id"],
            ["branches.id"],
            name=op.f("fk_staff_attendance_logs_branch_id_branches"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["manual_request_id"],
            ["staff_manual_signin_requests.id"],
            name=op.f("fk_staff_attendance_logs_manual_request_id_staff_manual_signin_requests"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["staff_user_id"],
            ["users.id"],
            name=op.f("fk_staff_attendance_logs_staff_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_staff_attendance_logs")),
    )
    op.create_foreign_key(
        op.f("fk_staff_manual_signin_requests_created_attendance_id_staff_attendance_logs"),
        "staff_manual_signin_requests",
        "staff_attendance_logs",
        ["created_attendance_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index(
        "ix_staff_manual_signin_requests_staff_user_id",
        "staff_manual_signin_requests",
        ["staff_user_id"],
    )
    op.create_index(
        "ix_staff_manual_signin_requests_branch_id",
        "staff_manual_signin_requests",
        ["branch_id"],
    )
    op.create_index(
        "ix_staff_manual_signin_requests_status",
        "staff_manual_signin_requests",
        ["status"],
    )
    op.create_index(
        "ix_staff_manual_signin_requests_requested_at",
        "staff_manual_signin_requests",
        ["requested_at"],
    )
    op.create_index(
        "ix_staff_attendance_logs_staff_user_id",
        "staff_attendance_logs",
        ["staff_user_id"],
    )
    op.create_index(
        "ix_staff_attendance_logs_branch_id",
        "staff_attendance_logs",
        ["branch_id"],
    )
    op.create_index(
        "ix_staff_attendance_logs_sign_in_time",
        "staff_attendance_logs",
        ["sign_in_time"],
    )


def downgrade() -> None:
    op.drop_index("ix_staff_attendance_logs_sign_in_time", table_name="staff_attendance_logs")
    op.drop_index("ix_staff_attendance_logs_branch_id", table_name="staff_attendance_logs")
    op.drop_index("ix_staff_attendance_logs_staff_user_id", table_name="staff_attendance_logs")
    op.drop_index(
        "ix_staff_manual_signin_requests_requested_at",
        table_name="staff_manual_signin_requests",
    )
    op.drop_index(
        "ix_staff_manual_signin_requests_status",
        table_name="staff_manual_signin_requests",
    )
    op.drop_index(
        "ix_staff_manual_signin_requests_branch_id",
        table_name="staff_manual_signin_requests",
    )
    op.drop_index(
        "ix_staff_manual_signin_requests_staff_user_id",
        table_name="staff_manual_signin_requests",
    )
    op.drop_constraint(
        op.f("fk_staff_manual_signin_requests_created_attendance_id_staff_attendance_logs"),
        "staff_manual_signin_requests",
        type_="foreignkey",
    )
    op.drop_table("staff_attendance_logs")
    op.drop_table("staff_manual_signin_requests")
