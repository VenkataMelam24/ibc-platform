from collections.abc import Callable
from uuid import UUID

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError
from sqlalchemy.orm import Session

from app.core.security import decode_access_token
from app.db.session import get_db
from app.models.user import User, UserRole, UserStatus


oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")


def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> User:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )

    try:
        payload = decode_access_token(token)
        user_id = payload.get("sub")
        if user_id is None:
            raise credentials_exception
        parsed_user_id = UUID(str(user_id))
    except (JWTError, ValueError):
        raise credentials_exception from None

    user = db.get(User, parsed_user_id)
    if user is None or not user.is_active or user.status != UserStatus.ACTIVE:
        raise credentials_exception

    return user


def require_roles(*roles: UserRole) -> Callable[[User], User]:
    def role_checker(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to access this resource",
            )
        return current_user

    return role_checker


def require_warehouse_setup_access(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> User:
    from app.services.app_settings_service import is_warehouse_enabled

    if current_user.role in (UserRole.SUPER_ADMIN, UserRole.IBC_ADMIN):
        return current_user
    if current_user.role == UserRole.BRANCH_MANAGER:
        if not is_warehouse_enabled(db):
            return current_user
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Warehouse mode is enabled. Branch managers cannot access warehouse setup.",
        )
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="You do not have permission to access this resource",
    )
