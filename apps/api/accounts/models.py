import os
import uuid
from django.conf import settings
from django.contrib.auth.models import AbstractUser
from django.db import models
from django.db.models.functions import Lower


class User(AbstractUser):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField(unique=True)
    display_name = models.CharField(max_length=80)
    locale = models.CharField(max_length=2, choices=[("en", "English"), ("fr", "Français")], default="en")
    private_profile = models.BooleanField(default=True)
    # Pending enrollment exists only in the requesting session, encrypted.
    mfa_secret = models.TextField(blank=True, editable=False)
    mfa_last_step = models.BigIntegerField(default=-1, editable=False)
    mfa_recovery_hashes = models.JSONField(default=list, editable=False)
    temporary_until = models.DateTimeField(null=True, editable=False)

    @property
    def must_change_password(self):
        return self.temporary_until is not None

    @property
    def can_manage_site(self):
        return self.is_active and self.is_staff and self.is_superuser

    @property
    def mfa_enabled(self):
        return bool(self.mfa_secret)

    @property
    def mfa_required_by_policy(self):
        # Explicit host-side exception for a single, already provisioned owner.
        # Never switches off an enrolled authenticator or skips password rotation.
        if (self.can_manage_site and self.pk and not self.mfa_enabled
                and os.getenv("UFALME_OPTIONAL_MFA_OWNER_ID") == str(self.pk)):
            return False
        return not settings.DEVELOPMENT and (self.is_staff or self.is_superuser)

    @property
    def mfa_enrollment_required(self):
        return self.must_change_password or (self.mfa_required_by_policy and not self.mfa_enabled)

    class Meta(AbstractUser.Meta):
        constraints = [models.UniqueConstraint(Lower("email"), name="unique_user_email_lower")]

    def save(self, *args, **kwargs):
        self.email = self.email.strip().lower()
        super().save(*args, **kwargs)


class AccountSession(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="account_sessions")
    session = models.OneToOneField("sessions.Session", related_name="account_session", on_delete=models.CASCADE)
    issued_at = models.DateTimeField(auto_now_add=True)
    label = models.CharField(max_length=60)

    class Meta:
        indexes = [models.Index(fields=["user", "issued_at"], name="account_recent_sessions")]


class Portrait(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.OneToOneField(User, null=True, on_delete=models.CASCADE)
    institution = models.OneToOneField("institutions.Institution", null=True, on_delete=models.CASCADE)
    pixels = models.BinaryField(editable=False)

    class Meta:
        constraints = [models.CheckConstraint(
            condition=models.Q(owner__isnull=False, institution__isnull=True)
            | models.Q(owner__isnull=True, institution__isnull=False), name="one_portrait_subject",
        )]
