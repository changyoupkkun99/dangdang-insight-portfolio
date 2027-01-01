"""시험용 도우미. 실제 사용자 데이터는 쓰지 않고, 만든 값만 시험 DB에 넣는다."""
from __future__ import annotations

import hashlib
from datetime import date, timedelta
from unittest import mock

from django.db import connection

from insight.auth import InsightUser, user_key_for

UID = "test-uid-0001"


def key_of(n: int) -> str:
    return hashlib.sha256(f"walker-{n}".encode()).hexdigest()


def make_user(uid: str = UID, provider: str = "google.com") -> InsightUser:
    return InsightUser(uid=uid, user_key=user_key_for(uid), provider=provider, id_token="tok")


def auth_patch(user: InsightUser | None = None):
    """FirebaseAuthentication.authenticate가 주어진 사용자를 돌려주게 한다."""
    user = user or make_user()
    return mock.patch("insight.auth.FirebaseAuthentication.authenticate", return_value=(user, None))


def level_for(steps: int) -> str:
    if steps == 0:
        return "쉬는 날"
    if steps < 5000:
        return "적게 걸은 날"
    if steps < 7500:
        return "가벼운 날"
    if steps < 10000:
        return "보통"
    if steps < 12500:
        return "활발"
    return "아주 활발"


def seed_walker(user_key: str, days: dict[date, int], active: bool = True, hour: int = 19) -> None:
    with connection.cursor() as cur:
        cur.execute(
            """INSERT INTO insight.walker(user_key, is_active, first_seen_at, processed_at)
               VALUES (%s, %s, now(), now()) ON CONFLICT (user_key) DO UPDATE SET is_active = EXCLUDED.is_active""",
            [user_key, active],
        )
        for d, steps in days.items():
            wd = d.isoweekday()
            weekend = wd >= 6
            cur.execute(
                """INSERT INTO insight.step_daily(user_key, stat_date, steps, quality_flag, weekday, is_weekend,
                       activity_level, keywords, source_updated_at, processed_at)
                   VALUES (%s,%s,%s,'ok',%s,%s,%s,%s,now(),now())""",
                [user_key, d, steps, wd, weekend, level_for(steps), "요일,주말" if weekend else "요일,평일"],
            )
            if steps:
                part = "저녁" if 17 <= hour <= 20 else "낮"
                cur.execute(
                    """INSERT INTO insight.step_interval(user_key, stat_date, bucket_start, steps, quality_flag, hour,
                           day_part, is_weekend, source_updated_at, processed_at)
                       VALUES (%s,%s,%s,%s,'ok',%s,%s,%s,now(),now())""",
                    [user_key, d, f"{hour:02d}:00", steps, hour, part, weekend],
                )


def seed_sync(age_hours: float = 0.1, error: str | None = None) -> None:
    with connection.cursor() as cur:
        cur.execute(
            """INSERT INTO insight.collect_checkpoint(source, last_updated_at, last_run_at, last_sent, total_sent, last_error)
               VALUES ('walker', now() - make_interval(secs => %s), now(), 0, 0, %s)
               ON CONFLICT (source) DO UPDATE SET last_updated_at = EXCLUDED.last_updated_at, last_error = EXCLUDED.last_error""",
            [age_hours * 3600, error],
        )


def days_back(end: date, steps_list: list[int]) -> dict[date, int]:
    """end부터 거꾸로 steps_list 길이만큼의 날짜."""
    return {end - timedelta(days=i): s for i, s in enumerate(steps_list)}
