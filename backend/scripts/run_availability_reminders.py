from __future__ import annotations

import json
import sys
from pathlib import Path


ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from app.db.session import SessionLocal
from app.services.availability_reminder_service import send_auto_availability_reminders


def main() -> None:
    # Production scheduler should call this daily at 09:00 and 18:00
    # Europe/Berlin. The FastAPI app also registers an in-process scheduler
    # for local/dev deployments.
    db = SessionLocal()
    try:
        summary = send_auto_availability_reminders(db)
        print(json.dumps(summary, indent=2, sort_keys=True))
    finally:
        db.close()


if __name__ == "__main__":
    main()
