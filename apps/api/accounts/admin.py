from django.conf import settings
from django.contrib import admin
from django.contrib.admin.forms import AdminAuthenticationForm
from django.contrib.auth.admin import GroupAdmin, UserAdmin
from django.contrib.auth.models import Group
from django.core.exceptions import ValidationError
from .models import User
from .middleware import password_change_in_app


class EdenAdminAuthenticationForm(AdminAuthenticationForm):
    def clean(self):
        if not settings.DEVELOPMENT:
            raise ValidationError(
                "Sign in with two-step verification through UFALME Group before returning to administration. "
                "Connectez-vous avec la double authentification d’UFALME Group avant de revenir ici."
            )
        return super().clean()

    def confirm_login_allowed(self, user):
        super().confirm_login_allowed(user)
        if user.mfa_enabled or user.mfa_enrollment_required:
            raise ValidationError(
                "Sign in through UFALME Group and set up two-step verification before returning to administration. "
                "Connectez-vous à UFALME Group et activez la double authentification avant de revenir ici."
            )


admin.site.login_form = EdenAdminAuthenticationForm
admin.site.site_header = "UFALME Group"
admin.site.site_title = "UFALME Group"
admin.site.index_template = "management/index.html"
admin.site.site_url = None if settings.MANAGEMENT_ONLY else settings.EDEN_WEB_ORIGIN.rstrip("/") + "/"


class IdentityAdminPolicy:
    """Keep password and privilege management outside delegated editorial roles."""

    def has_add_permission(self, request):
        return request.user.is_superuser and super().has_add_permission(request)

    def has_change_permission(self, request, obj=None):
        return request.user.is_superuser and super().has_change_permission(request, obj)

    def has_delete_permission(self, request, obj=None):
        return request.user.is_superuser and super().has_delete_permission(request, obj)

    def has_view_permission(self, request, obj=None):
        opts = self.model._meta
        return request.user.has_perm(f"{opts.app_label}.view_{opts.model_name}")


admin.site.unregister(Group)


@admin.register(Group)
class EdenGroupAdmin(IdentityAdminPolicy, GroupAdmin):
    pass


@admin.register(User)
class EdenUserAdmin(IdentityAdminPolicy, UserAdmin):
    def user_change_password(self, request, id, form_url=""):
        # A superuser editing their own record must use the same challenge.
        if self.get_object(request, id) == request.user:
            return password_change_in_app(request)
        return super().user_change_password(request, id, form_url)

    fieldsets = UserAdmin.fieldsets + (
        ("UFALME Group", {"fields": ("display_name", "locale", "private_profile")}),
    )
    add_fieldsets = UserAdmin.add_fieldsets + (
        ("UFALME Group", {"fields": ("display_name", "email", "locale", "private_profile")}),
    )
    list_display = ("email", "display_name", "locale", "is_staff", "is_active")
    search_fields = ("username", "email", "display_name")

