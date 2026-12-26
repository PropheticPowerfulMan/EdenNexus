"""A small, fixed protocol. The API has no Docker access."""
import json
import socket

from django.contrib import admin, messages
from django.core.exceptions import PermissionDenied
from django.db import transaction
from django.shortcuts import redirect, render
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.debug import sensitive_post_parameters
from django.views.decorators.http import require_http_methods
from rest_framework.exceptions import Throttled

from accounts import factors
from accounts.models import User
from .models import AuditEvent

ACTIONS = {
    "release": ("Apply approved site update", "Installer la version approuvée du site"),
    "backup": ("Back up now", "Sauvegarder maintenant"),
    "verify": ("Test a restore in isolation", "Tester une restauration isolée"),
    "patch": ("Apply Ubuntu security updates", "Installer les correctifs de sécurité Ubuntu"),
    "restart": ("Restart the site and workers", "Redémarrer le site et les tâches"),
}


def exchange(action):
    if action not in {*ACTIONS, "status"}:
        raise ValueError("Unknown operation")
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as sock:
        sock.settimeout(3)
        sock.connect("/run/ufalme/control.sock")
        sock.sendall((action + "\n").encode("ascii"))
        with sock.makefile("rb") as stream:
            return json.loads(stream.readline(8192))


@sensitive_post_parameters("password", "code")
@never_cache
@csrf_protect
@require_http_methods(["GET", "POST"])
def operations(request):
    user = request.user
    if (not user.is_authenticated or not user.can_manage_site or not user.mfa_enabled
            or user.must_change_password or request.session.get(factors.VERIFIED) != str(user.pk)):
        raise PermissionDenied
    fr = user.locale == "fr"

    def tr(en, french):
        return french if fr else en

    if request.method == "POST":
        action = request.POST.get("action")
        if action not in ACTIONS or request.POST.get("confirm") != "yes":
            raise PermissionDenied
        try:
            factors.limit("factor", user.pk)
        except Throttled:
            messages.error(request, tr("Try again in five minutes.", "Réessayez dans cinq minutes."))
            return redirect("management-operations")
        with transaction.atomic():
            locked = User.objects.select_for_update().get(pk=user.pk)
            ok = (locked.can_manage_site and locked.password == user.password
                  and locked.check_password(request.POST.get("password", ""))
                  and factors.consume(locked, request.POST.get("code", "")))
            AuditEvent.objects.create(actor=user, action="ops.request" if ok else "ops.denied", object_id=action)
        if not ok:
            messages.error(request, tr("Verification failed.", "Échec de la vérification."))
        else:
            try:
                accepted = exchange(action).get("accepted") is True
            except (OSError, ValueError, AttributeError):
                accepted = False
            AuditEvent.objects.create(actor=user, action="ops.accepted" if accepted else "ops.unconfirmed",
                                      object_id=action)
            if accepted:
                messages.success(request, tr("Job started. Refresh to see the result.",
                                              "Tâche lancée. Actualisez pour suivre le résultat."))
            else:
                messages.error(request, tr("Check status before retrying.", "Vérifiez l’état avant de réessayer."))
        return redirect("management-operations")
    try:
        status = exchange("status")
    except (OSError, ValueError, AttributeError):
        status = None
    return render(request, "management/operations.html", {
        **admin.site.each_context(request), "fr": fr, "status": status,
        "title": tr("Server and maintenance", "Serveur et maintenance"),
        "actions": [(name, labels[int(fr)]) for name, labels in ACTIONS.items()],
        "events": AuditEvent.objects.filter(action__startswith="ops.").order_by("-created_at")[:8],
    })
