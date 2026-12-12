from datetime import date, datetime, time
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, Field

from app.models.branch_audit import (
    BranchAuditResult,
    BranchAuditScoreLabel,
    BranchAuditStatus,
)


class AuditAnswerInput(BaseModel):
    section_key: str = Field(min_length=1, max_length=100)
    section_title: str = Field(min_length=1, max_length=255)
    item_key: str = Field(min_length=1, max_length=100)
    item_label: str = Field(min_length=1, max_length=255)
    result: BranchAuditResult


class AuditSectionNoteInput(BaseModel):
    section_key: str = Field(min_length=1, max_length=100)
    section_title: str = Field(min_length=1, max_length=255)
    note: str | None = None


class BranchAuditCreateRequest(BaseModel):
    branch_id: UUID
    audit_date: date
    audit_time: time
    overall_notes: str | None = None
    answers: list[AuditAnswerInput]
    section_notes: list[AuditSectionNoteInput] = []


class BranchAuditAnswerRead(BaseModel):
    id: UUID
    section_key: str
    section_title: str
    item_key: str
    item_label: str
    result: BranchAuditResult
    created_at: datetime


class BranchAuditSectionNoteRead(BaseModel):
    id: UUID
    section_key: str
    section_title: str
    note: str | None = None
    created_at: datetime


class BranchAuditRead(BaseModel):
    id: UUID
    branch_id: UUID
    branch_name: str
    branch_code: str
    submitted_by_user_id: UUID
    submitted_by_name: str
    audit_date: date
    audit_time: time
    overall_notes: str | None = None
    total_items: int
    passed_items: int
    failed_items: int
    needs_attention_items: int
    not_checked_items: int
    score_percentage: Decimal
    score_label: BranchAuditScoreLabel
    status: BranchAuditStatus
    reviewed_by_name: str | None = None
    reviewed_at: datetime | None = None
    review_notes: str | None = None
    created_at: datetime


class BranchAuditDetailRead(BranchAuditRead):
    answers: list[BranchAuditAnswerRead]
    section_notes: list[BranchAuditSectionNoteRead]


class BranchAuditStatusUpdateRequest(BaseModel):
    status: BranchAuditStatus
    review_notes: str | None = None


class BranchAuditListResponse(BaseModel):
    items: list[BranchAuditRead]
    total: int
    limit: int
    offset: int
