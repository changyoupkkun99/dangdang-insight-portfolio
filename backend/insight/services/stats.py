"""통계 읽기. 파이프라인 표(insight 스키마)를 SELECT만 한다(F1309).

배치 결과(user_metric 등)가 있으면 그것을 쓰고, 아직 없으면(첫 배치 전) step_daily에서
같은 규칙으로 바로 계산해 보여 준다(source="live"). 다른 사람의 값은 10명 이상 분포와
반올림한 비슷한 산책러 평균만 내보낸다.
"""
from __future__ import annotations

import json
import math
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from django.conf import settings
from django.db import DatabaseError, connection
from django.utils import timezone

from ..errors import PipelineUnavailable, SyncStale

KST = ZoneInfo("Asia/Seoul")
WINDOW_DAYS = 28
MIN_PEERS = 10
RESTING_DAYS = 3
DAY_PARTS = ["새벽", "아침", "낮", "저녁", "밤"]
WEEKDAY_KO = ["월", "화", "수", "목", "금", "토", "일"]

# 하루 8만 보를 넘어 사람 걸음으로 보기 어려운 날(운영 앱의 판정)은 평균·최고 기록·답·검색에서 뺀다.
# 배치(spark_aggs.counted_days)와 색인기(COUNTED)도 같은 기준이다.
SPIKE = "suspect_spike"
DAYS = f"(SELECT * FROM insight.step_daily WHERE quality_flag <> '{SPIKE}')"
HOURS = f"""(SELECT h.* FROM insight.step_interval h WHERE NOT EXISTS (
    SELECT 1 FROM insight.step_daily x
     WHERE x.user_key = h.user_key AND x.stat_date = h.stat_date AND x.quality_flag = '{SPIKE}'))"""


def kst_today() -> date:
    return timezone.now().astimezone(KST).date()


def day_part_of(hour: int) -> str:
    if hour <= 5:
        return "새벽"
    if hour <= 10:
        return "아침"
    if hour <= 16:
        return "낮"
    if hour <= 20:
        return "저녁"
    return "밤"


def _rows(sql: str, params: dict | list | None = None) -> list[dict]:
    try:
        with connection.cursor() as cur:
            cur.execute(sql, params or {})
            cols = [c.name for c in cur.description]
            return [dict(zip(cols, r)) for r in cur.fetchall()]
    except DatabaseError as exc:
        raise PipelineUnavailable() from exc


def _one(sql: str, params: dict | list | None = None) -> dict | None:
    rows = _rows(sql, params)
    return rows[0] if rows else None


# ── 계정 대조 상태 ──────────────────────────────────────────────────


def sync_state() -> dict:
    """마지막 계정 대조(수집기 walker 체크포인트). 오래됐거나 삭제가 보류되면 stale."""
    row = _one(
        "SELECT last_updated_at, last_run_at, last_error FROM insight.collect_checkpoint WHERE source = 'walker'"
    )
    limit = timedelta(hours=settings.SYNC_STALE_HOURS)
    if not row or not row["last_updated_at"]:
        return {"stale": True, "reason": "never", "last_sync_at": None}
    age = timezone.now() - row["last_updated_at"]
    held = bool(row["last_error"]) and "삭제 보류" in row["last_error"]
    return {
        "stale": age > limit or held,
        "reason": "held" if held else ("old" if age > limit else None),
        "last_sync_at": row["last_updated_at"].isoformat(),
    }


def require_fresh_sync() -> dict:
    state = sync_state()
    if state["stale"]:
        raise SyncStale()
    return state


# ── 개인 통계 ───────────────────────────────────────────────────────


def walker_exists(user_key: str) -> bool:
    row = _one("SELECT is_active FROM insight.walker WHERE user_key = %(k)s", {"k": user_key})
    return bool(row and row["is_active"])


