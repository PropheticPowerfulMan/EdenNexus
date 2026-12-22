"""Session-bound enrollment and single-use authentication factors."""
import base64
import hmac
import secrets
import time
from urllib.parse import quote, urlencode

from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings
from django.contrib.auth import login
from django.contrib.sessions.models import Session
from django.core.cache import cache
from django.utils.crypto import constant_time_compare, salted_hmac
from rest_framework.exceptions import Throttled

from .models import AccountSession


PENDING = "eden_mfa_pending"
VERIFIED = "eden_mfa_verified"


def fingerprint(purpose, value):
    return salted_hmac("eden.accounts." + purpose, value, algorithm="sha256").hexdigest()


def limit(purpose, key, maximum=8, seconds=300):
    """Atomic cache increments in addition to DRF source throttling."""
    bucket = "eden:auth:" + fingerprint(purpose, str(key).strip().lower())
    if cache.add(bucket, 1, timeout=seconds):
        return
    try:
        attempts = cache.incr(bucket)
    except ValueError:
        # If the bucket just expired between operations, start a fresh interval.
        if cache.add(bucket, 1, timeout=seconds):
            return
        attempts = cache.incr(bucket)
    if attempts > maximum:
        raise Throttled(wait=seconds)


def cipher():
    return Fernet(settings.EDEN_MFA_KEY)


def encrypted_seed(user, seed):
    return cipher().encrypt(user.pk.bytes + seed).decode("ascii")


def read_seed(user, value, ttl=None):
    try:
        data = cipher().decrypt(value.encode("ascii"), ttl=ttl)
    except (InvalidToken, UnicodeError):
        return None
    if len(data) != 36 or not constant_time_compare(user.pk.bytes, data[:16]):
        return None
    return data[16:]


def prepare(user, session):
    seed = secrets.token_bytes(20)
    session[PENDING] = encrypted_seed(user, seed)
    secret = base64.b32encode(seed).decode("ascii")
    label = "UFALME Group:" + user.email
    query = urlencode({"secret": secret, "issuer": "UFALME Group", "algorithm": "SHA1",
                       "digits": 6, "period": 30}, quote_via=quote)
    return {"secret": secret, "otpauth_uri": f"otpauth://totp/{quote(label, safe='')}?{query}"}


def totp(seed, step):
    # RFC 6238 with the interoperable 6-digit HMAC-SHA1 profile.
    digest = hmac.digest(seed, step.to_bytes(8, "big"), "sha1")
    offset = digest[-1] & 15
    number = int.from_bytes(digest[offset:offset + 4], "big") & 0x7fffffff
    return f"{number % 1_000_000:06d}"


def matched_step(seed, code, last_step=-1):
    if not seed or not (len(code) == 6 and code.isascii() and code.isdigit()):
        return None
    now = int(time.time()) // 30
    matches = [step for step in (now - 1, now, now + 1)
               if step > last_step and constant_time_compare(totp(seed, step), code)]
    return max(matches, default=None)


def recovery_hash(user, code):
    return fingerprint("recovery", f"{user.pk}:{code.replace('-', '').replace(' ', '').upper()}")


def activate(user, session, code):
    seed = read_seed(user, session.get(PENDING, ""), ttl=600)
    step = matched_step(seed, code)
    if step is None:
        return None
    session.pop(PENDING, None)
    user.mfa_secret = encrypted_seed(user, seed)
    user.mfa_last_step = step
    return replace_recovery_codes(user, extra_fields=("mfa_secret", "mfa_last_step"))


def replace_recovery_codes(user, extra_fields=()):
    """Replace all previous codes inside the caller's locked User transaction."""
    raw = [base64.b32encode(secrets.token_bytes(10)).decode("ascii") for _ in range(8)]
    user.mfa_recovery_hashes = [recovery_hash(user, value) for value in raw]
    user.save(update_fields=["mfa_recovery_hashes", *extra_fields])
    return ["-".join(value[i:i + 4] for i in range(0, 16, 4)) for value in raw]


def consume(user, code):
    """Must run inside the caller's locked User transaction."""
    if not user.mfa_enabled or not code:
        return None
    step = matched_step(read_seed(user, user.mfa_secret), code, user.mfa_last_step)
    if step is not None:
        user.mfa_last_step = step
        user.save(update_fields=["mfa_last_step"])
        return "totp"
    digest = recovery_hash(user, code)
    remaining = [value for value in user.mfa_recovery_hashes if not constant_time_compare(value, digest)]
    if len(remaining) == len(user.mfa_recovery_hashes):
        return None
    user.mfa_recovery_hashes = remaining
    user.save(update_fields=["mfa_recovery_hashes"])
    return "recovery"


def revoke_sessions(user):
    rows = AccountSession.objects.filter(user=user).values("session_id")
    Session.objects.filter(pk__in=rows).delete()


def rotate(request, user):
    # The user's other devices and any enrollment in progress must sign in again.
    request.session.flush()
    revoke_sessions(user)
    login(request, user)
    if user.mfa_enabled:
        request.session[VERIFIED] = str(user.pk)
