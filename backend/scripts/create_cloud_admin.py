"""Create the first Super Admin on a fresh cloud database (Azure).

The email and password come from environment variables, never from code:
    IBC_ADMIN_EMAIL=you@example.com IBC_ADMIN_PASSWORD='...' python scripts/create_cloud_admin.py
Does nothing if a Super Admin already exists.
"""
from pathlib import Path
import os
import sys

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.append(str(BACKEND_DIR))

from sqlalchemy import select  # noqa: E402

from app.core.security import hash_password  # noqa: E402
from app.db.session import SessionLocal  # noqa: E402
from app.models.user import User, UserRole, UserStatus  # noqa: E402


def main() -> int:
    email = os.environ.get("IBC_ADMIN_EMAIL", "").strip().lower()
    password = os.environ.get("IBC_ADMIN_PASSWORD", "")
    name = os.environ.get("IBC_ADMIN_NAME", "IBC Super Admin").strip()
    if not email or "@" not in email:
        print("Set IBC_ADMIN_EMAIL to the admin's email.")
        return 1
    if len(password) < 12 or password == "Admin@12345":
        print("Set IBC_ADMIN_PASSWORD to a strong password (12+ characters).")
        return 1

    with SessionLocal() as db:
        if db.scalar(select(User).where(User.role == UserRole.SUPER_ADMIN)) is not None:
            print("A Super Admin already exists. Nothing changed.")
            return 0
        db.add(
            User(
                full_name=name,
                email=email,
                hashed_password=hash_password(password),
                role=UserRole.SUPER_ADMIN,
                status=UserStatus.ACTIVE,
                is_active=True,
            )
        )
        db.commit()
    print(f"Created Super Admin: {email}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
