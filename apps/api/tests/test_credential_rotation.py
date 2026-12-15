"""Authenticated credential rotation, CSRF and one-time proof consumption."""
import base64
import secrets
from unittest.mock import patch

import pytest
from django.contrib.sessions.models import Session
from django.core.cache import cache
from rest_framework.test import APIClient

from accounts import factors
from accounts.models import AccountSession, User
from accounts.tasks import tokens
from core.models import AuditEvent

pytestmark = pytest.mark.django_db
BASE = "/api/v1/auth/"
CHANGE = "password/change/"
RENEW = "mfa/recovery/"


def browser():
    return APIClient(enforce_csrf_checks=True)


def post(client, path, **payload):
    token = client.get(BASE + "csrf/").data["csrfToken"]
    return client.post(BASE + path, payload, format="json", HTTP_X_CSRFTOKEN=token)


@pytest.fixture
def account(settings):
    cache.clear()
    settings.EDEN_VERIFY_REGISTRATION_EMAIL = False
    client = browser()
    credentials = {"email": "rotation@example.test", "password": secrets.token_urlsafe(24)}
    response = post(client, "register/", display_name="Test member", **credentials)
    assert response.status_code == 201
    assert response.data["mfa_required_by_policy"] is False
    yield client, User.objects.get(pk=response.data["id"]), credentials
    cache.clear()


@pytest.fixture
def enrolled(account):
    client, user, credentials = account
    # Keep the TOTP counter stable across rollover boundaries.
    with patch.object(factors, "time") as clock:
        clock.time.return_value = 1_800_000_000
        result = post(client, "mfa/setup/", password=credentials["password"])
        seed = base64.b32decode(result.data["secret"])
        counter = clock.time.return_value // 30
        proof = factors.totp(seed, counter)
        response = post(client, "mfa/confirm/", code=proof)
        assert response.status_code == 200
        user.refresh_from_db()
        clock.time.return_value += 30
        yield client, user, credentials, response.data["recovery_codes"], factors.totp(seed, counter + 1)


def assert_rotated(client, user, before, other):
    assert client.session.session_key != before
    assert not Session.objects.filter(pk=before).exists()
    assert client.get(BASE + "me/").status_code == 200
    assert other.get(BASE + "me/").status_code == 403
    assert AccountSession.objects.get(user=user).session_id == client.session.session_key


def test_change_rotates_session_password_csrf_and_outstanding_reset(account):
    client, user, credentials = account
    other = browser()
    assert post(other, "login/", **credentials).status_code == 200
    user.refresh_from_db()
    old_reset = tokens.make_token(user)
    new = secrets.token_urlsafe(28)
    before = client.session.session_key
    old_csrf = client.get(BASE + "csrf/").data["csrfToken"]
    result = post(client, CHANGE, password=credentials["password"], new_password=new)
    assert result.status_code == 204
    assert_rotated(client, user, before, other)
    user.refresh_from_db()
    assert not tokens.check_token(user, old_reset)
    assert client.post(BASE + CHANGE, {}, format="json", HTTP_X_CSRFTOKEN=old_csrf).status_code == 403
    assert post(browser(), "login/", **credentials).status_code == 400
    assert post(browser(), "login/", email=user.email, password=new).status_code == 200
    assert AuditEvent.objects.filter(actor=user, action="account.password_changed").count() == 1


def test_rotation_requires_authenticated_session_csrf_and_enabled_factor_for_renewal(account):
    client, user, credentials = account
    for route in (CHANGE, RENEW):
        assert post(browser(), route).status_code == 403
        assert client.post(BASE + route, {}, format="json").status_code == 403
    assert post(client, RENEW, password=credentials["password"], code="000000").status_code == 400
    user.refresh_from_db()
    assert not user.mfa_recovery_hashes
    assert not AuditEvent.objects.filter(actor=user, action="account.mfa_codes_renewed").exists()


