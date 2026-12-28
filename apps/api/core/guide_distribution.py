"""Receive only the immutable guide bytes approved with this software release.

A one-use release identity cannot read the manuals, provide paths, or publish
anything other than the exact file digests and lengths listed in this build.
"""
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
from time import time

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
from django.conf import settings
from django.db import transaction
from django.db.models.functions import Length
from django.http import Http404, JsonResponse
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.http import require_http_methods

from .models import AuditEvent, GuideAsset

RELEASE = json.loads(Path(__file__).with_name("guide_release.json").read_text(encoding="utf-8"))
MAX_BYTES = 8 * 1024 * 1024


def active_assets():
    """Select a complete pair as one unit, falling back to the read-only mount."""
    for assets in (RELEASE["assets"], RELEASE.get("previous")):
        if not assets:
            continue
        expected = {digest: size for digest, size in assets.values()}
        stored = dict(GuideAsset.objects.filter(pk__in=expected).annotate(
            size=Length("data")).values_list("pk", "size"))
        if stored == expected:
            return assets
    return None


def open_asset(assets, name):
    try:
        digest, length = assets[name]
        data = bytes(GuideAsset.objects.values_list("data", flat=True).get(pk=digest))
    except (KeyError, GuideAsset.DoesNotExist) as exc:
        raise Http404 from exc
    if len(data) != length or sha256(data).hexdigest() != digest:
        raise Http404
    return BytesIO(data)


@require_http_methods(["PUT"])
@csrf_protect
def publish_asset(request):
    issued = RELEASE["issued"]
    if (settings.DEVELOPMENT or not request.is_secure() or request.get_host() != "ufalmegroup.com"
            or not 0 <= time() - issued <= 4 * 3600):
        raise Http404
    digest = request.headers.get("X-Guide-Digest", "")
    size = next((size for key, size in RELEASE["assets"].values() if key == digest), 0)
    if (not 0 < size <= MAX_BYTES or request.headers.get("Content-Length") != str(size)
            or request.content_type != "application/octet-stream"):
        raise Http404
    try:
        signature = bytes.fromhex(request.headers.get("X-Guide-Signature", ""))
        signer = Ed25519PublicKey.from_public_bytes(bytes.fromhex(RELEASE["verify"]))
        signer.verify(signature, f"ufalmegroup.com/guide/v1/{issued}/{digest}".encode())
    except (InvalidSignature, ValueError) as exc:
        raise Http404 from exc
    payload = request.read(size + 1)
    if len(payload) != size or sha256(payload).hexdigest() != digest:
        raise Http404
    with transaction.atomic():
        asset, created = GuideAsset.objects.get_or_create(pk=digest, defaults={"data": payload})
        if sha256(bytes(asset.data)).hexdigest() != digest:
            raise Http404
        if created:
            AuditEvent.objects.create(action="management.guide.install", object_id=digest)
    return JsonResponse({"stored": digest, "active": active_assets() == RELEASE["assets"]})
