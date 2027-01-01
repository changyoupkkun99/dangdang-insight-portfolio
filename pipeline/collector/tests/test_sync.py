import json
from datetime import date, datetime, time, timedelta, timezone

import pytest

from insight_collector.sync import (
    WalkerPlan, advance, plan_walkers, send_steps, send_walkers, since_for,
)
from insight_collector.userkey import UserKeyer

UTC = timezone.utc


class FakeSender:
    def __init__(self, fail_flush=False):
        self.sent = []
        self.events = []
        self.fail_flush = fail_flush

    def send(self, topic, key, value):
        self.sent.append((topic, key, json.loads(value)))
        self.events.append("send")

    def poll(self):
        self.events.append("poll")

    def flush(self):
        self.events.append("flush")
        if self.fail_flush:
            raise RuntimeError("Kafka 전송 실패")


def ts(minute):
    return datetime(2026, 12, 21, 10, minute, tzinfo=UTC)


# ── 체크포인트 ──

def test_since_for_first_run_reads_everything():
    assert since_for(None, timedelta(minutes=5)) is None


def test_since_for_overlaps():
    assert since_for(ts(30), timedelta(minutes=5)) == ts(25)


def test_since_for_uses_previous_read_start_when_known():
    # 원천이 한동안 안 바뀌어 체크포인트가 오래됐어도, 앞 주기 읽기 시작 - 겹침부터만 읽는다(같은 행 반복 전송 방지)
    assert since_for(ts(0), timedelta(minutes=5), ts(50)) == ts(45)
    # 읽기 시작 시각을 모르면(재시작 직후) 체크포인트 기준
    assert since_for(ts(0), timedelta(minutes=5), None) == datetime(2026, 12, 21, 9, 55, tzinfo=UTC)
    # 처음 실행이면 읽기 시작 시각과 상관없이 전체
    assert since_for(None, timedelta(minutes=5), ts(50)) is None


def test_advance_never_goes_back():
    assert advance(None, ts(10)) == ts(10)
    assert advance(ts(10), None) == ts(10)
    assert advance(ts(10), ts(8)) == ts(10)     # 겹쳐 읽은 행만 있을 때
    assert advance(ts(10), ts(12)) == ts(12)
    assert advance(None, None) is None


# ── 걸음 ──

def test_send_steps_daily_pages_then_flush_then_checkpoint():
    keyer = UserKeyer("pepper")
    pages = [
        [("uid1", date(2026, 12, 20), 100, "ok", ts(1), 11), ("uid2", date(2026, 12, 20), 0, "ok", ts(3), 12)],
        [("uid1", date(2026, 12, 21), 5000, "suspect_gap", ts(2), 11)],
    ]
    sender = FakeSender()
    result = send_steps("step_daily", iter(pages), sender, keyer, "insight.step.daily", ts(0))
    assert result.sent == 3
    assert result.checkpoint == ts(3)            # 본 행 중 가장 늦은 updated_at
    assert sender.events[-1] == "flush"
    topics = {t for t, _, _ in sender.sent}
    assert topics == {"insight.step.daily"}
    first = sender.sent[0]
    assert first[1] == keyer("uid1") and first[2]["user_key"] == keyer("uid1")
    assert "uid1" not in json.dumps([m for _, _, m in sender.sent])   # 원문 UID는 메시지에 없다
    assert first[2]["source_updated_at"] == "2026-12-21T10:01:00.000Z"


def test_send_steps_interval_message():
    keyer = UserKeyer("pepper")
    pages = [[("uid1", date(2026, 12, 20), time(7, 45), 321, "ok", ts(5), 11)]]
    sender = FakeSender()
    result = send_steps("step_interval", pages, sender, keyer, "insight.step.interval", None)
    assert result.checkpoint == ts(5)
    msg = sender.sent[0][2]
    assert msg["bucket_start"] == "07:45:00" and msg["steps"] == 321


def test_send_steps_no_rows_keeps_checkpoint():
    sender = FakeSender()
    result = send_steps("step_daily", [], sender, UserKeyer("p"), "t", ts(9))
    assert result == type(result)(sent=0, checkpoint=ts(9))
    assert sender.events == ["flush"]


def test_send_steps_flush_failure_raises_so_checkpoint_is_not_saved():
    saved = []
    sender = FakeSender(fail_flush=True)
    with pytest.raises(RuntimeError):
        result = send_steps("step_daily", [[("u", date(2026, 1, 1), 1, "ok", ts(7), 1)]], sender,
                            UserKeyer("p"), "t", ts(0))
        saved.append(result.checkpoint)        # 도달하지 않아야 한다
    assert saved == []


# ── 산책러 ──

def test_plan_walkers_new_and_vanished():
    plan = plan_walkers({"a", "b", "c"}, {"b", "c", "d"}, set())
    assert plan.activate == ["a"]
    assert plan.deactivate == ["d"]
    assert plan.repurge == [] and plan.held == 0


def test_plan_walkers_repurge_inactive_with_leftover_rows():
    plan = plan_walkers({"a"}, {"a"}, {"x"})
    assert plan.repurge == ["x"]


def test_plan_walkers_reactivates_key_that_came_back():
    plan = plan_walkers({"a", "x"}, {"a"}, {"x"})
    assert plan.activate == ["x"] and plan.repurge == []


def test_plan_walkers_guard_holds_mass_deletion():
    insight_active = {f"k{i}" for i in range(100)}
    plan = plan_walkers(set(), insight_active, set(), guard_min=5, guard_ratio=0.2)
    assert plan.deactivate == [] and plan.held == 100
    plan = plan_walkers({f"k{i}" for i in range(80)}, insight_active, set(), guard_min=5, guard_ratio=0.2)
    assert len(plan.deactivate) == 20 and plan.held == 0   # 20% 까지는 지운다


def test_plan_walkers_guard_min_allows_small_deletions():
    plan = plan_walkers(set(), {"a", "b"}, set(), guard_min=5, guard_ratio=0.2)
    assert plan.deactivate == ["a", "b"]


def test_send_walkers_messages_then_flush():
    now = ts(0)
    sender = FakeSender()
    count = send_walkers(WalkerPlan(activate=["a" * 64], deactivate=["b" * 64], repurge=["c" * 64]), sender,
                         "insight.walker", now)
    assert count == 3
    flags = {key: msg["is_active"] for _, key, msg in sender.sent}
    assert flags == {"a" * 64: True, "b" * 64: False, "c" * 64: False}
    assert sender.events[-1] == "flush"


# ── 닉네임 ─────────────────────────────────────────────────────────────────

def test_plan_names_uses_keys_and_hides_both_directions():
    from insight_collector.sync import plan_names

    names, blocks = plan_names([("u1", "산책왕"), ("u2", "초코"), ("u3", None)], [("u1", "u2"), ("u3", "u3")],
                               lambda uid: "key-" + uid)
    assert names == {"key-u1": "산책왕", "key-u2": "초코"}
    assert blocks == {("key-u1", "key-u2"), ("key-u2", "key-u1")}
