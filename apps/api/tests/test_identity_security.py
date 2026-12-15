"""Authenticated security flows, including CSRF, expiry and replay."""
import base64
import secrets
import time
from unittest.mock import patch

import pytest
from django.core import mail
from django.contrib.sessions.models import Session
from django.core.cache import cache
from django.test import override_settings
from rest_framework.test import APIClient

from accounts import factors
from accounts.models import AccountSession, User
from accounts.tasks import account_stamp, deliver_reset
from core.models import AuditEvent


pytestmark = pytest.mark.django_db
BASE = "/api/v1/auth/"


@pytest.fixture(autouse=True)
def isolate_limits(settings):
    cache.clear()
    settings.EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
    settings.EDEN_WEB_ORIGIN = "https://learn.example.test"
    yield
    cache.clear()


def post(client, path, **payload):
    token = client.get(BASE + "csrf/").data["csrfToken"]
    return client.post(BASE + path + "/", payload, format="json", HTTP_X_CSRFTOKEN=token)


def browser():
    return APIClient(enforce_csrf_checks=True)


@pytest.fixture
def account():
    client = browser()
    credentials = {"email": "learner@example.test", "password": secrets.token_urlsafe(32)}
    response = post(client, "register", **credentials, display_name="Learner", locale="fr")
    assert response.status_code == 201 and response.data["mfa_enabled"] is False
    return client, User.objects.get(email=credentials["email"]), credentials


def start(client, credentials):
    response = post(client, "mfa/setup", password=credentials["password"])
    assert response.status_code == 200 and response["Cache-Control"] == "no-store, private"
    assert response.data["otpauth_uri"].startswith("otpauth://totp/")
    return response.data["secret"]


