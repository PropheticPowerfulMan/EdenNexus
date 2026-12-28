"""Identify the administrative UI independently from a browser's cached files."""
from functools import lru_cache
from hashlib import sha256
from pathlib import Path

from django.conf import settings
from django.core.exceptions import PermissionDenied
from django.http import JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET


@lru_cache(maxsize=1)
def management_revision():
    # Django deployment images are immutable. Only public UI sources are inputs.
    root = Path(settings.BASE_DIR)
    digest = sha256()
    for directory in ("templates/admin", "core/templates/management", "core/static/management",
                      "bookshop/templates", "bookshop/static"):
        for path in sorted((root / directory).rglob("*")):
            if path.is_file() and path.suffix in {".html", ".css", ".js", ".svg"}:
                digest.update(path.relative_to(root).as_posix().encode())
                digest.update(path.read_bytes())
    return digest.hexdigest()[:16]


@never_cache
@require_GET
def management_version(request):
    user = request.user
    if not (user.is_active and user.is_staff and user.is_superuser):
        raise PermissionDenied
    return JsonResponse({"revision": management_revision()})
