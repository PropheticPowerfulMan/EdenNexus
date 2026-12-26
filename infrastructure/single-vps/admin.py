"""Create the first UFALME manager via a private SSH stdin stream."""
from datetime import timedelta
import json
import os
import sys

sys.path.insert(0, "/app")
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
import django

django.setup()
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.validators import validate_email
from django.db import connection, transaction
from django.utils import timezone

email, password = json.load(sys.stdin)
validate_email(email)
if len(password) < 16:
    raise ValueError("Minimum 16 characters")
User = get_user_model()
with transaction.atomic():
    with connection.cursor() as cursor:
        cursor.execute("LOCK TABLE accounts_user IN SHARE ROW EXCLUSIVE MODE")
    if User.objects.filter(is_superuser=True).exists():
        raise RuntimeError("First manager already created")
    values = dict(username="ufalme-admin", email=email.lower(), locale="fr", display_name="UFALME")
    validate_password(password, User(**values))
    manager = User.objects.create_superuser(password=password, temporary_until=timezone.now()+timedelta(hours=24), **values)
    if not manager.mfa_enrollment_required or not manager.can_manage_site:
        raise RuntimeError("Administrator policy check failed")
