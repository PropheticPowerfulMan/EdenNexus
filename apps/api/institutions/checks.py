"""Fail closed on PostgreSQL ownership, role, trigger and policy drift."""
from importlib import import_module

from django.core.exceptions import ImproperlyConfigured
from django.db import connection
from psycopg import sql

from .privileges import ROLE_CHECK, validate_grants

# Immutable migration data doubles as the expected policy inventory.
schema = import_module("institutions.migrations.0004_reading_scope")
PROTECTED_TABLES = frozenset(schema.POLICIES)
COMMANDS = {"ALL": "*", "SELECT": "r", "INSERT": "a", "UPDATE": "w", "DELETE": "d"}
EXPECTED = {
    (table, "eden_" + command.lower(), COMMANDS[command], using is not None, check is not None)
    for table, policies in schema.POLICIES.items()
    for command, (using, check) in policies.items()
}
HELPERS = {
    ("eden_actor", "", "uuid", False),
    ("eden_campus", "", "uuid", False),
    ("eden_member", "uuid, boolean", "boolean", True),
    ("eden_invited", "uuid, uuid", "boolean", True),
    ("eden_verification", "", "uuid", True),
    ("eden_guard_enrolled_course", "", "trigger", True),
}


def check_runtime_role(*, deployment=True):
    if connection.vendor != "postgresql":
        raise ImproperlyConfigured("The tenant runtime requires PostgreSQL")
    with connection.cursor() as cursor:
        # A full policy comparison also detects an extra permissive policy. Do not
        # just filter down to the expected policy names and ignore the others.
        cursor.execute(sql.SQL("""
            SELECT r.oid, c.relowner, c.relname, p.polname, p.polcmd,
                   p.polqual IS NOT NULL, p.polwithcheck IS NOT NULL,
                   p.polpermissive AND p.polroles = ARRAY[0::oid] AND
                   obj_description(p.oid, 'pg_policy') = ({})
              FROM pg_class c
              JOIN pg_policy p ON p.polrelid = c.oid
              JOIN pg_roles r ON r.rolname = current_user
             WHERE c.relnamespace = 'public'::regnamespace AND c.relname = ANY(%s)
               AND row_security_active(c.oid)
               AND has_table_privilege(c.oid, 'SELECT')
               AND NOT has_table_privilege(c.oid, 'TRUNCATE, TRIGGER, REFERENCES')
               AND NOT pg_has_role(current_user, c.relowner, 'MEMBER')
               AND ({})
            """).format(sql.SQL(schema.FINGERPRINT), sql.SQL(ROLE_CHECK)),
            [sorted(PROTECTED_TABLES)],
        )
        records = cursor.fetchall()
        policies = {row[2:7] for row in records}
        if policies != EXPECTED or any(not row[7] for row in records):
            raise ImproperlyConfigured(
                "Unsafe runtime role, missing policies or changed tenant predicates. "
                "Check the schema owner, grants and policy definitions."
            )
        owners = {row[1] for row in records}
        if len(owners) != 1:
            raise ImproperlyConfigured("Protected tables must share the migration owner.")
        owner_id = owners.pop()
        cursor.execute("""
            SELECT f.proname, oidvectortypes(f.proargtypes), f.prorettype::regtype::text,
                   f.prosecdef,
                   f.proowner = %s AND f.proconfig = ARRAY['search_path=pg_catalog']
                   AND NOT EXISTS (
                       SELECT 1 FROM aclexplode(coalesce(f.proacl, acldefault('f', f.proowner))) a
                       WHERE a.grantee = 0 OR (a.grantee <> f.proowner AND a.is_grantable)
                   )
                   AND CASE WHEN f.proname = 'eden_guard_enrolled_course' THEN
                       NOT has_function_privilege(f.oid, 'EXECUTE')
                       AND EXISTS (
                           SELECT 1 FROM pg_trigger t
                           WHERE t.tgfoid = f.oid AND t.tgname = 'eden_enrolled_course_boundary'
                             AND t.tgrelid = 'public.academy_course'::regclass
                             AND t.tgenabled IN ('O', 'A') AND t.tgtype = 19
                       )
                   ELSE has_function_privilege(f.oid, 'EXECUTE') END
              FROM pg_proc f
             WHERE f.pronamespace = 'public'::regnamespace AND f.proname = ANY(%s)
        """, [owner_id, sorted(name for name, *_ in HELPERS)])
        helpers = cursor.fetchall()
        if {row[:4] for row in helpers} != HELPERS or any(not row[4] for row in helpers):
            raise ImproperlyConfigured("Unexpected helper permissions, owner, search path or course guard.")
        if deployment:
            validate_grants(cursor, records[0][0])
