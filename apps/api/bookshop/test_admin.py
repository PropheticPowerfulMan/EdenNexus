from io import BytesIO
from unittest.mock import MagicMock

import pytest
from cryptography.fernet import Fernet
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Permission
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client
from reportlab.pdfgen.canvas import Canvas


from core.models import AuditEvent
from . import ingest
from .models import Edition
from .storage import BookError, location, read_master

pytestmark = pytest.mark.django_db
BASE = "/admin/bookshop/edition/"


@pytest.fixture(autouse=True)
def environment(monkeypatch, tmp_path):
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
        pdf = Canvas(output, invariant=1)
        pdf.drawString(30, 300, "Private contents")
        pdf.showPage()
        pdf.save()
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