def test_password_proofs_quality_and_replay(enrolled):
    client, user, credentials, codes, _ = enrolled
    current = credentials["password"]
    new = secrets.token_urlsafe(24)
    before = client.session.session_key
    assert post(client, CHANGE, password=current, new_password=new).status_code == 400
    assert post(client, CHANGE, password=secrets.token_urlsafe(20), new_password=new, code=codes[0]).status_code == 400
    for weak in (current, "12345678901234567890"):
        rejected = post(client, CHANGE, password=current, new_password=weak, code=codes[0])
        assert rejected.status_code == 400 and "new_password" in rejected.data
    assert client.session.session_key == before
    assert post(client, CHANGE, password=current, new_password=new, code=codes[0]).status_code == 204
    assert client.session.get(factors.VERIFIED) == str(user.pk)
    assert post(client, CHANGE, password=new, new_password=current, code=codes[0]).status_code == 400
    user.refresh_from_db()
    assert user.check_password(new)
    assert len(user.mfa_recovery_hashes) == 7


def test_renewal_replaces_all_codes_consumes_totp_and_revokes_sessions(enrolled):
    client, user, credentials, old_codes, proof = enrolled
    other = browser()
    assert post(other, "login/", **credentials, code=old_codes[0]).status_code == 200
    before = client.session.session_key
    assert post(client, RENEW, password=secrets.token_urlsafe(20), code=proof).status_code == 400
    result = post(client, RENEW, password=credentials["password"], code=proof)
    assert result.status_code == 200 and result["Cache-Control"] == "no-store, private"
    codes = result.data["recovery_codes"]
    assert len(codes) == len(set(codes)) == 8
    assert set(codes).isdisjoint(old_codes)
    assert_rotated(client, user, before, other)
    user.refresh_from_db()
    assert set(user.mfa_recovery_hashes) == {factors.recovery_hash(user, value) for value in codes}
    assert post(client, RENEW, password=credentials["password"], code=proof).status_code == 400
    assert post(other, "login/", **credentials, code=old_codes[-1]).status_code == 400
    assert post(other, "login/", **credentials, code=codes[0]).status_code == 200
    assert AuditEvent.objects.filter(actor=user, action="account.mfa_codes_renewed").count() == 1


def test_recovery_proof_can_renew_only_once(enrolled):
    client, _, credentials, old_codes, _ = enrolled
    payload = {"password": credentials["password"], "code": old_codes[-1]}
    assert post(client, RENEW, **payload).status_code == 200
    assert post(client, RENEW, **payload).status_code == 400


def test_staff_policy_and_admin_self_service_are_consistent(enrolled, settings):
    client, user, credentials, codes, _ = enrolled
    settings.EDEN_WEB_ORIGIN = "https://learn.example.test"
    user.is_superuser = user.is_staff = True
    user.save()
    with patch("accounts.models.settings", DEVELOPMENT=False):
        profile = client.get(BASE + "me/").data
        assert profile["mfa_required_by_policy"] is True
        assert profile["mfa_enrollment_required"] is False
        assert post(client, "mfa/disable/", password=credentials["password"], code=codes[0]).status_code == 403
        login = post(browser(), "login/", **credentials, code=codes[0])
        assert login.status_code == 200 and login.data["mfa_required_by_policy"] is True
        for url in ("/admin/password_change/", f"/admin/accounts/user/{user.pk}/password/"):
            response = client.get(url)
            assert response.status_code == 302 and response.url == "https://learn.example.test/sessions"
            token = client.get(BASE + "csrf/").data["csrfToken"]
            assert client.post(url, {}, HTTP_X_CSRFTOKEN=token).status_code == 403


def test_throttle_shared_across_sensitive_endpoints(account):
    client, user, credentials = account
    for _ in range(8):
        factors.limit("factor", user.pk)
    for route in (RENEW, CHANGE):
        result = post(client, route, password=credentials["password"], new_password=secrets.token_urlsafe(24))
        assert result.status_code == 429 and int(result["Retry-After"]) > 0
