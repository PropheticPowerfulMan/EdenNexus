"""Exercise strict production startup with ephemeral inputs, without contacting services."""
import os
from pathlib import Path
import secrets
import subprocess
import sys

from cryptography.fernet import Fernet

api = Path(__file__).resolve().parents[1] / "apps" / "api"
environment = {
    **os.environ,
    "DJANGO_ENV": "production", "DJANGO_DEBUG": "false",
    "DJANGO_SECRET_KEY": secrets.token_urlsafe(64),
    "JOURNAL_ENCRYPTION_KEY": Fernet.generate_key().decode(),
    "JOURNAL_PREVIOUS_KEYS": "",
    "EDEN_MFA_KEY": Fernet.generate_key().decode(),
    "DJANGO_ALLOWED_HOSTS": "learn.example.org",
    "CSRF_TRUSTED_ORIGINS": "https://learn.example.org",
    "EDEN_WEB_ORIGIN": "https://learn.example.org",
    "EDEN_TRUSTED_PROXIES": "192.0.2.2/32",
    "REDIS_URL": "rediss://cache.invalid:6379/0",
    "EMAIL_HOST": "mail.invalid",
    "EMAIL_HOST_USER": "", "EMAIL_HOST_PASSWORD": "",
    "DEFAULT_FROM_EMAIL": "noreply@example.org",
    "DATABASE_URL": "postgresql://app@db.invalid/eden",
    "DJANGO_HSTS_PRELOAD": "true",
}
subprocess.run([sys.executable, "manage.py", "check", "--deploy", "--fail-level", "WARNING"],
               cwd=api, env=environment, check=True)
