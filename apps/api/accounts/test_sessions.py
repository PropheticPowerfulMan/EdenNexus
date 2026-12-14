import secrets
from datetime import timedelta

import pytest
from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.sessions.models import Session
from django.core.cache import cache
from django.utils import timezone
from rest_framework.test import APIClient

from core.models import AuditEvent
from .models import AccountSession

pytestmark = pytest.mark.django_db
AUTH = "/api/v1/auth/"
BASE = "/api/v1/sessions/"


@pytest.fixture(autouse=True)
def reset_throttles():
    cache.clear()


def csrf(client):
    return client.get(AUTH + "csrf/").data["csrfToken"]


def post(client, url, payload=None, **headers):
    return client.post(url, payload or {}, format="json", HTTP_X_CSRFTOKEN=csrf(client), **headers)


@pytest.fixture
def first():
    client = APIClient(enforce_csrf_checks=True)
    credentials = {"email": "reader@example.test", "password": secrets.token_urlsafe(24)}
    response = post(client, AUTH + "register/", {**credentials, "display_name": "Test reader"},
                    HTTP_USER_AGENT="Example iPhone Mobile 38.4 / private marker")
    assert response.status_code == 201
    return client, credentials


def login(credentials):
    client = APIClient(enforce_csrf_checks=True)
    response = post(client, AUTH + "login/", credentials, HTTP_USER_AGENT="Mozilla (Windows NT 10.0)")
    assert response.status_code == 200
    return client


def test_registration_and_login_link_sessions_without_exposing_cookie_or_fingerprint(first):
    client, credentials = first
    second = login(credentials)
    response = client.get(BASE)
    assert response.status_code == 200
    assert response["Cache-Control"] == "no-store, private"
    assert response.data["count"] == 2
    current, other = response.data["results"]
    assert current["current"] and current["label"] == "phone"
    assert not other["current"] and other["label"] == "desktop"
    assert set(current) == {"id", "current", "issued_at", "expires_at", "label"}
    assert b"private marker" not in response.content
    for actor in (client, second):
        assert actor.cookies[settings.SESSION_COOKIE_NAME].value.encode() not in response.content
    assert post(second, AUTH + "logout/").status_code == 204
    assert client.get(BASE).data["count"] == AccountSession.objects.count() == 1


def test_revoke_one_requires_csrf_and_invalidates_the_real_session(first):
    client, credentials = first
    second = login(credentials)
    handle = client.get(BASE).data["results"][1]["id"]
    url = f"{BASE}{handle}/revoke/"
    assert client.post(url).status_code == 403
    assert second.get(AUTH + "me/").status_code == 200
    assert post(client, url).status_code == 204
    assert second.get(AUTH + "me/").status_code == 403
    assert client.get(AUTH + "me/").status_code == 200
    assert post(client, url).status_code == 404
    assert AuditEvent.objects.filter(action="account.revoke_session", object_id=handle).count() == 1


def test_cross_account_and_current_revocation_denied_even_for_staff(first):
    client, _ = first
    outsider = APIClient(enforce_csrf_checks=True)
    privileged = get_user_model().objects.create_superuser(
        username="operator", email="operator@example.test", password=secrets.token_urlsafe(24)
    )
    outsider.force_login(privileged)
    current = client.get(BASE).data["results"][0]["id"]
    url = f"{BASE}{current}/revoke/"
    assert outsider.get(BASE).data["count"] == 1
    assert post(outsider, url).status_code == 404
    assert post(client, url).status_code == 404
    assert client.get(AUTH + "me/").status_code == 200
    assert outsider.get(AUTH + "me/").status_code == 200
    assert APIClient().get(BASE).status_code == 403
    assert APIClient().post(url).status_code == 403


def test_revoke_all_keeps_current_and_other_accounts(first):
    client, credentials = first
    second, third = login(credentials), login(credentials)
    another = APIClient(enforce_csrf_checks=True)
    another.force_login(get_user_model().objects.create_user(username="other", email="other@example.test"))
    url = BASE + "others/"
    assert client.post(url).status_code == 403
    assert client.get(BASE).data["count"] == 3
    assert post(client, url).status_code == 204
    assert post(client, url).status_code == 204
    assert client.get(BASE).data["count"] == 1
    assert second.get(AUTH + "me/").status_code == 403
    assert third.get(AUTH + "me/").status_code == 403
    assert another.get(AUTH + "me/").status_code == 200
    assert AuditEvent.objects.filter(action="account.revoke_others").count() == 1


def test_expiry_excluded_without_decoding_unrelated_sessions(first):
    client, credentials = first
    second = login(credentials)
    key = second.cookies[settings.SESSION_COOKIE_NAME].value
    Session.objects.filter(pk=key).update(expire_date=timezone.now() - timedelta(minutes=1))
    assert client.get(BASE).data["count"] == 1
    Session.objects.filter(pk=key).delete()
    assert AccountSession.objects.count() == 1


def test_switching_accounts_in_one_browser_tracks_only_the_new_login(first):
    client, _ = first
    before = client.cookies[settings.SESSION_COOKIE_NAME].value
    password = secrets.token_urlsafe(24)
    other = get_user_model().objects.create_user(username="other", email="other@example.test", password=password)
    assert post(client, AUTH + "login/", {"email": other.email, "password": password}).status_code == 200
    after = client.cookies[settings.SESSION_COOKIE_NAME].value
    assert before != after
    assert not Session.objects.filter(pk=before).exists()
    assert AccountSession.objects.get(session_id=after).user_id == other.pk
    assert client.get(BASE).data["results"][0]["current"]
