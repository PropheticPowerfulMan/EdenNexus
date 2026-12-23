from datetime import datetime, timedelta, timezone as tz
from smtplib import SMTPException
from unittest.mock import patch

import pytest
from django.contrib import admin
from django.core import mail
from django.core.exceptions import PermissionDenied
from django.test import RequestFactory
from django.utils import timezone

from accounts.models import User
from core.models import AuditEvent
from .models import Delivery, Follow, Issue, Preference
from .tasks import due, send_newsletters, send_reminders


pytestmark = pytest.mark.django_db


def subscribe(name, locale="en", newsletter=False, country=None):
    user = User.objects.create_user(username=name, email=f"{name}@example.test")
    pref = Preference.objects.create(
        user=user, address_key=Preference.fingerprint(user), locale=locale,
        newsletter_since=timezone.now() if newsletter else None,
        reminders_since=timezone.now() if country else None,
    )
    if country:
        Follow.objects.create(preference=pref, country=country)
    return pref


def issue(queued=True):
    return Issue.objects.create(
        subject_en="Weekly edition", subject_fr="Édition de la semaine",
        body_en="An invitation to write.", body_fr="Une invitation à écrire.",
        queued_at=timezone.now() if queued else None,
    )


def test_drafts_and_queue_are_permissioned_and_frozen():
    request = RequestFactory().post("/admin/")
    request.user = User.objects.create_user(username="editor", email="editor@example.test", is_staff=True)
    policy = admin.site._registry[Issue]
    draft = issue(queued=False)
    assert send_newsletters() == 0
    with pytest.raises(PermissionDenied):
        policy.queue(request, Issue.objects.all())
    request.user.is_superuser = True
    with patch.object(policy, "message_user"):
        policy.queue(request, Issue.objects.all())
        policy.queue(request, Issue.objects.all())
    draft.refresh_from_db()
    assert draft.queued_at and not policy.has_change_permission(request, draft)
    with pytest.raises(PermissionDenied):
        policy.save_model(request, draft, None, True)
    assert AuditEvent.objects.filter(action="participation.issue.queue").count() == 1


def test_only_previously_opted_in_active_current_addresses_receive_individual_mail(settings):
    settings.EMAIL_BACKEND = "django.core.mail.backends.smtp.EmailBackend"
    subscribe("english", newsletter=True)
    subscribe("french", "fr", newsletter=True)
    subscribe("reminders", country="CD")
    inactive = subscribe("inactive", newsletter=True)
    changed = subscribe("old", newsletter=True)
    opted_out = subscribe("withdrawn", newsletter=True)
    draft = issue(queued=False)
    sent = issue()
    changed.user.email = "different@example.test"
    changed.user.save()
    inactive.user.is_active = False
    inactive.user.save()
    opted_out.newsletter_since = None
    opted_out.save()
    late = subscribe("later", newsletter=True)
    late.newsletter_since = sent.queued_at + timedelta(seconds=1)
    late.save()
    with patch("django.core.mail.backends.smtp.EmailBackend.send_messages", side_effect=AssertionError()):
        assert send_newsletters() == 2
        assert send_newsletters() == 0
    assert len(mail.outbox) == 2
    for msg in mail.outbox:
        assert len(msg.to) == 1 and not msg.cc and not msg.bcc
        assert "/forum/#subscriptions" in msg.body
        if msg.to == ["english@example.test"]:
            assert msg.subject == sent.subject_en and sent.body_en in msg.body
        else:
            assert msg.to == ["french@example.test"]
            assert msg.subject == sent.subject_fr and sent.body_fr in msg.body
    draft.refresh_from_db()
    sent.refresh_from_db()
    assert sent.processed_at and not draft.processed_at
    assert Delivery.objects.filter(state=Delivery.State.SIMULATED).count() == 2


def test_production_opt_in_and_ambiguous_smtp_failure_no_retry(settings, monkeypatch):
    subscribe("tester", newsletter=True)
    published = issue()
    settings.DEVELOPMENT = False
    monkeypatch.setattr(settings, "UFALME_PARTICIPATION_MAIL", False, raising=False)
    with patch("participation.tasks.mail.send_mail", side_effect=SMTPException("Unconfirmed")) as send:
        assert send_newsletters() == 0 and not send.called
        settings.UFALME_PARTICIPATION_MAIL = True
        assert send_newsletters() == 0
        Issue.objects.filter(pk=published.pk).update(processed_at=None)
        assert send_newsletters() == 0
        assert send.call_count == 1
    assert Delivery.objects.get().state == Delivery.State.FAILED


def test_reminders_recheck_follow_and_consent_and_deduplicate():
    interested = subscribe("kinshasa", "fr", country="CD")
    subscribe("other", country="NG")
    subscribe("newsletter", newsletter=True)
    for day in (31, 7, 29):
        month = 5 if day == 31 else 6
        now = datetime(2027, month, day, 8, tzinfo=tz.utc)
        expected = 0 if day == 7 else 1
        with patch("participation.tasks.timezone.now", return_value=now):
            assert send_reminders() == expected
            assert send_reminders() == 0
    assert len(mail.outbox) == 2
    for message in mail.outbox:
        assert message.to == ["kinshasa@example.test"]
        assert "/forum/?country=CD&year=2027" in message.body
        assert "diaspora" in message.body
    assert "J−30" in mail.outbox[0].subject and "J−1" in mail.outbox[1].subject
    interested.reminders_since = None
    interested.save()
    with patch("participation.tasks.timezone.now", return_value=datetime(2028, 6, 23, 8, tzinfo=tz.utc)):
        assert send_reminders() == 0


def test_calendar_uses_capital_time_and_crosses_new_year():
    # Kinshasa is already on 23 June. Cameroon's next commemoration is in January.
    before = list(due(datetime(2027, 6, 22, 22, 59, tzinfo=tz.utc)))
    after = list(due(datetime(2027, 6, 22, 23, 0, tzinfo=tz.utc)))
    assert all(country["code"] != "CD" for country, *_ in before)
    assert any(country["code"] == "CD" and days == 7 for country, _, days in after)
    january = list(due(datetime(2027, 12, 31, 12, tzinfo=tz.utc)))
    assert any(country["code"] == "CM" and date.year == 2028 and days == 1
               for country, date, days in january)
