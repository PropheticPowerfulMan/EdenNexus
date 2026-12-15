"""Validate or rewrap journal keys in small transactions without logging content."""
from cryptography.fernet import InvalidToken, MultiFernet
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction

from core.fields import journal_keys
from core.models import AuditEvent


class Command(BaseCommand):
    help = "Check all journal keys. Add --apply to rewrap old-key records."

    def add_arguments(self, parser):
        parser.add_argument("--apply", action="store_true")
        parser.add_argument("--batch-size", type=int, default=100)
        parser.add_argument("--require-current", action="store_true")

    def handle(self, *args, **options):
        if not settings.JOURNAL_ENCRYPTION_KEY:
            raise CommandError("Set a dedicated primary journal key first")
        size = options["batch_size"]
        if not 1 <= size <= 1000:
            raise CommandError("Choose a batch size between 1 and 1000")
        primary, *retired = journal_keys()
        cipher = MultiFernet([primary, *retired])
        if connection.vendor == "postgresql":
            with connection.cursor() as cursor:
                cursor.execute("SELECT row_security_active('discipleship_privatejournal')")
                if cursor.fetchone()[0]:
                    raise CommandError("Run with the isolated maintenance role so all rows are visible")
        last = None
        checked = outdated = 0
        while True:
            with transaction.atomic(), connection.cursor() as cursor:
                query = "SELECT id, title, body FROM discipleship_privatejournal"
                params = []
                if last is not None:
                    query += " WHERE id > %s"
                    params.append(last)
                query += " ORDER BY id LIMIT %s"
                params.append(size)
                if connection.features.has_select_for_update:
                    query += " FOR UPDATE"
                cursor.execute(query, params)
                rows = cursor.fetchall()
                if not rows:
                    break
                changed = 0
                for last, title, body in rows:
                    checked += 1
                    updated = []
                    for token in (title, body):
                        try:
                            primary.decrypt(token.encode())
                            updated.append(token)
                        except InvalidToken:
                            try:
                                updated.append(cipher.rotate(token.encode()).decode())
                            except InvalidToken:
                                raise CommandError("Unreadable entry. Check the journal key set") from None
                    if updated == [title, body]:
                        continue
                    outdated += 1
                    if options["apply"]:
                        cursor.execute(
                            "UPDATE discipleship_privatejournal SET title = %s, body = %s WHERE id = %s",
                            [*updated, last],
                        )
                        changed += 1
                if changed:
                    AuditEvent.objects.create(action="journal.rotate", object_id=str(changed))
        rotated = outdated if options["apply"] else 0
        self.stdout.write(f"checked={checked} rotated={rotated} remaining={outdated - rotated}")
        if options["require_current"] and outdated != rotated:
            raise CommandError("Old-key records still present")
