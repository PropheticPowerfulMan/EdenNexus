from django import forms
from django.contrib import admin, messages
from django.core.exceptions import PermissionDenied
from django.db import transaction
from django.shortcuts import redirect
from django.urls import reverse
from django.utils.html import format_html

from core.models import AuditEvent
from .ingest import CURRENCIES, persist, prepare
from .models import Edition, Order
from .provider import catalogue_modes, mode
from .storage import MAX_SIZE, BookError, read_master


class EditionForm(forms.ModelForm):
    listed = forms.BooleanField(
        required=False, label="Publier dans la librairie / Publish in bookshop",
        help_text="Décochez pour garder un brouillon ou suspendre la diffusion. Les achats restent accessibles. "
                  "Uncheck to keep private or unpublish. Existing purchases remain available.",
    )

    class Meta:
        model = Edition
        fields = ("listed",)

    def clean_listed(self):
        listed = self.cleaned_data["listed"]
        if listed and not self.instance._state.adding:
            if self.instance.mode not in catalogue_modes():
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
    amount_minor = forms.IntegerField(
        min_value=0, max_value=99999999, label="Prix en centimes / Price in cents",
        help_text="0 = gratuit pour les membres. 500 = 5,00 dans la devise choisie. Prix fixe après l’import. "
                  "0 for free member access. 500 for 5.00. Price cannot be changed after import.",
    )

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.initial.setdefault("listed", False)
        self.initial.setdefault("amount_minor", 0)
        self.fields["title"].widget.attrs["autocomplete"] = "off"
        self.fields["amount_minor"].widget.attrs["aria-describedby"] = "price-note"

    def clean_amount_minor(self):
        amount = self.cleaned_data["amount_minor"]
        if 0 < amount < 100:
            from django.utils.translation import get_language
            raise forms.ValidationError("Indiquez 0 ou au moins 100 centimes." if get_language() == "fr"
                                        else "Enter 0 or at least 100 cents.")
        return amount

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
            # ModelForm normally assigns this after clean(), but the encrypted
            # import must choose its access policy before processing the file.
            self.instance.amount_minor = values["amount_minor"]
            self.instance.listed = values["listed"]
            self.encrypted = prepare(self.instance, upload.read(MAX_SIZE + 1), private_draft=True)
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
    add_form_template = "management/import_book.html"
    list_display = ("title", "language", "mode", "listed", "pages", "amount_minor", "currency", "personal_copy")
    list_filter = ("mode", "listed", "free")
    search_fields = ("title",)
    immutable = ("id", "title", "language", "mode", "pages", "amount_minor", "currency", "created_at", "personal_copy")

    @admin.display(description="Exemplaire personnel / Personal copy")
    def personal_copy(self, obj):
        if obj.mode not in catalogue_modes() and not (mode() == "members" and obj.mode == "stripe_live" and not obj.listed):
            return "Mode inactif / Inactive"
        return format_html(
            '<a href="{}" target="_blank" rel="noopener noreferrer">Lire / Read</a> · '
            '<a href="{}" download>Télécharger / Download</a>',
            reverse("book-read", args=[obj.pk]), reverse("book-download", args=[obj.pk]),
        )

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

    def add_view(self, request, form_url="", extra_context=None):
        try:
            context = {**(extra_context or {}), "fr": request.user.locale == "fr", "shop_mode": mode()}
            return super().add_view(request, form_url, context)
        except BookError as exc:
            self.message_user(request, str(exc), level=messages.ERROR)
            return redirect("admin:bookshop_edition_changelist")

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
