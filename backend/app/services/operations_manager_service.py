from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.branch import Branch
from app.models.staff_profile import StaffProfile
from app.models.user import User, UserRole, UserStatus
from app.models.user_branch_assignment import UserBranchAssignment
from app.core.config import settings
from app.core.datetime_utils import local_today
from app.schemas.operations_manager import (
    OperationsManagerBranchAllStaffItem,
    OperationsManagerBranchAllStaffResponse,
    OperationsManagerBranchCurrentStaffItem,
    OperationsManagerBranchCurrentStaffResponse,
    OperationsManagerBranchCurrentStaffSummary,
    OperationsManagerBranchRead,
)
from app.services.operations_overview_service import get_todays_operations_overview
from app.services.roster_attendance_service import get_branch_roster_attendance_for_date


def list_operations_manager_branches(
    db: Session,
    actor_user: User,
) -> list[OperationsManagerBranchRead]:
    overview = get_todays_operations_overview(db, actor_user)
    branch_ids = [branch.branch_id for branch in overview.branches]
    branches = db.scalars(select(Branch).where(Branch.id.in_(branch_ids))).all()
    branch_by_id = {branch.id: branch for branch in branches}

    branch_reads = []
    for branch in overview.branches:
        branch_model = branch_by_id.get(branch.branch_id)
        branch_reads.append(
            OperationsManagerBranchRead(
                branch_id=branch.branch_id,
                branch_name=branch.branch_name,
                branch_code=branch.branch_code,
                city=branch.city,
                address=branch_model.address if branch_model else None,
                branch_timezone=(
                    branch_model.timezone if branch_model else settings.APP_TIMEZONE
                ),
                current_status=branch.current_status,
                opened_today_at=branch.opened_today_at,
                closed_today_at=branch.closed_today_at,
                last_action=branch.last_action,
                last_action_by=branch.last_action_by,
                scheduled_open_time=branch.scheduled_open_time,
                scheduled_close_time=branch.scheduled_close_time,
                alerts=branch.alerts,
            ),
        )
    return branch_reads


def get_operations_manager_branch_all_staff(
    db: Session,
    actor_user: User,
    branch_id: UUID,
) -> OperationsManagerBranchAllStaffResponse:
    _ensure_operations_manager_branch_access(db, actor_user, branch_id)

    rows = db.execute(
        select(User, StaffProfile)
        .join(
            UserBranchAssignment,
            UserBranchAssignment.user_id == User.id,
        )
        .outerjoin(StaffProfile, StaffProfile.user_id == User.id)
        .where(
            UserBranchAssignment.branch_id == branch_id,
            User.role.in_([UserRole.STAFF, UserRole.BRANCH_MANAGER]),
        )
        .order_by(User.full_name.asc()),
    ).all()

    items = [
        OperationsManagerBranchAllStaffItem(
            id=user.id,
            full_name=user.full_name,
            email=user.email,
            phone=user.phone,
            role=user.role.value,
            profile_image_url=user.profile_image_url,
            trained_area=profile.trained_area if profile else None,
            employment_type=profile.employment_type if profile else None,
            status=_staff_status(user),
            joined_date=None,
            avatar_initials=_avatar_initials(user.full_name),
        )
        for user, profile in rows
    ]
    active_count = sum(1 for item in items if item.status == "ACTIVE")
    return OperationsManagerBranchAllStaffResponse(
        items=items,
        total=len(items),
        active_count=active_count,
        inactive_count=len(items) - active_count,
    )


def get_operations_manager_branch_current_staff(
    db: Session,
    actor_user: User,
    branch_id: UUID,
) -> OperationsManagerBranchCurrentStaffResponse:
    roster_attendance = get_branch_roster_attendance_for_date(
        db,
        branch_id,
        actor_user,
        local_today(),
    )
    return OperationsManagerBranchCurrentStaffResponse(
        items=[
            OperationsManagerBranchCurrentStaffItem(
                id=item.staff_id,
                full_name=item.staff_name,
                email=item.email,
                profile_image_url=item.profile_image_url,
                role=item.role_name,
                trained_area=item.trained_area,
                scheduled_start=item.scheduled_start,
                scheduled_end=item.scheduled_end,
                shift_start_datetime=item.shift_start_datetime,
                shift_end_datetime=item.shift_end_datetime,
                sign_in_time=item.sign_in_time,
                sign_out_time=item.sign_out_time,
                sign_in_method=item.sign_in_method,
                attendance_status=item.attendance_status,
                late_by_minutes=item.late_by_minutes,
                hours_worked_today=item.hours_worked_today,
                hours_worked_this_week=item.hours_worked_this_week,
            )
            for item in roster_attendance.items
        ],
        summary=OperationsManagerBranchCurrentStaffSummary(
            total_scheduled=roster_attendance.summary.total_scheduled,
            signed_in=roster_attendance.summary.signed_in,
            on_time=roster_attendance.summary.on_time,
            late=roster_attendance.summary.late,
            absent=roster_attendance.summary.absent,
            upcoming=roster_attendance.summary.upcoming,
            signed_out=roster_attendance.summary.signed_out,
            signed_in_no_roster=roster_attendance.summary.signed_in_no_roster,
        ),
        roster_connected=roster_attendance.roster_connected,
        attendance_connected=roster_attendance.attendance_connected,
    )


def _ensure_operations_manager_branch_access(
    db: Session,
    actor_user: User,
    branch_id: UUID,
) -> None:
    assignment = db.scalar(
        select(UserBranchAssignment.id).where(
            UserBranchAssignment.branch_id == branch_id,
            UserBranchAssignment.user_id == actor_user.id,
        ),
    )
    if assignment is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can access only assigned branches",
        )


def _staff_status(user: User) -> str:
    if user.status == UserStatus.ACTIVE and user.is_active:
        return "ACTIVE"
    return "INACTIVE"


def _avatar_initials(full_name: str) -> str:
    parts = [part for part in full_name.strip().split() if part]
    if not parts:
        return "ST"
    if len(parts) == 1:
        return parts[0][:2].upper()
    return f"{parts[0][0]}{parts[-1][0]}".upper()
