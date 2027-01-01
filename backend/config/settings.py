"""댕댕 인사이트 백엔드 설정.

비밀값과 환경별 값은 환경변수(또는 backend/.env)에서 읽는다. 저장소에는 비밀값을 넣지 않는다.
"""
import os
import sys
import warnings
from pathlib import Path

import dj_database_url
from django.core.exceptions import ImproperlyConfigured

BASE_DIR = Path(__file__).resolve().parent.parent  # backend/
REPO_DIR = BASE_DIR.parent


def _load_dotenv(path: Path) -> None:
    """backend/.env 가 있으면 읽는다(이미 있는 환경변수는 덮어쓰지 않는다)."""
    if not path.is_file():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        os.environ.setdefault(key, value)


_RUNNING_TESTS = len(sys.argv) > 1 and sys.argv[1] == "test"
if not _RUNNING_TESTS:
    _load_dotenv(BASE_DIR / ".env")


def env_bool(name: str, default: bool = False) -> bool:
    value = os.environ.get(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def env_list(name: str, default: str = "") -> list[str]:
    value = os.environ.get(name, default)
    return [item.strip() for item in value.split(",") if item.strip()]


DEBUG = env_bool("DEBUG", False)

SECRET_KEY = os.environ.get("SECRET_KEY", "")
if not SECRET_KEY:
    if DEBUG or _RUNNING_TESTS:
        SECRET_KEY = "dev-only-insecure-key-do-not-use-in-production"
    else:
        raise ImproperlyConfigured("SECRET_KEY 환경변수가 필요합니다(DEBUG=False).")

ALLOWED_HOSTS = env_list("ALLOWED_HOSTS", "localhost,127.0.0.1")

# 관리자 화면(/admin/)은 개발 때만 연다. 공개 배포에서는 ENABLE_ADMIN 을 주지 않는다.
ENABLE_ADMIN = env_bool("ENABLE_ADMIN", DEBUG)

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "corsheaders",
    "rest_framework",
    "insight",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"

# DATABASE_URL(postgresql://…). 파이프라인 표(insight 스키마)가 PostgreSQL 이라 SQLite 로는 돌지 않는다.
DATABASES = {
    "default": dj_database_url.config(
        default="postgresql://insight_web:insight_web@127.0.0.1:56432/insight",
        conn_max_age=600,
    )
}

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "ko-kr"
TIME_ZONE = "Asia/Seoul"
USE_I18N = True
USE_TZ = True

STATIC_URL = "/static/"
# collectstatic 전에는 STATIC_ROOT 가 없어 WhiteNoise 가 경고를 낸다(동작에는 영향 없음).
warnings.filterwarnings("ignore", message=r"No directory at: .*staticfiles")
STATIC_ROOT = BASE_DIR / "staticfiles"

# 프런트 빌드 결과(SPA). 있으면 / 에서 서빙한다.
FRONTEND_DIST = Path(os.environ.get("FRONTEND_DIST", str(REPO_DIR / "frontend" / "dist")))
if FRONTEND_DIST.is_dir():
    WHITENOISE_ROOT = str(FRONTEND_DIST)

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# CORS: /api/ 만, 허용 출처는 환경변수
CORS_ALLOWED_ORIGINS = env_list(
    "CORS_ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
)
CORS_URLS_REGEX = r"^/api/.*$"

REST_FRAMEWORK = {
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PARSER_CLASSES": ["rest_framework.parsers.JSONParser"],
    # 앱과 같은 Firebase 계정(Google·Apple)의 ID 토큰을 Authorization: Bearer 로 받는다.
    "DEFAULT_AUTHENTICATION_CLASSES": ["insight.auth.FirebaseAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.AllowAny"],
    "UNAUTHENTICATED_USER": None,
    "EXCEPTION_HANDLER": "insight.errors.api_exception_handler",
    "NUM_PROXIES": int(os.environ.get("NUM_PROXIES", "0") or 0),
}

# 요청 수 제한(IP당). 비워 두면 끈다. 예: API_THROTTLE=240/min
API_THROTTLE = os.environ.get("API_THROTTLE", "240/min").strip()
if API_THROTTLE and not _RUNNING_TESTS:
    REST_FRAMEWORK["DEFAULT_THROTTLE_CLASSES"] = ["rest_framework.throttling.AnonRateThrottle"]
    REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"] = {"anon": API_THROTTLE}

CSRF_TRUSTED_ORIGINS = env_list("CSRF_TRUSTED_ORIGINS", "")
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
        "LOCATION": "insight",
        "TIMEOUT": 600,
    }
}

