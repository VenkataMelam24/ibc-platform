from datetime import date, datetime, time, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.models.branch import Branch
from app.models.roster import RosterEntry, ShiftConfig
from app.models.user import User, UserRole
from app.models.user_branch_assignment import UserBranchAssignment
from app.core.config import settings
from app.schemas.roster import (
    OpsRosterBranchInfoRead,
    OpsRosterBranchRead,
    OpsRosterDetailRead,
    OpsRosterEntryRead,
    OpsRosterShiftConfigRead,
    OpsRosterSummaryRead,
)


DEFAULT_BRANCH_TIMEZONE = settings.APP_TIMEZONE
DAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]
WEEKDAY_DAYS = {"MON", "TUE", "WED", "THU", "FRI"}
ROSTER_ROLES = ["Kitchen Chef", "Kitchen Helper", "Front of House", "Runner"]
DEFAULT_SHIFT_CONFIG = {
    "Kitchen Chef": ("15:00", "22:00", True),
    "Kitchen Helper": ("15:00", "22:00", True),
    "Front of House": ("16:00", "22:00", True),
    "Runner": ("17:00", "22:00", False),
}


def list_ops_roster_branches(
    db: Session,
    actor_user: User,
    week_start: date | None = None,
) -> list[OpsRosterBranchRead]:
    branches = _assigned_branches(db, actor_user)
    return [
        OpsRosterBranchRead(
            branch_id=branch.id,
            branch_name=branch.name,
            branch_code=branch.code,
            city=branch.city,
            timezone=_branch_timezone_name(branch),
            week_start=_week_start_for_branch(branch, week_start),
            roster_status=_roster_status(
                db,
                branch.id,
                _week_start_for_branch(branch, week_start),
            ),
        )
        for branch in branches
    ]


def get_ops_roster_detail(
    db: Session,
    actor_user: User,
    branch_id: UUID,
    week_start: date | None = None,
) -> OpsRosterDetailRead:
    branch = _ensure_ops_branch_access(db, actor_user, branch_id)
    selected_week_start = _week_start_for_branch(branch, week_start)
    selected_week_end = selected_week_start + timedelta(days=6)
    roster_status = _roster_status(db, branch.id, selected_week_start)
    shift_config = _shift_config_reads(db, branch.id)

    entries: list[RosterEntry] = []
    if roster_status == "PUBLISHED":
        entries = list(
            db.scalars(
                select(RosterEntry)
                .where(
                    RosterEntry.branch_id == branch.id,
                    RosterEntry.week_start == selected_week_start,
                    RosterEntry.status == "PUBLISHED",
                )
                .options(joinedload(RosterEntry.staff))
                .order_by(
                    RosterEntry.day_of_week.asc(),
                    RosterEntry.shift_start.asc(),
                    RosterEntry.role_name.asc(),
                ),
            ).all(),
        )

    entry_reads = [
        _entry_read(db, entry, selected_week_start, branch.id)
        for entry in entries
    ]
    return OpsRosterDetailRead(
        branch=OpsRosterBranchInfoRead(
            id=branch.id,
            name=branch.name,
            branch_code=branch.code,
            city=branch.city,
            timezone=_branch_timezone_name(branch),
        ),
        week_start=selected_week_start,
        week_end=selected_week_end,
        roster_status=roster_status,
        shift_config=shift_config,
        weekday_roster=[
            entry for entry in entry_reads if entry.day_of_week in WEEKDAY_DAYS
        ],
        weekend_roster=[
            entry for entry in entry_reads if entry.day_of_week not in WEEKDAY_DAYS
        ],
        summary=_summary_reads(entry_reads),
        has_changes_from_previous=False,
        changed_entries=[],
        changes=[],
    )


def _assigned_branches(db: Session, actor_user: User) -> list[Branch]:
    if actor_user.role in {UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN}:
        return list(
            db.scalars(
                select(Branch)
                .where(Branch.is_active.is_(True))
                .options(selectinload(Branch.opening_hours))
                .order_by(Branch.name.asc()),
            ).all(),
        )
    if actor_user.role != UserRole.OPERATIONS_MANAGER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to view roster branches",
        )
    return list(
        db.scalars(
            select(Branch)
            .join(UserBranchAssignment)
            .where(
                UserBranchAssignment.user_id == actor_user.id,
                Branch.is_active.is_(True),
            )
            .options(selectinload(Branch.opening_hours))
            .order_by(Branch.name.asc()),
        ).all(),
    )


def _ensure_ops_branch_access(
    db: Session,
    actor_user: User,
    branch_id: UUID,
) -> Branch:
    if actor_user.role in {UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN}:
        branch = db.scalar(
            select(Branch)
            .where(
                Branch.id == branch_id,
                Branch.is_active.is_(True),
            )
            .options(selectinload(Branch.opening_hours)),
        )
        if branch is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Branch not found",
            )
        return branch

    branch = db.scalar(
        select(Branch)
        .join(UserBranchAssignment)
        .where(
            Branch.id == branch_id,
            Branch.is_active.is_(True),
            UserBranchAssignment.user_id == actor_user.id,
        )
        .options(selectinload(Branch.opening_hours))
    )
    if branch is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can view only assigned branch rosters",
        )
    return branch


def _roster_status(db: Session, branch_id: UUID, week_start: date) -> str:
    statuses = set(
        db.scalars(
            select(RosterEntry.status).where(
                RosterEntry.branch_id == branch_id,
                RosterEntry.week_start == week_start,
            ),
        ).all(),
    )
    if "PUBLISHED" in statuses:
        return "PUBLISHED"
    if statuses:
        return "DRAFT"
    return "NOT_STARTED"