def _live_metric(user_key: str, end: date) -> dict | None:
    """배치 전: step_daily에서 28일 창 지표를 바로 계산한다(배치와 같은 정의)."""
    start = end - timedelta(days=WINDOW_DAYS - 1)
    prev_start = start - timedelta(days=WINDOW_DAYS)
    agg = _one(
        f"""
        SELECT count(*) FILTER (WHERE steps > 0)                         AS active_days,
               COALESCE(sum(steps), 0)                                   AS total_steps,
               avg(steps) FILTER (WHERE steps > 0)                       AS avg_steps,
               avg(steps) FILTER (WHERE steps > 0 AND NOT is_weekend)    AS weekday_avg,
               avg(steps) FILTER (WHERE steps > 0 AND is_weekend)        AS weekend_avg
          FROM {DAYS} d
         WHERE user_key = %(k)s AND stat_date BETWEEN %(s)s AND %(e)s
        """,
        {"k": user_key, "s": start, "e": end},
    )
    if not agg or not agg["active_days"]:
        return None
    best = _one(
        f"""SELECT stat_date, steps FROM {DAYS} d
            WHERE user_key = %(k)s AND stat_date BETWEEN %(s)s AND %(e)s
            ORDER BY steps DESC, stat_date DESC LIMIT 1""",
        {"k": user_key, "s": start, "e": end},
    )
    peak = _one(
        f"""SELECT hour, sum(steps) AS s FROM {HOURS} i
            WHERE user_key = %(k)s AND stat_date BETWEEN %(s)s AND %(e)s
            GROUP BY hour ORDER BY s DESC, hour LIMIT 1""",
        {"k": user_key, "s": start, "e": end},
    )
    # 시간대는 배치(metrics.peak_day_part_of)와 같이 다섯 구간의 합계로 고른다. 가장 몰리는 한 시간과 다를 수 있다.
    part = _one(
        f"""SELECT day_part, sum(steps) AS s FROM {HOURS} i
            WHERE user_key = %(k)s AND stat_date BETWEEN %(s)s AND %(e)s
            GROUP BY day_part ORDER BY s DESC, min(hour) LIMIT 1""",
        {"k": user_key, "s": start, "e": end},
    )
    prev = _one(
        f"""SELECT avg(steps) FILTER (WHERE steps > 0) AS a FROM {DAYS} d
            WHERE user_key = %(k)s AND stat_date BETWEEN %(s)s AND %(e)s""",
        {"k": user_key, "s": prev_start, "e": start - timedelta(days=1)},
    )
    as_int = lambda v: int(round(float(v))) if v is not None else None  # noqa: E731
    return {
        "snapshot_date": end,
        "window_start": start,
        "window_end": end,
        "active_days": int(agg["active_days"]),
        "total_steps": int(agg["total_steps"]),
        "avg_steps": as_int(agg["avg_steps"]),
        "weekday_avg": as_int(agg["weekday_avg"]),
        "weekend_avg": as_int(agg["weekend_avg"]),
        "peak_hour": peak["hour"] if peak and peak["s"] else None,
        "peak_day_part": part["day_part"] if part and part["s"] else None,
        "best_date": best["stat_date"] if best else None,
        "best_steps": best["steps"] if best else None,
        "prev_avg_steps": as_int(prev["a"]) if prev else None,
        "peer_eligible": int(agg["active_days"]) >= 7,
        "percentile": None,
        "source": "live",
    }


def _metric(user_key: str) -> dict | None:
    row = _one(
        """SELECT * FROM insight.user_metric WHERE user_key = %(k)s
            ORDER BY snapshot_date DESC LIMIT 1""",
        {"k": user_key},
    )
    if row:
        row["source"] = "batch"
        row["percentile"] = float(row["percentile"]) if row["percentile"] is not None else None
        return row
    last = _one(f"SELECT max(stat_date) AS d FROM {DAYS} d WHERE user_key = %(k)s", {"k": user_key})
    if not last or not last["d"]:
        return None
    return _live_metric(user_key, min(last["d"], kst_today()))


