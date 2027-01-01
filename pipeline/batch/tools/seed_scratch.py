"""연습용 DB(이름이 _scratch로 끝나는 DB)에 합성 걸음 데이터를 넣는다.

실제 insight DB에는 넣지 않는다(DB 이름을 확인하고 아니면 멈춘다). Flink가 붙이는 값
(weekday, is_weekend, activity_level, keywords, hour, day_part)도 규약 §3대로 같이 만든다.

    docker compose run --rm --no-deps -e INSIGHT_SCRATCH_DB=insight_scratch insight-airflow-scheduler \
        python /opt/insight/tools/seed_scratch.py --users 130 --days 70 --end 2026-12-20
"""
from __future__ import annotations

import argparse
import hashlib
import random
import sys
from datetime import date, datetime, timedelta, timezone

import psycopg2
import psycopg2.extras

sys.path.insert(0, "/opt/insight")
from jobs import config  # noqa: E402
from jobs.dates import WEEKDAY_NAMES, day_part  # noqa: E402

LEVELS = ((0, "쉬는 날"), (1, "적게 걸은 날"), (5000, "가벼운 날"), (7500, "보통"), (10000, "활발"), (12500, "아주 활발"))


def activity_level(steps: int) -> str:
    name = LEVELS[0][1]
    for floor, label in LEVELS:
        if steps >= floor:
            name = label
    return name


def synthetic_users(n: int, rng: random.Random) -> list[dict]:
    users = []
    for i in range(n):
        users.append({
            "key": hashlib.sha256(f"synthetic-walker-{i}".encode()).hexdigest(),
            "p_active": rng.choice([0.08, 0.15, 0.3, 0.5, 0.7, 0.85, 0.95]),
            "base": rng.randint(2500, 13000),
            "center": rng.choice([7, 8, 12, 13, 18, 19, 20, 22]),
            "weekend_factor": rng.choice([0.7, 1.0, 1.3, 1.6]),
        })
    return users


def make_rows(users: list[dict], start: date, end: date, rng: random.Random):
    now = datetime.now(tz=timezone.utc)
    daily, interval = [], []
    d = start
    while d <= end:
        wd = d.isoweekday()
        weekend = wd >= 6
        for u in users:
            if rng.random() > u["p_active"]:
                continue
            steps = int(max(0, rng.gauss(u["base"], u["base"] * 0.3)) * (u["weekend_factor"] if weekend else 1.0))
            if rng.random() < 0.03:
                steps = 0
            level = activity_level(steps)
            keywords = f"{WEEKDAY_NAMES[wd - 1]},{'주말' if weekend else '평일'},{level}"
            daily.append((u["key"], d, steps, "ok", wd, weekend, level, keywords, now))
            if steps <= 0:
                continue
            buckets: dict[str, int] = {}
            for _ in range(rng.randint(6, 18)):
                hour = min(23, max(0, int(round(rng.gauss(u["center"], 2.0)))))
                minute = rng.choice([0, 15, 30, 45])
                buckets[f"{hour:02d}:{minute:02d}:00"] = 0
            keys = sorted(buckets)
            weights = [rng.random() + 0.1 for _ in keys]
            total_w = sum(weights)
            remaining = steps
            for i, k in enumerate(keys):
                part = remaining if i == len(keys) - 1 else int(steps * weights[i] / total_w)
                remaining -= part
                hour = int(k[:2])
                interval.append((u["key"], d, k, part, "ok", hour, day_part(hour), weekend, now))
        d += timedelta(days=1)
    return daily, interval


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--users", type=int, default=130)
    ap.add_argument("--days", type=int, default=70)
    ap.add_argument("--end", default="2026-12-20")
    ap.add_argument("--seed", type=int, default=20261221)
    args = ap.parse_args()

    dsn = config.dsn()
    if not config.database_name(dsn).endswith(config.SCRATCH_SUFFIX):
        raise SystemExit("연습용 DB(이름이 _scratch로 끝남)에만 합성 데이터를 넣는다. INSIGHT_SCRATCH_DB를 지정하라.")
    rng = random.Random(args.seed)
    end = date.fromisoformat(args.end)
    start = end - timedelta(days=args.days - 1)
    users = synthetic_users(args.users, rng)
    daily, interval = make_rows(users, start, end, rng)

    conn = psycopg2.connect(dsn, application_name="insight-seed-scratch")
    with conn, conn.cursor() as cur:
        # 파이프라인 계정은 TRUNCATE 권한이 없어서 DELETE로 비운다(연습용 DB만)
        for table in ("similar_walker", "walk_pattern", "weekly_overall", "weekly_trend", "peer_distribution",
                      "user_metric", "step_interval", "step_daily", "walker", "batch_run"):
            cur.execute(f"DELETE FROM insight.{table}")
        psycopg2.extras.execute_values(cur, "INSERT INTO insight.walker (user_key, is_active) VALUES %s",
                                       [(u["key"], True) for u in users])
        psycopg2.extras.execute_values(
            cur, "INSERT INTO insight.step_daily (user_key, stat_date, steps, quality_flag, weekday, is_weekend, "
                 "activity_level, keywords, source_updated_at) VALUES %s", daily, page_size=1000)
        psycopg2.extras.execute_values(
            cur, "INSERT INTO insight.step_interval (user_key, stat_date, bucket_start, steps, quality_flag, hour, "
                 "day_part, is_weekend, source_updated_at) VALUES %s", interval, page_size=2000)
    conn.close()
    print(f"합성 데이터: 사용자 {len(users)}명, 하루 걸음 {len(daily)}행, 15분 걸음 {len(interval)}행 "
          f"({start} ~ {end}) → {config.database_name(dsn)}")


if __name__ == "__main__":
    main()
