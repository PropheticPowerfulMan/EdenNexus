import hashlib

from django import forms
from django.contrib import admin
from django.core.exceptions import PermissionDenied
from django.db import transaction
from django.shortcuts import redirect
from django.utils.html import format_html

from core.models import AuditEvent
from .images import MIME_FORMATS, encode_upload
from .models import Homepage, TEXT_FIELDS
from .views import image_url


class HomepageForm(forms.ModelForm):
    hero_upload = forms.FileField(
        label="Remplacer l’image d’accueil", required=False,
        widget=forms.FileInput(attrs={"accept": ",".join(MIME_FORMATS)}),
        help_text="Choisissez une image horizontale et vérifiez sa description dans les deux langues.",
    )
    remove_hero = forms.BooleanField(label="Revenir à l’image d’origine", required=False)
    logo_upload = forms.FileField(
        label="Remplacer le logo", required=False,
        widget=forms.FileInput(attrs={"accept": ",".join(MIME_FORMATS)}),
        help_text="Privilégiez un logo carré sur fond transparent.",
    )
    remove_logo = forms.BooleanField(label="Revenir au logo d’origine", required=False)

    class Meta:
        model = Homepage
        fields = [f"{field}_{lang}" for lang in ("fr", "en") for field in TEXT_FIELDS]

    def clean(self):
        values = super().clean()
        for slot in ("hero", "logo"):
            field = f"{slot}_upload"
            upload = values.get(field)
            if upload and values.get(f"remove_{slot}"):
                self.add_error(field, "Choisissez entre le remplacement et la suppression.")
            elif upload:
                try:
                    values[field] = encode_upload(upload, slot)
                except forms.ValidationError as exc:
                    self.add_error(field, exc)
        return values


@admin.register(Homepage)
class HomepageAdmin(admin.ModelAdmin):
    form = HomepageForm
    actions = None
    readonly_fields = ("hero_preview", "logo_preview")
    fieldsets = (
        ("Images publiques", {
            "description": "JPEG, PNG ou WebP fixe. Maximum de 4 Mio et 12 mégapixels par fichier.",
            "fields": ("hero_preview", "hero_upload", "remove_hero", "logo_preview", "logo_upload", "remove_logo"),
        }),
        ("Français", {
            "description": "Tous les changements sont publics dès l’enregistrement. Videz un champ pour rétablir le texte d’origine.",
            "fields": tuple(f"{field}_fr" for field in TEXT_FIELDS),
        }),
        ("English", {
            "description": "Changes go live when saved. Clear a field to restore the default text.",
            "fields": tuple(f"{field}_en" for field in TEXT_FIELDS),
        }),
    )

    def get_queryset(self, request):
        return super().get_queryset(request).defer("hero", "logo")

    def has_module_permission(self, request):
        return request.user.is_superuser

    def has_view_permission(self, request, obj=None):
        return request.user.is_superuser

    def has_change_permission(self, request, obj=None):
        return request.user.is_superuser

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    def changelist_view(self, request, extra_context=None):
        if not self.has_change_permission(request):
            raise PermissionDenied()
        return redirect("admin:editorial_homepage_change", 1)

    @admin.display(description="Image actuelle")
    def hero_preview(self, obj):
        url = image_url("hero", obj.hero_digest)
        return format_html('<img src="{}" width="240" alt="Image d’accueil">', url) if url else "Image d’origine"

    @admin.display(description="Logo actuel")
    def logo_preview(self, obj):
        url = image_url("logo", obj.logo_digest)
        return format_html('<img src="{}" width="80" alt="Logo">', url) if url else "Logo d’origine"

    @transaction.atomic
    def save_model(self, request, obj, form, change):
        if not change or not self.has_change_permission(request, obj):
            raise PermissionDenied()
        updates = set(form.changed_data).intersection(HomepageForm.Meta.fields)
        actions = ["text"] if updates else []
        for slot in ("hero", "logo"):
            data = form.cleaned_data.get(f"{slot}_upload")
            if not data and not form.cleaned_data.get(f"remove_{slot}"):
                continue
            setattr(obj, slot, data or None)
            setattr(obj, f"{slot}_digest", hashlib.sha256(data).hexdigest() if data else "")
            updates.update((slot, f"{slot}_digest"))
            actions.append(f"{slot}.replace" if data else f"{slot}.remove")
        if updates:
            obj.save(update_fields=updates)
            for action in actions:
                AuditEvent.objects.create(
                    actor=request.user, action=f"editorial.homepage.{action}", object_id=str(obj.pk),
                )
