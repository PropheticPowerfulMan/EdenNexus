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
    assert 'lang="fr"' in response.content.decode()
    assert "/sessions" in response.content.decode()
    assert reverse("management-operations") not in response.content.decode()
    assert 'id="workspace"' in response.content.decode()
    assert 'id="all-tools"' in response.content.decode()
    assert "À modérer" in response.content.decode()
    for control in ('id="find-tool"', 'id="activity"', 'data-uf-theme', 'management/home.js', 'management/theme.css'):
        assert control in response.content.decode()
    assert "no-store" in response["Cache-Control"]
    for model in ("editorial_homepage", "bookshop_edition", "participation_issue", "participation_post"):
        assert reverse(f"admin:{model}_changelist") in response.content.decode()
    assert "privatejournal" not in response.content.decode().lower()


@pytest.mark.django_db
def test_public_page_and_report_have_separate_bounded_budgets(client, monkeypatch):
    from editorial.views import HomepageRate
    from participation.views import ReportRate

    monkeypatch.setattr(HomepageRate, "rate", "1/minute")
    monkeypatch.setattr(ReportRate, "rate", "1/minute")
    for url in ("/api/v1/editorial/", "/api/v1/participation/report/?country=CD&year=2026"):
        assert client.get(url, REMOTE_ADDR="192.0.2.17").status_code == 200
        assert client.get(url, REMOTE_ADDR="192.0.2.17").status_code == 429
    assert client.get("/api/v1/auth/csrf/", REMOTE_ADDR="192.0.2.17").status_code == 200
