"""Set the current superadministrator's language without leaving the dashboard."""
import re

from django.core.exceptions import PermissionDenied
from django.http import HttpResponseBadRequest, HttpResponseRedirect
from django.urls import reverse
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.http import require_POST


def _destination(value, language):
    home = reverse("admin:index")
    path, _, query = value.partition("?")
    # Accept only relative admin routes, with no encoded separators or dot segments.
    if (not path.startswith(home) or not re.fullmatch(r"(?:[A-Za-z0-9_-]+/)*", path[len(home):])
            or not value.isprintable() or "#" in value or "\\" in value):
        return home
    if path.startswith(reverse("management-guide")):
        guide = reverse("management-guide-language", kwargs={"language": language})
        return guide + ("?mode=text" if query == "mode=text" else "")
    if path in (reverse("management-language"), reverse("management-version")):
        return home
    return path + ("?" + query if query else "")


@require_POST
@csrf_protect
def management_language(request):
    if not request.user.can_manage_site:
        raise PermissionDenied
    choices = request.POST.getlist("language")
    if len(choices) != 1 or choices[0] not in ("fr", "en"):
        return HttpResponseBadRequest()
    language = choices[0]
    if request.user.locale != language:
        request.user.locale = language
        request.user.save(update_fields=["locale"])
    return HttpResponseRedirect(_destination(request.POST.get("next", ""), language))
