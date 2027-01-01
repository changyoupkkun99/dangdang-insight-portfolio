"""날짜·시간 규칙(서울 기준). Spark·DB 없이 도는 순수 함수만 둔다."""
from __future__ import annotations

import re
from datetime import date, datetime, timedelta
from typing import Any, Iterable, Mapping
from zoneinfo import ZoneInfo

SEOUL = ZoneInfo("Asia/Seoul")
WINDOW_DAYS = 28
TREND_WEEKS = 26
DAY_PART_ORDER = ("새벽", "아침", "낮", "저녁", "밤")
_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}(?:$|[T ])")
WEEKDAY_NAMES = ("월요일", "화요일", "수요일", "목요일", "금요일", "토요일", "일요일")


def day_part(hour: int) -> str:
    """0~5시 새벽, 6~10시 아침, 11~16시 낮, 17~20시 저녁, 21~23시 밤 (규약 §3)."""
    if not 0 <= int(hour) <= 23:
        raise ValueError(f"시각은 0~23이어야 한다: {hour}")
    if hour <= 5:
        return "새벽"
    if hour <= 10:
        return "아침"
    if hour <= 16:
        return "낮"
    if hour <= 20:
        return "저녁"
    return "밤"


def iso_weekday(d: date) -> int:
    """1=월 … 7=일."""
    return d.isoweekday()


def is_weekend(d: date) -> bool:
    return d.isoweekday() >= 6


def week_start(d: date) -> date:
    """그 날이 든 주의 월요일."""
    return d - timedelta(days=d.weekday())


def metric_window(target: date) -> tuple[date, date]:
    """대상 날짜로 끝나는 28일 창 (양 끝 포함)."""
    return target - timedelta(days=WINDOW_DAYS - 1), target


def prev_window(target: date) -> tuple[date, date]:
    """28일 창 바로 앞의 28일."""
    start, _ = metric_window(target)
    return start - timedelta(days=WINDOW_DAYS), start - timedelta(days=1)


def trend_range(target: date, weeks: int = TREND_WEEKS) -> tuple[date, date]:
    """최근 26주: (첫 주 월요일, 대상 날짜가 든 주 월요일)."""
    last = week_start(target)
    return last - timedelta(weeks=weeks - 1), last


def month_key(d: date) -> str:
    return f"{d.year:04d}-{d.month:02d}"


def parse_date(value: Any) -> date:
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    text = str(value).strip()
    if not _DATE_RE.match(text):
        raise ValueError(f"날짜는 YYYY-MM-DD 형식이어야 한다: {value!r}")
    return date.fromisoformat(text[:10])


def seoul_today(now: datetime | None = None) -> date:
    now = now or datetime.now(tz=SEOUL)
    if now.tzinfo is None:
        now = now.replace(tzinfo=SEOUL)
    return now.astimezone(SEOUL).date()


def _explicit_target(*sources: Mapping[str, Any] | None) -> date | None:
    for source in sources:
        if not source:
            continue
        for key in ("target_date", "date"):
            value = source.get(key)
            if value not in (None, ""):
                return parse_date(value)
    return None


def resolve_target_date(
    *,
    run_type: Any,
    logical_date: datetime,
    data_interval_end: datetime | None,
    conf: Mapping[str, Any] | None = None,
    params: Mapping[str, Any] | None = None,
    now: datetime | None = None,
) -> date:
    """대상 날짜 = 실행 시점(서울) 기준 어제.

    - 정기 실행(03:30)은 data_interval_end가 실행 시점이다 → 그 전날.
    - 수동 실행·dags test는 logical_date가 실행 시점이다 → 그 전날.
    - conf/params의 target_date(또는 date)가 있으면 그 날짜를 쓴다.
    """
    target = _explicit_target(conf, params)
    if target is None:
        kind = getattr(run_type, "value", run_type)
        anchor = data_interval_end if str(kind) == "scheduled" and data_interval_end else logical_date
        if anchor.tzinfo is None:
            anchor = anchor.replace(tzinfo=SEOUL)
        target = anchor.astimezone(SEOUL).date() - timedelta(days=1)
    if target > seoul_today(now):
        raise ValueError(f"대상 날짜가 오늘(서울)보다 뒤다: {target}")
    return target


def is_truthy(value: Any) -> bool:
    if isinstance(value, str):
        return value.strip().lower() in {"1", "true", "yes", "y", "on"}
    return bool(value)


def should_compact(target: date, options: Mapping[str, Any] | None = None) -> bool:
    """매월 1일 실행(대상 날짜가 그 달 말일)이거나 compact=true로 부르면 합친다."""
    if options and is_truthy(options.get("compact")):
        return True
    return (target + timedelta(days=1)).day == 1


def months_to_compact(partition_dates: Iterable[str], run_date: date) -> list[str]:
    """날짜 폴더(dt=YYYY-MM-DD) 중 실행한 달보다 앞선 달들. 보통은 지난달 하나다."""
    current = month_key(run_date)
    months = {str(d)[:7] for d in partition_dates if str(d)[:7] < current}
    return sorted(months)
