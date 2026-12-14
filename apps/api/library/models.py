import uuid
from django.db import models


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
