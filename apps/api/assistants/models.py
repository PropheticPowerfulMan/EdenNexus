from django.conf import settings
from django.db import models
from django.db.models import Q


class SourceApproval(models.Model):
    """Approval belongs to an exact edition and never grants read access."""

    lesson = models.OneToOneField(
        "academy.Lesson", null=True, on_delete=models.CASCADE, related_name="assistant_approval"
    )
    resource = models.OneToOneField(
        "library.Resource", null=True, on_delete=models.CASCADE, related_name="assistant_approval"
    )
    digest = models.CharField(max_length=64)
    approved_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=Q(lesson__isnull=True, resource__isnull=False)
                | Q(lesson__isnull=False, resource__isnull=True),
                name="assistant_single_source",
            )
        ]


class DailyUsage(models.Model):
    """Aggregate counts only. No prompts, answers, mode, or source identifiers."""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    day = models.DateField(db_index=True)
    requests = models.PositiveIntegerField(default=0)
    excerpts = models.PositiveIntegerField(default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["user", "day"], name="assistant_daily_usage")
        ]