def _peers(snapshot: date | None) -> dict | None:
    if snapshot is None:
        return None
    row = _one(
        """SELECT * FROM insight.peer_distribution WHERE snapshot_date <= %(d)s
            ORDER BY snapshot_date DESC LIMIT 1""",
        {"d": snapshot},
    )
    if not row or row["peers"] < MIN_PEERS:
        return None
    row.pop("computed_at", None)
    row["snapshot_date"] = row["snapshot_date"].isoformat()
    return row


def _daily(user_key: str, end: date) -> list[dict]:
    start = end - timedelta(days=WINDOW_DAYS - 1)
    got = {
        r["stat_date"]: r
        for r in _rows(
            """SELECT stat_date, steps, activity_level, quality_flag FROM insight.step_daily
                WHERE user_key = %(k)s AND stat_date BETWEEN %(s)s AND %(e)s""",
            {"k": user_key, "s": start, "e": end},
        )
    }
    hours: dict[date, list[int]] = {}
    for r in _rows(
        f"""SELECT stat_date, hour, sum(steps) AS s FROM {HOURS} i
            WHERE user_key = %(k)s AND stat_date BETWEEN %(s)s AND %(e)s GROUP BY stat_date, hour""",
        {"k": user_key, "s": start, "e": end},
    ):
        hours.setdefault(r["stat_date"], [0] * 24)[r["hour"]] = int(r["s"] or 0)
    out = []
    for i in range(WINDOW_DAYS):
        d = start + timedelta(days=i)
        r = got.get(d)
        spike = bool(r) and r["quality_flag"] == SPIKE
        out.append({
            "date": d.isoformat(),
            "weekday": WEEKDAY_KO[d.weekday()],
            "steps": r["steps"] if r and not spike else 0,
            "level": "통계에서 뺀 날" if spike else r["activity_level"] if r else "기록 없음",
            "hours": hours.get(d),  # 0~23시 걸음. 시간대 기록이 없는 날은 null
        })
    return out


def _hourly(user_key: str, end: date) -> list[dict]:
    start = end - timedelta(days=WINDOW_DAYS - 1)
    rows = _rows(
        f"""SELECT hour, sum(steps) AS s, count(DISTINCT stat_date) AS days
             FROM {HOURS} i
            WHERE user_key = %(k)s AND stat_date BETWEEN %(s)s AND %(e)s
            GROUP BY hour""",
        {"k": user_key, "s": start, "e": end},
    )
    active = _one(
        f"""SELECT count(*) AS n FROM {DAYS} d
            WHERE user_key = %(k)s AND stat_date BETWEEN %(s)s AND %(e)s AND steps > 0""",
        {"k": user_key, "s": start, "e": end},
    )
    n = max(1, int(active["n"] if active else 0))
    by_hour = {r["hour"]: int(r["s"] or 0) for r in rows}
    return [{"hour": h, "avg_steps": round(by_hour.get(h, 0) / n)} for h in range(24)]


def _weekly(user_key: str) -> list[dict]:
    mine = _rows(
        """SELECT week_start, avg_steps, active_days FROM insight.weekly_trend
            WHERE user_key = %(k)s ORDER BY week_start DESC LIMIT 12""",
        {"k": user_key},
    )
    if not mine:
        return []
    overall = {
        r["week_start"]: r["avg_steps"]
        for r in _rows(
            """SELECT week_start, avg_steps, walkers FROM insight.weekly_overall
                WHERE week_start >= %(s)s AND walkers >= %(m)s""",
            {"s": mine[-1]["week_start"], "m": MIN_PEERS},
        )
    }
    return [
        {
            "week_start": r["week_start"].isoformat(),
            "avg_steps": r["avg_steps"],
            "active_days": r["active_days"],
            "overall_avg": overall.get(r["week_start"]),
        }
        for r in reversed(mine)
    ]


