"""Flink 가공 경로 시험(가짜 데이터만): insight.test.* 토픽 → 시험 작업(insight-stream-test) → insight_scratch DB.

실제 사용자 데이터는 쓰지 않는다. 키는 'a'*64 같은 가짜 값이다. 운영 insight DB에는 아무것도 쓰지 않는다.
수집기 이미지 안에서 돌린다(psycopg·confluent-kafka·메시지 모양을 그대로 씀):

  docker compose run --rm --no-deps -v $PWD/pipeline/flink/tests:/tests:ro -e PYTHONPATH=/app \
      insight-collector python /tests/scratch_e2e.py

확인하는 것
  1. 요일(ISO 1=월…7=일)·주말·활동 수준 경계·keywords·시(hour)·시간대 값
  2. source_updated_at 이 메시지의 UTC 순간과 같다(insight-db 시간대는 Asia/Seoul)
  3. 같은 메시지를 다시 보내면 updated_at 은 그대로, processed_at 만 늦어진다(upsert 멱등)
  4. 값이 바뀌면 그 행의 updated_at 만 오른다
  5. walker is_active:false → 그 계정의 걸음 사본이 지워진다
  6. 깨진 JSON·잘못된 키는 버리고 작업은 계속 돈다
"""

from __future__ import annotations

import json
import os
import sys
import time as clock
import urllib.request
from datetime import date, datetime, time, timedelta, timezone

import psycopg
from confluent_kafka import Producer

from insight_collector.messages import daily_message, encode, interval_message, walker_message

PREFIX = os.environ.get("TEST_TOPIC_PREFIX", "insight.test")
JOB = os.environ.get("TEST_JOB_NAME", "insight-stream-test")
DSN = os.environ["INSIGHT_DB_DSN"].rsplit("/", 1)[0] + "/insight_scratch"   # 비밀번호는 출력하지 않는다
BOOTSTRAP = os.environ.get("KAFKA_BOOTSTRAP", "kafka:9092")
REST = os.environ.get("FLINK_REST_URL", "http://insight-flink-jm:8081")

A = "a" * 64
B = "b" * 64
SRC_TS = datetime(2026, 12, 21, 11, 22, 33, 456000, tzinfo=timezone.utc)   # 2026-12-21T11:22:33.456Z

LEVELS = [(0, "쉬는 날"), (1, "적게 걸은 날"), (4999, "적게 걸은 날"), (5000, "가벼운 날"), (7499, "가벼운 날"),
          (7500, "보통"), (9999, "보통"), (10000, "활발"), (12499, "활발"), (12500, "아주 활발"), (20000, "아주 활발")]
NAMES = {1: "월요일", 2: "화요일", 3: "수요일", 4: "목요일", 5: "금요일", 6: "토요일", 7: "일요일"}
HOURS = [(0, 0, "새벽"), (5, 45, "새벽"), (6, 0, "아침"), (10, 45, "아침"), (11, 0, "낮"), (16, 45, "낮"),
         (17, 0, "저녁"), (20, 45, "저녁"), (21, 0, "밤"), (23, 45, "밤")]

failures: list[str] = []


def check(cond: bool, label: str) -> None:
    print(("  ok  " if cond else "  실패 ") + label)
    if not cond:
        failures.append(label)


def produce(messages: list[tuple[str, str, bytes]]) -> None:
    p = Producer({"bootstrap.servers": BOOTSTRAP, "acks": "all", "client.id": "insight-scratch-e2e"})
    for topic, key, value in messages:
        p.produce(topic, key=key.encode(), value=value)
    left = p.flush(30)
    if left:
        raise SystemExit(f"Kafka 전송 실패 {left}건")


def daily_rows():
    rows = []
    for i, (steps, level) in enumerate(LEVELS):
        d = date(2026, 12, 1) + timedelta(days=i)
        rows.append((d, steps, level))
    return rows


