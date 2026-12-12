from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_roles
from app.models.user import User, UserRole
from app.schemas.staff_attendance import (
    StaffPerformanceSummary,
    AttendanceQRManualRequestCreate,
    AttendanceQRManualRequestResponse,
    AttendanceQRScanRequest,
    AttendanceQRScanResponse,
    BranchAttendanceQRRead,
    BranchManagerManualSigninListResponse,
    ManualSigninRequestCreate,
    ManualSigninRequestRead,
    ManualSigninReviewRequest,
    MyAttendanceStatusRead,
    StaffSigninStatusRead,
)
from app.services.staff_attendance_service import (
    create_qr_manual_attendance_request,
    get_staff_performance_summary,
    create_manual_signin_request,
    get_branch_attendance_qr,
    get_my_attendance_status,
    get_staff_signin_status,
    list_branch_manual_signin_requests,
    regenerate_branch_attendance_qr,
    review_manual_signin_request,
    scan_attendance_qr,
)


router = APIRouter(tags=["staff attendance"])


@router.get(
    "/api/attendance/branches/{branch_id}/qr",
    response_model=BranchAttendanceQRRead,
)
def read_branch_attendance_qr(
    branch_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
            UserRole.BRANCH_MANAGER,
            UserRole.OPERATIONS_MANAGER,
        ),
    ),
) -> BranchAttendanceQRRead:
    return get_branch_attendance_qr(db, current_user, branch_id)


@router.post(
    "/api/attendance/branches/{branch_id}/qr/regenerate",
    response_model=BranchAttendanceQRRead,
)
def regenerate_attendance_qr(
    branch_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN, UserRole.BRANCH_MANAGER),
    ),
) -> BranchAttendanceQRRead:
    return regenerate_branch_attendance_qr(db, current_user, branch_id)


@router.post("/api/attendance/qr/scan", response_model=AttendanceQRScanResponse)
def scan_qr_attendance(
    payload: AttendanceQRScanRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STAFF, UserRole.BRANCH_MANAGER)),
) -> AttendanceQRScanResponse:
    return scan_attendance_qr(db, current_user, payload)


@router.post(
    "/api/attendance/qr/manual-request",
    response_model=AttendanceQRManualRequestResponse,
)
def request_qr_manual_attendance(
    payload: AttendanceQRManualRequestCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STAFF, UserRole.BRANCH_MANAGER)),
) -> AttendanceQRManualRequestResponse:
    return create_qr_manual_attendance_request(db, current_user, payload)


@router.get("/api/attendance/me/status", response_model=MyAttendanceStatusRead)
def read_my_attendance_status(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STAFF, UserRole.BRANCH_MANAGER)),
) -> MyAttendanceStatusRead:
    return get_my_attendance_status(db, current_user)


@router.get("/api/staff/me/signin/status", response_model=StaffSigninStatusRead)
def read_my_signin_status(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STAFF)),
) -> StaffSigninStatusRead:
    return get_staff_signin_status(db, current_user)


@router.post(
    "/api/staff/me/signin/manual-request",
    response_model=ManualSigninRequestRead,
)
def create_my_manual_signin_request(
    payload: ManualSigninRequestCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STAFF)),
) -> ManualSigninRequestRead:
    return create_manual_signin_request(db, current_user, payload)


@router.get(
    "/api/branch-manager/manual-signin-requests",
    response_model=BranchManagerManualSigninListResponse,
)
def read_branch_manual_signin_requests(
    status: str | None = "PENDING",
    branch_id: UUID | None = None,
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> BranchManagerManualSigninListResponse:
    return list_branch_manual_signin_requests(
        db,
        current_user,
        status_filter=status,
        branch_id=branch_id,
        limit=limit,
        offset=offset,
    )


@router.patch(
    "/api/branch-manager/manual-signin-requests/{request_id}",
    response_model=ManualSigninRequestRead,
)
def review_branch_manual_signin_request(
    request_id: UUID,
    payload: ManualSigninReviewRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.BRANCH_MANAGER)),
) -> ManualSigninRequestRead:
    return review_manual_signin_request(db, request_id, current_user, payload)


@router.get(
    "/api/staff/me/performance-summary",
    response_model=StaffPerformanceSummary,
)
def read_my_performance_summary(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STAFF)),
) -> StaffPerformanceSummary:
    return get_staff_performance_summary(db, current_user)
