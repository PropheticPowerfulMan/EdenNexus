from django.conf import settings
from django.contrib import admin, messages
from django.db import IntegrityError
from django.db.models import Q
from django.http import HttpResponseRedirect
from django.urls import reverse
from django.utils.html import format_html
from .models import Course, Lesson, Enrollment, Certificate


def managed_institutions(request):
    return request.user.memberships.filter(active=True, role="admin").values_list("institution_id", flat=True)


def managed_courses(request):
    return Course.objects.filter(
        Q(institution__isnull=True) | Q(institution_id__in=managed_institutions(request))
    )


class LessonInline(admin.StackedInline):
    model = Lesson
    extra = 0


@admin.register(Course)
class CourseAdmin(admin.ModelAdmin):
    list_display = ["title", "category", "status", "institution"]
    list_filter = ["status", "category", ("institution", admin.RelatedOnlyFieldListFilter)]
    search_fields = ["title", "title_fr"]
    inlines = [LessonInline]

    def changeform_view(self, request, object_id=None, form_url="", extra_context=None):
        try:
            return super().changeform_view(request, object_id, form_url, extra_context)
        except IntegrityError as exc:
            # The enrollment may be hidden by RLS, or have arrived since form validation.
            diag = getattr(exc.__cause__, "diag", None)
            if not object_id or getattr(diag, "constraint_name", None) != "eden_enrolled_course_boundary":
                raise
            self.message_user(
                request, "Changes discarded. An enrolled course cannot change institution or prerequisite.",
                messages.ERROR,
            )
            return HttpResponseRedirect(reverse("admin:academy_course_change", args=[object_id]))

    def get_queryset(self, request):
        return managed_courses(request)

    def formfield_for_foreignkey(self, db_field, request, **kwargs):
        if db_field.name == "institution":
            kwargs["queryset"] = db_field.remote_field.model.objects.filter(pk__in=managed_institutions(request))
        if db_field.name == "prerequisite":
            kwargs["queryset"] = managed_courses(request).filter(status=Course.Status.PUBLISHED)
        return super().formfield_for_foreignkey(db_field, request, **kwargs)


@admin.register(Enrollment)
class ReadOnlyRecord(admin.ModelAdmin):
    """Issue and revoke only through the audited application workflows."""

    def get_queryset(self, request):
        return super().get_queryset(request).filter(course__in=managed_courses(request))

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(Certificate)
class CertificateAdmin(ReadOnlyRecord):
    list_display = ["course_title", "issued_at", "revoked_at", "verification"]
    search_fields = ["course_title", "course_title_fr"]

    def get_queryset(self, request):
        return Certificate.objects.filter(enrollment__course__in=managed_courses(request))

    @admin.display(description="Verification")
    def verification(self, obj):
        return format_html('<a href="{}/certificates/{}">Verify</a>', settings.EDEN_WEB_ORIGIN, obj.pk)

