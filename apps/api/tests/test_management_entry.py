from unittest.mock import patch

import pytest
from django.contrib.auth import get_user_model
from django.urls import reverse

from accounts.serializers import UserSerializer


@pytest.mark.django_db
def test_live_entry_uses_the_connected_site_and_never_a_next_parameter(client):
    # Exercise only the sign-in policy. PostgreSQL tests run as a schema owner,
    # which must never be treated as the production database role.
    origin = "https://learn.example.test"
    login = reverse("admin:login")
    with patch("accounts.middleware.settings", DEVELOPMENT=False, EDEN_WEB_ORIGIN=origin):
        for method in (client.get, client.head):
            response = method(login, {"next": "https://elsewhere.invalid/"})
            assert response.status_code == 302
            assert response.url == origin + "/#administration"
            assert "no-store" in response["Cache-Control"]
        assert client.post(login, {}).status_code == 403


@pytest.mark.django_db
def test_development_still_has_its_local_login(client, settings):
    settings.DEVELOPMENT = True
    assert client.get(reverse("admin:login")).status_code == 200


@pytest.mark.django_db
def test_browser_enrollment_does_not_unblock_the_dashboard(client, settings):
    user = get_user_model().objects.create(
        username="owner", email="owner@example.test", is_staff=True, is_superuser=True
    )
    client.force_login(user)
    settings.DEVELOPMENT = False
    settings.EDEN_WEB_ORIGIN = "https://learn.example.test"
    response = client.get(reverse("admin:index"), HTTP_ACCEPT="text/html")
    assert response.status_code == 302
    assert response.url == settings.EDEN_WEB_ORIGIN + "/sessions"
    assert client.get(reverse("admin:index"), HTTP_ACCEPT="application/json").status_code == 403
    assert client.get(reverse("management-guide"), HTTP_ACCEPT="text/html").status_code == 403


@pytest.mark.parametrize("active,staff,owner,allowed", [
    (True, True, True, True),
    (False, True, True, False),
    (True, False, True, False),
    (True, True, False, False),
    (True, False, False, False),
])
def test_superadministrator_indicator_matches_the_dashboard(active, staff, owner, allowed):
    user = get_user_model()(is_active=active, is_staff=staff, is_superuser=owner)
    assert UserSerializer(user).data["can_manage_site"] is allowed
