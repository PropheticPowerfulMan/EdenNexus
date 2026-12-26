"""Hosted Checkout. Only a verified event can fulfil an order outside local simulations."""
import hashlib
import json
import os
from datetime import timedelta
from uuid import UUID

import stripe
from django.conf import settings
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError

from core.models import AuditEvent
from .models import Order, Receipt


class Unavailable(APIException):
    status_code = 503
    default_detail = "Book service unavailable."


def mode():
    selected = os.getenv("UFALME_BOOK_MODE", "off")
    if selected == "members":
        return selected
    if selected == "sandbox" and settings.DEVELOPMENT:
        return selected
    if selected not in ("stripe_test", "stripe_live"):
        return None
    live = selected == "stripe_live"
    if live and settings.DEVELOPMENT:
        return None
    key = os.getenv("UFALME_STRIPE_KEY", "")
    secret = os.getenv("UFALME_STRIPE_WEBHOOK_SECRET", "")
    if (key.startswith("sk_live_" if live else "sk_test_") and len(key) >= 24
            and secret.startswith("whsec_") and len(secret) >= 24):
        return selected
    return None


def catalogue_modes():
    """Free member books survive enabling live sales. Test catalogues stay separate."""
    current = mode()
    if current == "stripe_live":
        return ("stripe_live", "members")
    return (current,) if current else ()


def client():
    if mode() not in ("stripe_test", "stripe_live"):
        raise Unavailable()
    return stripe.StripeClient(
        os.environ["UFALME_STRIPE_KEY"],
        http_client=stripe.RequestsClient(timeout=8), max_network_retries=0,
    ).v1


def set_state(order, state):
    order.state = state
    order.save(update_fields=["state", "changed_at", "payment_id"])
    AuditEvent.objects.create(actor_id=order.user_id, action="book." + state, object_id=str(order.pk))


def begin(order):
    edition = order.edition
    if edition.free or edition.mode != mode() or order.state != Order.State.OPEN:
        raise ValidationError("Order unavailable.")
    if edition.mode == "sandbox":
        set_state(order, Order.State.PAID)
        return {"status": "paid"}
    try:
        sessions = client().checkout.sessions
        if order.session_id:
            session = sessions.retrieve(order.session_id)
        else:
            if timezone.now() - order.created_at >= timedelta(hours=23):
                raise ValidationError("Old order. Contact the publisher for reconciliation.")
            metadata = {"ufalme_order": str(order.id)}
            target = settings.EDEN_WEB_ORIGIN + "/publishing/"
            session = sessions.create(
                params={
                    "mode": "payment", "payment_method_types": ["card"],
                    "line_items": [{"quantity": 1, "price_data": {
                        "currency": edition.currency.lower(), "unit_amount": edition.amount_minor,
                        "product_data": {"name": edition.title},
                    }}],
                    "metadata": metadata, "payment_intent_data": {"metadata": metadata},
                    "client_reference_id": str(order.pk),
                    "success_url": target + "?payment=return", "cancel_url": target,
                    "adaptive_pricing": {"enabled": False},
                },
                options={"idempotency_key": "ufalme-" + str(order.pk)},
            )
            order.session_id = session.id
            order.save(update_fields=["session_id", "changed_at"])
        if session.status == "expired":
            set_state(order, Order.State.EXPIRED)
            return {"status": "expired"}
        if session.status == "complete":
            return {"status": "pending"}
        if (session.livemode != (edition.mode == "stripe_live")
                or session.amount_total != edition.amount_minor or session.currency != edition.currency.lower()
                or not session.url or not session.url.startswith("https://checkout.stripe.com/")):
            raise Unavailable()
        return {"status": "open", "url": session.url}
    except stripe.StripeError as exc:
        raise Unavailable() from exc


CHECKOUT_EVENTS = {"checkout.session.completed", "checkout.session.expired"}
REVOCATIONS = {"charge.refunded", "charge.dispute.created"}


def receive(raw, signature):
    if mode() not in ("stripe_test", "stripe_live"):
        raise Unavailable()
    if len(raw) > 256 * 1024 or not signature:
        raise PermissionDenied()
    try:
        stripe.Webhook.construct_event(raw, signature, os.environ["UFALME_STRIPE_WEBHOOK_SECRET"], tolerance=300)
        event = json.loads(raw)
        if event["livemode"] is not (mode() == "stripe_live"):
            raise PermissionDenied()
        kind = event["type"]
        if kind not in CHECKOUT_EVENTS | REVOCATIONS:
            return
        item = event["data"]["object"]
        payment_id = item.get("payment_intent")
        if kind in REVOCATIONS:
            if not payment_id:
                return
            # Resolve ownership even if a dispute/refund arrives before checkout completion.
            metadata = client().payment_intents.retrieve(payment_id).metadata.to_dict()
        else:
            metadata = item["metadata"]
        reference = metadata.get("ufalme_order")
        if reference:
            apply_event(UUID(reference), event["id"], hashlib.sha256(raw).hexdigest(), kind, item, payment_id)
    except stripe.SignatureVerificationError as exc:
        raise PermissionDenied() from exc
    except stripe.StripeError as exc:
        raise Unavailable() from exc
    except (ValueError, KeyError, TypeError, AttributeError) as exc:
        raise ValidationError("Malformed event.") from exc


@transaction.atomic
def apply_event(reference, event_id, digest, kind, item, payment_id):
    try:
        order = Order.objects.select_for_update(of=("self",)).select_related("edition").get(
            id=reference, edition__mode=mode(),
        )
    except Order.DoesNotExist as exc:
        raise ValidationError("Unknown order.") from exc
    receipt, created = Receipt.objects.get_or_create(
        event_id=event_id, defaults={"digest": digest, "order": order},
    )
    if not created:
        if receipt.digest != digest or receipt.order_id != order.id:
            raise ValidationError("Event conflict.")
        return
    if order.payment_id and order.payment_id != payment_id:
        raise ValidationError("Payment mismatch.")
    if kind in REVOCATIONS:
        if order.state != Order.State.REVOKED:
            order.payment_id = payment_id
            set_state(order, Order.State.REVOKED)
        return
    if (not order.session_id or order.session_id != item["id"]
            or item["client_reference_id"] != str(order.pk) or item["mode"] != "payment"
            or item["amount_total"] != order.edition.amount_minor
            or item["currency"] != order.edition.currency.lower()):
        raise ValidationError("Order mismatch.")
    if order.state != Order.State.OPEN:
        return
    if kind == "checkout.session.expired":
        set_state(order, Order.State.EXPIRED)
    elif item["payment_status"] == "paid" and item["status"] == "complete" and payment_id:
        order.payment_id = payment_id
        set_state(order, Order.State.PAID)
    else:
        raise ValidationError("Payment unconfirmed.")
