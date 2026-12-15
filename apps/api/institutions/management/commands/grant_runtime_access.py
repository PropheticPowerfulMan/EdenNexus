from django.core.exceptions import ImproperlyConfigured
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from institutions.privileges import provision


class Command(BaseCommand):
    help = "Grant only the EDEN application profile to an existing restricted PostgreSQL role."

    def add_arguments(self, parser):
        parser.add_argument("--role", required=True, help="Existing database role, without a password")

    def handle(self, *args, **options):
        try:
            with transaction.atomic():
                provision(options["role"])
        except ImproperlyConfigured as error:
            raise CommandError(str(error)) from error
        self.stdout.write(self.style.SUCCESS("Runtime grants applied. Run check_tenant_access as the web role."))
