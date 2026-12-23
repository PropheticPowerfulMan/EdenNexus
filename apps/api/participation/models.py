from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils.crypto import constant_time_compare, salted_hmac


class Post(models.Model):
    class Category(models.TextChoices):
        PROGRESS = "progress", "Progress"
        MISTAKES = "mistakes", "Lessons from mistakes"
        OUTLOOK = "outlook", "Outlook"
        HERITAGE = "heritage", "Heritage"
        EDUCATION = "education", "Education"
        ACTIVITIES = "activities", "Community and diaspora activities"
        OTHER = "other", "Other"

    class State(models.TextChoices):
        PENDING = "pending", "Awaiting review"
        APPROVED = "approved", "Approved for public display"
        HIDDEN = "hidden", "Hidden"

    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    parent = models.ForeignKey("self", null=True, blank=True, related_name="responses", on_delete=models.CASCADE)
    country = models.CharField(max_length=2)
    year = models.PositiveSmallIntegerField()
    category = models.CharField(max_length=16, choices=Category.choices)
    title = models.CharField(max_length=140)
    body = models.TextField(max_length=3000)
    state = models.CharField(max_length=12, choices=State.choices, default=State.PENDING)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [
            models.Index(fields=["country", "year", "state", "category", "-id"]),
            models.Index(fields=["parent", "state", "-id"]),
        ]

    def __str__(self):
        return f"{self.country} {self.year} • #{self.pk}"

    @classmethod
    def public(cls):
        # A hidden thread must also disappear from direct reply searches and reports.
        return cls.objects.filter(
            Q(parent=None) | Q(parent__state=cls.State.APPROVED, parent__author__is_active=True),
            state=cls.State.APPROVED, author__is_active=True,
        )


class Flag(models.Model):
    post = models.ForeignKey(Post, on_delete=models.CASCADE)
    reporter = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    reason = models.TextField(max_length=500)
    created_at = models.DateTimeField(auto_now_add=True)
    resolved = models.BooleanField(default=False)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["post", "reporter"], name="forum_one_report")]


class Preference(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    locale = models.CharField(max_length=2, choices=settings.LANGUAGES)
    address_key = models.CharField(max_length=64)
    newsletter_since = models.DateTimeField(null=True, db_index=True)
    reminders_since = models.DateTimeField(null=True)
    changed_at = models.DateTimeField(auto_now=True)

    @staticmethod
    def fingerprint(user):
        # A new address needs its own opt-in even if the account is unchanged.
        return salted_hmac("ufalme.mail", f"{user.pk}:{user.email}", algorithm="sha256").hexdigest()

    def matches(self, user):
        return constant_time_compare(self.address_key, self.fingerprint(user))


class Follow(models.Model):
    preference = models.ForeignKey(Preference, on_delete=models.CASCADE, related_name="follows")
    country = models.CharField(max_length=2, db_index=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["preference", "country"], name="forum_one_country")]


class Issue(models.Model):
    subject_en = models.CharField(max_length=160)
    subject_fr = models.CharField(max_length=160)
    body_en = models.TextField(max_length=20000)
    body_fr = models.TextField(max_length=20000)
    queued_at = models.DateTimeField(null=True, editable=False)
    processed_at = models.DateTimeField(null=True, editable=False)

    class Meta:
        verbose_name = "newsletter issue"
        permissions = [("publish_issue", "Can queue a newsletter for delivery")]

    def __str__(self):
        return self.subject_en


class Delivery(models.Model):
    class State(models.TextChoices):
        RESERVED = "reserved", "Reserved"
        SENT = "sent", "SMTP accepted"
        SIMULATED = "simulated", "Development simulation"
        FAILED = "failed", "Delivery unconfirmed"

    preference = models.ForeignKey(Preference, on_delete=models.CASCADE)
    campaign = models.CharField(max_length=60)
    state = models.CharField(max_length=12, choices=State.choices, default=State.RESERVED)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["campaign", "preference"], name="forum_mail_once")
        ]
