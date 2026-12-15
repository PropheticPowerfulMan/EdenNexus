import json
import os
import time
import uuid

import pytest
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.db import connection
from rest_framework.test import APIClient

from core.models import AuditEvent
from .models import Checkout, SandboxSubscription, WebhookReceipt
from .provider import LocalSandbox


pytestmark = pytest.mark.django_db
BASE = "/api/v1/billing/"


def account(name):
    client = APIClient()
    user = get_user_model().objects.create_user(username=name, email=name + "@example.test")
    client.force_authenticate(user)
    return client


@pytest.fixture
def buyer():
    return account("buyer")


@pytest.fixture
def params():
    return {"plan": "teacher", "payment_method": "mobile_money", "idempotency_key": str(uuid.uuid4())}


def start(client, params):
    response = client.post(BASE, params, format="json")
    assert response.status_code == 201, response.content
    return response.data["id"]


def simulate(client, key, outcome="paid"):
    return client.post(f"{BASE}{key}/simulate/", {"outcome": outcome}, format="json")


def signed_event(client, event, offset=0, corrupt=False):
    timestamp = str(int(time.time()) + offset)
    raw = json.dumps(event).encode()
    signature = LocalSandbox.signature(timestamp, raw)
    return client.post(
        BASE + "webhook/", raw + b" " if corrupt else raw, content_type="application/json",
        HTTP_X_EDEN_TIMESTAMP=timestamp, HTTP_X_EDEN_SIGNATURE=signature,
    )


@pytest.fixture
def event(buyer, params):
    return {
        "checkout_id": start(buyer, params), "event_id": str(uuid.uuid4()), "amount_minor": 900,
        "currency": "USD", "payment_method": "mobile_money", "outcome": "paid",
    }


def test_no_live_payment_paths(settings, buyer, params):
    key = start(buyer, params)
    if os.environ.get("EDEN_POSTGRES_CHECKS") == "1":
        # Production requests reject the schema owner. Use the CI web role
        # inside pytest-django's rolled-back test transaction.
        assert connection.vendor == "postgresql" and connection.in_atomic_block
        with connection.cursor() as cursor:
            cursor.execute("SELECT current_database(), current_user")
            assert cursor.fetchone() == ("test_eden_ci", "eden_ci")
            call_command("grant_runtime_access", role="eden_runtime")
            cursor.execute("SET LOCAL ROLE eden_runtime")
    settings.DEVELOPMENT = False
    assert buyer.get(BASE).status_code == 404
    assert buyer.post(BASE, params, format="json").status_code == 404
    assert simulate(buyer, key).status_code == 404
    assert APIClient().post(BASE + "webhook/", {}, format="json").status_code == 404
    if os.environ.get("EDEN_POSTGRES_CHECKS") == "1":
        # Only the test owner may inspect sandbox tables after the guarded requests.
        with connection.cursor() as cursor:
            cursor.execute("RESET ROLE")
    assert not SandboxSubscription.objects.exists()


def test_replay_safe_checkout_coupon_and_no_sensitive_fields(buyer, params):
    assert APIClient().post(BASE, params, format="json").status_code == 403
    for invalid in [{"amount_minor": 1}, {"card_number": "do not store"}, {"coupon": "invalid"},
                    {"plan": "unknown"}, {"state": "paid"}, {"payment_method": "untrusted"}]:
        assert buyer.post(BASE, {**params, **invalid}, format="json").status_code == 400
    params["coupon"] = "EDEN-DEMO"
    key = start(buyer, params)
    repeated = buyer.post(BASE, params, format="json")
    assert repeated.status_code == 200 and repeated.data["id"] == key
    assert Checkout.objects.get().amount_minor == 720
    assert buyer.post(BASE, {**params, "plan": "student"}, format="json").status_code == 400
    assert buyer.get(BASE).data["current_plan"] == "free"


def test_history_and_simulation_are_owner_only(buyer, params):
    key = start(buyer, params)
    other = account("other")
    assert other.get(BASE).data["count"] == 0
    assert simulate(other, key).status_code == 404
    assert simulate(buyer, key).status_code == 200
    assert buyer.get(BASE).data["current_plan"] == "teacher"
    assert other.get(BASE).data["current_plan"] == "free"
    assert not get_user_model().objects.get(username="buyer").has_perm("teachers.add_revision")
    assert simulate(buyer, key, "failed").status_code == 400
    assert SandboxSubscription.objects.count() == 1


def test_unsigned_expired_modified_or_mismatched_events_are_rejected(event):
    client = APIClient()
    assert client.post(BASE + "webhook/", event, format="json").status_code == 403
    for offset in [-360, 360]:
        assert signed_event(client, event, offset=offset).status_code == 403
    assert signed_event(client, event, corrupt=True).status_code == 403
    for mismatch in [{"amount_minor": 1}, {"currency": "EUR"}, {"payment_method": "card"}]:
        assert signed_event(client, {**event, **mismatch}).status_code == 400
    assert Checkout.objects.get().state == "open"
    assert not WebhookReceipt.objects.exists()


def test_duplicate_and_conflicting_events_do_not_grant_twice(event):
    client = APIClient()
    for _ in range(2):
        assert signed_event(client, event).status_code == 204
    assert WebhookReceipt.objects.count() == 1
    assert signed_event(client, {**event, "outcome": "failed"}).status_code == 400
    assert signed_event(client, {**event, "event_id": str(uuid.uuid4())}).status_code == 204
    assert SandboxSubscription.objects.count() == 1
    assert AuditEvent.objects.filter(action="sandbox.paid").count() == 1


@pytest.mark.parametrize(("plan", "outcome"), [("student", "failed"), ("sponsorship", "paid"), ("donation", "paid")])
def test_failed_and_one_time_events_do_not_create_subscriptions(buyer, params, plan, outcome):
    params.update(plan=plan, payment_method="card")
    assert simulate(buyer, start(buyer, params), outcome).status_code == 200
    assert buyer.get(BASE).data["current_plan"] == "free"
    assert not SandboxSubscription.objects.exists()
