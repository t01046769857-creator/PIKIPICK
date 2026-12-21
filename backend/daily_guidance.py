"""Evidence-based guidance rules; participation never measures ability."""
from datetime import datetime, timedelta, timezone
from typing import Literal

GuidanceLevel = Literal['full', 'partial', 'independent', 'on_demand']
KOREA_TIME = timezone(timedelta(hours=9), 'Asia/Seoul')


def participation_local_date(occurred_at: datetime):
    """Stored timestamps are UTC-naive under the existing API contract."""
    if occurred_at.tzinfo is None:
        occurred_at = occurred_at.replace(tzinfo=timezone.utc)
    return occurred_at.astimezone(KOREA_TIME).date()


def guidance_level(participation_day_count: int, tutorial_completed: bool) -> GuidanceLevel:
    if type(participation_day_count) is not int or participation_day_count < 0:
        raise ValueError('Invalid participation day count')
    if not tutorial_completed or participation_day_count <= 2:
        return 'full'
    if participation_day_count <= 4:
        return 'partial'
    if participation_day_count <= 6:
        return 'independent'
    return 'on_demand'
