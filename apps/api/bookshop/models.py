import uuid

from django.conf import settings
from django.db import models


class Edition(models.Model):
    """Published by a trusted importer. One immutable PDF and price per edition."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    title = models.CharField(max_length=160)
    language = models.CharField(max_length=2, choices=settings.LANGUAGES)
    mode = models.CharField(max_length=16)
    digest = models.CharField(max_length=64)
    pages = models.PositiveIntegerField()
    amount_minor = models.PositiveIntegerField()
    free = models.BooleanField(default=False, editable=False)
    currency = models.CharField(max_length=3)
    listed = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "id"]
        constraints = [
            models.UniqueConstraint(fields=["mode", "digest"], name="book_unique_pdf"),
            # The live catalogue includes the free members collection. Never
            # publish the same master there twice under different access rules.
            models.UniqueConstraint(
                fields=["digest"], condition=models.Q(mode="members") | models.Q(mode="stripe_live"),
                name="book_one_live_pdf",
            ),
            models.CheckConstraint(
                condition=models.Q(free=True, amount_minor=0) |
                (models.Q(free=False, amount_minor__gt=0) & ~models.Q(mode="members")),
                name="book_access_price",
            ),
        ]


class Order(models.Model):
    class State(models.TextChoices):
        OPEN = "open"
        PAID = "paid"
        EXPIRED = "expired"
        REVOKED = "revoked"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    edition = models.ForeignKey(Edition, on_delete=models.PROTECT)
    session_id = models.CharField(max_length=255, null=True, unique=True)
    payment_id = models.CharField(max_length=255, null=True, unique=True)
    state = models.CharField(max_length=12, choices=State, default=State.OPEN)
    created_at = models.DateTimeField(auto_now_add=True)
    changed_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["user", "edition"], condition=models.Q(state="open") | models.Q(state="paid"),
                name="book_one_current_order",
            ),
        ]


class Receipt(models.Model):
    event_id = models.CharField(primary_key=True, max_length=255)
    order = models.ForeignKey(Order, on_delete=models.PROTECT)
    digest = models.CharField(max_length=64)
    created_at = models.DateTimeField(auto_now_add=True)
