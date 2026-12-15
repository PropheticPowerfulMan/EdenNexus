from django.core.exceptions import ImproperlyConfigured
from django.core.management.base import BaseCommand, CommandError

from institutions.scope import check_runtime_role


class Command(BaseCommand):
    help = "Require a non-owner PostgreSQL role subject to the EDEN tenant policies."

    def handle(self, *args, **options):
        try:
            check_runtime_role()
        except ImproperlyConfigured as error:
            raise CommandError(str(error)) from error
        self.stdout.write(self.style.SUCCESS("Tenant row security is active for this connection."))
