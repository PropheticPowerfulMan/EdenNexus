from django.contrib import admin
from django.core.exceptions import PermissionDenied
from django.db import transaction
from django.utils import timezone

from core.models import AuditEvent
from .models import Delivery, Flag, Issue, Post


def audit(request, action, obj):
    AuditEvent.objects.create(actor=request.user, action="participation." + action, object_id=str(obj.pk))


class ReviewAdmin(admin.ModelAdmin):
    actions = None

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(Post)
class PostAdmin(ReviewAdmin):
    list_display = ("id", "state", "country", "year", "category", "title", "created_at")
    list_filter = ("state", "country", "year", "category")
    readonly_fields = ("country", "year", "category", "parent", "title", "body", "created_at")
    fields = (*readonly_fields, "state")
    ordering = ("-id",)

    def save_model(self, request, obj, form, change):
        # No rewriting the source or changing its author in the review interface.
        obj.save(update_fields=["state"])
        audit(request, "moderation." + obj.state, obj)


@admin.register(Flag)
class FlagAdmin(ReviewAdmin):
    list_display = ("post", "resolved", "created_at")
    list_filter = ("resolved",)
    readonly_fields = ("post", "reason", "created_at")
    fields = (*readonly_fields, "resolved")

    def save_model(self, request, obj, form, change):
        obj.save(update_fields=["resolved"])
        audit(request, "flag.resolve" if obj.resolved else "flag.reopen", obj)


@admin.register(Issue)
class IssueAdmin(admin.ModelAdmin):
    list_display = ("subject_en", "subject_fr", "queued_at", "processed_at")
    readonly_fields = ("queued_at", "processed_at")
    actions = ["queue"]

    def has_delete_permission(self, request, obj=None):
        return False

    def has_change_permission(self, request, obj=None):
        return not (obj and obj.queued_at) and super().has_change_permission(request, obj)

    def has_publish_permission(self, request):
        return request.user.has_perm("participation.publish_issue")

    def save_model(self, request, obj, form, change):
        if change and Issue.objects.select_for_update().get(pk=obj.pk).queued_at:
            raise PermissionDenied()
        super().save_model(request, obj, form, change)
        audit(request, "issue.edit", obj)

    @admin.action(description="Queue selected drafts for opted-in subscribers", permissions=["publish"])
    @transaction.atomic
    def queue(self, request, queryset):
        if not self.has_publish_permission(request):
            raise PermissionDenied()
        now = timezone.now()
        count = 0
        for issue in queryset.select_for_update().filter(queued_at=None).order_by("pk"):
            issue.queued_at = now
            issue.save(update_fields=["queued_at"])
            audit(request, "issue.queue", issue)
            count += 1
        self.message_user(request, f"{count} newsletter issue(s) queued.")


@admin.register(Delivery)
class DeliveryAdmin(ReviewAdmin):
    list_display = ("campaign", "state", "created_at")
    list_filter = ("state", "created_at")
    fields = readonly_fields = list_display

    def has_change_permission(self, request, obj=None):
        return False
