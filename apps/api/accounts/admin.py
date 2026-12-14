from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from .models import User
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

