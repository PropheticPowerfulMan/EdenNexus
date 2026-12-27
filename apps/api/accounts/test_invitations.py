from datetime import timedelta
import secrets

import pytest
from django.core.cache import cache
from django.test import Client
from django.utils import timezone

from .models import User
from .registration import redeem

pytestmark = pytest.mark.django_db


def test_host_exception_only_for_confirmed_owner(settings, monkeypatch):
    settings.DEVELOPMENT = False
    owner = User.objects.create(username="owner", email="owner@example.org", is_staff=True, is_superuser=True)
    assert owner.mfa_enrollment_required
    monkeypatch.setenv("UFALME_OPTIONAL_MFA_OWNER_ID", str(owner.pk))
    assert not owner.mfa_enrollment_required
    owner.temporary_until = timezone.now() + timedelta(hours=1)
    assert owner.mfa_enrollment_required
    owner.temporary_until = None
    owner.mfa_secret = "enrolled"
    assert owner.mfa_required_by_policy
    owner.mfa_secret = ""
    owner.is_superuser = False
    assert owner.mfa_enrollment_required


def test_invitation_flow(client, monkeypatch):
    cache.clear()
    url = "/admin/invitations/"
    signup = "/api/v1/auth/register/"
    email = "newmember@example.org"
    assert client.get(url).status_code == 404
    monkeypatch.setenv("UFALME_REGISTRATION_MODE", "invitation")
    assert client.get(url).status_code == 403
    owner = User.objects.create(username="owner", email="owner@example.org", is_staff=True, is_superuser=True)
    client.force_login(owner)
    assert url in client.get("/admin/").content.decode()
    response = client.post(url, {"email": email})
    assert "no-store" in response["Cache-Control"]
    code = response.context["code"]
    assert code and not redeem("other@example.org", code)
    visitor = Client()
    data = dict(email=email, display_name="New member", password=secrets.token_urlsafe(25))
    assert visitor.post(signup, data).json()["invitation_required"]
    assert visitor.post(signup, dict(data, email_code=code)).status_code == 201
    assert not redeem(email, code)
    assert visitor.get(url).status_code == 403
    assert visitor.get("/api/v1/auth/me/").json()["can_manage_site"] is False


def test_direct_registration_overrides_email_challenge(client, monkeypatch, settings):
    settings.EDEN_VERIFY_REGISTRATION_EMAIL = True
    monkeypatch.setenv("UFALME_REGISTRATION_MODE", "direct")
    cache.clear()
    url = "/api/v1/auth/register/"
    data = dict(email="Reader@example.org", display_name="New Reader", password=secrets.token_urlsafe(25))
    assert client.post(url, dict(data, password="weak")).status_code == 400
    assert client.post(url, dict(data, email="invalid")).status_code == 400
    assert not User.objects.exists()
    created = client.post(url, data)
    assert created.status_code == 201
    assert "email_verification_required" not in created.json()
    member = User.objects.get(email="reader@example.org")
    assert not member.is_staff and not member.is_superuser and member.private_profile
    assert client.get("/api/v1/auth/me/").json()["display_name"] == "New Reader"
    assert client.get("/admin/invitations/").status_code == 404
    assert Client().post(url, dict(data, email=member.email)).status_code == 400
    assert User.objects.count() == 1
    assert Client().post("/api/v1/auth/login/", {
        "email": member.email, "password": data["password"],
    }).status_code == 200
