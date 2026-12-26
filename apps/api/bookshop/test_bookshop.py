import hashlib
import hmac
import json
import os
import time
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import Mock
from uuid import uuid4

import pytest
from cryptography.fernet import Fernet
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.management import call_command
from django.core.management.base import CommandError
from django.db import IntegrityError, transaction
from pypdf import PdfReader, PdfWriter
from rest_framework.test import APIClient

from core.models import AuditEvent
from . import provider, views
from .models import Edition, Order, Receipt
from .storage import BookError, location, stamp, vault

pytestmark = pytest.mark.django_db
BASE = "/api/v1/bookshop/"


def customer(name):
    client = APIClient()
    user = get_user_model().objects.create_user(username=name, email=name + "@example.test")
    client.force_authenticate(user)
    return client


@pytest.fixture
def buyer():
    return customer("buyer")


@pytest.fixture(autouse=True)
def config(monkeypatch, tmp_path):
    cache.clear()
    monkeypatch.setenv("UFALME_BOOK_ROOT", str(tmp_path))
    monkeypatch.setenv("UFALME_BOOK_MODE", "sandbox")
    monkeypatch.setenv("UFALME_BOOK_KEY", Fernet.generate_key().decode())
    monkeypatch.setenv("UFALME_STRIPE_KEY", "sk_test_" + uuid4().hex)
    monkeypatch.setenv("UFALME_STRIPE_WEBHOOK_SECRET", "whsec_" + uuid4().hex)
    yield
    cache.clear()


def publish(tmp_path, amount=700):
    source = tmp_path / "fixture.pdf"
    writer = PdfWriter()
    writer.add_blank_page(width=240, height=320)
    writer.add_blank_page(width=595, height=842)
    writer.write(source)
    call_command(
        "import_book", str(source), "--approved", "--amount-minor", str(amount), "--currency", "EUR",
        "--language", "fr", "--title", "Document test",
    )
    return Edition.objects.get()


def order(buyer, book):
    response = buyer.post(f"{BASE}{book.id}/order/")
    assert response.status_code == 200, response.content
    return f"{BASE}orders/{response.data['id']}/checkout/"


def test_local_private_delivery_and_repeated_downloads(buyer, tmp_path):
    book = publish(tmp_path)
    encrypted = location(vault()[0], book).read_bytes()
    assert b"%PDF-" not in encrypted
    public = APIClient()
    path = f"{BASE}{book.pk}/download/"
    assert public.get(BASE).data["results"][0]["access"] is None
    assert public.post(f"{BASE}{book.pk}/order/").status_code == 403
    assert public.get(path).status_code == 403
    assert buyer.post(f"{BASE}{book.pk}/order/", {"amount_minor": 1}, format="json").status_code == 400
    checkout = order(buyer, book)
    assert order(buyer, book) == checkout
    assert buyer.get(path).status_code == 404
    other = customer("other")
    assert other.post(checkout).status_code == 404
    assert buyer.post(checkout, {"card": "never accepted"}, format="json").status_code == 400
    for _ in range(2):
        assert buyer.post(checkout).data["status"] == "paid"
    assert Order.objects.count() == 1
    assert other.get(path).status_code == 404
    assert other.post(order(other, book)).data["status"] == "paid"
    assert Order.objects.count() == 2
    book.listed = False
    book.save()
    assert public.get(BASE).data["count"] == 0
    assert buyer.get(BASE).data["results"][0]["access"] == "paid"
    for client in [buyer, buyer, other]:
        result = client.get(path)
        assert result.status_code == 200
        assert "attachment" in result["Content-Disposition"]
        assert "no-store" in result["Cache-Control"]
        reader = PdfReader(BytesIO(b"".join(result.streaming_content)))
        licence = Order.objects.get(user=client.handler._force_user).id.hex
        assert len(reader.pages) == 2
        for page in reader.pages:
            assert licence in page.extract_text()
            assert "@example.test" not in page.extract_text()
    assert buyer.get(path, HTTP_SEC_FETCH_SITE="cross-site").status_code == 404


