# 댕댕 인사이트 색인기: insight.step_daily(+ step_interval 최다 시간대) → Elasticsearch insight-step-daily
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    TZ=UTC

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY insight_indexer ./insight_indexer

RUN useradd --system --uid 10001 --no-create-home insight
USER insight

CMD ["python", "-m", "insight_indexer.main"]
