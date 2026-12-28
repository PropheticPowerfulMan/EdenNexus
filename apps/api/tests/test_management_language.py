import pytest
from django.contrib.auth import get_user_model
from django.test import Client
from django.urls import reverse

from core.management_language import _destination


@pytest.fixture
def manager(db):
    return get_user_model().objects.create(
        username="manager", email="manager@example.test", is_staff=True, is_superuser=True, locale="en",
    )


def test_language_requires_superadministrator_and_post(client, manager):
    endpoint = reverse("management-language")
    assert client.post(endpoint, {"language": "fr"}).status_code == 302
    client.force_login(manager)
    assert client.get(endpoint, {"language": "fr"}).status_code == 405
    manager.is_superuser = False
    manager.save(update_fields=["is_superuser"])
    assert client.post(endpoint, {"language": "fr"}).status_code == 403
    manager.refresh_from_db()
    assert manager.locale == "en"


def test_language_requires_csrf_and_persists_only_the_current_account(manager):
    other = get_user_model().objects.create(username="other", email="other@example.test", locale="en")
    endpoint = reverse("management-language")
    browser = Client(enforce_csrf_checks=True)
    browser.force_login(manager)
    data = {"language": "fr", "next": "/admin/my-profile/", "user": str(other.pk)}
    assert browser.post(endpoint, data).status_code == 403
    manager.refresh_from_db()
    assert manager.locale == "en"
    data["csrfmiddlewaretoken"] = browser.get("/api/v1/auth/csrf/").json()["csrfToken"]
    response = browser.post(endpoint, data)
    assert response.status_code == 302 and response.url == data["next"]
    assert "no-store" in response["Cache-Control"]
    manager.refresh_from_db()
    other.refresh_from_db()
    assert (manager.locale, other.locale) == ("fr", "en")
    assert 'lang="fr"' in browser.get(reverse("admin:index")).content.decode()
    response = browser.post(endpoint, {**data, "language": "en", "next": "/admin/management-guide/fr/?mode=text"})
    assert response.url == "/admin/management-guide/en/?mode=text"
    manager.refresh_from_db()
    assert manager.locale == "en"


def test_invalid_languages_do_not_change_account(client, manager):
    client.force_login(manager)
    for value in ("", "de", "FR", "../fr", ["fr", "en"]):
        assert client.post(reverse("management-language"), {"language": value}).status_code == 400
    manager.refresh_from_db()
    assert manager.locale == "en"


def test_return_path_is_local_to_admin():
    local = "/admin/accounts/user/?q=Jean%20Marc&p=2"
    assert _destination(local, "fr") == local
    assert _destination("/admin/management-guide/", "fr") == "/admin/management-guide/fr/"
    for invalid in (
        "", "https://example.test/admin/", "//example.test/admin/", "/admin/../outside/",
        "/admin/%2e%2e/outside/", "/admin/\\example.test/", "/admin//example.test/",
        "/admin/\noutside/", "/admin/management-language/", "/sessions/",
    ):
        assert _destination(invalid, "en") == "/admin/"
