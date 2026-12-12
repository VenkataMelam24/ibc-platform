from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_db, get_current_user, require_roles
from app.models.user import User, UserRole
from app.core.config import settings
from app.schemas.app_settings import AppSettingsRead, AppSettingsUpdate, StockMode
from app.services.app_settings_service import (
    get_app_settings,
    update_stock_mode,
    update_warehouse_enabled,
)

router = APIRouter(prefix="/api/app-settings", tags=["app-settings"])


@router.get("", response_model=AppSettingsRead)
def read_app_settings(
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(
            UserRole.SUPER_ADMIN,
            UserRole.IBC_ADMIN,
            UserRole.BRANCH_MANAGER,
        )
    ),
) -> AppSettingsRead:
    return get_app_settings(db)


@router.patch("", response_model=AppSettingsRead)
def patch_app_settings(
    payload: AppSettingsUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN)
    ),
) -> AppSettingsRead:
    result = get_app_settings(db)
    # Warehouse mode and barcode stock are locked until the next version.
    if payload.warehouse_enabled is True and not settings.WAREHOUSE_MODE_AVAILABLE:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Warehouse mode is coming in the next version.",
        )
    if payload.stock_mode == StockMode.BARCODE and not settings.BARCODE_MODE_AVAILABLE:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Barcode stock is coming in the next version.",
        )
    if payload.warehouse_enabled is not None:
        result = update_warehouse_enabled(db, current_user, payload.warehouse_enabled)
    if payload.stock_mode is not None:
        if (
            payload.stock_mode == StockMode.QUANTITY
            and not settings.QUANTITY_STOCK_MODE_ENABLED
        ):
            # Quantity mode is being built in steps (docs/QUANTITY_STOCK_MODE_DESIGN.md).
            # Until deliveries, usage and transfers use the ledger, switching would mix
            # barcode and quantity stock.
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Quantity stock mode is not available yet.",
            )
        result = update_stock_mode(db, current_user, payload.stock_mode)
    return result
