"""Development payment adapter. Neither a network call nor real funds are involved."""
import hashlib
import hmac
import json
import os
import secrets
import time
from datetime import timedelta
from uuid import uuid4

from django.conf import settings
from django.db import transaction
from django.http import Http404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, ValidationError

from core.models import AuditEvent
from .models import Checkout, SandboxSubscription, WebhookReceipt


# Synthetic USD-cent amounts for local acceptance tests only.
PLANS = {
    "student": 500, "teacher": 900, "educator": 1200, "institution": 5000,
    "enterprise": 15000, "sponsorship": 2500, "donation": 1000,
}
ONE_TIME = {"sponsorship", "donation"}
METHODS = ("card", "mobile_money")
COUPONS = {"UFALME-DEMO": 20, "EDEN-DEMO": 20}
_EPHEMERAL_KEY = secrets.token_bytes(32)


def require_sandbox():
    if not settings.DEVELOPMENT:
        raise Http404


class StrictInput(serializers.Serializer):
    def to_internal_value(self, data):
        if not isinstance(data, dict) or set(data) - set(self.fields):
            raise ValidationError({"non_field_errors": ["Unexpected input. Do not send payment credentials."]})
        return super().to_internal_value(data)


class NewCheckout(StrictInput):
    plan = serializers.ChoiceField(choices=list(PLANS))
    payment_method = serializers.ChoiceField(choices=METHODS)
    idempotency_key = serializers.UUIDField()
    coupon = serializers.ChoiceField(choices=list(COUPONS), required=False, allow_blank=True, default="")

    def validate(self, attrs):
        if attrs["coupon"] and attrs["plan"] in ONE_TIME:
            raise ValidationError("A coupon applies only to subscriptions.")
        return attrs


class Simulation(StrictInput):
    outcome = serializers.ChoiceField(choices=["paid", "failed"])


class Event(StrictInput):
    event_id = serializers.UUIDField()
    checkout_id = serializers.UUIDField()
    outcome = serializers.ChoiceField(choices=["paid", "failed"])
    currency = serializers.CharField(max_length=3)
    amount_minor = serializers.IntegerField(min_value=1)
    payment_method = serializers.ChoiceField(choices=METHODS)


@transaction.atomic
def start_checkout(user, data):
    key = data["idempotency_key"]
    amount = PLANS[data["plan"]] * (100 - COUPONS.get(data["coupon"], 0)) // 100
    values = {k: data[k] for k in ("plan", "coupon", "payment_method")}
    checkout, created = Checkout.objects.get_or_create(
        user=user, idempotency_key=key,
        defaults={**values, "amount_minor": amount, "currency": "USD"},
    )
    if any(getattr(checkout, key) != value for key, value in values.items()):
        raise ValidationError("Checkout key already used with different parameters.")
    if created:
        AuditEvent.objects.create(actor=user, action="sandbox.checkout", object_id=str(checkout.pk))
    return checkout, created


class LocalSandbox:
    """Both the simulator and the webhook endpoint use the same verification path."""

    @staticmethod
    def signature(timestamp, raw):
        require_sandbox()
        configured = os.environ.get("EDEN_SANDBOX_WEBHOOK_KEY", "").encode()
        if configured and len(configured) < 32:
            raise PermissionDenied("Sandbox key is too short.")
        key = configured or _EPHEMERAL_KEY
        return hmac.new(key, timestamp.encode("ascii") + b"." + raw, hashlib.sha256).hexdigest()

    def simulate(self, checkout, outcome):
        raw = json.dumps({
            "event_id": str(uuid4()), "checkout_id": str(checkout.pk),
            "amount_minor": checkout.amount_minor, "currency": checkout.currency,
            "payment_method": checkout.payment_method, "outcome": outcome,
        }, separators=(",", ":")).encode()
        timestamp = str(int(time.time()))
        return self.accept(raw, timestamp, self.signature(timestamp, raw))

    def accept(self, raw, timestamp, signature):
        require_sandbox()
        if (len(raw) > 2048 or len(timestamp) != 10 or not timestamp.isascii() or not timestamp.isdigit()
                or abs(int(time.time()) - int(timestamp)) > 300 or len(signature) != 64
                or not signature.isascii() or not hmac.compare_digest(signature, self.signature(timestamp, raw))):
            raise PermissionDenied("Invalid or expired sandbox signature.")
        try:
            payload = json.loads(raw)
        except (ValueError, UnicodeError) as exc:
            raise ValidationError("Invalid event.") from exc
        event = Event(data=payload)
        event.is_valid(raise_exception=True)
        return settle(event.validated_data, hashlib.sha256(raw).hexdigest())


@transaction.atomic
def settle(event, digest):
    try:
        checkout = Checkout.objects.select_for_update().get(pk=event["checkout_id"])
    except Checkout.DoesNotExist as exc:
        raise ValidationError("Unknown checkout.") from exc
    if any(event[k] != getattr(checkout, k) for k in ("currency", "amount_minor", "payment_method")):
        raise ValidationError("Checkout details differ.")
    receipt, created = WebhookReceipt.objects.get_or_create(
        event_id=event["event_id"], defaults={"checkout": checkout, "payload_digest": digest}
    )
    if not created:
        if receipt.payload_digest != digest or receipt.checkout_id != checkout.pk:
            raise ValidationError("Event ID conflict.")
        return checkout
    if checkout.state != Checkout.State.OPEN:
        if checkout.state != event["outcome"]:
            raise ValidationError("A settled checkout cannot change state.")
        return checkout
    checkout.state = event["outcome"]
    checkout.settled_at = timezone.now()
    checkout.save(update_fields=["state", "settled_at"])
    if checkout.state == Checkout.State.PAID and checkout.plan not in ONE_TIME:
        SandboxSubscription.objects.create(checkout=checkout, expires_at=checkout.settled_at + timedelta(days=30))
    AuditEvent.objects.create(actor=checkout.user, action="sandbox." + checkout.state, object_id=str(checkout.pk))
    return checkout
