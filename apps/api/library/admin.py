from django.contrib import admin
from django.db.models import Q

from .models import Resource


@admin.register(Resource)
class ResourceAdmin(admin.ModelAdmin):
    list_display = ["title", "kind", "institution", "published"]
    list_filter = ["published", "kind"]
    search_fields = ["title", "title_fr", "author"]

    def managed(self, request):
        return request.user.memberships.filter(active=True, role="admin").values("institution_id")

    def get_queryset(self, request):
        return super().get_queryset(request).filter(
            Q(institution__isnull=True) | Q(institution_id__in=self.managed(request))
        )

    def formfield_for_foreignkey(self, db_field, request, **kwargs):
        if db_field.name == "institution":
            kwargs["queryset"] = db_field.remote_field.model.objects.filter(pk__in=self.managed(request))
        return super().formfield_for_foreignkey(db_field, request, **kwargs)

    def get_readonly_fields(self, request, obj=None):
        # Once created, a private resource cannot be moved into public scope.
        return ("institution",) if obj else ()

    def has_delete_permission(self, request, obj=None):
        # Unpublish instead. Deleting a resource would cascade to private notes.
        return False