def _reasons(value) -> list[str]:
    """비슷한 이유 최대 3개. Django의 커서는 jsonb를 글자로 돌려주므로 여기서 푼다(풀지 않으면 한 글자씩 쪼개진다)."""
    if isinstance(value, str):
        value = json.loads(value)
    return [str(x)[:40] for x in value][:3] if isinstance(value, list) else []


def _shape(vector_text: str | None) -> dict | None:
    """걷기 패턴 벡터(시간대 24 + 요일 7)를 화면용 비율로. 걸음 수는 벡터에 없어 되살릴 수 없다."""
    vec = json.loads(vector_text) if vector_text else []
    if len(vec) != 31:
        return None
    hours, days = vec[:24], vec[24:]
    hour_sum, day_sum = sum(hours), sum(days)
    if hour_sum <= 0 or day_sum <= 0:
        return None
    parts = dict.fromkeys(DAY_PARTS, 0.0)
    for hour, value in enumerate(hours):
        parts[day_part_of(hour)] += value
    return {
        "hours": hours,
        "days": days,
        # 이름이 붙는 사람의 하루는 한 시간 단위가 아니라 다섯 구간까지만 보인다
        "part_pct": [round(100 * v / hour_sum) for v in parts.values()],
        "day_pct": [round(100 * v / day_sum) for v in days],
    }


