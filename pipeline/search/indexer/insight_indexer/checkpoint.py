"""색인 체크포인트 계산(표준 라이브러리만, 맥에서 단위 시험)."""

from __future__ import annotations

from datetime import datetime, timedelta


def since_for(last_checkpoint: datetime | None, overlap: timedelta,
              last_read_start: datetime | None = None) -> datetime | None:
    """다음에 읽을 updated_at 하한.

    insight 표의 updated_at 은 트리거가 넣는 now()(트랜잭션 시작 시각)라, 앞 주기에 아직 커밋되지 않았던 행은
    (앞 주기 읽기 시작 시각 - 겹침) 이후 값을 갖는다. 그래서 앞 주기 읽기 시작 시각(insight-db 시계)을 알면 그 기준으로,
    모르면(재시작 직후) 체크포인트 - 겹침으로 읽는다. 체크포인트가 없으면 None(전체).
    체크포인트가 오래돼도 같은 날들을 매 주기 다시 넣지 않게 하려는 것이다.
    """
    if last_checkpoint is None:
        return None
    since = last_checkpoint - overlap
    if last_read_start is not None:
        since = max(since, last_read_start - overlap)
    return since
