from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from app.core.config import settings


def get_app_timezone() -> ZoneInfo:
    try:
        return ZoneInfo(settings.APP_TIMEZONE)
    except ZoneInfoNotFoundError:
        return ZoneInfo("Europe/Berlin")


def now_utc() -> datetime:
    return datetime.now(UTC)


def now_local() -> datetime:
    return now_utc().astimezone(get_app_timezone())


def to_local(value: datetime) -> datetime:
    if value.tzinfo is None:
        value = value.replace(tzinfo=UTC)
    return value.astimezone(get_app_timezone())


def to_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        value = value.replace(tzinfo=get_app_timezone())
    return value.astimezone(UTC)


def local_today() -> date:
    return now_local().date()


def local_date(value: datetime) -> date:
    return to_local(value).date()


def start_of_local_day(value: date | None = None) -> datetime:
    target_date = value or local_today()
    return datetime.combine(target_date, time.min, tzinfo=get_app_timezone())


def end_of_local_day(value: date | None = None) -> datetime:
    target_date = value or local_today()
    return datetime.combine(target_date, time.max, tzinfo=get_app_timezone())


def next_monday_local(value: date | None = None) -> date:
    today = value or local_today()
    current_week_start = week_start_monday_local(today)
    return current_week_start + timedelta(days=7)


def week_start_monday_local(value: date | None = None) -> date:
    target_date = value or local_today()
    return target_date - timedelta(days=target_date.weekday())


def format_local_datetime(value: datetime, fmt: str = "%Y-%m-%d %H:%M") -> str:
    return to_local(value).strftime(fmt)
