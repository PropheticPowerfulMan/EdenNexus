from io import BytesIO
from unittest.mock import MagicMock

import pytest
from cryptography.fernet import Fernet
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Permission
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client
from pypdf import PdfReader, PdfWriter

from core.models import AuditEvent
from . import ingest
from .models import Edition
from .storage import BookError, location, read_master

pytestmark = pytest.mark.django_db
BASE = "/admin/bookshop/edition/"


@pytest.fixture(autouse=True)
def environment(monkeypatch, tmp_path):
    cache.clear()
    monkeypatch.setenv("UFALME_BOOK_ROOT", str(tmp_path))
    monkeypatch.setenv("UFALME_BOOK_MODE", "sandbox")
    monkeypatch.setenv("UFALME_BOOK_KEY", Fernet.generate_key().decode())
    monkeypatch.delenv("UFALME_CLAMD_SOCKET", raising=False)


def staff(superuser, csrf=False):
    user = get_user_model().objects.create_user(
        username=f"operator-{superuser}", email=f"operator-{superuser}@example.test",
        is_superuser=superuser, is_staff=True,
    )
    user.user_permissions.set(Permission.objects.filter(content_type__app_label="bookshop"))
    client = Client(enforce_csrf_checks=csrf)
    client.force_login(user)
    return client


def upload(data=None):
    if data is None:
        output = BytesIO()
        pdf = PdfWriter()
        pdf.add_blank_page(width=595, height=842)
        pdf.write(output)
        data = output.getvalue()
    return {
        "title": "Document test", "language": "fr", "amount_minor": 350, "currency": "EUR",
        "approved": "on", "master": SimpleUploadedFile("fixture.pdf", data, "application/pdf"),
    }


def test_protected_even_if_staff_has_model_permissions():
    assert Client().get(BASE).status_code == 302
    standard = staff(False)
    assert standard.get(BASE).status_code == 403
    assert standard.post(BASE + "add/", upload()).status_code == 403
    assert staff(True, csrf=True).post(BASE + "add/", upload()).status_code == 403
    assert not Edition.objects.exists()


def test_admin_import_and_retirement_with_immutable_fields(tmp_path):
    admin = staff(True)
    assert admin.get(BASE + "add/").status_code == 200
    assert admin.post(BASE + "add/", upload()).status_code == 302
    edition = Edition.objects.get()
    assert not edition.listed and edition.pages == 1 and edition.mode == "sandbox"
    assert read_master(edition).startswith(b"%PDF-")
    assert b"%PDF-" not in location(tmp_path, edition).read_bytes()
    assert admin.post(BASE + "add/", upload()).status_code == 200
    assert Edition.objects.count() == 1
    change = f"{BASE}{edition.pk}/change/"
    assert admin.get(change).status_code == 200
    assert admin.post(change, {"listed": "on", "amount_minor": 1, "mode": "stripe_live"}).status_code == 302
    edition.refresh_from_db()
    assert edition.listed and edition.amount_minor == 350 and edition.mode == "sandbox"
    assert admin.post(change, {}).status_code == 302
    edition.refresh_from_db()
    assert not edition.listed
    assert admin.post(f"{BASE}{edition.pk}/delete/", {"post": "yes"}).status_code == 403
    assert set(AuditEvent.objects.filter(object_id=str(edition.pk)).values_list("action", flat=True)) == {
        "book.import_private", "book.list", "book.unlist",
    }


def test_upload_rejects_malformed_or_unapproved_and_scan_errors(monkeypatch, tmp_path):
    admin = staff(True)
    assert admin.post(BASE + "add/", upload(b"not a PDF")).status_code == 200
    assert admin.post(BASE + "add/", {**upload(), "approved": ""}).status_code == 200
    monkeypatch.setenv("UFALME_CLAMD_SOCKET", "invalid")
    assert admin.post(BASE + "add/", upload()).status_code == 200
    assert not Edition.objects.exists()
    assert not list(tmp_path.iterdir())


def test_racing_imports_and_storage_failure_do_not_leave_unusable_books(tmp_path, monkeypatch):
    data = upload()["master"].read()
    editions = [
        Edition(title="Document", amount_minor=500, currency="EUR", language="fr")
        for _ in range(2)
    ]
    prepared = [ingest.prepare(book, data) for book in editions]
    ingest.persist(editions[0], prepared[0])
    with pytest.raises(BookError, match="already in the catalogue"):
        ingest.persist(editions[1], prepared[1])
    assert Edition.objects.count() == 1
    assert list(tmp_path.iterdir()) == [location(tmp_path, editions[0])]

    admin = staff(True)
    with monkeypatch.context() as failure:
        failure.setattr(ingest.os, "fsync", MagicMock(side_effect=OSError()))
        output = BytesIO()
        pdf = PdfWriter()
        pdf.add_blank_page(width=350, height=450)
        pdf.write(output)
        response = admin.post(BASE + "add/", upload(output.getvalue()), follow=True)
    assert "Enregistrement impossible" in response.content.decode()
    assert Edition.objects.count() == 1
    assert list(tmp_path.iterdir()) == [location(tmp_path, editions[0])]


