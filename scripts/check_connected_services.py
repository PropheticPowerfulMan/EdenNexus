"""Run only in the disposable PostgreSQL job. No SMTP relay or external recipient."""
from email import policy
from email.parser import BytesParser
import json
import os
from pathlib import Path
from queue import Queue, Empty
import re
import secrets
import ssl
import subprocess
import sys
from urllib.parse import urlsplit

from aiosmtpd.controller import Controller


ROOT = Path(__file__).resolve().parents[1]
API = ROOT / "apps" / "api"
HOST = "campus.example.test"
ORIGIN = "https://" + HOST
ADDRESS = "connected-check@example.test"


def require(condition, message):
    if not condition:
        raise SystemExit(message)


class Mailbox:
    def __init__(self):
        self.messages = Queue()

    async def handle_DATA(self, server, session, envelope):
        if (not session.ssl or envelope.rcpt_tos != [ADDRESS]
                or envelope.mail_from != "delivery@example.test"):
            return "550 Unexpected delivery"
        self.messages.put(envelope.original_content)
        return "250 Delivered"

    def read(self):
        try:
            raw = self.messages.get(timeout=35)
        except Empty:
            raise SystemExit("Timed out waiting for the local SMTP delivery") from None
        message = BytesParser(policy=policy.default).parsebytes(raw)
        require(message["To"] == ADDRESS, "Unexpected recipient")
        return message.get_body(preferencelist=("plain",)).get_content()


def configure():
    db = urlsplit(os.environ["DATABASE_URL"])
    require(os.getenv("GITHUB_ACTIONS") == "true" and os.getenv("EDEN_POSTGRES_CHECKS") == "1"
            and (db.hostname, db.port, db.username, db.path) == ("127.0.0.1", 55432, "eden_runtime", "/eden_restore")
            and not db.query and not os.getenv("PGOPTIONS"), "Expected isolated CI restore and web login")
    os.environ.update(
        DJANGO_ENV="production", DJANGO_DEBUG="false", DJANGO_SETTINGS_MODULE="config.settings",
        EDEN_WEB_ORIGIN=ORIGIN, DJANGO_ALLOWED_HOSTS=HOST, CSRF_TRUSTED_ORIGINS=ORIGIN,
        REDIS_URL="redis://127.0.0.1:56379/14", DEFAULT_FROM_EMAIL="delivery@example.test",
        EMAIL_HOST="127.0.0.1", EMAIL_PORT="51025", EMAIL_USE_SSL="false",
        EMAIL_HOST_USER="", EMAIL_HOST_PASSWORD="", EDEN_TRUSTED_PROXIES="",
    )
    # Do not give the mail process the database owner credentials.
    os.environ.pop("EDEN_APP_PASSWORD", None)
    sys.path.insert(0, str(API))
    import django
    django.setup()
    from django.conf import settings
    from django.db import connection
    from institutions.scope import check_runtime_role
    require(not settings.DEVELOPMENT and settings.EMAIL_USE_TLS and not settings.CELERY_TASK_ALWAYS_EAGER,
            "The smoke test needs production authentication, STARTTLS and a separate worker")
    with connection.cursor() as cursor:
        cursor.execute("SELECT current_user, session_user, current_database()")
        require(cursor.fetchone() == ("eden_runtime", "eden_runtime", "eden_restore"),
                "Unexpected database role")
    check_runtime_role()


def call(client, path, status, data=None, method="POST"):
    url = "/api/v1/" + path
    options = {"secure": True, "HTTP_HOST": HOST, "HTTP_ORIGIN": ORIGIN}
    if data is None:
        response = client.get(url, **options)
    else:
        cookie = client.get("/api/v1/auth/csrf/", **options)
        require(cookie.status_code == 200, "Could not start CSRF-protected request")
        response = client.generic(method, url, json.dumps(data), content_type="application/json",
                                  HTTP_X_CSRFTOKEN=cookie.json()["csrfToken"], **options)
    require(response.status_code == status, f"{method if data is not None else 'GET'} {path.split('/')[0]} "
            f"expected {status}, got {response.status_code}")
    require("no-store" in response.headers.get("Cache-Control", ""), "Sensitive response may be cached")
    return response.json() if response.content else None


def exercise(inbox):
    from django.test import Client
    from django.conf import settings
    first, other = Client(enforce_csrf_checks=True), Client(enforce_csrf_checks=True)
    fields = {"email": ADDRESS, "password": secrets.token_urlsafe(28), "locale": "fr",
              "display_name": "Connected learner"}
    result = call(first, "auth/register/", 202, fields)
    require(result == {"email_verification_required": True}, "Expected email challenge")
    message = inbox.read()
    code = re.search(r"\b[0-9]{8}\b", message)
    require(code, "Missing registration proof")
    call(first, "auth/register/", 201, {**fields, "email_code": code.group()})
    for name in (settings.SESSION_COOKIE_NAME, settings.CSRF_COOKIE_NAME):
        cookie = first.cookies[name]
        require(name.startswith("__Host-") and cookie["secure"] and cookie["httponly"]
                and cookie["path"] == "/" and not cookie["domain"], "Unsafe authentication cookie")
    print("Verified separate worker, shared Redis, SMTP with TLS, registration and secure cookies", flush=True)
    call(first, "journals/", 201, {"title": "Synthetic note", "body": "A fictional journal entry"})
    book = call(first, "library/", 200)["results"][0]
    item = f"library/{book['id']}/"
    mark = {"revision": None, "annotation": "Synthetic reading note", "bookmarked": True}
    call(first, item, 204, mark, "PATCH")
    call(first, item, 409, mark, "PATCH")
    require(call(first, item, 200)["annotation"] == mark["annotation"], "Note did not persist")
    print("Verified private journal and library operations under the runtime login", flush=True)
    call(other, "auth/password/reset/", 202, {"email": ADDRESS})
    link = re.search(re.escape(ORIGIN) + r"/#reset=([a-f0-9-]+)\.([a-z0-9-]+)", inbox.read())
    require(link, "Expected reset fragment at the configured origin")
    reset = {"uid": link[1], "token": link[2], "password": secrets.token_urlsafe(32)}
    call(other, "auth/password/confirm/", 204, reset)
    call(other, "auth/password/confirm/", 400, reset)
    call(first, "auth/me/", 403)
    call(first, item, 403)
    call(other, "auth/login/", 400, {"email": ADDRESS, "password": fields["password"]})
    call(other, "auth/login/", 200, {"email": ADDRESS, "password": reset["password"]})
    require(call(other, item, 200)["bookmarked"], "Missing bookmark after sign-in")
    call(other, "auth/logout/", 204, {})
    call(other, "journals/", 403)
    print("Verified password reset, one-use link, device revocation and subsequent sign-in", flush=True)


def main():
    configure()
    tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    tls.load_cert_chain(os.environ["SSL_CERT_FILE"], os.environ["EDEN_TEST_TLS_KEY"])
    inbox = Mailbox()
    server = Controller(inbox, hostname="127.0.0.1", port=51025, tls_context=tls, require_starttls=True)
    server.start()
    try:
        worker = subprocess.Popen(
            [sys.executable, "-m", "celery", "-A", "config", "worker", "--pool=solo",
             "--without-gossip", "--without-mingle", "--without-heartbeat", "--loglevel=WARNING"],
            cwd=API, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
        )
        try:
            exercise(inbox)
        finally:
            worker.terminate()
            try:
                worker.wait(timeout=10)
            except subprocess.TimeoutExpired:
                worker.kill()
                worker.wait()
    finally:
        server.stop()


if __name__ == "__main__":
    main()