def test_narrow_stamp_spacing_and_reference_format():
    for invalid in ["f" * 31, "f" * 33, "g" * 32, "0" * 31 + ")"]:
        with pytest.raises(BookError):
            stamp(invalid, 240)
    page = stamp("f" * 32, 240)
    operators = {op: values for values, op in page.get_contents().operations}
    label = str(operators[b"Tj"][0])
    assert label == "UFALME Group   |   Licence " + "f" * 32
    offset = float(operators[b"Td"][0])
    advance = len(label) * float(operators[b"Tf"][1]) * 0.6 * float(operators[b"Tz"][0]) / 100
    assert offset >= 5.99 and offset + advance <= 234.01


def delivered_pdf(result, disposition):
    assert result.status_code == 200
    assert result["Content-Type"] == "application/pdf"
    assert result["Content-Disposition"].startswith(disposition + ";")
    assert result["Cache-Control"] == "no-store, private"
    assert result["Cross-Origin-Resource-Policy"] == "same-origin"
    contents = b"".join(result.streaming_content)
    assert len(contents) == int(result["Content-Length"])
    return PdfReader(BytesIO(contents))


def test_member_access_without_checkout_or_stripe(monkeypatch, buyer, tmp_path):
    monkeypatch.setenv("UFALME_BOOK_MODE", "members")
    monkeypatch.delenv("UFALME_STRIPE_KEY")
    monkeypatch.delenv("UFALME_STRIPE_WEBHOOK_SECRET")
    with pytest.raises(CommandError):
        publish(tmp_path)
    book = publish(tmp_path, amount=0)
    assert book.mode == "members" and book.free and book.amount_minor == 0
    read = f"{BASE}{book.pk}/read/"
    download = f"{BASE}{book.pk}/download/"
    guest = APIClient()
    listing = guest.get(BASE).data["results"][0]
    assert listing["free"] and listing["listed"] and not listing["access"]
    assert guest.get(read).status_code == guest.get(download).status_code == 403
    assert buyer.get(BASE).data["results"][0]["access"] == "member"
    assert buyer.post(f"{BASE}{book.pk}/order/").status_code == 404
    assert not Order.objects.exists()

    members = [buyer, customer("second")]
    tokens = set()
    for user in members:
        pdf = delivered_pdf(user.get(read, HTTP_ACCEPT="application/pdf"), "inline")
        token = pdf.metadata.subject.rsplit(" ", 1)[-1]
        actor = user.handler._force_user
        assert token != actor.pk.hex and token != book.id.hex
        assert AuditEvent.objects.filter(
            action="book.read", actor=actor, object_id=f"{book.id.hex}:{token}",
        ).exists()
        assert all(token in page.extract_text() for page in pdf.pages)
        tokens.add(token)
    assert len(tokens) == 2
    delivered_pdf(buyer.get(download), "attachment")
    assert buyer.get(read, HTTP_SEC_FETCH_SITE="cross-site").status_code == 404
    book.listed = False
    book.save(update_fields=["listed"])
    assert not buyer.get(BASE).data["results"]
    assert buyer.get(read).status_code == members[1].get(download).status_code == 404
    assert not Order.objects.exists()


def test_member_access_isolated_and_price_cannot_be_downgraded(monkeypatch, buyer, tmp_path):
    book = publish(tmp_path)
    with pytest.raises(CommandError, match="already in the catalogue"):
        publish(tmp_path, amount=0)
    with pytest.raises(IntegrityError), transaction.atomic():
        Edition.objects.filter(pk=book.pk).update(amount_minor=0)
    book.refresh_from_db()
    assert not book.free and book.amount_minor == 700
    monkeypatch.setenv("UFALME_BOOK_MODE", "members")
    assert buyer.get(BASE).data["count"] == 0
    assert buyer.get(f"{BASE}{book.pk}/read/").status_code == 404
    monkeypatch.setenv("UFALME_BOOK_MODE", "off")
    assert buyer.get(BASE).data["count"] == 0


