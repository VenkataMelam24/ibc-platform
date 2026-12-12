from pathlib import Path
import sys

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.append(str(BACKEND_DIR))

from sqlalchemy import select

from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models.user import User, UserRole, UserStatus


SUPER_ADMIN_EMAIL = "admin@ibc.com"
SUPER_ADMIN_PASSWORD = "Admin@12345"
SUPER_ADMIN_FULL_NAME = "IBC Super Admin"


def create_super_admin() -> None:
    with SessionLocal() as db:
        existing_user = db.scalar(select(User).where(User.email == SUPER_ADMIN_EMAIL))
        if existing_user is not None:
            existing_user.status = UserStatus.ACTIVE
            existing_user.is_active = True
            db.commit()
            print(f"Super Admin already exists: {SUPER_ADMIN_EMAIL}")
            return

        user = User(
            full_name=SUPER_ADMIN_FULL_NAME,
            email=SUPER_ADMIN_EMAIL,
            hashed_password=hash_password(SUPER_ADMIN_PASSWORD),
            role=UserRole.SUPER_ADMIN,
            status=UserStatus.ACTIVE,
            is_active=True,
        )
        db.add(user)
        db.commit()
        print(f"Created Super Admin: {SUPER_ADMIN_EMAIL}")


if __name__ == "__main__":
    create_super_admin()
