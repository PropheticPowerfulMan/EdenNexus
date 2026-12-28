import pytest
from django.contrib.auth import get_user_model
from django.urls import reverse


@pytest.mark.django_db
def test_management_home_is_staff_scoped(client):
    home = reverse("admin:index")
    assert client.get(home).status_code == 302
    version = reverse("management-version")
    assert client.get(version).status_code == 302
    staff = get_user_model().objects.create(username="editor", email="editor@example.test", is_staff=True, locale="fr")
    client.force_login(staff)
    regular = client.get(home)
    assert b"uf-title" not in regular.content and b"uf-sidebar" not in regular.content
    assert client.get(version).status_code == 403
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
    revision = client.get(version)
    assert revision.status_code == 200 and "no-store" in revision["Cache-Control"]
    marker = revision.json()["revision"]
    assert len(marker) == 16 and f"home.js?v={marker}" in response.content.decode()
    assert f'navigation.css?v={marker}' in response.content.decode()
    assert 'id="uf-sidebar"' in response.content.decode()
    assert 'aria-controls="uf-sidebar"' in response.content.decode()
    assert "Mises à jour" in response.content.decode()
    assert 'id="uf-update"' in response.content.decode()
    for model in ("academy_course", "library_resource", "heritage_historicalarticle", "academy_enrollment"):
        url = reverse(f"admin:{model}_changelist")
        assert url in response.content.decode()
        target = client.get(url)
        assert target.status_code == 200 and b'uf-sidebar' in target.content
    assert client.post(version).status_code == 405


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
