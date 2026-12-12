from datetime import UTC, date, datetime
from decimal import Decimal, ROUND_HALF_UP
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.models.audit_log import AuditLog
from app.models.branch import Branch
from app.models.branch_audit import (
    BranchAuditAnswer,
    BranchAuditReport,
    BranchAuditResult,
    BranchAuditScoreLabel,
    BranchAuditSectionNote,
    BranchAuditStatus,
)
from app.models.user import User, UserRole
from app.models.user_branch_assignment import UserBranchAssignment
from app.schemas.branch_audit import (
    BranchAuditCreateRequest,
    BranchAuditDetailRead,
    BranchAuditListResponse,
    BranchAuditRead,
    BranchAuditStatusUpdateRequest,
)
from app.services.notification_service import (
    create_notification_with_recipients,
    get_assigned_branch_manager_user_ids,
    get_assigned_stakeholder_user_ids,
    get_super_admin_and_ibc_admin_user_ids,
)


ADMIN_ROLES = {UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN}
AUDIT_CREATE_ROLES = {UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN, UserRole.OPERATIONS_MANAGER}
AUDIT_VIEW_ASSIGNED_ROLES = {
    UserRole.OPERATIONS_MANAGER,
    UserRole.BRANCH_MANAGER,
    UserRole.STAKEHOLDER,
}


def create_branch_audit(
    db: Session,
    payload: BranchAuditCreateRequest,
    actor_user: User,
) -> BranchAuditDetailRead:
    if actor_user.role not in AUDIT_CREATE_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to submit branch audits",
        )

    branch = _get_branch_or_404(db, payload.branch_id)
    if actor_user.role == UserRole.OPERATIONS_MANAGER:
        _ensure_assigned_to_branch(db, actor_user, payload.branch_id)

    if not payload.answers:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Audit answers are required",
        )

    counts = _calculate_counts([answer.result for answer in payload.answers])
    report = BranchAuditReport(
        branch_id=payload.branch_id,
        submitted_by_user_id=actor_user.id,
        audit_date=payload.audit_date,
        audit_time=payload.audit_time,
        overall_notes=payload.overall_notes,
        total_items=counts["total_items"],
        passed_items=counts["passed_items"],
        failed_items=counts["failed_items"],
        needs_attention_items=counts["needs_attention_items"],
        not_checked_items=counts["not_checked_items"],
        score_percentage=counts["score_percentage"],
        score_label=counts["score_label"],
        status=BranchAuditStatus.SUBMITTED,
    )
    db.add(report)
    db.flush()

    for answer in payload.answers:
        db.add(
            BranchAuditAnswer(
                audit_report_id=report.id,
                section_key=answer.section_key,
                section_title=answer.section_title,
                item_key=answer.item_key,
                item_label=answer.item_label,
                result=answer.result,
            ),
        )

    for section_note in payload.section_notes:
        db.add(
            BranchAuditSectionNote(
                audit_report_id=report.id,
                section_key=section_note.section_key,
                section_title=section_note.section_title,
                note=section_note.note,
            ),
        )

    _write_audit_log(
        db,
        actor_user,
        "branch_audit.submitted",
        branch,
        report,
    )
    _create_submission_notifications(db, branch, report, actor_user)
    db.commit()

    saved_report = _get_report_with_detail(db, report.id)
    return _to_detail_read(saved_report)


def list_branch_audits(
    db: Session,
    actor_user: User,
    branch_id: UUID | None = None,
    audit_status: BranchAuditStatus | None = None,
    score_label: BranchAuditScoreLabel | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    limit: int = 50,
    offset: int = 0,
) -> BranchAuditListResponse:
    allowed_branch_ids = _allowed_branch_ids_for_view(db, actor_user)
    if branch_id is not None and allowed_branch_ids is not None:
        if branch_id not in allowed_branch_ids:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You can view audit reports only for assigned branches",
            )

    query = select(BranchAuditReport).options(
        joinedload(BranchAuditReport.branch),
        joinedload(BranchAuditReport.submitted_by_user),
        joinedload(BranchAuditReport.reviewed_by_user),
    )
    count_query = select(func.count(BranchAuditReport.id))

    conditions = []
    if allowed_branch_ids is not None:
        conditions.append(BranchAuditReport.branch_id.in_(allowed_branch_ids))
    if branch_id is not None:
        conditions.append(BranchAuditReport.branch_id == branch_id)
    if audit_status is not None:
        conditions.append(BranchAuditReport.status == audit_status)
    if score_label is not None:
        conditions.append(BranchAuditReport.score_label == score_label)
    if date_from is not None:
        conditions.append(BranchAuditReport.audit_date >= date_from)
    if date_to is not None:
        conditions.append(BranchAuditReport.audit_date <= date_to)

    for condition in conditions:
        query = query.where(condition)
        count_query = count_query.where(condition)

    total = db.scalar(count_query) or 0
    reports = db.scalars(
        query.order_by(
            BranchAuditReport.audit_date.desc(),
            BranchAuditReport.audit_time.desc(),
            BranchAuditReport.created_at.desc(),
        )
        .limit(limit)
        .offset(offset),
    ).all()

    return BranchAuditListResponse(
        items=[_to_read(report) for report in reports],
        total=total,
        limit=limit,
        offset=offset,
    )


