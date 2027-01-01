# 댕댕 인사이트 수집기: 운영 앱 DB(읽기 전용) → Kafka insight.* 토픽
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    TZ=UTC

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY insight_collector ./insight_collector

RUN useradd --system --uid 10001 --no-create-home insight
USER insight

CMD ["python", "-m", "insight_collector.main"]