def _shift_config_reads(db: Session, branch_id: UUID) -> list[OpsRosterShiftConfigRead]:
    saved = {
        (row.role_name, row.day_type): row
        for row in db.scalars(
            select(ShiftConfig).where(ShiftConfig.branch_id == branch_id),
        ).all()
    }
    reads: list[OpsRosterShiftConfigRead] = []
    for day_type in ("WEEKDAY", "WEEKEND"):
        for role_name in ROSTER_ROLES:
            saved_config = saved.get((role_name, day_type))
            default_start, default_end, default_active = DEFAULT_SHIFT_CONFIG[role_name]
            reads.append(
                OpsRosterShiftConfigRead(
                    role_name=_role_code(role_name),
                    role_label=role_name,
                    day_type=day_type,
                    start_time=_format_time(
                        saved_config.default_start_time
                        if saved_config
                        else _parse_time(default_start),
                    ),
                    end_time=_format_time(
                        saved_config.default_end_time
                        if saved_config
                        else _parse_time(default_end),
                    ),
                    is_active=(
                        saved_config.is_active if saved_config else default_active
                    ),
                ),
            )
    return reads


def _entry_read(
    db: Session,
    entry: RosterEntry,
    week_start: date,
    roster_branch_id: UUID,
) -> OpsRosterEntryRead:
    home_branch = _home_branch_for_staff(db, entry.staff_id, roster_branch_id)
    return OpsRosterEntryRead(
        entry_id=entry.id,
        day_of_week=entry.day_of_week,
        date=week_start + timedelta(days=DAYS.index(entry.day_of_week)),
        role_name=_role_code(entry.role_name),
        role_label=entry.role_name,
        staff_id=entry.staff_id,
        staff_name=entry.staff.full_name if entry.staff else "Staff",
        staff_initials=_initials(entry.staff.full_name if entry.staff else "Staff"),
        profile_image_url=entry.staff.profile_image_url if entry.staff else None,
        shift_start=_format_time(entry.shift_start),
        shift_end=_format_time(entry.shift_end),
        hours=float(entry.hours),
        is_cross_branch=home_branch is not None,
        home_branch_name=home_branch.name if home_branch else None,
        status=entry.status,
        changed_from_previous=False,
    )


def _summary_reads(entries: list[OpsRosterEntryRead]) -> list[OpsRosterSummaryRead]:
    grouped: dict[UUID, OpsRosterSummaryRead] = {}
    for entry in entries:
        summary = grouped.get(entry.staff_id)
        if summary is None:
            summary = OpsRosterSummaryRead(
                staff_id=entry.staff_id,
                staff_name=entry.staff_name,
                staff_initials=entry.staff_initials,
                profile_image_url=entry.profile_image_url,
                hours_by_day={day: 0 for day in DAYS},
                total_hours=0,
                is_cross_branch=entry.is_cross_branch,
                home_branch_name=entry.home_branch_name,
            )
            grouped[entry.staff_id] = summary
        if not summary.profile_image_url and entry.profile_image_url:
            summary.profile_image_url = entry.profile_image_url
        summary.hours_by_day[entry.day_of_week] = round(
            summary.hours_by_day.get(entry.day_of_week, 0) + entry.hours,
            2,
        )
        summary.total_hours = round(summary.total_hours + entry.hours, 2)
        if entry.is_cross_branch:
            summary.is_cross_branch = True
            summary.home_branch_name = entry.home_branch_name
    return sorted(grouped.values(), key=lambda item: item.staff_name.lower())


def _home_branch_for_staff(
    db: Session,
    staff_id: UUID,
    roster_branch_id: UUID,
) -> Branch | None:
    same_branch_assignment = db.scalar(
        select(UserBranchAssignment.id).where(
            UserBranchAssignment.user_id == staff_id,
            UserBranchAssignment.branch_id == roster_branch_id,
        ),
    )
    if same_branch_assignment is not None:
        return None
    return db.scalar(
        select(Branch)
        .join(UserBranchAssignment, UserBranchAssignment.branch_id == Branch.id)
        .where(UserBranchAssignment.user_id == staff_id)
        .order_by(UserBranchAssignment.is_primary.desc(), Branch.name.asc())
        .limit(1),
    )


def _week_start_for_branch(branch: Branch, week_start: date | None) -> date:
    if week_start is not None:
        return week_start - timedelta(days=week_start.weekday())
    today = datetime.now(_branch_timezone(branch)).date()
    return today - timedelta(days=today.weekday())


def _branch_timezone_name(branch: Branch) -> str:
    value = branch.timezone or DEFAULT_BRANCH_TIMEZONE
    try:
        ZoneInfo(value)
    except ZoneInfoNotFoundError:
        return DEFAULT_BRANCH_TIMEZONE
    return value


def _branch_timezone(branch: Branch) -> ZoneInfo:
    return ZoneInfo(_branch_timezone_name(branch))


def _role_code(role_name: str) -> str:
    return role_name.upper().replace(" ", "_")


def _initials(value: str) -> str:
    parts = value.strip().split()
    if not parts:
        return "ST"
    if len(parts) == 1:
        return parts[0][:2].upper()
    return f"{parts[0][0]}{parts[-1][0]}".upper()


def _format_time(value: time) -> str:
    return value.strftime("%H:%M")


def _parse_time(value: str) -> time:
    return time.fromisoformat(value)
