"""색인기 시험(가짜 데이터만): insight_scratch DB → insight-es 의 시험 색인(insight-test-step-daily).

Flink 시험(pipeline/flink/tests/scratch_e2e.py)이 남긴 가짜 행을 쓴다. 운영 색인·운영 DB는 건드리지 않고,
끝나면 시험 색인을 지운다. 색인기 이미지 안에서 돌린다:

  docker compose run --rm --no-deps -e PYTHONPATH=/app -v $PWD/pipeline/search/indexer/tests:/tests:ro \
      insight-indexer python /tests/scratch_index_e2e.py
"""

from __future__ import annotations

import os
import sys

os.environ["INSIGHT_DB_DSN"] = os.environ["INSIGHT_DB_DSN"].rsplit("/", 1)[0] + "/insight_scratch"
os.environ["INDEX_NAME"] = "insight-test-step-daily"

import psycopg  # noqa: E402
from elasticsearch import Elasticsearch  # noqa: E402

from insight_indexer.main import Settings, run_cycle  # noqa: E402

A, B = "a" * 64, "b" * 64
failures: list[str] = []


def check(cond: bool, label: str) -> None:
    print(("  ok  " if cond else "  실패 ") + label)
    if not cond:
        failures.append(label)


def main() -> int:
    s = Settings()
    es = Elasticsearch(s.es_url, request_timeout=30)
    if es.indices.exists(index=s.index):
        es.indices.delete(index=s.index)
    with psycopg.connect(s.dsn, autocommit=True) as db:
        db.execute("DELETE FROM insight.index_checkpoint WHERE index_name = %s", (s.index,))
        a_days = db.execute("SELECT count(*) FROM insight.step_daily WHERE user_key = %s", (A,)).fetchone()[0]
        a_very = db.execute("SELECT count(*) FROM insight.step_daily WHERE user_key = %s "
                            "AND activity_level = '아주 활발'", (A,)).fetchone()[0]
        # B를 다시 활성으로 돌리고 하루치를 넣는다(시험 DB에서만)
        db.execute("UPDATE insight.walker SET is_active = true WHERE user_key = %s", (B,))
        db.execute("""INSERT INTO insight.step_daily (user_key, stat_date, steps, quality_flag, weekday, is_weekend,
                      activity_level, keywords, source_updated_at)
                      VALUES (%s, '2026-12-01', 3000, 'ok', 2, false, '적게 걸은 날', '화요일,평일,적게 걸은 날', now())""",
                   (B,))
    try:
        run_cycle(es, s, 0)
        es.indices.refresh(index=s.index)
        count = es.count(index=s.index)["count"]
        check(count == a_days + 1, f"처음 색인: 문서 {count}개 (기대 {a_days + 1})")

        doc = es.get(index=s.index, id=f"{A}:2026-12-05")["_source"]
        check(doc["text"] == "2026년 12월 5일 토요일 주말, 7,499걸음, 가벼운 날, 밤 11시에 가장 많이 걸음",
              f"text = {doc['text']}")
        check(doc["peak_hour"] == 23 and doc["peak_day_part"] == "밤", "최다 시 23, 밤")
        check(doc["weekday_name"] == "토요일" and doc["is_weekend"] is True, "요일 이름·주말")
        no_interval = es.get(index=s.index, id=f"{A}:2026-12-02")["_source"]
        check(no_interval["peak_hour"] is None and "가장 많이" not in no_interval["text"], "15분 기록 없는 날은 최다 시 없음")

        hits = es.search(index=s.index, query={"bool": {"filter": [{"term": {"user_key": A}}],
                                                         "must": [{"match": {"text": "토요일 저녁"}}]}})["hits"]
        check(hits["total"]["value"] >= 1, f"nori 검색 '토요일 저녁' + user_key 필터: {hits['total']['value']}건")
        auto = es.search(index=s.index, query={"bool": {"filter": [{"term": {"user_key": A}}],
                                                         "must": [{"match": {"keywords.prefix": "아주"}}]}})["hits"]
        check(auto["total"]["value"] == a_very,
              f"자동완성 keywords.prefix '아주': {auto['total']['value']}건 (기대 {a_very})")

        # 다시 돌려도 바뀐 것이 없으면 그대로(체크포인트 이후 바뀐 행만)
        with psycopg.connect(s.dsn, autocommit=True) as db:
            cp1 = db.execute("SELECT last_updated_at, last_indexed FROM insight.index_checkpoint "
                             "WHERE index_name = %s", (s.index,)).fetchone()
        check(cp1[0] is not None and cp1[1] >= a_days + 1, f"체크포인트 기록(넣은 수 {cp1[1]})")

        # 계정 삭제: B 비활성 → 트리거가 행을 지우고, 색인기는 문서를 지운다
        with psycopg.connect(s.dsn, autocommit=True) as db:
            db.execute("UPDATE insight.walker SET is_active = false WHERE user_key = %s", (B,))
        run_cycle(es, s, 1)
        es.indices.refresh(index=s.index)
        b_docs = es.count(index=s.index, query={"term": {"user_key": B}})["count"]
        check(b_docs == 0, "비활성 계정 문서 지움")
        check(es.count(index=s.index)["count"] == a_days, "다른 계정 문서는 그대로")

        # 걸음 행이 없어진 날의 문서는 지운다(맞춤 주기)
        with psycopg.connect(s.dsn, autocommit=True) as db:
            db.execute("DELETE FROM insight.step_daily WHERE user_key = %s AND stat_date = '2026-12-11'", (A,))
        s.reconcile_every = 1
        run_cycle(es, s, 2)
        es.indices.refresh(index=s.index)
        check(not es.exists(index=s.index, id=f"{A}:2026-12-11"), "표에서 사라진 날의 문서 지움(전체 맞춤)")
    finally:
        es.indices.delete(index=s.index, ignore_unavailable=True)
        with psycopg.connect(s.dsn, autocommit=True) as db:
            db.execute("DELETE FROM insight.index_checkpoint WHERE index_name = %s", (s.index,))
    print(f"\n결과: 실패 {len(failures)}건")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
