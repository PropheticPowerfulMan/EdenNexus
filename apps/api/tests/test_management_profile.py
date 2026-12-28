import pytest
from django.test import Client
from django.urls import reverse

from accounts.models import Portrait, User


@pytest.mark.django_db
def test_admin_profile_is_private_and_uses_same_portrait():
    client = Client(enforce_csrf_checks=True)
    profile = reverse("management-profile")
    photo = reverse("profile-photo")
    assert client.get(profile).status_code == 302
    owner = User.objects.create_user(username="owner", email="owner@example.test",
                                     is_superuser=True, is_staff=True, locale="fr")
    other = User.objects.create_user(username="editor", email="editor@example.test", is_staff=True)
    client.force_login(other)
    assert client.get(profile).status_code == 403
    client.force_login(owner)
    home = client.get(reverse("admin:index"))
    assert home["Referrer-Policy"] == "same-origin"
    assert 'id="uf-locale"' in home.content.decode() and 'id="uf-install"' in home.content.decode()
    assert f'href="{profile}"' in home.content.decode() and b"/sessions#photo" not in home.content
    assert b"data-self-photo" not in home.content
    Portrait.objects.create(owner=other, pixels=b"other")
    Portrait.objects.create(owner=owner, pixels=b"personal")
    page = client.get(profile)
    assert page.status_code == 200 and "no-store" in page["Cache-Control"]
    assert page.content.count(b"data-self-photo") == 2
    assert f'src="{photo}"' in client.get(reverse("admin:index")).content.decode()
    assert client.get(photo).content == b"personal"
    assert client.post(profile, {"display_name": "Changed"}).status_code == 403
    token = client.get("/api/v1/auth/csrf/").json()["csrfToken"]
    data = {"display_name": "Amani", "email": other.email, "is_superuser": False,
            "user_id": other.pk, "csrfmiddlewaretoken": token}
    saved = client.post(profile, data, HTTP_ORIGIN="http://testserver")
    assert saved.status_code == 302 and saved.url == profile
    owner.refresh_from_db()
    other.refresh_from_db()
    assert owner.display_name == "Amani" and owner.is_superuser and owner.email == "owner@example.test"
    assert other.display_name != "Amani"
    assert client.post(profile, data, HTTP_ORIGIN="https://external.invalid").status_code == 403
