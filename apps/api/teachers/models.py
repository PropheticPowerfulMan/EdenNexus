import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q


class Work(models.Model):
    """Author ownership is private. The public byline is supplied separately."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    resource = models.OneToOneField(
        "library.Resource", related_name="teacher_work", null=True, on_delete=models.PROTECT
    )


class Revision(models.Model):
    class State(models.TextChoices):
        DRAFT = "draft"
        PENDING = "pending"
        APPROVED = "approved"
        REJECTED = "rejected"
        REPLACED = "replaced"
        WITHDRAWN = "withdrawn"

    class License(models.TextChoices):
        BY = "CC BY 4.0"
        SHARE_ALIKE = "CC BY-SA 4.0"
        ZERO = "CC0 1.0"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    work = models.ForeignKey(Work, related_name="revisions", on_delete=models.CASCADE)
    number = models.PositiveIntegerField()
    status = models.CharField(max_length=12, choices=State, default=State.DRAFT)
    title = models.CharField(max_length=200)
    title_fr = models.CharField(max_length=200)
    description = models.CharField(max_length=500)
    description_fr = models.CharField(max_length=500)
    body = models.TextField(max_length=30000)
    body_fr = models.TextField(max_length=30000)
    kind = models.CharField(max_length=20, choices=[
        ("lesson-plan", "Lesson plan"), ("reading", "Reading"), ("worksheet", "Worksheet")
    ])
    author = models.CharField(max_length=100)
    license = models.CharField(max_length=24, choices=License)
    created_at = models.DateTimeField(auto_now_add=True)
    reviewer = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)
    review_note = models.CharField(max_length=500, blank=True)
    reviewed_at = models.DateTimeField(null=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        permissions = [("review_revision", "Review submissions and resolve public resource reports")]
        indexes = [models.Index(fields=["status", "created_at"], name="teacher_review_queue")]
        constraints = [
            models.UniqueConstraint(fields=["work", "number"], name="teacher_work_number"),
            models.UniqueConstraint(fields=["work"], condition=Q(status="approved"), name="teacher_one_approved"),
            models.UniqueConstraint(fields=["work"], condition=Q(status="pending"), name="teacher_one_pending"),
            models.CheckConstraint(condition=Q(number__gte=1), name="teacher_positive_version"),
        ]


class Rating(models.Model):
    resource = models.ForeignKey("library.Resource", related_name="ratings", on_delete=models.CASCADE)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    score = models.PositiveSmallIntegerField()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["resource", "user"], name="teacher_one_rating"),
            models.CheckConstraint(condition=Q(score__gte=1, score__lte=5), name="teacher_rating_range"),
        ]


class Report(models.Model):
    class State(models.TextChoices):
        OPEN = "open"
        DISMISSED = "dismissed"
        REMOVED = "removed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    resource = models.ForeignKey("library.Resource", on_delete=models.PROTECT)
    reporter = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="material_reports")
    reason = models.CharField(max_length=500)
    status = models.CharField(max_length=12, choices=State, default=State.OPEN)
    created_at = models.DateTimeField(auto_now_add=True)
    resolver = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="resolved_material_reports"
    )
    resolved_at = models.DateTimeField(null=True)

    class Meta:
        ordering = ["created_at", "id"]
        indexes = [models.Index(fields=["status", "created_at"], name="teacher_report_queue")]
        constraints = [
            models.UniqueConstraint(fields=["resource", "reporter"], condition=Q(status="open"),
                                    name="teacher_one_open_report"),
        ]
