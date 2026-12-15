import uuid
from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models


class Course(models.Model):
    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        REVIEW = "review", "Review"
        PUBLISHED = "published", "Published"
        ARCHIVED = "archived", "Archived"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    slug = models.SlugField(unique=True)
    title = models.CharField(max_length=200)
    title_fr = models.CharField(max_length=200)
    summary = models.TextField()
    summary_fr = models.TextField()
    category = models.CharField(max_length=30, choices=[("academy", "Academy"), ("discipleship", "Discipleship"), ("heritage", "African heritage")])
    level = models.CharField(max_length=30, default="Beginner")
    duration_minutes = models.PositiveIntegerField(default=30)
    instructor_name = models.CharField(max_length=100)
    image_key = models.CharField(max_length=40, default="learning")
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.DRAFT, db_index=True)
    institution = models.ForeignKey("institutions.Institution", on_delete=models.PROTECT, null=True, blank=True)
    prerequisite = models.ForeignKey(
        "self", on_delete=models.PROTECT, null=True, blank=True, related_name="followups",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "title"]
        indexes = [models.Index(fields=["institution", "status"])]
        constraints = [
            models.CheckConstraint(condition=~models.Q(id=models.F("prerequisite_id")), name="course_not_own_requirement"),
        ]

    def clean(self):
        super().clean()
        seen = {self.pk}
        parent = self.prerequisite_id
        while parent:
            if parent in seen:
                raise ValidationError({"prerequisite": "A course sequence cannot contain cycles."})
            seen.add(parent)
            previous = Course.objects.filter(
                pk=parent, institution_id=self.institution_id, status=Course.Status.PUBLISHED,
            ).values("prerequisite_id").first()
            if previous is None:
                raise ValidationError({"prerequisite": "Choose a published course in the same institution."})
            parent = previous["prerequisite_id"]
        if not self._state.adding:
            if self.enrollments.exists() and not Course.objects.filter(
                pk=self.pk, prerequisite_id=self.prerequisite_id, institution_id=self.institution_id,
            ).exists():
                raise ValidationError("Do not change the scope or requirements of an enrolled course.")
            if self.followups.filter(status=self.Status.PUBLISHED).exists() and (
                self.status != self.Status.PUBLISHED or self.followups.exclude(institution_id=self.institution_id).exists()
            ):
                raise ValidationError("Other published courses require this course.")


class Lesson(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name="lessons")
    title = models.CharField(max_length=200)
    title_fr = models.CharField(max_length=200)
    body = models.TextField()
    body_fr = models.TextField()
    position = models.PositiveIntegerField()

    class Meta:
        ordering = ["position"]
        constraints = [models.UniqueConstraint(fields=["course", "position"], name="unique_lesson_position")]


class Enrollment(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="enrollments")
    course = models.ForeignKey(Course, on_delete=models.PROTECT, related_name="enrollments")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["user", "course"], name="unique_course_enrollment")]


class LessonCompletion(models.Model):
    enrollment = models.ForeignKey(Enrollment, on_delete=models.CASCADE, related_name="completions")
    lesson = models.ForeignKey(Lesson, on_delete=models.CASCADE)
    completed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["enrollment", "lesson"], name="unique_lesson_completion")]


class Certificate(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    enrollment = models.OneToOneField(Enrollment, on_delete=models.CASCADE, related_name="certificate")
    course_title = models.CharField(max_length=200)
    course_title_fr = models.CharField(max_length=200)
    issued_at = models.DateTimeField(auto_now_add=True)
    revoked_at = models.DateTimeField(null=True, editable=False)
    revoked_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, editable=False, on_delete=models.SET_NULL, related_name="+",
    )
    revocation_reason = models.CharField(max_length=24, blank=True, editable=False)

    class Meta:
        permissions = [("revoke_certificate", "Revoke a course certificate")]
        constraints = [
            models.CheckConstraint(
                condition=(
                    models.Q(revoked_at__isnull=True, revoked_by__isnull=True, revocation_reason="")
                    | models.Q(revoked_at__isnull=False, revocation_reason__in=["issued_in_error", "integrity"])
                ),
                name="certificate_revocation_consistent",
            ),
        ]
