from django.contrib import admin
from django.contrib.admin.forms import AdminAuthenticationForm
from django.contrib.auth.admin import UserAdmin
from django.core.exceptions import ValidationError
from .models import User


class EdenAdminAuthenticationForm(AdminAuthenticationForm):
    def clean(self):
        from django.conf import settings

        if not settings.DEVELOPMENT:
            raise ValidationError(
                "Sign in with two-step verification through EDEN NEXUS before returning to administration. "
                "Connectez-vous avec la double authentification d’EDEN NEXUS avant de revenir ici."
            )
        return super().clean()

    def confirm_login_allowed(self, user):
        super().confirm_login_allowed(user)
        if user.mfa_enabled or user.mfa_enrollment_required:
            raise ValidationError(
                "Sign in through EDEN NEXUS and set up two-step verification before returning to administration. "
                "Connectez-vous à EDEN NEXUS et activez la double authentification avant de revenir ici."
            )


admin.site.login_form = EdenAdminAuthenticationForm


@admin.register(User)
class EdenUserAdmin(UserAdmin):
    fieldsets = UserAdmin.fieldsets + (
        ("EDEN NEXUS", {"fields": ("display_name", "locale", "private_profile")}),
    )
    add_fieldsets = UserAdmin.add_fieldsets + (
        ("EDEN NEXUS", {"fields": ("display_name", "email", "locale", "private_profile")}),
    )
    list_display = ("email", "display_name", "locale", "is_staff", "is_active")
    search_fields = ("username", "email", "display_name")

