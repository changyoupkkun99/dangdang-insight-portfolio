# 댕댕 인사이트 웹: Vue 빌드 결과를 Django(WhiteNoise)가 함께 서빙한다.
# 1단계: 프런트 빌드
FROM node:22-alpine AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json* ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# 2단계: Django + gunicorn
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 \
    FRONTEND_DIST=/app/frontend/dist DEBUG=0
WORKDIR /app/backend
COPY backend/requirements.txt ./
RUN pip install -r requirements.txt
COPY backend/ ./
COPY --from=frontend /app/frontend/dist /app/frontend/dist
RUN SECRET_KEY=build-only python manage.py collectstatic --noinput >/dev/null \
    && useradd --system --uid 10001 --no-create-home web && chown -R web /app/backend/staticfiles
USER web
EXPOSE 8000
# 시작할 때 웹 자기 표(AI 요약 보관·사용량)만 마이그레이션하고 gunicorn을 띄운다.
CMD ["sh", "-c", "python manage.py migrate --noinput && exec gunicorn config.wsgi:application --bind 0.0.0.0:8000 --workers 2 --threads 12 --timeout 60 --access-logfile - --forwarded-allow-ips='*'"]