def build_messages(now: datetime, steps_override: dict | None = None) -> list[tuple[str, str, bytes]]:
    steps_override = steps_override or {}
    msgs = [
        (f"{PREFIX}.walker", A, encode(walker_message(A, True, SRC_TS, now))),
        (f"{PREFIX}.walker", B, encode(walker_message(B, True, SRC_TS, now))),
    ]
    for d, steps, _ in daily_rows():
        steps = steps_override.get(d, steps)
        msgs.append((f"{PREFIX}.step.daily", A, encode(daily_message(A, d, steps, "ok", SRC_TS, now))))
    for d in (date(2026, 12, 5), date(2026, 12, 7)):   # 토요일, 월요일
        for h, m, _ in HOURS:
            msgs.append((f"{PREFIX}.step.interval", A,
                         encode(interval_message(A, d, time(h, m), 100 + h, "ok", SRC_TS, now))))
    msgs.append((f"{PREFIX}.step.daily", B, encode(daily_message(B, date(2026, 12, 1), 3000, "ok", SRC_TS, now))))
    msgs.append((f"{PREFIX}.step.interval", B,
                 encode(interval_message(B, date(2026, 12, 1), time(8, 15), 300, "ok", SRC_TS, now))))
    return msgs


def wait_for(sql: str, expected, timeout: int = 90):
    deadline = clock.time() + timeout
    value = None
    while clock.time() < deadline:
        with psycopg.connect(DSN, autocommit=True) as conn:
            value = conn.execute(sql).fetchone()[0]
        if value == expected:
            return value
        clock.sleep(2)
    return value


def snapshot(conn):
    rows = {}
    for table, pk in (("step_daily", "stat_date::text"), ("step_interval", "stat_date::text || ' ' || bucket_start::text")):
        for key, ident, updated, processed in conn.execute(
            f"SELECT user_key, {pk}, updated_at, processed_at FROM insight.{table}"
        ).fetchall():
            rows[(table, key, ident)] = (updated, processed)
    return rows


def job_state() -> str:
    with urllib.request.urlopen(f"{REST}/jobs/overview", timeout=10) as resp:
        jobs = json.load(resp)["jobs"]
    states = [j["state"] for j in jobs if j["name"] == JOB]
    return states[0] if states else "없음"


