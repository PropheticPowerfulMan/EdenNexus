"""Bind the authenticated actor to this PostgreSQL transaction only."""
from contextlib import contextmanager

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from django.db import connection, transaction

PROTECTED_TABLES = {
    "institutions_institution", "institutions_membership",
    "academy_course", "academy_lesson", "academy_enrollment", "academy_lessoncompletion",
    "academy_certificate", "library_resource", "discipleship_privatejournal",
    "campus_contribution", "campus_report", "campus_mute", "campus_invite",
    "studio_practiceattempt", "studio_submission", "studio_question",
}


def check_runtime_role():
    if connection.vendor != "postgresql":
        raise ImproperlyConfigured("The tenant runtime requires PostgreSQL")
    with connection.cursor() as cursor:
        cursor.execute("""
            SELECT c.relname
              FROM pg_class c
             WHERE c.relnamespace = 'public'::regnamespace
               AND c.relname = ANY(%s)
               AND row_security_active(c.oid)
               AND (c.relname <> 'academy_course' OR EXISTS (
                   SELECT 1 FROM pg_trigger t
                   JOIN pg_proc f ON f.oid = t.tgfoid
                   WHERE t.tgrelid = c.oid AND t.tgname = 'eden_enrolled_course_boundary'
                     AND t.tgenabled IN ('O', 'A') AND f.prosecdef
                     AND f.proowner = c.relowner
               ))
               AND has_table_privilege(c.oid, 'SELECT')
               AND NOT has_schema_privilege(c.relnamespace, 'CREATE')
               AND EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid AND p.polname IN ('eden_select', 'eden_all'))
               AND NOT pg_has_role(current_user, c.relowner, 'MEMBER')
               AND NOT has_table_privilege(c.oid, 'TRUNCATE')
        """, [sorted(PROTECTED_TABLES)])
        protected = {row[0] for row in cursor.fetchall()}
    if protected != PROTECTED_TABLES:
        raise ImproperlyConfigured(
            "Unsafe runtime database role or missing PostgreSQL policies or course guard. "
            "Run migrations as a separate owner and check_tenant_access as the web role."
        )


@contextmanager
def actor_scope(user):
    """HTTP requests and trusted tasks use a fresh, fail-closed actor context."""
    if connection.vendor != "postgresql":
        yield
        return
    actor = str(user.pk) if user and user.is_authenticated and user.is_active else ""
    nested = connection.in_atomic_block
    with transaction.atomic():
        with connection.cursor() as cursor:
            if nested:
                cursor.execute("""
                    SELECT coalesce(current_setting('eden.actor', true), ''),
                           coalesce(current_setting('eden.campus', true), ''),
                           coalesce(current_setting('eden.invitation', true), ''),
                           coalesce(current_setting('eden.certificate', true), '')
                """)
                previous = cursor.fetchone()
            cursor.execute("""
                SELECT set_config('eden.actor', %s, true),
                       set_config('eden.campus', '', true),
                       set_config('eden.invitation', '', true),
                       set_config('eden.certificate', '', true)
            """, [actor])
        yield
        # A savepoint release does not end an outer transaction. Restore the
        # previous settings explicitly there. Exceptions roll the savepoint back.
        if nested and not connection.needs_rollback:
            with connection.cursor() as cursor:
                cursor.execute("""
                    SELECT set_config('eden.actor', %s, true),
                           set_config('eden.campus', %s, true),
                           set_config('eden.invitation', %s, true),
                           set_config('eden.certificate', %s, true)
                """, previous)


def bind_certificate(certificate_id):
    if connection.vendor == "postgresql":
        with connection.cursor() as cursor:
            cursor.execute("SELECT set_config('eden.certificate', %s, true)", [str(certificate_id)])


def bind_membership(membership):
    if connection.vendor == "postgresql":
        with connection.cursor() as cursor:
            cursor.execute("SELECT set_config('eden.campus', %s, true)", [str(membership.institution_id)])


def bind_invitation(digest):
    if connection.vendor == "postgresql":
        with connection.cursor() as cursor:
            cursor.execute("SELECT set_config('eden.invitation', %s, true)", [digest])


class TenantScopeMiddleware:
    """Place after session validation. Never obtain an actor from a request header."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if connection.vendor != "postgresql":
            return self.get_response(request)
        with actor_scope(request.user):
            if not settings.DEVELOPMENT:
                check_runtime_role()
            response = self.get_response(request)
            if response.status_code >= 500:
                transaction.set_rollback(True)
            return response
