from django.core.management.base import BaseCommand, CommandError

from participation.tasks import enabled, send_newsletters, send_reminders


class Command(BaseCommand):
    help = "Process queued newsletters and today's due reminders (in-memory simulation in development)."

    def handle(self, **options):
        if not enabled():
            raise CommandError("Set UFALME_PARTICIPATION_MAIL=true to enable production dispatch.")
        self.stdout.write(f"Newsletters: {send_newsletters()}. Reminders: {send_reminders()}.")
