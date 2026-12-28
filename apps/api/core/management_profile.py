"""Superadministrators edit only their own display name. The portrait API is shared with members."""
from django import forms
from django.contrib import admin, messages
from django.core.exceptions import PermissionDenied
from django.db import transaction
from django.shortcuts import redirect, render
from django.views.decorators.http import require_http_methods

from accounts.models import Portrait
from .models import AuditEvent


class NameForm(forms.Form):
    display_name = forms.CharField(max_length=80, strip=True)


@admin.site.admin_view
@require_http_methods(["GET", "POST"])
def my_profile(request):
    user = request.user
    if not user.can_manage_site:
        raise PermissionDenied
    fr = user.locale == "fr"
    title = "Mon profil" if fr else "My profile"
    name = user.display_name or user.get_full_name() or user.username
    form = NameForm(request.POST if request.method == "POST" else None, initial={"display_name": name})
    if request.method == "POST" and form.is_valid():
        with transaction.atomic():
            user.display_name = form.cleaned_data["display_name"]
            user.save(update_fields=["display_name"])
            AuditEvent.objects.create(actor=user, action="profile.name", object_id=str(user.pk))
        messages.success(request, "Nom enregistré." if fr else "Name saved.")
        return redirect("management-profile")
    request.current_app = admin.site.name
    return render(request, "management/profile.html", {
        **admin.site.each_context(request), "title": title, "name": name, "fr": fr, "form": form,
        "is_nav_sidebar_enabled": False, "has_photo": Portrait.objects.filter(owner=user).exists(),
    })
