"""Local development only: set every user except the super admin to one test password.

Before changing anything it saves the current password hashes to a backup file,
so the old passwords can be put back with --restore.

Usage (from the backend folder):
    .venv/bin/python scripts/reset_test_passwords.py            # back up + reset
    .venv/bin/python scripts/reset_test_passwords.py --restore  # put old hashes back
"""

from pathlib import Path
import json
import sys

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.append(str(BACKEND_DIR))

from sqlalchemy import select

from app.core.config import get_settings
from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models.user import User


TEST_PASSWORD = "Test@12345"
SKIP_EMAILS = {"admin@ibc.com"}
BACKUP_FILE = BACKEND_DIR / "scripts" / "password_hash_backup.json"


def _ensure_development() -> None:
    if get_settings().APP_ENV != "development":
        raise SystemExit("Refusing to run: APP_ENV is not 'development'.")


def reset() -> None:
    _ensure_development()
    if BACKUP_FILE.exists():
        raise SystemExit(
            f"Backup already exists at {BACKUP_FILE}. Restore or remove it before resetting again."
        )
    with SessionLocal() as db:
        users = [u for u in db.scalars(select(User)) if u.email not in SKIP_EMAILS]
        BACKUP_FILE.write_text(
            json.dumps({u.email: u.hashed_password for u in users}, indent=2)
        )
        new_hash = hash_password(TEST_PASSWORD)
        for user in users:
            user.hashed_password = new_hash
        db.commit()
        print(f"Backed up {len(users)} hashes to {BACKUP_FILE}")
        print(f"Reset {len(users)} users to TEST_PASSWORD")


def restore() -> None:
    _ensure_development()
    if not BACKUP_FILE.exists():
        raise SystemExit(f"No backup at {BACKUP_FILE}.")
    saved = json.loads(BACKUP_FILE.read_text())
    with SessionLocal() as db:
        restored = 0
        for user in db.scalars(select(User).where(User.email.in_(saved))):
            user.hashed_password = saved[user.email]
            restored += 1
        db.commit()
    BACKUP_FILE.unlink()
    print(f"Restored {restored} users' original passwords and removed the backup.")


if __name__ == "__main__":
    restore() if "--restore" in sys.argv else reset()
