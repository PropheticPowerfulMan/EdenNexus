"""Validate provider boundaries before Django opens any network connections."""
import base64
import hashlib
import ipaddress
import os
import re
from urllib.parse import urlsplit

from cryptography.fernet import Fernet


def secure_origin(value, hosts):
    try:
        parts = urlsplit(value)
        return (parts.scheme == "https" and parts.hostname in hosts
                and not parts.username and not parts.password and not parts.path
                and not parts.query and not parts.fragment and "@" not in value
                and parts.port != 0 and not any(c.isspace() for c in value))
    except ValueError:
        return False


def runtime_settings(dev, secret, journal, hosts, origins, redis):
    mfa = os.getenv("EDEN_MFA_KEY", "")
    if not mfa and dev:
        mfa = base64.urlsafe_b64encode(hashlib.sha256(("eden-mfa:" + secret).encode()).digest()).decode()
    if not mfa:
        raise RuntimeError("EDEN_MFA_KEY is required outside development")
    old = [v.strip() for v in os.getenv("JOURNAL_PREVIOUS_KEYS", "").split(",") if v.strip()]
    if old and not journal:
        raise RuntimeError("A primary journal key is required for key rotation")
    keys = [mfa, *old] + ([journal] if journal else [])
    for key in keys:
        try:
            Fernet(key.encode("ascii"))
            if not re.fullmatch(r"[A-Za-z0-9_-]{43}=", key):
                raise ValueError()
        except (ValueError, TypeError, UnicodeError):
            raise RuntimeError("Journal and MFA keys must be valid Fernet keys") from None
    if len({base64.urlsafe_b64decode(k) for k in keys}) != len(keys) or secret in keys:
        raise RuntimeError("Use distinct MFA, journal and Django secrets")

    origin = os.getenv("EDEN_WEB_ORIGIN", "http://localhost:3000" if dev else "").rstrip("/")
    smtp = os.getenv("EMAIL_HOST", "")
    sender = os.getenv("DEFAULT_FROM_EMAIL", "eden@localhost" if dev else "")
    user = os.getenv("EMAIL_HOST_USER", "")
    password = os.getenv("EMAIL_HOST_PASSWORD", "")
    ssl = os.getenv("EMAIL_USE_SSL", "false").lower() == "true"
    proxies = tuple(ipaddress.ip_network(cidr.strip()) for cidr in
                    os.getenv("EDEN_TRUSTED_PROXIES", "").split(",") if cidr.strip())
    if any(network.prefixlen == 0 for network in proxies):
        raise RuntimeError("Trust only the addresses of the dedicated ingress")
    if not dev:
        if not hosts or any(not re.fullmatch(r"[a-z0-9][a-z0-9.-]*[a-z0-9]", host)
                            or ".." in host for host in hosts):
            raise RuntimeError("Set explicit lower-case host names")
        if origin not in origins or not all(secure_origin(o, hosts) for o in origins):
            raise RuntimeError("EDEN_WEB_ORIGIN and every trusted origin must match allowed HTTPS hosts")
        if not redis or urlsplit(redis).scheme not in ("redis", "rediss") or not urlsplit(redis).hostname:
            raise RuntimeError("Production requires shared Redis for throttling and mail dispatch")
        if not smtp or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", sender):
            raise RuntimeError("Configure SMTP and DEFAULT_FROM_EMAIL for account recovery")
        if bool(user) != bool(password):
            raise RuntimeError("Incomplete SMTP credentials")
    return {
        "EDEN_MFA_KEY": mfa, "JOURNAL_PREVIOUS_KEYS": old,
        "EDEN_WEB_ORIGIN": origin, "PASSWORD_RESET_TIMEOUT": 1800,
        "EMAIL_HOST": smtp, "EMAIL_PORT": int(os.getenv("EMAIL_PORT", "465" if ssl else "587")),
        "EMAIL_HOST_USER": user, "EMAIL_HOST_PASSWORD": password,
        "DEFAULT_FROM_EMAIL": sender, "EMAIL_USE_SSL": ssl, "EMAIL_USE_TLS": not ssl,
        "EMAIL_TIMEOUT": 10, "EMAIL_BACKEND": "django.core.mail.backends." + (
            "smtp" if smtp else "locmem") + ".EmailBackend",
        "CSRF_COOKIE_HTTPONLY": True,
        "SESSION_COOKIE_NAME": "sessionid" if dev else "__Host-eden-session",
        "CSRF_COOKIE_NAME": "csrftoken" if dev else "__Host-eden-csrf",
        "TRUSTED_PROXY_NETWORKS": proxies,
        "SECURE_PROXY_SSL_HEADER": ("HTTP_X_FORWARDED_PROTO", "https") if proxies else None,
    }