def get_branch_audit_detail(
    db: Session,
    audit_id: UUID,
    actor_user: User,
) -> BranchAuditDetailRead:
    report = _get_report_with_detail(db, audit_id)
    _ensure_can_view_report(db, actor_user, report.branch_id)
    return _to_detail_read(report)


def update_branch_audit_status(
    db: Session,
    audit_id: UUID,
    payload: BranchAuditStatusUpdateRequest,
    actor_user: User,
) -> BranchAuditDetailRead:
    if actor_user.role not in ADMIN_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Super Admin and IBC Admin can review audit reports",
        )

    report = _get_report_with_detail(db, audit_id)
    report.status = payload.status
    report.review_notes = payload.review_notes
    report.reviewed_by_user_id = actor_user.id
    report.reviewed_at = datetime.now(UTC)
    _write_audit_log(
        db,
        actor_user,
        "branch_audit.status_updated",
        report.branch,
        report,
    )
    db.commit()
    db.refresh(report)
    return _to_detail_read(_get_report_with_detail(db, audit_id))


def _allowed_branch_ids_for_view(
    db: Session,
    actor_user: User,
) -> set[UUID] | None:
    if actor_user.role in ADMIN_ROLES:
        return None
    if actor_user.role in AUDIT_VIEW_ASSIGNED_ROLES:
        return set(
            db.scalars(
                select(UserBranchAssignment.branch_id).where(
                    UserBranchAssignment.user_id == actor_user.id,
                ),
            ).all(),
        )
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="You do not have permission to view audit reports",
    )


def _ensure_can_view_report(db: Session, actor_user: User, branch_id: UUID) -> None:
    allowed_branch_ids = _allowed_branch_ids_for_view(db, actor_user)
    if allowed_branch_ids is None:
        return
    if branch_id not in allowed_branch_ids:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can view audit reports only for assigned branches",
        )


def _ensure_assigned_to_branch(db: Session, actor_user: User, branch_id: UUID) -> None:
    exists = db.scalar(
        select(UserBranchAssignment.id).where(
            UserBranchAssignment.user_id == actor_user.id,
            UserBranchAssignment.branch_id == branch_id,
        ),
    )
    if exists is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can submit audits only for assigned branches",
        )


def _get_branch_or_404(db: Session, branch_id: UUID) -> Branch:
    branch = db.get(Branch, branch_id)
    if branch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Branch not found",
        )
    return branch


def _get_report_with_detail(db: Session, audit_id: UUID) -> BranchAuditReport:
    report = db.scalar(
        select(BranchAuditReport)
        .where(BranchAuditReport.id == audit_id)
        .options(
            joinedload(BranchAuditReport.branch),
            joinedload(BranchAuditReport.submitted_by_user),
            joinedload(BranchAuditReport.reviewed_by_user),
            selectinload(BranchAuditReport.answers),
            selectinload(BranchAuditReport.section_notes),
        ),
    )
    if report is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Audit report not found",
        )
    return report


def _calculate_counts(results: list[BranchAuditResult]) -> dict:
    total_items = len(results)
    passed_items = results.count(BranchAuditResult.PASS)
    failed_items = results.count(BranchAuditResult.FAIL)
    needs_attention_items = results.count(BranchAuditResult.NEEDS_ATTENTION)
    not_checked_items = results.count(BranchAuditResult.NOT_CHECKED)
    score_percentage = (
        Decimal(passed_items * 100) / Decimal(total_items)
    ).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return {
        "total_items": total_items,
        "passed_items": passed_items,
        "failed_items": failed_items,
        "needs_attention_items": needs_attention_items,
        "not_checked_items": not_checked_items,
        "score_percentage": score_percentage,
        "score_label": _score_label(score_percentage),
    }


