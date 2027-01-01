"""색인 문서 만들기(규약 §4). 표준 라이브러리만 쓴다(맥에서 단위 시험).

문서 ID: {user_key}:{stat_date}
text 예: 2026년 12월 20일 토요일 주말, 12,345걸음, 아주 활발한 날, 저녁 7시에 가장 많이 걸음
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime

WEEKDAY_NAMES = {1: "월요일", 2: "화요일", 3: "수요일", 4: "목요일", 5: "금요일", 6: "토요일", 7: "일요일"}

# 활동 수준(표의 값) → 문장 속 표현
LEVEL_PHRASES = {
    "쉬는 날": "쉬는 날",
    "적게 걸은 날": "적게 걸은 날",
    "가벼운 날": "가벼운 날",
    "보통": "보통인 날",
    "활발": "활발한 날",
    "아주 활발": "아주 활발한 날",
}


def day_part(hour: int) -> str:
    """시간대: 0~5시 새벽, 6~10시 아침, 11~16시 낮, 17~20시 저녁, 21~23시 밤 (Flink와 같은 규칙)."""
    if not 0 <= hour <= 23:
        raise ValueError(f"시각 범위 밖: {hour}")
    if hour <= 5:
        return "새벽"
    if hour <= 10:
        return "아침"
    if hour <= 16:
        return "낮"
    if hour <= 20:
        return "저녁"
    return "밤"


def peak_hour(hourly_steps: dict[int, int]) -> int | None:
    """그날 15분 걸음을 시(0~23)별로 더한 값 중 가장 큰 시. 같으면 이른 시. 모두 0이거나 없으면 None."""
    best_hour, best_steps = None, 0
    for hour in sorted(hourly_steps):
        steps = hourly_steps[hour] or 0
        if steps > best_steps:
            best_hour, best_steps = hour, steps
    return best_hour


def hour_phrase(hour: int) -> str:
    """19 → '저녁 7시', 0 → '새벽 12시', 12 → '낮 12시'."""
    twelve = hour % 12 or 12
    return f"{day_part(hour)} {twelve}시"


def build_text(stat_date: date, weekday: int, is_weekend: bool, steps: int, activity_level: str,
               peak: int | None) -> str:
    parts = [
        f"{stat_date.year}년 {stat_date.month}월 {stat_date.day}일 {WEEKDAY_NAMES[weekday]} {'주말' if is_weekend else '평일'}",
        f"{steps:,}걸음",
        LEVEL_PHRASES.get(activity_level, activity_level),
    ]
    if peak is not None:
        parts.append(f"{hour_phrase(peak)}에 가장 많이 걸음")
    return ", ".join(parts)


@dataclass(frozen=True)
class DailyRow:
    user_key: str
    stat_date: date
    steps: int
    weekday: int
    is_weekend: bool
    activity_level: str
    keywords: str


def doc_id(user_key: str, stat_date: date) -> str:
    return f"{user_key.strip()}:{stat_date.isoformat()}"


def build_doc(row: DailyRow, hourly_steps: dict[int, int], indexed_at: datetime | None = None) -> dict:
    peak = peak_hour(hourly_steps)
    doc = {
        "user_key": row.user_key.strip(),
        "stat_date": row.stat_date.isoformat(),
        "steps": int(row.steps),
        "weekday": int(row.weekday),
        "weekday_name": WEEKDAY_NAMES[row.weekday],
        "is_weekend": bool(row.is_weekend),
        "activity_level": row.activity_level,
        "peak_hour": peak,
        "peak_day_part": day_part(peak) if peak is not None else None,
        "keywords": [k for k in (row.keywords or "").split(",") if k],
        "text": build_text(row.stat_date, row.weekday, row.is_weekend, row.steps, row.activity_level, peak),
    }
    if indexed_at is not None:
        doc["indexed_at"] = indexed_at.isoformat()
    return doc