# ── 로그인 (Firebase) ─────────────────────────────────────────────
FIREBASE_PROJECT_ID = os.environ.get("FIREBASE_PROJECT_ID", "runnerapp2-40e07")
FIREBASE_WEB_CONFIG = {
    "apiKey": os.environ.get("FIREBASE_WEB_API_KEY", ""),
    "authDomain": os.environ.get("FIREBASE_AUTH_DOMAIN", f"{FIREBASE_PROJECT_ID}.firebaseapp.com"),
    "projectId": FIREBASE_PROJECT_ID,
    "appId": os.environ.get("FIREBASE_WEB_APP_ID", ""),
}
# 계정 가명화 비밀값. 수집기와 같은 값이어야 같은 user_key 가 나온다.
INSIGHT_UID_PEPPER = os.environ.get("INSIGHT_UID_PEPPER", "")
if not INSIGHT_UID_PEPPER and (DEBUG or _RUNNING_TESTS):
    INSIGHT_UID_PEPPER = "test-pepper-not-for-production"

# ── 파이프라인 연결 ────────────────────────────────────────────────
ES_URL = os.environ.get("ES_URL", "http://insight-es:9200").rstrip("/")
ES_INDEX = os.environ.get("ES_INDEX", "insight-step-daily")
FLINK_URL = os.environ.get("FLINK_URL", "http://insight-flink-jm:8081").rstrip("/")
HDFS_WEB_URL = os.environ.get("HDFS_WEB_URL", "http://insight-namenode:9870").rstrip("/")
KAFKA_BOOTSTRAP = os.environ.get("KAFKA_BOOTSTRAP", "kafka:9092")
KAFKA_TOPICS = ["insight.walker", "insight.step.daily", "insight.step.interval"]
# 마지막 계정 대조가 이보다 오래되면 개인 화면 제공을 멈춘다(삭제된 계정의 사본이 남아 있을 수 있어서).
SYNC_STALE_HOURS = float(os.environ.get("SYNC_STALE_HOURS", "6"))

# ── AI 요약 (Claude API) ──────────────────────────────────────────
ANTHROPIC_API_KEY = os.environ.get("ANTHROPIC_API_KEY", "").strip()
AI_MODEL = os.environ.get("AI_MODEL", "claude-sonnet-5-5")
# 월 예산(달러). Sonnet 5.5 가격(입력 $2 / 출력 $10, 100만 토큰당)으로 계산해 넘으면 규칙 요약으로 대신한다.
AI_MONTHLY_BUDGET_USD = float(os.environ.get("AI_MONTHLY_BUDGET_USD", "5"))
AI_PRICE_INPUT_PER_MTOK = float(os.environ.get("AI_PRICE_INPUT_PER_MTOK", "2"))
AI_PRICE_OUTPUT_PER_MTOK = float(os.environ.get("AI_PRICE_OUTPUT_PER_MTOK", "10"))
AI_USER_DAILY_LIMIT = int(os.environ.get("AI_USER_DAILY_LIMIT", "5"))
AI_CHAT_USER_DAILY_LIMIT = int(os.environ.get("AI_CHAT_USER_DAILY_LIMIT", "100"))  # AI 채팅의 질문 수. 넘으면 기록으로 계산한 답만 준다
AI_CHAT_MODEL = os.environ.get("AI_CHAT_MODEL", "claude-sonnet-5-6")  # 요약(AI_MODEL)과 따로 고른다. 값은 5.5와 같다
AI_CHAT_EFFORT = os.environ.get("AI_CHAT_EFFORT", "medium")  # high와 답은 비슷하고 두 배 빠르다(12/23 시험: 4.7초 · 10.2초)
AI_CHAT_SECONDS = float(os.environ.get("AI_CHAT_SECONDS", "45"))  # 질문 하나에 쓰는 시간(도구를 부르는 것까지). gunicorn의 60초보다 짧게
AI_DAILY_CALL_LIMIT = int(os.environ.get("AI_DAILY_CALL_LIMIT", "2000"))
AI_TIMEOUT_SECONDS = float(os.environ.get("AI_TIMEOUT_SECONDS", "40"))
AI_SUMMARY_KEEP_DAYS = 30

