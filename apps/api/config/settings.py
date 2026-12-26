import os
from pathlib import Path

import dj_database_url

BASE_DIR = Path(__file__).resolve().parent.parent
DEVELOPMENT = os.getenv("DJANGO_ENV") == "development"
MANAGEMENT_ONLY = DEVELOPMENT and os.getenv("UFALME_MANAGEMENT_ONLY") == "1"
DEBUG = os.getenv("DJANGO_DEBUG", "false").lower() == "true"
SECRET_KEY = os.getenv("DJANGO_SECRET_KEY", "")
if DEBUG and not DEVELOPMENT:
    raise RuntimeError("DJANGO_DEBUG must be false outside development")
if not SECRET_KEY:
    if not DEVELOPMENT:
        raise RuntimeError("DJANGO_SECRET_KEY is required outside development")
    SECRET_KEY = "development-only-not-for-deployment-eden-nexus-local-key"
if not DEVELOPMENT and (len(SECRET_KEY) < 50 or SECRET_KEY.startswith("development-only")):
    raise RuntimeError("Production requires a unique DJANGO_SECRET_KEY of at least 50 characters")
ALLOWED_HOSTS = os.getenv("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1,testserver").split(",")
INSTALLED_APPS = [
    "django.contrib.admin", "django.contrib.auth", "django.contrib.contenttypes",
    "django.contrib.sessions", "django.contrib.messages", "django.contrib.staticfiles",
    "rest_framework", "drf_spectacular", "channels", "accounts", "institutions",
    "academy", "library", "heritage", "discipleship", "core", "teachers", "studio", "billing", "campus", "assistants",
    "participation", "bookshop", "editorial",
]
MIDDLEWARE = [
    "core.middleware.SecurityHeadersMiddleware",
    "django.middleware.security.SecurityMiddleware", "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware", "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "accounts.middleware.AccountSecurityMiddleware",
    "institutions.scope.TenantScopeMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]
ROOT_URLCONF = "config.urls"
TEMPLATES = [{"BACKEND": "django.template.backends.django.DjangoTemplates", "DIRS": [BASE_DIR / "templates"], "APP_DIRS": True,
              "OPTIONS": {"context_processors": ["django.template.context_processors.request", "django.contrib.auth.context_processors.auth", "django.contrib.messages.context_processors.messages"]}}]
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"
if not os.getenv("DATABASE_URL") and not DEVELOPMENT:
    raise RuntimeError("DATABASE_URL is required outside development")
DATABASES = {"default": dj_database_url.config(default=f"sqlite:///{BASE_DIR / 'db.sqlite3'}", conn_max_age=60, conn_health_checks=True)}
AUTH_USER_MODEL = "accounts.User"
PASSWORD_HASHERS = ["django.contrib.auth.hashers.Argon2PasswordHasher", "django.contrib.auth.hashers.PBKDF2PasswordHasher"]
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 12}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]
LANGUAGE_CODE = "en"
LANGUAGES = [("en", "English"), ("fr", "Français")]
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True
STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
SESSION_COOKIE_SECURE = not DEVELOPMENT
SESSION_COOKIE_AGE = 60 * 60 * 8
SESSION_EXPIRE_AT_BROWSER_CLOSE = True
CSRF_COOKIE_SECURE = not DEVELOPMENT
CSRF_COOKIE_SAMESITE = "Lax"
CSRF_TRUSTED_ORIGINS = [v for v in os.getenv("CSRF_TRUSTED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",") if v]
SECURE_SSL_REDIRECT = not DEVELOPMENT
SECURE_HSTS_SECONDS = 31536000 if not DEVELOPMENT else 0
SECURE_HSTS_INCLUDE_SUBDOMAINS = not DEVELOPMENT
SECURE_HSTS_PRELOAD = not DEVELOPMENT and os.getenv("DJANGO_HSTS_PRELOAD", "false").lower() == "true"
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = "DENY"
SECURE_REFERRER_POLICY = "same-origin"
DATA_UPLOAD_MAX_MEMORY_SIZE = 1024 * 1024
FILE_UPLOAD_MAX_MEMORY_SIZE = 1024 * 1024
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["rest_framework.authentication.SessionAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DEFAULT_PAGINATION_CLASS": "rest_framework.pagination.PageNumberPagination", "PAGE_SIZE": 24,
    "DEFAULT_THROTTLE_CLASSES": ["rest_framework.throttling.AnonRateThrottle", "rest_framework.throttling.UserRateThrottle"],
    "DEFAULT_THROTTLE_RATES": {"anon": "120/hour", "user": "1200/hour", "auth": "10/minute"},
    "NUM_PROXIES": 0,
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
}
SPECTACULAR_SETTINGS = {"TITLE": "UFALME Group API", "DESCRIPTION": "Versioned learning and resource API. Development vertical slice.", "VERSION": "0.1.0", "SERVE_INCLUDE_SCHEMA": False, "ENUM_NAME_OVERRIDES": {"AnswerChoice": [("A", "A"), ("B", "B")]}}
REDIS_URL = os.getenv("REDIS_URL")
if REDIS_URL:
    CACHES = {"default": {"BACKEND": "django.core.cache.backends.redis.RedisCache", "LOCATION": REDIS_URL}}
    CHANNEL_LAYERS = {"default": {"BACKEND": "channels.layers.InMemoryChannelLayer"}}
else:
    CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
    CHANNEL_LAYERS = {"default": {"BACKEND": "channels.layers.InMemoryChannelLayer"}}
CELERY_BROKER_URL = REDIS_URL or "memory://"
SPECTACULAR_SETTINGS["ENUM_NAME_OVERRIDES"]["ForumCategory"] = "participation.models.Post.Category"
SPECTACULAR_SETTINGS["ENUM_NAME_OVERRIDES"]["CourseCategory"] = [
    ("academy", "Academy"), ("discipleship", "Discipleship"), ("heritage", "African heritage"),
]
CELERY_RESULT_BACKEND = REDIS_URL or "cache+memory://"
CELERY_TASK_ALWAYS_EAGER = DEVELOPMENT and not REDIS_URL
CELERY_ACCEPT_CONTENT = ["json"]
CELERY_TASK_SERIALIZER = "json"
CELERY_RESULT_SERIALIZER = "json"
CELERY_WORKER_HIJACK_ROOT_LOGGER = False
UFALME_PARTICIPATION_MAIL = os.getenv("UFALME_PARTICIPATION_MAIL", "false").lower() == "true"
CELERY_BEAT_SCHEDULE = {
    "participation-reminders": {"task": "participation.tasks.send_reminders", "schedule": 3600.0},
    "participation-newsletter": {"task": "participation.tasks.send_newsletters", "schedule": 300.0},
}
EDEN_VERIFY_REGISTRATION_EMAIL = not DEVELOPMENT or os.getenv(
    "EDEN_VERIFY_REGISTRATION_EMAIL", "false"
).lower() == "true"
LOGGING = {
    "version": 1, "disable_existing_loggers": False,
    "formatters": {"json": {"()": "core.logging.JSONFormatter"}},
    "handlers": {"console": {"class": "logging.StreamHandler", "formatter": "json"}},
    "root": {"handlers": ["console"], "level": "INFO"},
}

JOURNAL_ENCRYPTION_KEY = os.getenv("JOURNAL_ENCRYPTION_KEY", "")
if not JOURNAL_ENCRYPTION_KEY and not DEVELOPMENT:
    raise RuntimeError("JOURNAL_ENCRYPTION_KEY is required outside development")

if JOURNAL_ENCRYPTION_KEY:
    from cryptography.fernet import Fernet
    try:
        Fernet(JOURNAL_ENCRYPTION_KEY.encode())
    except (ValueError, TypeError) as exc:
        raise RuntimeError("JOURNAL_ENCRYPTION_KEY must be a valid Fernet key") from exc

if not DEVELOPMENT:
    if not os.getenv("DJANGO_ALLOWED_HOSTS") or "*" in ALLOWED_HOSTS:
        raise RuntimeError("Production requires explicit DJANGO_ALLOWED_HOSTS without a wildcard")
    if not os.getenv("CSRF_TRUSTED_ORIGINS") or any(not origin.startswith("https://") for origin in CSRF_TRUSTED_ORIGINS):
        raise RuntimeError("Production requires explicit HTTPS CSRF_TRUSTED_ORIGINS")
    if DATABASES["default"]["ENGINE"] != "django.db.backends.postgresql":
        raise RuntimeError("Production requires PostgreSQL")

from .runtime import runtime_settings

globals().update(runtime_settings(DEVELOPMENT, SECRET_KEY, JOURNAL_ENCRYPTION_KEY,
                                  ALLOWED_HOSTS, CSRF_TRUSTED_ORIGINS, REDIS_URL))
LOGGING["loggers"] = {
    name: {"handlers": ["console"], "level": "INFO", "propagate": False}
    for name in ("django", "django.server", "celery")
}
