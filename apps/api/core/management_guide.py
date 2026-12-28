"""Private bilingual handbook, separate from the public application manuals."""
import json
from pathlib import Path

from django.conf import settings
from django.contrib import admin
from django.core.exceptions import PermissionDenied
from django.http import FileResponse, Http404
from django.shortcuts import redirect, render
from django.views.decorators.http import require_safe

from .guide_distribution import active_assets, open_asset


def _guide_path(*parts):
    # Every component is a constant, an allowlisted language, or a bounded page number.
    root = Path(settings.BASE_DIR).resolve() / "management_guides"
    path = root.joinpath(*parts)
    try:
        if path.resolve(strict=True) != path or not path.is_file():
            raise Http404
        return path
    except (OSError, RuntimeError) as error:
        raise Http404 from error


def _guide_file(assets, *parts):
    if assets is not None:
        return open_asset(assets, "/".join(parts))
    try:
        return _guide_path(*parts).open("rb")
    except OSError as error:
        raise Http404 from error


def _guide_index(assets, language):
    try:
        with _guide_file(assets, "index.json") as source:
            metadata = json.load(source)[language]
        pages = metadata["pages"]
        if not isinstance(pages, list) or not pages or not all(
            isinstance(item, dict) and isinstance(item.get("title"), str)
            and isinstance(item.get("text"), str) for item in pages
        ):
            raise Http404
        metadata.setdefault("width", 1518)
        metadata.setdefault("height", 2147)
        if any(type(metadata.get(field)) is not int or metadata[field] < 1
               for field in ("bytes", "width", "height")):
            raise Http404
        return metadata
    except (KeyError, TypeError, ValueError, OSError) as error:
        raise Http404 from error


def guide_available():
    """Show the entry point only if both private editions are installed."""
    assets = active_assets()
    try:
        for language in ("fr", "en"):
            metadata = _guide_index(assets, language)
            if assets is not None:
                if assets[f"{language}.pdf"][1] != metadata["bytes"]:
                    return False
                if any(f"{language}/{i+1}.webp" not in assets for i in range(len(metadata["pages"]))):
                    return False
                continue
            if _guide_path(f"{language}.pdf").stat().st_size != metadata["bytes"]:
                return False
            for number in range(1, len(metadata["pages"]) + 1):
                _guide_path(language, f"{number}.webp")
    except (KeyError, Http404, OSError):
        return False
    return True


@admin.site.admin_view
@require_safe
def management_guide(request, language=None, number=None, download=False):
    # AdminSite checks active staff and enforces non-cacheable responses. The
    # account middleware checks the enrolled second factor for every request.
    if not request.user.is_superuser:
        raise PermissionDenied
    if language is None:
        if not guide_available():
            raise Http404
        return redirect("management-guide-language", language="fr" if request.user.locale == "fr" else "en")
    if language not in ("en", "fr"):
        raise Http404

    assets = active_assets()
    metadata = _guide_index(assets, language)
    if download:
        response = FileResponse(
            _guide_file(assets, f"{language}.pdf"), as_attachment=True, content_type="application/pdf",
            filename=f"UFALME-Group-superadmin-{language}.pdf",
        )
    elif number is not None:
        if number < 1 or number > len(metadata["pages"]):
            raise Http404
        response = FileResponse(_guide_file(assets, language, f"{number}.webp"), content_type="image/webp")
    else:
        request.current_app = admin.site.name
        response = render(request, "management/guide.html", {
            **admin.site.each_context(request),
            "is_nav_sidebar_enabled": False,
            "title": "Manuel du superadministrateur" if language == "fr" else "Superadministrator manual",
            "guide": metadata,
            "language": language,
            "fr": language == "fr",
            "text_mode": request.GET.get("mode") == "text",
        })
    response["X-Robots-Tag"] = "noindex, noarchive"
    return response