def test_admin_multiple_books_private_preview_and_price_lock():
    admin = staff(True)
    editor = staff(False)
    form = admin.get(BASE + "add/").context["adminform"].form
    assert not form["listed"].value()
    assert admin.post(BASE + "add/", upload()).status_code == 302
    paid = Edition.objects.get()
    assert admin.post(BASE + "add/", {**upload(), "amount_minor": 0}).status_code == 200
    master = BytesIO()
    pdf = PdfWriter()
    pdf.add_blank_page(width=500, height=800)
    pdf.write(master)
    for invalid in [-10, 1, 99]:
        data = {**upload(master.getvalue()), "amount_minor": invalid}
        assert admin.post(BASE + "add/", data).status_code == 200
    data = {**upload(master.getvalue()), "title": "Livre des membres", "amount_minor": 0, "listed": "on"}
    assert admin.post(BASE + "add/", data).status_code == 302
    assert Edition.objects.count() == 2
    assert Edition.objects.filter(free=True, listed=True).count() == 1
    books = "/api/v1/bookshop/"
    assert len(admin.get(books).json()["results"]) == 2
    assert all(book["access"] == "preview" for book in admin.get(books).json()["results"])
    assert len(editor.get(books).json()["results"]) == 1
    assert editor.get(books).json()["results"][0]["access"] == "member"
    ui = admin.get(BASE).content.decode()
    for delivery in ("read", "download"):
        url = f"{books}{paid.id}/{delivery}/"
        assert url in ui
        assert editor.get(url).status_code == 404
        response = admin.get(url)
        assert response.status_code == 200
        document = PdfReader(BytesIO(b"".join(response.streaming_content)))
        assert "UFALME Group | Licence " in document.metadata.subject
    assert admin.post(f"{BASE}{paid.id}/change/", {
        "listed": "on", "free": "on", "amount_minor": "0", "mode": "members",
    }).status_code == 302
    paid.refresh_from_db()
    assert paid.listed and paid.amount_minor == 350 and not paid.free and paid.mode == "sandbox"
    assert editor.get(f"{books}{paid.id}/read/").status_code == 404


def test_production_scan_is_mandatory_and_only_clean_reply_passes(settings, monkeypatch, tmp_path):
    settings.DEVELOPMENT = False
    with pytest.raises(BookError):
        ingest.scan(b"demo")
    monkeypatch.setenv("UFALME_CLAMD_SOCKET", str(tmp_path / "scanner.sock"))
    scanner = MagicMock()
    monkeypatch.setattr(ingest.socket, "AF_UNIX", 1, raising=False)
    monkeypatch.setattr(ingest.socket, "socket", scanner)
    server = scanner.return_value.__enter__.return_value
    for refused in [b"stream: rejected FOUND\0", b"", b"stream: OK"]:
        server.recv.side_effect = [refused, b""]
        with pytest.raises(BookError):
            ingest.scan(b"demo")
    server.recv.side_effect = [b"stream: ", b"OK\0"]
    ingest.scan(b"demo")
    server.sendall.assert_any_call(b"zINSTREAM\0")
    server.sendall.assert_any_call(b"\0\0\0\x04demo")


def test_members_paid_draft_is_private_until_provider_activation(monkeypatch):
    from django.urls import reverse
    monkeypatch.setenv("UFALME_BOOK_MODE", "members")
    admin = staff(True)
    assert admin.post(BASE + "add/", {**upload(), "listed": "on"}).status_code == 200
    assert not Edition.objects.exists()
    assert admin.post(BASE + "add/", upload()).status_code == 302
    book = Edition.objects.get()
    assert book.mode == "stripe_live" and not book.listed and not book.free
    assert admin.post(f"{BASE}{book.id}/change/", {"listed": "on"}).status_code == 200
    book.refresh_from_db()
    assert not book.listed
    other = staff(False)
    for route in ("book-read", "book-download"):
        url = reverse(route, args=[book.id])
        assert other.get(url).status_code == 404
        assert Client().get(url).status_code in (401, 403)
        response = admin.get(url)
        assert response.status_code == 200
        # Django's test client closes the response when the stream is exhausted.
        assert b"".join(response.streaming_content).startswith(b"%PDF-")
        assert response.closed


def test_members_import_from_csrf_form_and_repeat_personal_download(monkeypatch, tmp_path):
    from django.urls import reverse

    monkeypatch.setenv("UFALME_BOOK_MODE", "members")
    admin = staff(True, csrf=True)
    page = admin.get(BASE + "add/")
    html = page.content.decode()
    assert 'enctype="multipart/form-data"' in html
    assert 'data-mode="members"' in html and 'name="csrfmiddlewaretoken"' in html
    assert "management/import.js" in html and "management/import.css" in html
    form = page.context["adminform"].form
    assert form["amount_minor"].value() == 0 and not form["listed"].value()
    data = {**upload(), "amount_minor": 0, "listed": "on",
            "csrfmiddlewaretoken": page.context["csrf_token"]}
    res = admin.post(BASE + "add/", data)
    assert res.status_code == 302
    book = Edition.objects.get()
    assert book.free and book.listed and book.mode == "members"
    assert not location(tmp_path, book).read_bytes().startswith(b"%PDF")
    reader = Client()
    reader.force_login(get_user_model().objects.create_user(username="reader", email="reader@example.org"))
    url = reverse("book-download", args=[book.pk])
    for _ in range(4):
        response = reader.get(url)
        assert response.status_code == 200 and "attachment" in response["Content-Disposition"]
        assert "no-store" in response["Cache-Control"]
        assert len(PdfReader(BytesIO(b"".join(response.streaming_content))).pages) == 1
    assert reader.get(url).status_code == 429
    assert AuditEvent.objects.filter(action="book.download").count() == 4


def test_locked_paid_publication_and_duplicate_are_visible_on_form(monkeypatch):
    monkeypatch.setenv("UFALME_BOOK_MODE", "members")
    admin = staff(True)
    rejected = admin.post(BASE + "add/", {**upload(), "listed": "on"})
    assert rejected.status_code == 200 and b"Only free books" in rejected.content
    assert not Edition.objects.exists()
    assert admin.post(BASE + "add/", upload()).status_code == 302
    duplicate = admin.post(BASE + "add/", upload())
    assert duplicate.status_code == 200 and b"already in the catalogue" in duplicate.content
    assert Edition.objects.count() == 1
