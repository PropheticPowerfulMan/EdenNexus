"""Temporary invitation mode when the mail service is unavailable."""
from django import forms
from django.contrib import admin
from django.core.exceptions import PermissionDenied
from django.http import Http404
from django.shortcuts import render
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.http import require_http_methods
from rest_framework.exceptions import Throttled

from core.models import AuditEvent
from . import factors, registration
from .models import User


class Invitation(forms.Form):
    email = forms.EmailField(max_length=254, label="E-mail")


@never_cache
@csrf_protect
@require_http_methods(["GET", "POST"])
def invitation(request):
    if not registration.invitation_mode():
        raise Http404
    user = request.user
    if not user.is_authenticated or not user.can_manage_site or user.mfa_enrollment_required:
        raise PermissionDenied
    fr = user.locale == "fr"
    form = Invitation(request.POST if request.method == "POST" else None)
    code = None
    if form.is_valid():
        address = form.cleaned_data["email"].lower()
        if User.objects.filter(email__iexact=address).exists():
            form.add_error("email", "Compte existant" if fr else "Existing account")
        else:
            try:
                factors.limit("member-invitation", user.pk, maximum=30, seconds=600)
            except Throttled:
                form.add_error(None, "Réessayez plus tard." if fr else "Try again later.")
            else:
                AuditEvent.objects.create(actor=user, action="account.invite")
                code = registration.invite(address)
    return render(request, "management/invite.html", {
        **admin.site.each_context(request), "fr": fr, "form": form, "code": code,
        "title": "Inviter un membre" if fr else "Invite a member",
    })