def _cosine(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    return dot / math.sqrt(sum(x * x for x in a) * sum(y * y for y in b))


def _match(mine: str | None, theirs: str | None) -> dict | None:
    """왜 뽑혔는지: 시간대·요일이 각각 얼마나 비슷한지와 두 사람의 걸음 비율(%). 비슷한 정도를 만든 값 그대로다."""
    a, b = _shape(mine), _shape(theirs)
    if not a or not b:
        return None
    return {
        "parts": {
            "score": round(_cosine(a["hours"], b["hours"]), 2),
            "labels": DAY_PARTS, "me": a["part_pct"], "mate": b["part_pct"],
        },
        "days": {
            "score": round(_cosine(a["days"], b["days"]), 2),
            "labels": WEEKDAY_KO, "me": a["day_pct"], "mate": b["day_pct"],
        },
    }


def _soulmate(user_key: str) -> dict | None:
    """걸음 소울메이트: 비슷한 산책러 중 닉네임을 보여도 되는 가장 가까운 한 명.

    닉네임은 앱 랭킹에 참여 중인 사람만 있고(insight.walker_name), 서로 차단한 사이는 빠진다.
    이름이 붙는 사람이므로 걸음 수는 내보내지 않는다. 비슷한 정도, 이유, 걸음이 몰리는 구간·요일의 비율만 준다.
    """
    rows = _rows(
        """SELECT s.score, s.reasons, n.nickname, mine.embedding::text AS mine, theirs.embedding::text AS theirs
             FROM insight.similar_walker s
             JOIN insight.walker_name n ON n.user_key = s.similar_key
             LEFT JOIN insight.walk_pattern mine ON mine.user_key = s.user_key
             LEFT JOIN insight.walk_pattern theirs ON theirs.user_key = s.similar_key
            WHERE s.user_key = %(k)s
              AND NOT EXISTS (SELECT 1 FROM insight.walker_name_block b
                               WHERE b.user_key = s.user_key AND b.other_key = s.similar_key)
            ORDER BY s.rank LIMIT 1""",
        {"k": user_key},
    )
    if not rows:
        return None
    r = rows[0]
    return {
        "nickname": r["nickname"],
        "score": round(float(r["score"]), 2),
        # '하루 평균이 비슷해요(±10%)'는 이 사람의 걸음 수를 짐작하게 하므로 이름과 함께 보이지 않는다
        "reasons": [x for x in _reasons(r["reasons"]) if "평균" not in x],
        "match": _match(r["mine"], r["theirs"]),
    }


def _average_likeness(user_key: str) -> float | None:
    """나와 다른 산책러 모두의 비슷한 정도 평균. 10명이 안 되면 보이지 않는다."""
    r = _one(
        """SELECT count(*) AS n, avg(1 - (a.embedding <=> b.embedding)) AS score
             FROM insight.walk_pattern a JOIN insight.walk_pattern b ON b.user_key <> a.user_key
            WHERE a.user_key = %(k)s""",
        {"k": user_key},
    )
    return float(r["score"]) if r and r["n"] >= 10 else None


def nicknames(text: str) -> list[str]:
    """글에 들어 있는 닉네임들(본인 것 포함). AI에 보내기 전에 가려낼 때만 쓴다."""
    rows = _rows("SELECT nickname FROM insight.walker_name WHERE length(nickname) >= 2 AND strpos(lower(%(t)s::text), lower(nickname)) > 0", {"t": text})
    return [r["nickname"] for r in rows]


def compare(user_key: str, names: list[str]) -> dict:
    """닉네임 후보(긴 것부터) 중 볼 수 있는 첫 사람과 비슷한 정도. names가 비면 걸음 소울메이트. mate.reply가 말로 옮긴다.

    볼 수 있는 사람은 소울메이트와 같다(랭킹 참여 중, 서로 차단하지 않음). 걸음 수와 비율은 돌려주지 않는다.
    """
    mine = _one("SELECT embedding::text AS v FROM insight.walk_pattern WHERE user_key = %(k)s", {"k": user_key})
    if not mine:
        return {"state": "few"}
    top = _soulmate(user_key)
    soulmate = {"nickname": top["nickname"], "score": top["score"]} if top else None
    if not names:
        if not top:
            return {"state": "alone"}
        match = top["match"]
        return {"state": "ok", **soulmate, "parts": match and match["parts"]["score"], "days": match and match["days"]["score"],
                "average": _average_likeness(user_key), "soulmate": soulmate}
    rows = _rows(
        """SELECT n.nickname, n.user_key = %(k)s AS me, p.embedding::text AS v
             FROM insight.walker_name n JOIN insight.walk_pattern p ON p.user_key = n.user_key
            WHERE lower(n.nickname) = ANY(%(names)s)
              AND NOT EXISTS (SELECT 1 FROM insight.walker_name_block b
                               WHERE b.user_key = %(k)s AND b.other_key = n.user_key)""",
        {"k": user_key, "names": [n.lower() for n in names]},
    )
    hits = next((h for n in names if (h := [r for r in rows if r["nickname"].lower() == n.lower()])), [])
    if len(hits) == 1 and hits[0]["me"]:
        return {"state": "me"}
    if len(hits) > 1:
        return {"state": "many"}
    match = _match(mine["v"], hits[0]["v"]) if hits else None
    if not match:
        return {"state": "none"}
    return {"state": "ok", "nickname": hits[0]["nickname"],
            "score": round(_cosine(json.loads(mine["v"]), json.loads(hits[0]["v"])), 2),
            "parts": match["parts"]["score"], "days": match["days"]["score"],
            "average": _average_likeness(user_key), "soulmate": soulmate}


def _similar(user_key: str) -> dict | None:
    """가장 비슷한 산책러 다섯의 평균. 한 사람씩은 보이지 않는다.

    묻기에서 닉네임으로 비슷한 정도(%)를 알 수 있어, 한 줄에 %와 걸음 수를 함께 두면 누구의 걸음 수인지 이어진다.
    소울메이트도 넣고 차단도 따지지 않는다. 차단하면 사람이 바뀌는 평균은 앞뒤 차이로 한 사람의 걸음 수가 나온다.
    """
    r = _one(
        """SELECT count(*) AS n, avg(similar_avg_steps) AS steps,
                  mode() WITHIN GROUP (ORDER BY similar_peak_day_part) AS part
             FROM insight.similar_walker
            WHERE user_key = %(k)s AND rank <= 5""",
        {"k": user_key},
    )
    if not r or r["n"] < 3:
        return None
    return {"count": r["n"], "avg_steps": int(round(float(r["steps"]) / 100.0) * 100), "peak_day_part": r["part"]}


def count_streak(walked: set[date], today: date) -> int:
    """오늘(아직 안 걸었으면 어제)부터 거꾸로 이어진 '걸은 날'(1걸음 이상) 수. 어제를 쉬었으면 끊긴다."""
    day = today if today in walked else today - timedelta(days=1)
    n = 0
    while day in walked:
        n += 1
        day -= timedelta(days=1)
    return n


def _streak(user_key: str) -> int:
    # 튀는 날도 걷기는 한 날이라 이어진 것으로 센다
    rows = _rows(
        """SELECT stat_date FROM insight.step_daily WHERE user_key = %(k)s AND steps > 0
            ORDER BY stat_date DESC LIMIT 1000""",
        {"k": user_key},
    )
    return count_streak({r["stat_date"] for r in rows}, kst_today())


def _iso(v):
    return v.isoformat() if isinstance(v, (date, datetime)) else v


def overview(user_key: str) -> dict:
    """홈 화면 한 번에 필요한 값."""
    metric = _metric(user_key)
    if metric is None:
        return {"has_data": False}
    end = metric["window_end"]
    daily = _daily(user_key, end)
    peers = _peers(metric["snapshot_date"]) if metric.get("peer_eligible") else None
    me = {k: _iso(v) for k, v in metric.items() if k not in ("user_key", "computed_at")}
    wk, we = metric.get("weekday_avg"), metric.get("weekend_avg")
    me["weekend_vs_weekday_pct"] = round((we - wk) / wk * 100) if wk and we is not None else None
    prev = metric.get("prev_avg_steps")
    me["change_pct"] = round((metric["avg_steps"] - prev) / prev * 100) if prev and metric.get("avg_steps") else None
    me["streak_days"] = _streak(user_key)
    if peers and metric.get("avg_steps"):
        me["vs_peer_pct"] = round((metric["avg_steps"] - peers["avg_steps"]) / peers["avg_steps"] * 100)
    else:
        me["vs_peer_pct"] = None
        me["percentile"] = None
    return {
        "has_data": True,
        "source": metric["source"],
        "basis_date": _iso(metric["snapshot_date"]),
        # 한동안 걷지 않은 사람은 마지막 기록의 4주를 본다. 화면이 '최근'이라고 하지 않게 알린다.
        "resting": (kst_today() - end).days > RESTING_DAYS,
        "me": me,
        "peers": peers,
        "daily": daily,
        "hourly": _hourly(user_key, end),
        "weekly": _weekly(user_key),
        "soulmate": _soulmate(user_key),
        "similar": _similar(user_key),
    }


def day_rows(user_key: str) -> list[dict]:
    """본인의 모든 날(최근이 앞). 질문의 평균·비교 계산과, 검색 서버가 멈췄을 때의 날짜 고르기에 쓴다."""
    rows = _rows(
        f"""SELECT d.stat_date, d.steps, d.weekday, d.is_weekend, d.activity_level, p.hour
             FROM {DAYS} d
             LEFT JOIN LATERAL (
                   SELECT i.hour FROM insight.step_interval i
                    WHERE i.user_key = d.user_key AND i.stat_date = d.stat_date
                    GROUP BY i.hour HAVING sum(i.steps) > 0
                    ORDER BY sum(i.steps) DESC, i.hour LIMIT 1) p ON TRUE
            WHERE d.user_key = %(k)s ORDER BY d.stat_date DESC LIMIT 1000""",
        {"k": user_key},
    )
    return [
        {
            "date": r["stat_date"].isoformat(),
            "weekday": WEEKDAY_KO[r["stat_date"].weekday()],
            "weekday_no": r["weekday"],
            "steps": r["steps"],
            "level": r["activity_level"],
            "weekend": r["is_weekend"],
            "peak_hour": r["hour"],
            "peak_day_part": day_part_of(r["hour"]) if r["hour"] is not None else None,
        }
        for r in rows
    ]
