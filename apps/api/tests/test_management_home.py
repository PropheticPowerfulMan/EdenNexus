import pytest
from django.contrib.auth import get_user_model
from django.urls import reverse


@pytest.mark.django_db
def test_management_home_is_staff_scoped(client):
    home = reverse("admin:index")
    assert client.get(home).status_code == 302
    staff = get_user_model().objects.create(username="editor", email="editor@example.test", is_staff=True, locale="fr")
    client.force_login(staff)
    assert b"uf-title" not in client.get(home).content
    staff.is_superuser = True
    staff.save(update_fields=["is_superuser"])
    response = client.get(home)
    assert response.status_code == 200
    assert "Gestion du site" in response.content.decode()
    assert "no-store" in response["Cache-Control"]
    for model in ("editorial_homepage", "bookshop_edition", "participation_issue", "participation_post"):
        assert reverse(f"admin:{model}_changelist") in response.content.decode()
    assert "privatejournal" not in response.content.decode().lower()
