"""Only campaign-level jobs are queued. No recipient or message data in Celery."""
from datetime import date
from smtplib import SMTPException
from zoneinfo import ZoneInfo

from celery import shared_task
from django.conf import settings
from django.core import mail
from django.db import transaction
from django.utils import timezone

from .calendar_data import countries
from .models import Delivery, Issue, Preference

LEADS = (30, 7, 1)


def due(now):
    for country in countries():
        today = now.astimezone(ZoneInfo(country["zone"])).date()
        anniversary = date(today.year, country["month"], country["day"])
        if anniversary < today:
            anniversary = anniversary.replace(year=today.year + 1)
        days = (anniversary - today).days
        if days in LEADS:
            yield country, anniversary, days


def invitation(country, anniversary, days, locale):
    name = country[locale]
    url = f'{settings.EDEN_WEB_ORIGIN}/forum/?country={country["code"]}&year={anniversary.year}'
    if locale == "fr":
        subject = f"{name} • J−{days} • Forum UFALME"
        body = (
            f"{name} • {anniversary:%d/%m/%Y}\n{country['noteFr']}\n\n"
            "Quels progrès constatez-vous ? Quelle erreur éviter et quelle initiative soutenir ? "
            "Partagez un témoignage, une source historique ou une activité de votre association "
            "dans le pays ou dans la diaspora. Les contributions approuvées peuvent figurer "
            "dans la fiche publique. Omettez les coordonnées et les données personnelles."
        )
    else:
        unit = "day" if days == 1 else "days"
        subject = f"{name} • {days} {unit} to go • UFALME Forum"
        body = (
            f"{name} • {anniversary:%Y-%m-%d}\n{country['noteEn']}\n\n"
            "What progress have you seen? Which mistake can we avoid and which initiative deserves support? "
            "Share an experience, a historical source or an activity of your local or diaspora association. "
            "Approved contributions may appear in the public report. Omit contact and personal details."
        )
    return subject, f"{body}\n\n{url}"


def dispatch(campaign, audience, compose):
    candidates = audience.exclude(delivery__campaign=campaign).values_list("pk", flat=True)
    count = 0
    for pk in candidates.iterator(chunk_size=200):
        # Recheck eligibility after enumeration. Reserve before SMTP, so a competing
        # worker or replay cannot deliver the same campaign twice.
        with transaction.atomic():
            pref = audience.select_for_update(of=("self",)).select_related("user").filter(pk=pk).first()
            if not pref or not pref.matches(pref.user) or not pref.user.email:
                continue
            delivery, created = Delivery.objects.get_or_create(preference=pref, campaign=campaign)
            if not created:
                continue
        subject, text = compose(pref.locale)
        footer = "Se désabonner ou modifier mes choix" if pref.locale == "fr" else "Unsubscribe or change preferences"
        body = f"{text}\n\nUFALME Group • {footer}\n{settings.EDEN_WEB_ORIGIN}/forum/#subscriptions"
        state = Delivery.State.FAILED
        try:
            # Even an SMTP-enabled developer machine must not contact real subscribers.
            connection = mail.get_connection("django.core.mail.backends.locmem.EmailBackend") if settings.DEVELOPMENT else None
            if mail.send_mail(subject, body, settings.DEFAULT_FROM_EMAIL, [pref.user.email], connection=connection):
                state = Delivery.State.SIMULATED if settings.DEVELOPMENT else Delivery.State.SENT
                count += 1
        except (SMTPException, OSError, ValueError):
            # The exception may contain a private address or partial message.
            # Never retry automatically after ambiguous SMTP acceptance.
            pass
        Delivery.objects.filter(pk=delivery.pk).update(state=state)
    return count


def enabled():
    return settings.DEVELOPMENT or getattr(settings, "UFALME_PARTICIPATION_MAIL", False)


@shared_task
def send_reminders():
    if not enabled():
        return 0
    count = 0
    for country, anniversary, days in due(timezone.now()):
        code = country["code"]
        audience = Preference.objects.filter(
            reminders_since__isnull=False, user__is_active=True, follows__country=code,
        )
        count += dispatch(
            f"forum:{code}:{anniversary.year}:{days}", audience,
            lambda locale: invitation(country, anniversary, days, locale),
        )
    return count


@shared_task
def send_newsletters():
    if not enabled():
        return 0
    count = 0
    for issue in Issue.objects.filter(queued_at__isnull=False, processed_at=None).order_by("pk"):
        audience = Preference.objects.filter(newsletter_since__lte=issue.queued_at, user__is_active=True)
        count += dispatch(
            f"issue:{issue.pk}", audience,
            lambda locale: (issue.subject_fr, issue.body_fr) if locale == "fr" else (issue.subject_en, issue.body_en),
        )
        Issue.objects.filter(pk=issue.pk, processed_at=None).update(processed_at=timezone.now())
    return count
