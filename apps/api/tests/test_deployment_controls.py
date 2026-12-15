from io import StringIO
import json
import logging

from cryptography.fernet import Fernet, InvalidToken
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError
from django.http import HttpResponse
from django.test import RequestFactory
import pytest

from config.runtime import runtime_settings
from core.logging import JSONFormatter
from core.middleware import SecurityHeadersMiddleware
from core.models import AuditEvent
from discipleship.models import PrivateJournal


def configure(monkeypatch):
    monkeypatch.setenv("EDEN_WEB_ORIGIN", "https://learn.example.org")
    monkeypatch.setenv("EDEN_MFA_KEY", Fernet.generate_key().decode())
    monkeypatch.setenv("EMAIL_HOST", "smtp.example.org")
    monkeypatch.setenv("DEFAULT_FROM_EMAIL", "noreply@example.org")
    monkeypatch.setenv("JOURNAL_PREVIOUS_KEYS", "")
    monkeypatch.setenv("EDEN_TRUSTED_PROXIES", "10.90.0.5/32")
    return dict(dev=False, secret="signing", journal=Fernet.generate_key().decode(),
                hosts=["learn.example.org"], origins=["https://learn.example.org"], redis="rediss://cache:6379")


@pytest.mark.parametrize("key,value", [
    ("EDEN_MFA_KEY", ""), ("EMAIL_HOST", ""), ("DEFAULT_FROM_EMAIL", "bad"),
    ("EDEN_WEB_ORIGIN", "http://learn.example.org"), ("EDEN_TRUSTED_PROXIES", "0.0.0.0/0"),
    ("EDEN_WEB_ORIGIN", "https://elsewhere.example.org"),
])
def test_reject_unsafe_production_settings(monkeypatch, key, value):
    values = configure(monkeypatch)
    monkeypatch.setenv(key, value)
    with pytest.raises(RuntimeError):
        runtime_settings(**values)


def test_shared_throttling_distinct_keys_and_cookie_policy(monkeypatch):
    values = configure(monkeypatch)
    options = runtime_settings(**values)
    assert options["SESSION_COOKIE_NAME"].startswith("__Host-")
    assert options["CSRF_COOKIE_HTTPONLY"]
    with pytest.raises(RuntimeError):
        runtime_settings(**{**values, "redis": None})
    monkeypatch.setenv("EDEN_MFA_KEY", values["journal"])
    with pytest.raises(RuntimeError):
        runtime_settings(**values)


def test_proxy_identity_and_no_store_headers(monkeypatch, settings):
    config = runtime_settings(**configure(monkeypatch))
    settings.TRUSTED_PROXY_NETWORKS = config["TRUSTED_PROXY_NETWORKS"]
    settings.SECURE_PROXY_SSL_HEADER = config["SECURE_PROXY_SSL_HEADER"]
    for peer, forwarded, expected, secure in (
        ("192.0.2.3", "192.0.2.7", "192.0.2.3", False),
        ("10.90.0.5", "192.0.2.7", "192.0.2.7", True),
        ("10.90.0.5", "192.0.2.7, 192.0.2.8", "10.90.0.5", True),
    ):
        request = RequestFactory().get("/api/v1/auth/me/", REMOTE_ADDR=peer,
                                       HTTP_X_FORWARDED_PROTO="https", HTTP_X_FORWARDED_FOR=forwarded)
        response = SecurityHeadersMiddleware(lambda _: HttpResponse(status=403))(request)
        assert request.META["REMOTE_ADDR"] == expected
        assert request.is_secure() == secure
        assert "HTTP_X_FORWARDED_FOR" not in request.META
        assert response["Cache-Control"] == "no-store, private"
        assert response["Referrer-Policy"] == "no-referrer"


def test_production_logging_does_not_expand_private_values(settings):
    settings.DEVELOPMENT = False
    marker = "private-test-marker"
    try:
        raise ValueError(marker)
    except ValueError as exc:
        record = logging.LogRecord("django.request", logging.ERROR, __file__, 10,
                                   "Failed for %s", (marker,), (type(exc), exc, exc.__traceback__))
    record.status_code = 503
    result = JSONFormatter().format(record)
    assert marker not in result
    assert json.loads(result)["exception"] == "ValueError"
    assert json.loads(result)["status"] == 503


@pytest.mark.django_db
def test_rotation_checks_and_rewraps_journals_without_plaintext(settings):
    old = Fernet.generate_key().decode()
    settings.JOURNAL_ENCRYPTION_KEY = old
    user = get_user_model().objects.create_user(username="reader", email="reader@example.test")
    entry = PrivateJournal.objects.create(owner=user, title="Private title", body="Private reflection")
    settings.JOURNAL_ENCRYPTION_KEY = Fernet.generate_key().decode()
    settings.JOURNAL_PREVIOUS_KEYS = [old]
    out = StringIO()
    with pytest.raises(CommandError):
        call_command("rotate_journal_keys", require_current=True, stdout=out)
    settings.JOURNAL_PREVIOUS_KEYS = []
    with pytest.raises(InvalidToken):
        entry.refresh_from_db()
    settings.JOURNAL_PREVIOUS_KEYS = [old]
    call_command("rotate_journal_keys", apply=True, batch_size=1, stdout=out)
    settings.JOURNAL_PREVIOUS_KEYS = []
    call_command("rotate_journal_keys", require_current=True, stdout=out)
    entry.refresh_from_db()
    assert (entry.title, entry.body) == ("Private title", "Private reflection")
    assert AuditEvent.objects.filter(action="journal.rotate").count() == 1
    assert "Private" not in out.getvalue()
