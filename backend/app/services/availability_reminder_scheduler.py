from __future__ import annotations

import asyncio
import logging

from app.core.config import settings
from app.db.session import SessionLocal
from app.services.availability_reminder_service import send_auto_availability_reminders


logger = logging.getLogger(__name__)
_scheduler_task: asyncio.Task | None = None


def start_availability_reminder_scheduler() -> None:
    global _scheduler_task
    if not settings.AVAILABILITY_REMINDERS_ENABLED:
        logger.info("Availability reminder scheduler disabled by configuration")
        return
    if _scheduler_task is not None and not _scheduler_task.done():
        return
    _scheduler_task = asyncio.create_task(_availability_reminder_loop())
    logger.info(
        "Availability reminder scheduler started interval_seconds=%s",
        settings.AVAILABILITY_REMINDER_CHECK_INTERVAL_SECONDS,
    )


async def stop_availability_reminder_scheduler() -> None:
    global _scheduler_task
    if _scheduler_task is None:
        return
    _scheduler_task.cancel()
    try:
        await _scheduler_task
    except asyncio.CancelledError:
        pass
    _scheduler_task = None
    logger.info("Availability reminder scheduler stopped")


async def _availability_reminder_loop() -> None:
    interval_seconds = max(30, settings.AVAILABILITY_REMINDER_CHECK_INTERVAL_SECONDS)
    while True:
        await asyncio.sleep(interval_seconds)
        db = SessionLocal()
        try:
            send_auto_availability_reminders(db)
        except Exception:
            logger.exception("Availability reminder scheduler run failed")
        finally:
            db.close()
