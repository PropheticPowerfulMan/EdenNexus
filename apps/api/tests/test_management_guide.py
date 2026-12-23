import json

import pytest
from django.contrib.staticfiles import finders

from accounts.models import User


pytestmark = pytest.mark.django_db
BASE = "/admin/management-guide/"
PATHS = (BASE, BASE + "fr/", BASE + "en/?mode=text", BASE + "fr/download/", BASE + "en/page/1.webp")


@pytest.fixture
def guide(tmp_path, settings):
    settings.BASE_DIR = tmp_path
    folder = tmp_path / "management_guides"
    folder.mkdir()
    manifest = {}
    for lang, count in (("fr", 2), ("en", 3)):
        (folder / lang).mkdir()
        pdf = b"%PDF-1.7\n" + lang.encode() + b"\n%%EOF"
        (folder / f"{lang}.pdf").write_bytes(pdf)
        pages = []
        for n in range(1, count + 1):
            (folder / lang / f"{n}.webp").write_bytes(f"webp-{lang}-{n}".encode())
            pages.append({"title": f"{lang}-{n}", "text": f"Private {lang} {n} <tag>"})
        manifest[lang] = {"bytes": len(pdf), "width": 900, "height": 1273, "pages": pages}
    (folder / "index.json").write_text(json.dumps(manifest), encoding="utf-8")
    return folder


def sign_in(client, *, staff=True, superuser=True, active=True, mfa=False):
    user = User.objects.create_user(
        username="guide-owner", email="guide@example.test", locale="fr",
        is_staff=staff, is_superuser=superuser, is_active=active,
        mfa_secret="enrolled" if mfa else "",
    )
    client.force_login(user)
    return user


def assert_private(response):
    assert "private" in response["Cache-Control"]
    assert "no-store" in response["Cache-Control"]


def test_public_clone_has_no_manual_entry_or_files(client, settings, tmp_path):
    settings.BASE_DIR = tmp_path
    sign_in(client)
    dashboard = client.get("/admin/")
    assert dashboard.status_code == 200 and BASE.encode() not in dashboard.content
    for path in PATHS:
        assert client.get(path).status_code == 404


def test_partial_package_has_no_dashboard_entry(client, guide):
    sign_in(client)
    (guide / "en" / "3.webp").rename(guide / "en" / "incomplete.webp")
    assert BASE.encode() not in client.get("/admin/").content
    assert client.get(BASE).status_code == 404
    assert client.get(BASE + "en/page/3.webp").status_code == 404


def test_manual_link_and_profile_language(client, guide):
    user = sign_in(client)
    dashboard = client.get("/admin/").content.decode()
    assert f'href="{BASE}"' in dashboard
    assert "Manuel du superadministrateur" in dashboard
    assert client.get(BASE).url == BASE + "fr/"
    user.locale = "en"
    user.save(update_fields=["locale"])
    assert "Superadministrator manual" in client.get("/admin/").content.decode()
    assert client.get(BASE).url == BASE + "en/"


@pytest.mark.parametrize(("lang", "count"), [("fr", 2), ("en", 3)])
def test_manual_reader_languages_contents_and_download(client, guide, lang, count):
    sign_in(client)
    route = f"{BASE}{lang}/"
    response = client.get(route)
    assert response.status_code == 200
    assert_private(response)
    html = response.content.decode()
    assert 'lang="fr"' in html and 'lang="en"' in html
    assert 'width="900" height="1273"' in html
    assert f'href="{route}download/"' in html
    for page in range(1, count + 1):
        assert f'href="#page-{page}"' in html
        assert f'id="page-{page}"' in html
        assert f'src="{route}page/{page}.webp"' in html
    assert f"{count + 1}.webp" not in html
    assert client.post(route).status_code == 405
    text = client.get(route + "?mode=text")
    assert_private(text)
    assert f"Private {lang} {count} &lt;tag&gt;".encode() in text.content
    assert b"<tag>" not in text.content and b".webp" not in text.content
    image = client.get(route + f"page/{count}.webp")
    assert_private(image)
    assert image["Content-Type"] == "image/webp"
    assert b"".join(image.streaming_content) == f"webp-{lang}-{count}".encode()
    pdf = client.get(route + "download/")
    assert_private(pdf)
    assert pdf["Content-Type"] == "application/pdf"
    assert pdf["Content-Disposition"] == f'attachment; filename="UFALME-Group-superadmin-{lang}.pdf"'
    assert b"".join(pdf.streaming_content) == (guide / f"{lang}.pdf").read_bytes()


@pytest.mark.parametrize(("login", "expected"), [
    (None, 302), ({"staff": False, "superuser": False}, 302),
    ({"staff": False}, 302), ({"active": False}, 302),
    ({"superuser": False}, 403), ({"mfa": True}, 302),
])
def test_every_route_checks_session_and_role(client, guide, login, expected):
    if login is not None:
        sign_in(client, **login)
    for path in PATHS:
        response = client.get(path)
        assert response.status_code == expected
        assert_private(response)
        assert not response.streaming
        if expected == 302:
            assert response.url.startswith("/admin/login/")
    if expected == 403:
        assert BASE.encode() not in client.get("/admin/").content


def test_production_requires_mfa_enrollment_even_on_file_urls(client, guide, settings):
    sign_in(client)
    settings.DEVELOPMENT = False
    for path in PATHS:
        result = client.get(path)
        assert result.status_code == 403
        assert result.json()["mfa_enrollment_required"] is True
        assert_private(result)


def test_paths_are_not_static_or_an_open_file_reader(client, guide):
    sign_in(client)
    assert not finders.find("management_guides/fr.pdf")
    assert not finders.find("management_guides/en/1.webp")
    assert client.get("/management_guides/fr.pdf").status_code == 404
    for suffix in ("es/", "xx/download/", "../download/", "fr/page/0.webp", "fr/page/3.webp"):
        assert client.get(BASE + suffix).status_code == 404
    (guide / "index.json").write_text("{}", encoding="utf-8")
    assert client.get(BASE + "fr/download/").status_code == 404
