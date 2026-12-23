from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from bookshop.ingest import CURRENCIES, persist, prepare
from bookshop.models import Edition
from bookshop.storage import MAX_SIZE, BookError, public_or_project
from core.models import AuditEvent


class Command(BaseCommand):
    help = "Import a rights-cleared, scanned and print-ready PDF into the private book vault."

    def add_arguments(self, parser):
        parser.add_argument("path", type=Path)
        parser.add_argument("--title", required=True)
        parser.add_argument("--language", required=True, choices=["fr", "en"])
        parser.add_argument("--amount-minor", required=True, type=int)
        parser.add_argument("--currency", required=True, choices=CURRENCIES)
        parser.add_argument("--approved", action="store_true", help="Confirm rights, malware scan and editorial review")

    def handle(self, *args, **options):
        amount = options["amount_minor"]
        title = options["title"].strip()
        path = options["path"]
        if not options["approved"]:
            raise CommandError("Confirm editorial and malware review with --approved.")
        if not 100 <= amount <= 99999999 or not 1 <= len(title) <= 160 or not title.isprintable():
            raise CommandError("Specify a printable title and a price of 100 to 99999999 minor units.")
        if (path.is_symlink() or not path.is_file() or path.stat().st_size > MAX_SIZE
                or public_or_project(path.resolve())):
            raise CommandError("Supply a private PDF outside the project, maximum 32 MiB.")
        edition = Edition(title=title, amount_minor=amount, language=options["language"], currency=options["currency"])
        try:
            encrypted = prepare(edition, path.read_bytes())
            with transaction.atomic():
                persist(edition, encrypted)
                AuditEvent.objects.create(action="book.import_cli", object_id=str(edition.pk))
        except (BookError, OSError) as exc:
            raise CommandError(f"Book import failed. {exc}") from exc
        self.stdout.write(self.style.SUCCESS(f"Imported {edition.mode} edition {edition.id}."))
