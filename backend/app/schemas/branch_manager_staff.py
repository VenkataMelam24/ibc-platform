from enum import StrEnum
from uuid import UUID

from pydantic import BaseModel, Field

from app.models.user import UserRole


class StaffTrainedArea(StrEnum):
    KITCHEN_CHEF = "KITCHEN_CHEF"
    KITCHEN_HELPER = "KITCHEN_HELPER"
    FRONT_OF_HOUSE = "FRONT_OF_HOUSE"
    RUNNER = "RUNNER"


class StaffEmploymentType(StrEnum):
    FULL_TIME = "FULL_TIME"
    PART_TIME = "PART_TIME"
    STUDENT = "STUDENT"
    MINI_JOB = "MINI_JOB"


class BranchManagerStaffRead(BaseModel):
    id: UUID
    name: str
    email: str
    phone: str | None = None
    profile_image_url: str | None = None
    role: UserRole
    branch_id: UUID
    branch_name: str
    trained_areas: list[StaffTrainedArea] = Field(default_factory=list)
    trained_area: str | None = None
    employment_type: StaffEmploymentType | None = None
    is_active: bool


class BranchManagerStaffListResponse(BaseModel):
    items: list[BranchManagerStaffRead]


class BranchManagerStaffProfileUpdateRequest(BaseModel):
    trained_areas: list[StaffTrainedArea] | None = None
    employment_type: StaffEmploymentType | None = None
    phone: str | None = None