def test_download_rechecks_member_entitlement_during_render(tmp_path, buyer, monkeypatch):
    book = publish(tmp_path, amount=0)
    original = views.personalize

    def retire(reader, reference):
        Edition.objects.filter(pk=book.pk).update(listed=False)
        return original(reader, reference)

    monkeypatch.setattr(views, "personalize", retire)
    assert buyer.get(f"{BASE}{book.pk}/download/").status_code == 404
    assert not AuditEvent.objects.filter(action="book.download").exists()


def test_members_collection_survives_live_sales_but_not_test_modes(monkeypatch, buyer, tmp_path):
    monkeypatch.setenv("UFALME_BOOK_MODE", "members")
    free = publish(tmp_path, amount=0)
    path = f"{BASE}{free.pk}/read/"
    for inactive in ["off", "sandbox", "stripe_test"]:
        monkeypatch.setenv("UFALME_BOOK_MODE", inactive)
        assert not buyer.get(BASE).data["results"]
    # Only exercise the catalogue selection policy. Keep the database and
    # all network services in the isolated test environment.
    monkeypatch.setattr(provider, "settings", SimpleNamespace(DEVELOPMENT=False))
    monkeypatch.setenv("UFALME_BOOK_MODE", "stripe_live")
    monkeypatch.setenv("UFALME_STRIPE_KEY", "sk_live_" + uuid4().hex)
    assert buyer.get(BASE).data["results"][0]["access"] == "member"
    delivered_pdf(buyer.get(path), "inline")
    with pytest.raises(CommandError, match="already in the catalogue"):
        publish(tmp_path, amount=100)


def test_paid_reader_requires_confirmation_and_survives_sales_pause(buyer, tmp_path):
    book = publish(tmp_path)
    path = f"{BASE}{book.pk}/read/"
    checkout = order(buyer, book)
    assert buyer.get(path).status_code == 404
    assert buyer.post(checkout).data["status"] == "paid"
    book.listed = False
    book.save(update_fields=["listed"])
    assert customer("other").get(path).status_code == 404
    view = delivered_pdf(buyer.get(path), "inline")
    offline = delivered_pdf(buyer.get(f"{BASE}{book.pk}/download/"), "attachment")
    assert view.metadata.subject == offline.metadata.subject
    sale = Order.objects.get()
    assert sale.pk.hex in view.metadata.subject
    provider.set_state(sale, Order.State.REVOKED)
    assert buyer.get(path).status_code == 404


def test_disabled_and_environment_boundaries(settings, monkeypatch, buyer, tmp_path):
    book = publish(tmp_path)
    checkout = order(buyer, book)
    monkeypatch.setenv("UFALME_BOOK_MODE", "off")
    assert buyer.get(BASE).data["count"] == 0
    assert buyer.post(checkout).status_code == 404
    monkeypatch.setenv("UFALME_BOOK_MODE", "stripe_test")
    assert buyer.post(checkout).status_code == 404
    monkeypatch.setenv("UFALME_BOOK_MODE", "stripe_live")
    monkeypatch.setenv("UFALME_STRIPE_KEY", "sk_live_" + uuid4().hex)
    assert provider.mode() is None
    monkeypatch.setenv("UFALME_BOOK_MODE", "sandbox")
    settings.DEVELOPMENT = False
    assert provider.mode() is None


def test_invalid_and_tampered_master(tmp_path, buyer, monkeypatch):
    book = publish(tmp_path)
    with pytest.raises(CommandError):
        call_command(
            "import_book", str(tmp_path / "fixture.pdf"), "--approved", "--amount-minor", "700",
            "--currency", "EUR", "--language", "fr", "--title", "Test",
        )
    checkout = order(buyer, book)
    root, old_cipher = vault()
    with monkeypatch.context() as changed:
        changed.setenv("UFALME_BOOK_KEY", Fernet.generate_key().decode())
        assert buyer.post(checkout).status_code == 503
        assert Order.objects.get().state == "open"
    assert buyer.post(checkout).data["status"] == "paid"
    for damaged in [b"not encrypted", old_cipher.encrypt(b"another file")]:
        location(root, book).write_bytes(damaged)
        assert buyer.get(f"{BASE}{book.pk}/download/").status_code == 503


