"""수집 한 주기의 판단 로직(체크포인트·산책러 비교·메시지 보내기).

DB와 Kafka는 바깥에서 넘겨받는다(sources.py, main.py). 그래서 이 파일은 맥에서 가짜 객체로 단위 시험할 수 있다.
순서 약속: 메시지를 모두 보내고 flush가 성공한 뒤에만 새 체크포인트를 돌려준다. 저장은 호출한 쪽이 그다음에 한다.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Callable, Iterable, Protocol, Sequence

from .messages import daily_message, encode, interval_message, utc_now, walker_message


class Sender(Protocol):
    def send(self, topic: str, key: str, value: bytes) -> None: ...

    def poll(self) -> None: ...

    def flush(self) -> None: ...  # 남은 메시지가 있거나 전송 오류가 있었으면 예외


# ── 체크포인트 ──────────────────────────────────────────────────────────────

def since_for(last_checkpoint: datetime | None, overlap: timedelta,
              last_read_start: datetime | None = None) -> datetime | None:
    """다음에 읽을 하한.

    원천 updated_at은 트랜잭션 시작 시각이라, 앞 주기에 읽을 때 아직 커밋되지 않았던 행은
    updated_at이 (앞 주기 읽기 시작 시각 - 겹침) 이후다(트랜잭션이 겹침보다 짧다면). 그래서
    - 처음 실행(체크포인트 없음): None → 전체를 읽는다.
    - 앞 주기 읽기 시작 시각(원천 시계)을 알면: 그 시각 - 겹침. 원천이 한동안 안 바뀌어도 같은 행을 매번 다시 보내지 않는다.
    - 모르면(수집기 재시작 직후): 체크포인트 - 겹침.
    """
    if last_checkpoint is None:
        return None
    since = last_checkpoint - overlap
    if last_read_start is not None:
        since = max(since, last_read_start - overlap)
    return since


def advance(last_checkpoint: datetime | None, seen_max: datetime | None) -> datetime | None:
    """새 체크포인트 = 지금까지 본 가장 늦은 updated_at. 뒤로 가지 않는다."""
    if seen_max is None:
        return last_checkpoint
    if last_checkpoint is None:
        return seen_max
    return max(last_checkpoint, seen_max)


# ── 산책러(계정) ────────────────────────────────────────────────────────────

@dataclass
class WalkerPlan:
    activate: list[str] = field(default_factory=list)     # 새로 보이거나 다시 활성인 키 → is_active:true
    deactivate: list[str] = field(default_factory=list)   # 원천에서 사라진 키 → is_active:false
    repurge: list[str] = field(default_factory=list)      # 이미 비활성인데 사본 행이 남은 키 → is_active:false 다시
    held: int = 0                                          # 대량 삭제 보호로 이번 주기에 보류한 수

    @property
    def message_count(self) -> int:
        return len(self.activate) + len(self.deactivate) + len(self.repurge)


def plan_walkers(
    source_active: set[str],
    insight_active: set[str],
    insight_inactive_with_rows: set[str],
    guard_min: int = 5,
    guard_ratio: float = 0.2,
) -> WalkerPlan:
    """원천 활성 키 집합과 사본(insight.walker)을 비교한다.

    원천 is_active는 늘 TRUE이고 계정 삭제는 행이 CASCADE로 지워지는 것으로 나타난다. 그래서 사라짐이 삭제 신호다.
    한 주기에 너무 많이 사라지면(원천 연결 이상·빈 결과 등) 사본 전체를 지우는 사고를 막으려고 삭제만 보류한다.
    """
    activate = sorted(source_active - insight_active)
    vanished = sorted(insight_active - source_active)
    repurge = sorted(insight_inactive_with_rows - source_active)
    limit = max(guard_min, int(guard_ratio * len(insight_active)))
    if len(vanished) > limit:
        return WalkerPlan(activate=activate, deactivate=[], repurge=repurge, held=len(vanished))
    return WalkerPlan(activate=activate, deactivate=vanished, repurge=repurge, held=0)


def send_walkers(plan: WalkerPlan, sender: Sender, topic: str, now: datetime | None = None) -> int:
    now = now or utc_now()
    count = 0
    for key in plan.activate:
        sender.send(topic, key, encode(walker_message(key, True, now, now)))
        count += 1
    for key in [*plan.deactivate, *plan.repurge]:
        sender.send(topic, key, encode(walker_message(key, False, now, now)))
        count += 1
    sender.flush()
    return count


# ── 닉네임(걸음 소울메이트) ──────────────────────────────────────────────────

def plan_names(
    names: Iterable[tuple[str, str]], blocks: Iterable[tuple[str, str]], keyer: Callable[[str], str],
) -> tuple[dict[str, str], set[tuple[str, str]]]:
    """원천의 (uid, 닉네임)·(uid, uid)를 가명 키로 바꾼다. 차단은 어느 쪽이 했든 두 방향 모두 막는다."""
    by_key = {keyer(uid): nickname for uid, nickname in names if uid and nickname}
    hidden: set[tuple[str, str]] = set()
    for a, b in blocks:
        ka, kb = keyer(a), keyer(b)
        if ka != kb:
            hidden.update({(ka, kb), (kb, ka)})
    return by_key, hidden


# ── 걸음(하루·15분) ─────────────────────────────────────────────────────────

@dataclass
class StepResult:
    sent: int
    checkpoint: datetime | None


# 원천 행 모양(sources.py의 SELECT 순서와 같다)
#   step_daily:    (firebase_uid, stat_date, steps, quality_flag, updated_at, ...)
#   step_interval: (firebase_uid, stat_date, bucket_start, steps, quality_flag, updated_at, ...)

def build_step_message(kind: str, row: Sequence, user_key: str, sent_at: datetime) -> tuple[dict, datetime]:
    if kind == "step_daily":
        _uid, stat_date, steps, quality_flag, updated_at = row[:5]
        return daily_message(user_key, stat_date, steps, quality_flag, updated_at, sent_at), updated_at
    if kind == "step_interval":
        _uid, stat_date, bucket_start, steps, quality_flag, updated_at = row[:6]
        return interval_message(user_key, stat_date, bucket_start, steps, quality_flag, updated_at, sent_at), updated_at
    raise ValueError(f"알 수 없는 원천: {kind}")


def send_steps(
    kind: str,
    pages: Iterable[Sequence[Sequence]],
    sender: Sender,
    keyer: Callable[[str], str],
    topic: str,
    last_checkpoint: datetime | None,
) -> StepResult:
    """페이지마다 메시지를 보내고, 끝에 flush가 성공하면 새 체크포인트를 돌려준다."""
    sent = 0
    seen_max: datetime | None = None
    for page in pages:
        sent_at = utc_now()
        for row in page:
            user_key = keyer(row[0])
            message, updated_at = build_step_message(kind, row, user_key, sent_at)
            sender.send(topic, user_key, encode(message))
            if seen_max is None or updated_at > seen_max:
                seen_max = updated_at
            sent += 1
        sender.poll()
    sender.flush()
    return StepResult(sent=sent, checkpoint=advance(last_checkpoint, seen_max))