def main() -> int:
    print(f"시험 작업 상태: {job_state()}")
    with psycopg.connect(DSN, autocommit=True) as conn:
        for t in ("walker", "step_daily", "step_interval"):
            conn.execute(f"DELETE FROM insight.{t}")

    # 0. 버려야 할 메시지(깨진 JSON, 잘못된 키) — 작업이 멈추지 않아야 한다
    produce([
        (f"{PREFIX}.step.daily", "x", b"{not json"),
        (f"{PREFIX}.step.daily", "x", encode({"user_key": "XYZ", "stat_date": "2026-12-01", "steps": 1,
                                             "quality_flag": "ok", "source_updated_at": "2026-12-21T00:00:00.000Z",
                                             "sent_at": "2026-12-21T00:00:00.000Z"})),
        (f"{PREFIX}.walker", "x", encode({"user_key": "short", "is_active": True})),
    ])

    # 1. 처음 보내기
    produce(build_messages(datetime.now(timezone.utc)))
    n_daily = len(LEVELS) + 1
    n_interval = 2 * len(HOURS) + 1
    check(wait_for("SELECT count(*) FROM insight.walker", 2) == 2, "walker 2행")
    check(wait_for("SELECT count(*) FROM insight.step_daily", n_daily) == n_daily, f"step_daily {n_daily}행")
    check(wait_for("SELECT count(*) FROM insight.step_interval", n_interval) == n_interval, f"step_interval {n_interval}행")

    with psycopg.connect(DSN, autocommit=True) as conn:
        for d, steps, level in daily_rows():
            row = conn.execute(
                "SELECT steps, weekday, is_weekend, activity_level, keywords, quality_flag, "
                "extract(epoch FROM source_updated_at)::numeric(20,3), source_updated_at::text "
                "FROM insight.step_daily WHERE user_key = %s AND stat_date = %s", (A, d)).fetchone()
            wd = d.isoweekday()
            weekend = wd >= 6
            kw = f"{NAMES[wd]},{'주말' if weekend else '평일'},{level}"
            check(row is not None and row[0] == steps and row[1] == wd and row[2] == weekend and row[3] == level
                  and row[4] == kw and row[5] == "ok",
                  f"{d} {steps}걸음 → 요일 {wd}, 주말 {weekend}, '{level}', '{kw}' (받은 값 {row[1:5] if row else None})")
        epoch, as_text = conn.execute(
            "SELECT extract(epoch FROM source_updated_at)::numeric(20,3), source_updated_at::text "
            "FROM insight.step_daily WHERE user_key = %s LIMIT 1", (A,)).fetchone()
        check(float(epoch) == SRC_TS.timestamp(),
              f"source_updated_at 순간 = 메시지 2026-12-21T11:22:33.456Z (DB 표시 {as_text})")
        for d in (date(2026, 12, 5), date(2026, 12, 7)):
            for h, m, part in HOURS:
                row = conn.execute(
                    "SELECT hour, day_part, is_weekend, steps FROM insight.step_interval "
                    "WHERE user_key = %s AND stat_date = %s AND bucket_start = %s", (A, d, time(h, m))).fetchone()
                check(row == (h, part, d.isoweekday() >= 6, 100 + h),
                      f"{d} {h:02d}:{m:02d} → hour {h}, '{part}', 주말 {d.isoweekday() >= 6} (받은 값 {row})")
        pad = conn.execute(
            "SELECT count(*) FROM insight.step_daily WHERE activity_level <> btrim(activity_level) "
            "OR keywords <> btrim(keywords)").fetchone()[0]
        check(pad == 0, "문자열 끝 공백 없음")
        proc_ok = conn.execute(
            "SELECT bool_and(processed_at BETWEEN now() - interval '10 minutes' AND now() + interval '1 minute') "
            "FROM insight.step_daily").fetchone()[0]
        check(bool(proc_ok), "processed_at 이 지금 시각(UTC 순간 기준)")
        fs = conn.execute("SELECT bool_and(first_seen_at IS NOT NULL AND is_active) FROM insight.walker").fetchone()[0]
        check(bool(fs), "walker 활성, first_seen_at 기본값")
        before = snapshot(conn)

    # 2. 같은 내용 다시 보내기 → updated_at 그대로, processed_at 늦어짐
    clock.sleep(2)
    produce(build_messages(datetime.now(timezone.utc)))
    deadline = clock.time() + 90
    after = before
    while clock.time() < deadline:
        with psycopg.connect(DSN, autocommit=True) as conn:
            after = snapshot(conn)
        if all(after[k][1] > before[k][1] for k in before if k in after):
            break
        clock.sleep(2)
    check(set(after) == set(before), "다시 보내도 행 수 같음")
    check(all(after[k][1] > before[k][1] for k in before), "다시 보낸 모든 행의 processed_at 이 늦어짐")
    check(all(after[k][0] == before[k][0] for k in before), "같은 내용이면 updated_at 그대로")

    # 3. 한 행만 값 바꾸기 → 그 행 updated_at 만 오름
    changed_day = date(2026, 12, 3)   # 4999 → 5000
    produce(build_messages(datetime.now(timezone.utc), {changed_day: 5000}))
    level = wait_for(f"SELECT activity_level FROM insight.step_daily WHERE user_key = '{A}' "
                     f"AND stat_date = '{changed_day}'", "가벼운 날")
    check(level == "가벼운 날", "4999 → 5000 바꾸면 '가벼운 날'")
    clock.sleep(5)
    with psycopg.connect(DSN, autocommit=True) as conn:
        later = snapshot(conn)
    moved = [k for k in before if later[k][0] != before[k][0]]
    check(moved == [("step_daily", A, str(changed_day))], f"updated_at 바뀐 행은 바꾼 한 행뿐 ({len(moved)}행)")

    # 4. 계정 삭제 신호 → B 사본 지움
    produce([(f"{PREFIX}.walker", B, encode(walker_message(B, False, datetime.now(timezone.utc),
                                                               datetime.now(timezone.utc))))])
    gone = wait_for(f"SELECT count(*) FROM insight.step_daily WHERE user_key = '{B}'", 0)
    check(gone == 0, "is_active:false → B step_daily 지움")
    with psycopg.connect(DSN, autocommit=True) as conn:
        left = conn.execute("SELECT count(*) FROM insight.step_interval WHERE user_key = %s", (B,)).fetchone()[0]
        active = conn.execute("SELECT is_active FROM insight.walker WHERE user_key = %s", (B,)).fetchone()[0]
        a_rows = conn.execute("SELECT count(*) FROM insight.step_daily WHERE user_key = %s", (A,)).fetchone()[0]
    check(left == 0, "B step_interval 지움")
    check(active is False, "B walker is_active=false")
    check(a_rows == len(LEVELS), "A 행은 그대로")

    state = job_state()
    check(state == "RUNNING", f"깨진 메시지가 있어도 작업 RUNNING (지금 {state})")
    print(f"\n결과: 실패 {len(failures)}건")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
