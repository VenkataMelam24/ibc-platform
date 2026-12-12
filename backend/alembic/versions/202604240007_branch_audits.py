"""branch audits

Revision ID: 202604240007
Revises: 202604240006
Create Date: 2026-04-24
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "202604240007"
down_revision: str | None = "202604240006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


score_label_enum = postgresql.ENUM(
    "EXCELLENT",
    "GOOD",
    "NEEDS_IMPROVEMENT",
    "CRITICAL_ATTENTION",
    name="branch_audit_score_label",
)
status_enum = postgresql.ENUM(
    "SUBMITTED",
    "REVIEWED",
    "ACTION_REQUIRED",
    "RESOLVED",
    name="branch_audit_status",
)
result_enum = postgresql.ENUM(
    "PASS",
    "FAIL",
    "NEEDS_ATTENTION",
    "NOT_CHECKED",
    name="branch_audit_result",
)


def upgrade() -> None:
    bind = op.get_bind()
    score_label_enum.create(bind, checkfirst=True)
    status_enum.create(bind, checkfirst=True)
    result_enum.create(bind, checkfirst=True)

    op.create_table(
        "branch_audit_reports",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("branch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("submitted_by_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("audit_date", sa.Date(), nullable=False),
        sa.Column("audit_time", sa.Time(), nullable=False),
        sa.Column("overall_notes", sa.Text(), nullable=True),
        sa.Column("total_items", sa.Integer(), nullable=False),
        sa.Column("passed_items", sa.Integer(), nullable=False),
        sa.Column("failed_items", sa.Integer(), nullable=False),
        sa.Column("needs_attention_items", sa.Integer(), nullable=False),
        sa.Column("not_checked_items", sa.Integer(), nullable=False),
        sa.Column("score_percentage", sa.Numeric(5, 2), nullable=False),
        sa.Column(
            "score_label",
            postgresql.ENUM(
                "EXCELLENT",
                "GOOD",
                "NEEDS_IMPROVEMENT",
                "CRITICAL_ATTENTION",
                name="branch_audit_score_label",
                create_type=False,
            ),
            nullable=False,
        ),
        sa.Column(
            "status",
            postgresql.ENUM(
                "SUBMITTED",
                "REVIEWED",
                "ACTION_REQUIRED",
                "RESOLVED",
                name="branch_audit_status",
                create_type=False,
            ),
            server_default="SUBMITTED",
            nullable=False,
        ),
        sa.Column("reviewed_by_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("review_notes", sa.Text(), nullable=True),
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
            name=op.f("fk_branch_audit_reports_branch_id_branches"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["reviewed_by_user_id"],
            ["users.id"],
            name=op.f("fk_branch_audit_reports_reviewed_by_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["submitted_by_user_id"],
            ["users.id"],
            name=op.f("fk_branch_audit_reports_submitted_by_user_id_users"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_branch_audit_reports")),
    )
    op.create_index(
        op.f("ix_branch_audit_reports_audit_date"),
        "branch_audit_reports",
        ["audit_date"],
    )
    op.create_index(
        op.f("ix_branch_audit_reports_branch_id"),
        "branch_audit_reports",
        ["branch_id"],
    )
    op.create_index(
        op.f("ix_branch_audit_reports_score_label"),
        "branch_audit_reports",
        ["score_label"],
    )
    op.create_index(
        op.f("ix_branch_audit_reports_status"),
        "branch_audit_reports",
        ["status"],
    )
    op.create_index(
        op.f("ix_branch_audit_reports_submitted_by_user_id"),
        "branch_audit_reports",
        ["submitted_by_user_id"],
    )

    op.create_table(
        "branch_audit_answers",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("audit_report_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("section_key", sa.String(length=100), nullable=False),
        sa.Column("section_title", sa.String(length=255), nullable=False),
        sa.Column("item_key", sa.String(length=100), nullable=False),
        sa.Column("item_label", sa.String(length=255), nullable=False),
        sa.Column(
            "result",
            postgresql.ENUM(
                "PASS",
                "FAIL",
                "NEEDS_ATTENTION",
                "NOT_CHECKED",
                name="branch_audit_result",
                create_type=False,
            ),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["audit_report_id"],
            ["branch_audit_reports.id"],
            name=op.f("fk_branch_audit_answers_audit_report_id_branch_audit_reports"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_branch_audit_answers")),
    )
    op.create_index(
        op.f("ix_branch_audit_answers_audit_report_id"),
        "branch_audit_answers",
        ["audit_report_id"],
    )

    op.create_table(
        "branch_audit_section_notes",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("audit_report_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("section_key", sa.String(length=100), nullable=False),
        sa.Column("section_title", sa.String(length=255), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["audit_report_id"],
            ["branch_audit_reports.id"],
            name=op.f(
                "fk_branch_audit_section_notes_audit_report_id_branch_audit_reports",
            ),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_branch_audit_section_notes")),
    )
    op.create_index(
        op.f("ix_branch_audit_section_notes_audit_report_id"),
        "branch_audit_section_notes",
        ["audit_report_id"],
    )


def downgrade() -> None:
    op.drop_index(
        op.f("ix_branch_audit_section_notes_audit_report_id"),
        table_name="branch_audit_section_notes",
    )
    op.drop_table("branch_audit_section_notes")
    op.drop_index(
        op.f("ix_branch_audit_answers_audit_report_id"),
        table_name="branch_audit_answers",
    )
    op.drop_table("branch_audit_answers")
    op.drop_index(
        op.f("ix_branch_audit_reports_submitted_by_user_id"),
        table_name="branch_audit_reports",
    )
    op.drop_index(
        op.f("ix_branch_audit_reports_status"),
        table_name="branch_audit_reports",
    )
    op.drop_index(
        op.f("ix_branch_audit_reports_score_label"),
        table_name="branch_audit_reports",
    )
    op.drop_index(
        op.f("ix_branch_audit_reports_branch_id"),
        table_name="branch_audit_reports",
    )
    op.drop_index(
        op.f("ix_branch_audit_reports_audit_date"),
        table_name="branch_audit_reports",
    )
    op.drop_table("branch_audit_reports")
    result_enum.drop(op.get_bind(), checkfirst=True)
    status_enum.drop(op.get_bind(), checkfirst=True)
    score_label_enum.drop(op.get_bind(), checkfirst=True)
