from hashlib import sha256
import json
from time import time
from types import SimpleNamespace

import pytest
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from django.test import Client
from django.urls import reverse

from accounts.models import User
from core import guide_distribution as channel
from core.management_guide import guide_available
from core.models import AuditEvent, GuideAsset


@pytest.mark.django_db
def test_private_guide_release(settings, monkeypatch, tmp_path):
    settings.BASE_DIR = tmp_path
    settings.ALLOWED_HOSTS = ["ufalmegroup.com", "testserver"]
    # Exercise the publisher's production gate without changing the database
    # role expected by tenant middleware for the entire test process.
    environment = SimpleNamespace(DEVELOPMENT=False)
    monkeypatch.setattr(channel, "settings", environment)
    payloads = {}
    index = {}
    for lang in ("fr", "en"):
        data = b"%PDF-1.7 " + lang.encode()
        payloads[lang + ".pdf"] = data
        payloads[lang + "/1.webp"] = b"RIFF" + lang.encode()
        index[lang] = {"pages": [{"title": lang, "text": "private"}], "bytes": len(data)}
    payloads["index.json"] = json.dumps(index).encode()
    issued = int(time()) - 2
    key = Ed25519PrivateKey.generate()
    spec = {"assets": {name: [sha256(b).hexdigest(), len(b)] for name, b in payloads.items()},
            "issued": issued, "verify": key.public_key().public_bytes_raw().hex()}
    monkeypatch.setattr(channel, "RELEASE", spec)
    client = Client(enforce_csrf_checks=True, HTTP_HOST="ufalmegroup.com")
    path = reverse("publish-management-guide")
    token = client.get("/api/v1/auth/csrf/", secure=True).json()["csrfToken"]

    def send(name="fr.pdf", other=None, signer=key, host="ufalmegroup.com", csrf=True):
        digest = spec["assets"][name][0]
        signature = signer.sign(f"ufalmegroup.com/guide/v1/{issued}/{digest}".encode())
        return client.put(path, other or payloads[name], content_type="application/octet-stream",
                          HTTP_X_GUIDE_DIGEST=digest, HTTP_X_GUIDE_SIGNATURE=signature.hex(),
                          HTTP_ORIGIN="https://" + host, HTTP_HOST=host,
                          HTTP_X_CSRFTOKEN=token if csrf else "", secure=True)

    assert client.get(path, secure=True).status_code == 405
    assert send(csrf=False).status_code == 403
    assert send(host="testserver").status_code in (403, 404)
    assert send(signer=Ed25519PrivateKey.generate()).status_code == 404
    assert send(other=b"X" * len(payloads["fr.pdf"])).status_code == 404
    assert send(other=b"truncated").status_code == 404
    monkeypatch.setattr(channel, "time", lambda: issued + 14401)
    assert send().status_code == 404
    monkeypatch.setattr(channel, "time", time)
    assert not GuideAsset.objects.exists()
    for name in payloads:
        assert not guide_available()
        result = send(name)
        assert result.status_code == 200
        assert result.json()["active"] is (name == "index.json")
    assert send().json()["active"]
    assert GuideAsset.objects.count() == len(payloads)
    assert AuditEvent.objects.filter(action="management.guide.install").count() == len(payloads)
    assert guide_available()
    environment.DEVELOPMENT = True
    assert send().status_code == 404
    route = "/admin/management-guide/"
    assert client.get(route + "fr/download/", secure=True).status_code == 302
    staff = User.objects.create_user(username="operator", email="staff@example.test", is_staff=True)
    client.force_login(staff)
    assert client.get(route + "en/download/", secure=True).status_code == 403
    staff.is_superuser = True
    staff.save(update_fields=["is_superuser"])
    for lang in ("fr", "en"):
        reader = route + lang + "/"
        assert b"private" in client.get(reader + "?mode=text", secure=True).content
        for tail, filename in [("download/", lang + ".pdf"), ("page/1.webp", lang + "/1.webp")]:
            response = client.get(reader + tail, secure=True)
            assert "no-store" in response["Cache-Control"]
            assert b"".join(response.streaming_content) == payloads[filename]
    # A future incomplete release must leave both languages on the previous edition.
    monkeypatch.setitem(spec, "previous", spec["assets"])
    monkeypatch.setitem(spec, "assets", {**spec["assets"], "fr.pdf": ["0" * 64, 42]})
    assert channel.active_assets() == spec["previous"]
    assert guide_available()
