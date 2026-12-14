import uuid
from django.contrib.auth.models import AbstractUser
from django.db import models
from django.db.models.functions import Lower


class User(AbstractUser):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField(unique=True)
    display_name = models.CharField(max_length=80)
    locale = models.CharField(max_length=2, choices=[("en", "English"), ("fr", "Français")], default="en")
    private_profile = models.BooleanField(default=True)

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
