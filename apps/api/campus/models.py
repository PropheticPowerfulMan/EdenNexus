import uuid
from django.conf import settings
from django.db import models


class Invite(models.Model):
    institution = models.ForeignKey("institutions.Institution", on_delete=models.CASCADE)
    digest = models.CharField(max_length=64, unique=True)
    issuer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    valid_until = models.DateTimeField()
    consumed_at = models.DateTimeField(null=True)


class Contribution(models.Model):
    class State(models.TextChoices):
        REVIEW = "review", "Needs review"
        VISIBLE = "visible", "Published"
        HIDDEN = "hidden", "Hidden"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    membership = models.ForeignKey("institutions.Membership", on_delete=models.CASCADE)
    question = models.CharField(max_length=240)
    body = models.TextField(max_length=3000)
    state = models.CharField(max_length=10, choices=State.choices, default=State.REVIEW)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["state", "-created_at"])]


class Report(models.Model):
    contribution = models.ForeignKey(Contribution, on_delete=models.CASCADE)
    reporter = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    reason = models.CharField(max_length=500)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["contribution", "reporter"], name="one_report_per_member")]


class Mute(models.Model):
    viewer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    membership = models.ForeignKey("institutions.Membership", on_delete=models.CASCADE)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["viewer", "membership"], name="one_mute_per_member")]
