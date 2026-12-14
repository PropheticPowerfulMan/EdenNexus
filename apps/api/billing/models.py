import uuid
from django.conf import settings
from django.db import models


class Checkout(models.Model):
    class State(models.TextChoices):
        OPEN = "open"
        PAID = "paid"
        FAILED = "failed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    idempotency_key = models.UUIDField()
    plan = models.CharField(max_length=32)
    payment_method = models.CharField(max_length=24)
    amount_minor = models.PositiveIntegerField()
    currency = models.CharField(max_length=3)
    coupon = models.CharField(max_length=32, blank=True)
    state = models.CharField(max_length=12, choices=State, default=State.OPEN)
    created_at = models.DateTimeField(auto_now_add=True)
    settled_at = models.DateTimeField(null=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [models.Index(fields=["user", "created_at"], name="sandbox_order_history")]
        constraints = [
            models.UniqueConstraint(fields=["user", "idempotency_key"], name="sandbox_per_user_idempotency"),
            models.CheckConstraint(condition=models.Q(amount_minor__gt=0), name="sandbox_positive_amount"),
        ]


class WebhookReceipt(models.Model):
    event_id = models.UUIDField(primary_key=True)
    checkout = models.ForeignKey(Checkout, on_delete=models.CASCADE)
    payload_digest = models.CharField(max_length=64)
    received_at = models.DateTimeField(auto_now_add=True)


class SandboxSubscription(models.Model):
    """A simulation record. Authorization never derives from this table."""

    checkout = models.OneToOneField(Checkout, on_delete=models.CASCADE)
    expires_at = models.DateTimeField()