# ── 산책 일기 AI 도우미 (SSAFY GMS → 위 Claude API → 규칙) ───────────────
# GMS가 안 되면 ANTHROPIC_API_KEY·AI_MODEL로 부른다. 어느 키를 쓰든 위 예산·한도와 따로 센다.
# GMS 키는 x-api-key 머리글로만 보낸다(GMS 안내 방식).
# 키가 있어도 이 스위치를 켜야 부른다. 일기를 열면 글을 저절로 받아 오므로, 개인정보처리방침에 적힌 범위를 넓힌 뒤에 켠다.
DIARY_AI_ENABLED = os.environ.get("DIARY_AI_ENABLED", "0").strip() == "1"
GMS_API_KEY = os.environ.get("GMS_API_KEY", "").strip()
GMS_BASE_URL = os.environ.get("GMS_BASE_URL", "https://gms.ssafy.io/gmsapi/api.anthropic.com").strip()
DIARY_AI_MODEL = os.environ.get("DIARY_AI_MODEL", "claude-sonnet-5-5")
DIARY_AI_MONTHLY_BUDGET_USD = float(os.environ.get("DIARY_AI_MONTHLY_BUDGET_USD", "5"))
DIARY_AI_DAILY_CALL_LIMIT = int(os.environ.get("DIARY_AI_DAILY_CALL_LIMIT", "500"))  # 서버 전체 하루
DIARY_AI_USER_DAILY_LIMIT = int(os.environ.get("DIARY_AI_USER_DAILY_LIMIT", "1000"))  # 계정마다 하루(무한 반복을 막는 용도)
DIARY_AI_GMS_TIMEOUT_SECONDS = float(os.environ.get("DIARY_AI_GMS_TIMEOUT_SECONDS", "8"))
DIARY_AI_TIMEOUT_SECONDS = float(os.environ.get("DIARY_AI_TIMEOUT_SECONDS", "15"))  # GMS와 Claude API를 합쳐서
# 일기 글(write)은 화면 뒤에서 받으므로 더 기다린다
DIARY_AI_WRITE_GMS_TIMEOUT_SECONDS = float(os.environ.get("DIARY_AI_WRITE_GMS_TIMEOUT_SECONDS", "20"))
DIARY_AI_WRITE_TIMEOUT_SECONDS = float(os.environ.get("DIARY_AI_WRITE_TIMEOUT_SECONDS", "40"))

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "loggers": {
        "insight": {"handlers": ["console"], "level": "INFO"},
    },
}

# Firebase 로그인 팝업(signInWithPopup)이 창을 주고받을 수 있게 COOP를 완화한다(기본 same-origin은 팝업을 끊는다).
SECURE_CROSS_ORIGIN_OPENER_POLICY = "same-origin-allow-popups"
SECURE_REFERRER_POLICY = "strict-origin-when-cross-origin"

if not DEBUG:
    SECURE_CONTENT_TYPE_NOSNIFF = True
    X_FRAME_OPTIONS = "DENY"

TEST_RUNNER = "insight.tests.runner.InsightTestRunner"
