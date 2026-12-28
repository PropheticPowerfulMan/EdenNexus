from django.conf import settings
from django.db import models


class AuditEvent(models.Model):
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True)
    action = models.CharField(max_length=80)
    object_id = models.CharField(max_length=80, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]


class GuideAsset(models.Model):
    """Content-addressed management guide file, append-only for the runtime role."""

    digest = models.CharField(max_length=64, primary_key=True)
    data = models.BinaryField(editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