@pytest.fixture
def stripe_order(buyer, tmp_path, monkeypatch):
    monkeypatch.setenv("UFALME_BOOK_MODE", "stripe_test")
    sdk = Mock()
    original_client = provider.client()
    assert original_client.checkout.sessions
    monkeypatch.setattr(provider, "client", lambda: sdk)
    book = publish(tmp_path)
    checkout = order(buyer, book)
    current = Order.objects.get()
    metadata = {"ufalme_order": str(current.id)}
    sdk.payment_intents.retrieve.return_value.metadata.to_dict.return_value = metadata
    sessions = sdk.checkout.sessions
    session = SimpleNamespace(
        id="cs_test_123", status="open", amount_total=700, currency="eur", livemode=False,
        url="https://checkout.stripe.com/c/pay/example",
    )
    sessions.create.return_value = sessions.retrieve.return_value = session
    assert buyer.post(checkout).data["url"] == session.url
    assert buyer.post(checkout).data["url"] == session.url
    assert sessions.create.call_count == 1
    assert sessions.create.call_args.kwargs["options"]["idempotency_key"] == "ufalme-" + str(current.id)
    assert sessions.create.call_args.kwargs["params"]["line_items"][0]["price_data"]["unit_amount"] == 700
    return {
        "id": "evt_" + uuid4().hex, "object": "event", "livemode": False,
        "type": "checkout.session.completed",
        "data": {"object": {
            "object": "checkout.session", "id": session.id, "amount_total": 700, "currency": "eur",
            "client_reference_id": str(current.id), "payment_intent": "pi_test_123", "metadata": metadata,
            "mode": "payment", "payment_status": "paid", "status": "complete",
        }},
    }


def send(event, delay=0, changed=False):
    raw = json.dumps(event).encode()
    now = str(int(time.time()) - delay)
    secret = os.environ["UFALME_STRIPE_WEBHOOK_SECRET"]
    signature = hmac.new(secret.encode(), now.encode() + b"." + raw, hashlib.sha256).hexdigest()
    return APIClient().post(
        BASE + "webhook/", raw + b" " if changed else raw, content_type="application/json",
        HTTP_STRIPE_SIGNATURE=f"t={now},v1={signature}",
    ).status_code


def test_unconfirmed_order_and_inconsistent_receipts(stripe_order, buyer):
    assert send(stripe_order, changed=True) == 403
    assert send(stripe_order, delay=360) == 403
    assert send({**stripe_order, "livemode": True}) == 403
    for invalid in [{"amount_total": 2}, {"currency": "usd"}, {"id": "wrong"}, {"payment_status": "unpaid"}]:
        assert send({**stripe_order, "data": {"object": {**stripe_order["data"]["object"], **invalid}}}) == 400
    assert not Receipt.objects.exists()
    assert buyer.get(f"{BASE}{Edition.objects.get().pk}/download/").status_code == 404


@pytest.mark.parametrize("reason", ["charge.refunded", "charge.dispute.created"])
@pytest.mark.parametrize("early", [False, True])
def test_settlement_idempotence_and_reversals(stripe_order, buyer, reason, early):
    path = f"{BASE}{Edition.objects.get().pk}/download/"
    if not early:
        assert send(stripe_order) == send(stripe_order) == 204
        assert Receipt.objects.count() == 1
        assert buyer.get(path).status_code == 200
    reversal = {
        **stripe_order, "type": reason, "id": "evt_" + uuid4().hex,
        "data": {"object": {"object": "charge", "payment_intent": "pi_test_123"}},
    }
    assert send(reversal) == send(reversal) == 204
    assert send({**stripe_order, "id": "evt_" + uuid4().hex}) == 204
    assert Order.objects.get().state == "revoked"
    assert buyer.get(path).status_code == 404
