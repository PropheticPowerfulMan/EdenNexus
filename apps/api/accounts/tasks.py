"""Build recovery links only inside the mail worker, never in task arguments."""
import logging
import time

from celery import shared_task
from django.conf import settings
from django.contrib.auth.tokens import PasswordResetTokenGenerator
from django.core.mail import send_mail
from django.utils.crypto import constant_time_compare

from core.models import AuditEvent
from .factors import fingerprint
from .models import User

logger = logging.getLogger(__name__)


@shared_task(ignore_result=True)
def deliver_registration(ticket):
    from .registration import deliver

    try:
        deliver(ticket)
    except Exception:
        # SMTP and database errors may expose the destination or content.
        logger.error("Registration mail delivery failed")


class ResetToken(PasswordResetTokenGenerator):
    def _make_hash_value(self, user, timestamp):
        return super()._make_hash_value(user, timestamp) + ":" + user.mfa_secret


tokens = ResetToken()


def account_stamp(user, issued):
    return fingerprint("mail-state", f"{user.pk}:{issued}:" + tokens._make_hash_value(user, issued))


@shared_task(ignore_result=True)
def deliver_reset(uid, issued, stamp):
    if not uid or not 0 <= int(time.time()) - issued < settings.PASSWORD_RESET_TIMEOUT:
        return
    user = User.objects.filter(pk=uid, is_active=True).first()
    if not user or not user.has_usable_password() or not constant_time_compare(stamp, account_stamp(user, issued)):
        return
    link = f"{settings.EDEN_WEB_ORIGIN}/#reset={user.pk}.{tokens.make_token(user)}"
    minutes = settings.PASSWORD_RESET_TIMEOUT // 60
    if user.locale == "fr":
        subject = "UFALME Group · Réinitialisation du mot de passe"
        message = (
            f"Pour choisir un nouveau mot de passe, ouvrez ce lien dans les {minutes} minutes.\n\n"
            f"{link}\n\nSi vous n’avez pas fait cette demande, ignorez ce courriel."
        )
    else:
        subject = "UFALME Group · Reset your password"
        message = (
            f"Open this link within {minutes} minutes to choose a new password.\n\n"
            f"{link}\n\nIf you did not request this change, ignore this email."
        )
    try:
        sent = send_mail(subject, message, settings.DEFAULT_FROM_EMAIL, [user.email])
    except Exception:
        # Provider errors may contain mail content, addresses or credentials.
        logger.error("Password recovery delivery failed")
        sent = 0
    AuditEvent.objects.create(actor=user, action="account.reset_sent" if sent else "account.reset_undelivered")
