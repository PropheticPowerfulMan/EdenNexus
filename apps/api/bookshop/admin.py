from django import forms
from django.contrib import admin
from django.core.exceptions import PermissionDenied
from django.db import transaction

from core.models import AuditEvent
from .ingest import CURRENCIES, persist, prepare
from .models import Edition, Order
from .provider import mode
from .storage import MAX_SIZE, BookError, read_master


class EditionForm(forms.ModelForm):
    listed = forms.BooleanField(
        required=False, label="Mettre en vente / List for sale",
        help_text="Retirer de la vente préserve les achats existants. Existing purchases remain available.",
    )

    class Meta:
        model = Edition
        fields = ("listed",)

    def clean_listed(self):
        listed = self.cleaned_data["listed"]
        if listed and not self.instance._state.adding:
            if mode() != self.instance.mode:
                raise forms.ValidationError("Activez le mode de cette édition. Select the matching payment mode.")
            try:
                read_master(self.instance)
            except BookError as exc:
                raise forms.ValidationError("Le fichier est inaccessible. Master unavailable.") from exc
        return listed


class ImportForm(EditionForm):
    master = forms.FileField(
        label="PDF privé / Private PDF", widget=forms.ClearableFileInput(attrs={"accept": ".pdf,application/pdf"}),
        help_text="PDF statique de 32 Mio et 800 pages maximum. Static PDF up to 32 MiB and 800 pages.",
    )
    approved = forms.BooleanField(
        label="J’ai vérifié les droits, le contenu et la sécurité du PDF. I confirm rights, editorial and security review.",
    )
    currency = forms.ChoiceField(choices=[(code, code) for code in CURRENCIES], label="Devise / Currency")
    amount_minor = forms.IntegerField(min_value=100, max_value=99999999, label="Prix en centimes / Price in cents")

    class Meta(EditionForm.Meta):
        fields = ("title", "language", "currency", "amount_minor", "master", "approved", "listed")
        labels = {"title": "Titre / Title", "language": "Langue / Language"}

    def clean(self):
        values = super().clean()
        if self.errors:
            return values
        upload = values["master"]
        if (not values["title"].isprintable() or upload.size > MAX_SIZE
                or not upload.name.lower().endswith(".pdf") or upload.content_type != "application/pdf"):
            raise forms.ValidationError("Titre ou PDF invalide. Invalid title or PDF.")
        try:
            self.encrypted = prepare(self.instance, upload.read(MAX_SIZE + 1))
        except BookError as exc:
            raise forms.ValidationError(str(exc)) from exc
        return values


class SuperuserOnly(admin.ModelAdmin):
    def has_view_permission(self, request, obj=None):
        return request.user.is_active and request.user.is_staff and request.user.is_superuser

    def has_module_permission(self, request):
        return self.has_view_permission(request)

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(Edition)
class EditionAdmin(SuperuserOnly):
    list_display = ("title", "language", "mode", "listed", "pages", "amount_minor", "currency")
    list_filter = ("mode", "listed")
    search_fields = ("title",)
    immutable = ("id", "title", "language", "mode", "pages", "amount_minor", "currency", "created_at")

    def get_form(self, request, obj=None, **kwargs):
        kwargs["form"] = ImportForm if obj is None else EditionForm
        return super().get_form(request, obj, **kwargs)

    def get_fields(self, request, obj=None):
        return ImportForm.Meta.fields if obj is None else (*self.immutable, "listed")

    def get_readonly_fields(self, request, obj=None):
        return () if obj is None else self.immutable

    def has_add_permission(self, request):
        return self.has_view_permission(request)

    def has_change_permission(self, request, obj=None):
        return self.has_view_permission(request)

    @transaction.atomic
    def save_model(self, request, obj, form, change):
        if not self.has_change_permission(request, obj):
            raise PermissionDenied()
        if change:
            obj.save(update_fields=["listed"])
            action = "book.list" if obj.listed else "book.unlist"
        else:
            persist(obj, form.encrypted)
            action = "book.import_listed" if obj.listed else "book.import_private"
        AuditEvent.objects.create(actor=request.user, action=action, object_id=str(obj.pk))


@admin.register(Order)
class OrderAdmin(SuperuserOnly):
    fields = list_display = ("id", "edition_id", "state", "created_at", "changed_at")
    list_filter = ("state",)
    search_fields = ("=id",)

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False
