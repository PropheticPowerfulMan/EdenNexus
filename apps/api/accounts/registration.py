"""Short-lived, browser-bound registration challenges. Never queue contact data."""
import os
import base64
import json
import re
import secrets

from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.mail import send_mail
from django.utils.crypto import constant_time_compare, salted_hmac
from rest_framework.exceptions import Throttled

from . import factors

TTL = 600
PENDING = "eden_registration"


def invitation_mode():
    return os.getenv("UFALME_REGISTRATION_MODE") == "invitation"


def invitation_key(email):
    return "ufalme:invite:" + salted_hmac("invite", email, algorithm="sha256").hexdigest()


def invite(email):
    ticket = secrets.token_hex(32)
    code = f"{secrets.randbelow(100_000_000):08d}"
    cache.set(invitation_key(email), (ticket, salted_hmac(ticket, code, algorithm="sha256").hexdigest()), TTL)
    return code


def redeem(email, code):
    pending = cache.get(invitation_key(email))
    if not pending or not isinstance(code, str) or not re.fullmatch("[0-9]{8}", code):
        return False
    ticket, expected = pending
    factors.limit("invitation-proof", ticket, maximum=5, seconds=TTL)
    supplied = salted_hmac(ticket, code, algorithm="sha256").hexdigest()
    return constant_time_compare(expected, supplied) and cache.add("ufalme:used:" + ticket, 1, timeout=TTL)


def requires_confirmation():
    if os.getenv("UFALME_REGISTRATION_MODE") == "direct":
        return False
    return invitation_mode() or not settings.DEVELOPMENT or getattr(settings, "EDEN_VERIFY_REGISTRATION_EMAIL", False)


def _cipher():
    key = salted_hmac("eden-registration-envelope", b"v1", algorithm="sha256").digest()
    return Fernet(base64.urlsafe_b64encode(key))


def _key(ticket):
    return f"eden:registration:{ticket}"


def _read(ticket):
    envelope = cache.get(_key(ticket))
    if envelope:
        try:
            return json.loads(_cipher().decrypt(envelope, ttl=TTL))
        except InvalidToken:
            pass
    return None


def issue(session, email):
    from .tasks import deliver_registration

    try:
        factors.limit("registration-send", email, maximum=3, seconds=1800)
    except Throttled:
        # Do not reveal whether this address was recently used.
        return True
    previous = session.pop(PENDING, None)
    if previous:
        cache.delete(_key(previous))
    ticket = secrets.token_hex(32)
    code = f"{secrets.randbelow(100_000_000):08d}"
    encrypted = _cipher().encrypt(json.dumps([email, code]).encode())
    cache.set(_key(ticket), encrypted, timeout=TTL)
    try:
        if settings.DEVELOPMENT:
            deliver_registration(ticket)
        else:
            deliver_registration.apply_async(
                args=(ticket,), argsrepr="(<redacted>,)", expires=TTL, retry=False
            )
    except Exception:
        cache.delete(_key(ticket))
        return False
    session[PENDING] = ticket
    return True


def deliver(ticket):
    challenge = _read(ticket)
    if not challenge:
        return
    email, code = challenge
    if get_user_model().objects.filter(email__iexact=email).exists():
        cache.delete(_key(ticket))
        return
    send_mail(
        "UFALME Group • Vérification / Verification",
        f"Code UFALME Group: {code}\n\n"
        "Confirmez votre inscription dans le même navigateur dans les 10 minutes. "
        "Ne communiquez ce code à personne. Si vous n’avez rien demandé, ignorez ce message.\n\n"
        "Confirm your registration in the same browser within 10 minutes. "
        "Never share this code. If you did not request it, ignore this message.",
        settings.DEFAULT_FROM_EMAIL, [email],
    )


def verify(session, email, code):
    ticket = session.get(PENDING)
    if not ticket:
        return False
    try:
        factors.limit("registration-proof", ticket, maximum=5, seconds=TTL)
    except Throttled:
        cache.delete(_key(ticket))
        session.pop(PENDING, None)
        return False
    challenge = _read(ticket)
    if not challenge or not isinstance(code, str) or not re.fullmatch(r"[0-9]{8}", code):
        return False
    target, expected = challenge
    if not constant_time_compare(target, email) or not constant_time_compare(expected, code):
        return False
    # Shared Redis add is atomic even across simultaneous POSTs on separate workers.
    if not cache.add(f"eden:registration-used:{ticket}", 1, timeout=TTL):
        return False
    cache.delete(_key(ticket))
    session.pop(PENDING, None)
    return True
