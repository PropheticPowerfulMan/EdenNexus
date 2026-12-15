import uuid
from django.conf import settings
from django.db import models
from core.fields import EncryptedTextField


class Resource(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    title = models.CharField(max_length=200)
    title_fr = models.CharField(max_length=200)
    description = models.TextField()
    description_fr = models.TextField()
    kind = models.CharField(max_length=20, choices=[("lesson-plan", "Lesson plan"), ("reading", "Reading"), ("worksheet", "Worksheet")])
    body = models.TextField()
    body_fr = models.TextField()
    license = models.CharField(max_length=100)
    author = models.CharField(max_length=100)
    published = models.BooleanField(default=False, db_index=True)
    institution = models.ForeignKey("institutions.Institution", on_delete=models.PROTECT, null=True, blank=True)

    class Meta:
        ordering = ["title"]


class ReadingEntry(models.Model):
    """A learner's bookmark and optional private note on one resource."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    resource = models.ForeignKey(Resource, on_delete=models.CASCADE, related_name="reading_entries")
    bookmarked = models.BooleanField(default=False)
    annotation = EncryptedTextField(max_length=5000, null=True, blank=True)
    revision = models.UUIDField(default=uuid.uuid4, editable=False)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["user", "resource"], name="one_entry_per_reader"),
            models.CheckConstraint(
                condition=models.Q(bookmarked=True) | models.Q(annotation__isnull=False),
                name="nonempty_reading_entry",
            ),
        ]
        indexes = [models.Index(fields=["user", "bookmarked", "resource"], name="reader_bookmarks")]