def _score_label(score_percentage: Decimal) -> BranchAuditScoreLabel:
    if score_percentage >= Decimal("90"):
        return BranchAuditScoreLabel.EXCELLENT
    if score_percentage >= Decimal("75"):
        return BranchAuditScoreLabel.GOOD
    if score_percentage >= Decimal("60"):
        return BranchAuditScoreLabel.NEEDS_IMPROVEMENT
    return BranchAuditScoreLabel.CRITICAL_ATTENTION


def _write_audit_log(
    db: Session,
    actor_user: User,
    action: str,
    branch: Branch,
    report: BranchAuditReport,
) -> None:
    db.add(
        AuditLog(
            actor_user_id=actor_user.id,
            action=action,
            entity_type="branch_audit",
            entity_id=str(report.id),
            metadata_json={
                "branch_id": str(branch.id),
                "branch_name": branch.name,
                "audit_report_id": str(report.id),
                "score_percentage": str(report.score_percentage),
                "score_label": report.score_label.value,
                "status": report.status.value,
            },
        ),
    )


def _create_submission_notifications(
    db: Session,
    branch: Branch,
    report: BranchAuditReport,
    actor_user: User,
) -> None:
    severity = (
        "WARNING"
        if report.score_label
        in {
            BranchAuditScoreLabel.CRITICAL_ATTENTION,
            BranchAuditScoreLabel.NEEDS_IMPROVEMENT,
        }
        else "INFO"
    )
    message = (
        f"{branch.name} audit was submitted by {actor_user.full_name} "
        f"with score {report.score_percentage}%."
    )
    base_payload = {
        "branch_id": branch.id,
        "type": "BRANCH_AUDIT_SUBMITTED",
        "title": "Branch Audit Submitted",
        "message": message,
        "severity": severity,
    }

    recipient_groups: list[tuple[str, str, list[UUID]]] = [
        (
            "admin",
            f"/super-admin/audits/{report.id}",
            get_super_admin_and_ibc_admin_user_ids(db),
        ),
        (
            "branch-manager",
            f"/branch-manager/audits/{report.id}",
            get_assigned_branch_manager_user_ids(db, branch.id),
        ),
        (
            "stakeholder",
            f"/stakeholder/audits/{report.id}",
            get_assigned_stakeholder_user_ids(db, branch.id),
        ),
    ]
    for recipient_group, target_url, recipient_ids in recipient_groups:
        recipient_ids = [
            recipient_id
            for recipient_id in dict.fromkeys(recipient_ids)
            if recipient_id != actor_user.id
        ]
        if not recipient_ids:
            continue
        create_notification_with_recipients(
            db,
            {
                **base_payload,
                "target_url": target_url,
                "dedupe_key": f"BRANCH_AUDIT_SUBMITTED:{report.id}:{recipient_group}",
            },
            recipient_ids,
        )


def _to_read(report: BranchAuditReport) -> BranchAuditRead:
    return BranchAuditRead(
        id=report.id,
        branch_id=report.branch_id,
        branch_name=report.branch.name,
        branch_code=report.branch.code,
        submitted_by_user_id=report.submitted_by_user_id,
        submitted_by_name=report.submitted_by_user.full_name,
        audit_date=report.audit_date,
        audit_time=report.audit_time,
        overall_notes=report.overall_notes,
        total_items=report.total_items,
        passed_items=report.passed_items,
        failed_items=report.failed_items,
        needs_attention_items=report.needs_attention_items,
        not_checked_items=report.not_checked_items,
        score_percentage=report.score_percentage,
        score_label=report.score_label,
        status=report.status,
        reviewed_by_name=(
            report.reviewed_by_user.full_name if report.reviewed_by_user else None
        ),
        reviewed_at=report.reviewed_at,
        review_notes=report.review_notes,
        created_at=report.created_at,
    )


def _to_detail_read(report: BranchAuditReport) -> BranchAuditDetailRead:
    read = _to_read(report)
    return BranchAuditDetailRead(
        **read.model_dump(),
        answers=[
            {
                "id": answer.id,
                "section_key": answer.section_key,
                "section_title": answer.section_title,
                "item_key": answer.item_key,
                "item_label": answer.item_label,
                "result": answer.result,
                "created_at": answer.created_at,
            }
            for answer in sorted(
                report.answers,
                key=lambda answer: (answer.section_key, answer.item_key),
            )
        ],
        section_notes=[
            {
                "id": section_note.id,
                "section_key": section_note.section_key,
                "section_title": section_note.section_title,
                "note": section_note.note,
                "created_at": section_note.created_at,
            }
            for section_note in sorted(
                report.section_notes,
                key=lambda section_note: section_note.section_key,
            )
        ],
    )