def enable(client, credentials):
    secret = start(client, credentials)
    code = factors.totp(base64.b32decode(secret), int(time.time()) // 30)
    enabled = post(client, "mfa/confirm", code=code)
    assert enabled.status_code == 200 and enabled["Cache-Control"] == "no-store, private"
    return secret, code, enabled.data["recovery_codes"]


def test_factor_enrollment_rotates_sessions_and_requires_second_step(account):
    client, user, credentials = account
    other = browser()
    assert post(other, "login", **credentials).status_code == 200
    old_key = client.session.session_key
    secret, used, codes = enable(client, credentials)
    user.refresh_from_db()
    assert user.mfa_enabled and secret not in user.mfa_secret
    assert len(set(codes)) == len(user.mfa_recovery_hashes) == 8
    assert all(value not in str(user.mfa_recovery_hashes) for value in codes)
    assert not Session.objects.filter(pk=old_key).exists()
    assert client.session.session_key != old_key
    assert other.get(BASE + "me/").status_code == 403
    profile = client.get(BASE + "me/")
    assert profile.data["mfa_enabled"] is True
    assert secret not in str(profile.data) and codes[0] not in str(profile.data)
    challenged = post(other, "login", **credentials)
    assert challenged.status_code == 400 and challenged.data["mfa_required"]
    assert other.get(BASE + "me/").status_code == 403
    assert post(other, "login", **credentials, code=used).status_code == 400
    assert post(other, "login", **credentials, code=codes[0]).status_code == 200
    assert post(browser(), "login", **credentials, code=codes[0]).status_code == 400
    assert post(other, "mfa/disable", password=credentials["password"], code=codes[1]).status_code == 204
    assert client.get(BASE + "me/").status_code == 403
    assert other.get(BASE + "me/").data["mfa_enabled"] is False
    assert AuditEvent.objects.filter(action="account.mfa_disabled").exists()


def test_pending_secret_bound_to_session_and_expires(account):
    client, user, credentials = account
    other = browser()
    assert post(other, "login", **credentials).status_code == 200
    assert post(client, "mfa/setup", password=secrets.token_urlsafe(16)).status_code == 400
    secret = start(client, credentials)
    code = factors.totp(base64.b32decode(secret), int(time.time()) // 30)
    assert post(other, "mfa/confirm", code=code).status_code == 400
    expired = factors.cipher().encrypt_at_time(
        user.pk.bytes + base64.b32decode(secret), int(time.time()) - 720
    )
    session = client.session
    session[factors.PENDING] = expired.decode("ascii")
    session.save()
    assert post(client, "mfa/confirm", code=code).status_code == 400
    user.refresh_from_db()
    assert not user.mfa_enabled


def test_csrf_and_untracked_sessions(account):
    client, user, credentials = account
    for path in ("mfa/setup", "mfa/confirm", "mfa/disable", "password/reset", "password/confirm"):
        assert client.post(BASE + path + "/", credentials, format="json").status_code == 403
    AccountSession.objects.filter(user=user).delete()
    assert client.get(BASE + "me/").status_code == 403


def test_reset_single_use_and_mfa_survives(account):
    client, user, credentials = account
    _, _, codes = enable(client, credentials)
    anonymous = browser()
    unknown = post(anonymous, "password/reset", email="absent@example.test")
    assert unknown.status_code == 202 and not mail.outbox
    response = post(anonymous, "password/reset", email=user.email)
    assert response.status_code == 202 and response.content == unknown.content
    assert len(mail.outbox) == 1 and mail.outbox[0].to == [user.email]
    body = mail.outbox[0].body
    assert "https://learn.example.test/#reset=" in body
    uid, token = body.split("#reset=")[1].splitlines()[0].split(".", 1)
    assert uid == str(user.pk)
    new = secrets.token_urlsafe(24)
    assert post(anonymous, "password/confirm", uid=uid, token=token, password="123").status_code == 400
    change = {"uid": uid, "token": token, "password": new}
    with override_settings(PASSWORD_RESET_TIMEOUT=-1):
        assert post(anonymous, "password/confirm", **change).status_code == 400
    assert post(anonymous, "password/confirm", **change).status_code == 204
    assert post(anonymous, "password/confirm", **change).status_code == 400
    assert client.get(BASE + "me/").status_code == 403
    assert post(anonymous, "login", **credentials).status_code == 400
    assert post(anonymous, "login", email=user.email, password=new).data["mfa_required"]
    assert post(anonymous, "login", email=user.email, password=new, code=codes[0]).status_code == 200


def test_password_reset_mail_discards_stale_tasks(account):
    _, user, _ = account
    expired = int(time.time()) - 3600
    deliver_reset(str(user.pk), expired, account_stamp(user, expired))
    issued = int(time.time())
    stale = account_stamp(user, issued)
    user.email = "replacement@example.test"
    user.save()
    deliver_reset(str(user.pk), issued, stale)
    assert not mail.outbox


def test_production_staff_gate_and_email_queue(account):
    client, user, credentials = account
    user.is_staff = True
    user.save()
    # Change account policy without making the test database owner a production runtime.
    with (patch("accounts.models.settings", DEVELOPMENT=False),
          patch("accounts.security_views.settings", DEVELOPMENT=False, PASSWORD_RESET_TIMEOUT=1800),
          patch("accounts.security_views.deliver_reset.apply_async") as send):
        assert client.get(BASE + "me/").data["mfa_enrollment_required"]
        assert client.get("/admin/").status_code == 403
        assert post(browser(), "password/reset", email=user.email).status_code == 202
        payload = send.call_args.kwargs["args"]
        assert payload[0] == str(user.pk)
        assert user.email not in str(payload) and credentials["password"] not in str(payload)
        _, _, codes = enable(client, credentials)
        assert not client.get(BASE + "me/").data["mfa_enrollment_required"]
        assert post(client, "mfa/disable", password=credentials["password"], code=codes[0]).status_code == 403
        assert client.get("/admin/").status_code == 200


def test_totp_standard_vector_and_account_buckets():
    # Public RFC 6238 vector at 59 seconds, truncated to the 6-digit profile.
    assert factors.totp(b"12345678901234567890", 1) == "287082"
    client = browser()
    for _ in range(3):
        assert post(client, "password/reset", email="unregistered@example.test").status_code == 202
    assert post(client, "password/reset", email="UNREGISTERED@example.test").status_code == 202
    assert not mail.outbox
