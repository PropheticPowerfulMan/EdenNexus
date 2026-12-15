import base64
import hashlib
from cryptography.fernet import Fernet, MultiFernet
from django.conf import settings
from django.db import models


def journal_keys():
    key = settings.JOURNAL_ENCRYPTION_KEY
    if not key:
        if not settings.DEVELOPMENT:
            raise RuntimeError("Missing journal key")
        key = base64.urlsafe_b64encode(hashlib.sha256(settings.SECRET_KEY.encode()).digest())
    return [Fernet(key), *(Fernet(k) for k in settings.JOURNAL_PREVIOUS_KEYS)]


def journal_cipher():
    # Only the first key encrypts new entries. Retired keys are read-only.
    return MultiFernet(journal_keys())


class EncryptedTextField(models.TextField):
    """Authenticated encryption at rest; never sends journal plaintext to external services."""

    def from_db_value(self, value, expression, connection):
        if value is None:
            return value
        return journal_cipher().decrypt(value.encode()).decode()

    def get_prep_value(self, value):
        if value is None:
            return value
        return journal_cipher().encrypt(str(value).encode()).decode()

