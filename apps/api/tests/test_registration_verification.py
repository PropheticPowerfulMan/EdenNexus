import re
import secrets
import time
from unittest.mock import patch

import pytest
from django.contrib.auth import get_user_model
from django.core import mail
from django.core.cache import cache
from rest_framework.test import APIClient

from accounts import registration, tasks

pytestmark = pytest.mark.django_db
URL = "/api/v1/auth/register/"
CHALLENGE = {"email_verification_required": True}
PAYLOAD = {
    "email": "Learner@example.test",
    "display_name": "Demo Learner",
    "locale": "fr",
    "password": secrets.token_urlsafe(32),
}


@pytest.fixture(autouse=True)
def require_verification(settings, monkeypatch):
    settings.DEVELOPMENT = True
    monkeypatch.setattr(settings, "EDEN_VERIFY_REGISTRATION_EMAIL", True, raising=False)
    settings.EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
    cache.clear()
    yield
    cache.clear()


def browser():
    client = APIClient(enforce_csrf_checks=True)
    token = client.get("/api/v1/auth/csrf/").data["csrfToken"]
    client.credentials(HTTP_X_CSRFTOKEN=token)
    return client


def post(client, **changes):
    return client.post(URL, {**PAYLOAD, **changes}, format="json")


def issue(client):
    response = post(client)
    assert (response.status_code, response.data) == (202, CHALLENGE)
    message = mail.outbox[-1]
    assert message.to == ["learner@example.test"]
    assert "Confirmez" in message.body and "Confirm your" in message.body
    return re.search(r"\b[0-9]{8}\b", message.body).group()


def refused(response):
    assert (response.status_code, response.data) == (400, CHALLENGE)


def test_verification_is_csrf_session_and_address_bound_then_signs_in():
    assert post(APIClient(enforce_csrf_checks=True)).status_code == 403
    client = browser()
    with patch.object(registration.secrets, "randbelow", return_value=9321):
        code = issue(client)
    assert code == "00009321"
    ticket = client.session[registration.PENDING]
    envelope = cache.get(registration._key(ticket))
    assert b"learner@example.test" not in envelope and code.encode() not in envelope
    refused(post(browser(), email_code=code))
    refused(post(client, email_code=code, email="elsewhere@example.test"))
    refused(post(client, email_code=9321))
    assert not get_user_model().objects.filter(email="learner@example.test").exists()
    response = post(client, email_code=code, email="learner@example.test")
    assert response.status_code == 201
    assert client.session["_auth_user_id"] == str(response.data["id"])
    assert registration.PENDING not in client.session
    assert not registration.verify({registration.PENDING: ticket}, "learner@example.test", code)


def test_preexisting_address_is_indistinguishable_and_receives_no_code():
    get_user_model().objects.create_user(username="original", email="learner@example.test")
    client = browser()
    response = post(client)
    assert (response.status_code, response.data) == (202, CHALLENGE)
    assert not mail.outbox
    refused(post(client, email_code="11110000"))


def test_resend_invalidates_previous_and_limits_delivery_per_address():
    client = browser()
    with patch.object(registration.secrets, "randbelow", side_effect=[1, 2, 3]):
        old = issue(client)
        issue(client)
        refused(post(client, email_code=old))
        issue(client)
    response = post(browser(), email="learner@example.test")
    assert (response.status_code, response.data) == (202, CHALLENGE)
    assert len(mail.outbox) == 3


def test_expired_challenge_cannot_register():
    client = browser()
    code = issue(client)
    with patch("cryptography.fernet.time.time", return_value=time.time() + 601):
        refused(post(client, email_code=code))


def test_five_failed_attempts_exhaust_challenge():
    client = browser()
    code = issue(client)
    wrong = "00000000" if code != "00000000" else "11111111"
    for _ in range(5):
        refused(post(client, email_code=wrong))
    refused(post(client, email_code=code))


def test_production_requires_proof_and_queues_only_opaque_ticket(settings):
    settings.EDEN_VERIFY_REGISTRATION_EMAIL = False
    client = browser()
    with patch.object(registration, "settings", DEVELOPMENT=False, EDEN_VERIFY_REGISTRATION_EMAIL=False), \
            patch.object(tasks.deliver_registration, "apply_async") as queued:
        response = post(client)
    assert (response.status_code, response.data) == (202, CHALLENGE)
    ticket = client.session[registration.PENDING]
    assert re.fullmatch(r"[0-9a-f]{64}", ticket)
    queued.assert_called_once_with(args=(ticket,), argsrepr="(<redacted>,)", expires=600, retry=False)
    assert not mail.outbox
    tasks.deliver_registration(ticket)
    assert len(mail.outbox) == 1


def test_mail_failure_does_not_log_sensitive_provider_response(caplog):
    client = browser()
    with patch.object(registration, "send_mail", side_effect=RuntimeError("confidential provider error")):
        assert post(client).status_code == 202
    assert "Registration mail delivery failed" in caplog.text
    assert "confidential provider error" not in caplog.text
    assert "learner@example.test" not in caplog.text.lower()
