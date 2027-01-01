"""댕댕 인사이트 수집기(F1301): 운영 앱 DB → Kafka insight.* 토픽.

주기(COLLECT_INTERVAL_SECONDS, 기본 60초)마다
  1. 산책러 비교: 원천 활성 계정의 키 ↔ insight.walker 활성 키. 새 키는 is_active:true, 사라진 키는 is_active:false.
  2. 닉네임: core.public_nickname(랭킹 참여자만)을 insight.walker_name에 똑같이 맞춘다. Kafka에는 넣지 않는다.
  3. 걸음: core.step_daily / core.step_interval 에서 updated_at >= (앞 주기 읽기 시작 시각 - 겹침) 인 행을
     키셋 페이지로 읽어 보낸다(재시작 직후엔 체크포인트 - 겹침, 처음엔 전체).
  4. flush가 성공한 뒤에만 insight.collect_checkpoint 에 체크포인트(본 행의 가장 늦은 updated_at)와 건수를 남긴다.
실패하면 그 원천의 last_error만 남기고 체크포인트는 그대로 둔다(다음 주기에 다시 읽는다, 받는 쪽은 upsert).

로그에는 건수와 시각만 남긴다. 원문 UID·user_id·user_key·닉네임·걸음 값은 출력하지 않는다.
"""

from __future__ import annotations

import logging
import os
import signal
import threading
from datetime import datetime, timedelta

from confluent_kafka import Producer

from . import sources
from .messages import topic_names, utc_now
from .sync import plan_names, plan_walkers, send_steps, send_walkers, since_for
from .userkey import UserKeyer

log = logging.getLogger("insight-collector")
STOP = threading.Event()
# 원천별로 앞 주기(성공한 주기)에 읽기를 시작한 원천 시각. 재시작하면 비어 체크포인트 기준으로 돌아간다.
READ_STARTS: dict[str, datetime] = {}


class Settings:
    def __init__(self) -> None:
        self.source_dsn = os.environ.get("INSIGHT_SOURCE_DSN", "").strip()
        self.insight_dsn = os.environ["INSIGHT_DB_DSN"]
        self.pepper = os.environ.get("INSIGHT_UID_PEPPER", "")
        self.bootstrap = os.environ.get("KAFKA_BOOTSTRAP", "kafka:9092")
        self.topics = topic_names(os.environ.get("TOPIC_PREFIX", "insight"))
        self.interval = int(os.environ.get("COLLECT_INTERVAL_SECONDS", "60"))
        self.overlap = timedelta(seconds=int(os.environ.get("OVERLAP_SECONDS", "300")))
        self.page_size = int(os.environ.get("PAGE_SIZE", "1000"))
        self.guard_min = int(os.environ.get("WALKER_DELETE_GUARD_MIN", "5"))
        self.guard_ratio = float(os.environ.get("WALKER_DELETE_GUARD_RATIO", "0.2"))


class KafkaSender:
    """confluent-kafka 프로듀서 감싸기. flush에서 남은 메시지나 전송 오류가 있으면 예외를 낸다."""

    def __init__(self, bootstrap: str) -> None:
        self._producer = Producer(
            {
                "bootstrap.servers": bootstrap,
                "client.id": "insight-collector",
                "acks": "all",
                "enable.idempotence": True,
                "linger.ms": 20,
                "compression.type": "lz4",
                "message.timeout.ms": 60000,
            }
        )
        self._errors = 0
        self._first_error: str | None = None

    def _on_delivery(self, err, _msg) -> None:
        if err is not None:
            self._errors += 1
            if self._first_error is None:
                self._first_error = str(err)

    def send(self, topic: str, key: str, value: bytes) -> None:
        while True:
            try:
                self._producer.produce(topic, key=key.encode("utf-8"), value=value, on_delivery=self._on_delivery)
                return
            except BufferError:
                self._producer.poll(0.5)

    def poll(self) -> None:
        self._producer.poll(0)

    def flush(self) -> None:
        remaining = self._producer.flush(60)
        errors, first = self._errors, self._first_error
        self._errors, self._first_error = 0, None
        if remaining or errors:
            raise RuntimeError(f"Kafka 전송 실패: 남은 {remaining}건, 오류 {errors}건 ({first})")


def short_error(exc: BaseException) -> str:
    text = f"{type(exc).__name__}: {exc}".replace("\n", " ")
    return text[:500]


def run_cycle(settings: Settings, sender: KafkaSender) -> None:
    keyer = UserKeyer(settings.pepper)
    with sources.connect_insight(settings.insight_dsn) as idb:
        checkpoints = sources.read_checkpoints(idb)
        try:
            src = sources.connect_source(settings.source_dsn)
        except Exception as exc:  # 원천 연결 실패: 세 원천 모두 오류로 남긴다
            message = f"원천 연결 실패: {short_error(exc)}"
            for source in ("walker", "step_daily", "step_interval"):
                sources.record_error(idb, source, message)
            log.error(message)
            return
        with src:
            # 1. 산책러
            try:
                source_active = {keyer(uid) for uid in sources.source_active_uids(src)}
                insight_active, leftover = sources.insight_walker_sets(idb)
                plan = plan_walkers(source_active, insight_active, leftover, settings.guard_min, settings.guard_ratio)
                sent = send_walkers(plan, sender, settings.topics["walker"])
                error = None
                if plan.held:
                    error = f"대량 삭제 보호: 사라진 계정 {plan.held}건 삭제 보류(원천 활성 {len(source_active)}건)"
                    log.error(error)
                sources.save_checkpoint(idb, "walker", utc_now(), sent, error)
                log.info("walker: 원천 활성 %d, 새 %d, 삭제 %d, 재삭제 %d, 보류 %d",
                         len(source_active), len(plan.activate), len(plan.deactivate), len(plan.repurge), plan.held)
            except Exception as exc:
                sources.record_error(idb, "walker", short_error(exc))
                log.error("walker 실패: %s", short_error(exc))

            # 2. 닉네임 (메시지를 보내지 않으므로 체크포인트에는 바뀐 건수가 아니라 0을 남긴다)
            try:
                names, blocks = plan_names(*sources.source_names(src), keyer)
                removed, written = sources.replace_names(idb, names, blocks)
                sources.save_checkpoint(idb, "walker_name", utc_now(), 0)
                log.info("walker_name: 공개 %d, 지움 %d, 새로 쓰거나 바꿈 %d, 가림 %d쌍",
                         len(names), removed, written, len(blocks) // 2)
            except Exception as exc:  # DB 오류 문장에는 값이 섞일 수 있어 종류만 남긴다
                sources.record_error(idb, "walker_name", type(exc).__name__)
                log.error("walker_name 실패: %s", type(exc).__name__)

            # 3. 걸음
            for kind in ("step_daily", "step_interval"):
                if STOP.is_set():
                    return
                last = checkpoints.get(kind)
                try:
                    read_start = sources.source_now(src)
                    since = since_for(last, settings.overlap, READ_STARTS.get(kind))
                    pages = sources.step_pages(src, kind, since, settings.page_size)
                    result = send_steps(kind, pages, sender, keyer, settings.topics[kind], last)
                    sources.save_checkpoint(idb, kind, result.checkpoint, result.sent)
                    READ_STARTS[kind] = read_start
                    log.info("%s: 보냄 %d건, 체크포인트 %s", kind, result.sent,
                             result.checkpoint.isoformat() if result.checkpoint else "-")
                except Exception as exc:
                    sources.record_error(idb, kind, short_error(exc))
                    log.error("%s 실패: %s", kind, short_error(exc))


def wait_without_source(settings: Settings) -> None:
    """원천 DSN이 없으면 수집하지 않고 기다린다(값이 생기면 컨테이너를 다시 만들어야 환경변수가 바뀐다)."""
    message = "INSIGHT_SOURCE_DSN 미설정: 원천을 읽을 수 없어 수집을 쉬는 중"
    try:
        with sources.connect_insight(settings.insight_dsn) as idb:
            for source in ("walker", "step_daily", "step_interval"):
                sources.record_error(idb, source, message)
    except Exception as exc:
        log.error("서비스 DB 기록 실패: %s", short_error(exc))
    while not STOP.is_set():
        log.warning("%s. .env 에 값을 넣고 'docker compose up -d --no-deps insight-collector'로 다시 만드세요.", message)
        STOP.wait(600)


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    signal.signal(signal.SIGTERM, lambda *_: STOP.set())
    signal.signal(signal.SIGINT, lambda *_: STOP.set())
    settings = Settings()
    if not settings.pepper:
        raise SystemExit("INSIGHT_UID_PEPPER가 비어 있어 시작할 수 없습니다")
    if not settings.source_dsn:
        wait_without_source(settings)
        return
    sender = KafkaSender(settings.bootstrap)
    log.info("시작: 주기 %ds, 겹침 %ds, 페이지 %d, 토픽 %s", settings.interval,
             int(settings.overlap.total_seconds()), settings.page_size, ",".join(settings.topics.values()))
    while not STOP.is_set():
        try:
            run_cycle(settings, sender)
        except Exception as exc:  # 서비스 DB 연결 실패 등: 다음 주기에 다시
            log.error("주기 실패: %s", short_error(exc))
        STOP.wait(settings.interval)
    log.info("종료")


if __name__ == "__main__":
    main()
