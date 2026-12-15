"""Restrict personal library records and record the reviewed policy predicates."""
from importlib import import_module

from django.db import migrations
from psycopg import sql

PREVIOUS = import_module("institutions.migrations.0002_actor_policies")
PERSONAL = """user_id = public.eden_actor() AND EXISTS (
    SELECT 1 FROM public.library_resource r WHERE r.id = resource_id AND r.published
)"""
POLICIES = {**PREVIOUS.POLICIES, "library_readingentry": {"ALL": (PERSONAL, None)}}

# Store a digest of PostgreSQL's parsed and deparsed predicates, independent of
# object OIDs. pg_dump preserves the comments. Validate the other policy fields
# separately. A database owner is always trusted and can change both.
FINGERPRINT = """
    encode(sha256(convert_to(
        json_build_array(pg_get_expr(p.polqual, p.polrelid),
                         pg_get_expr(p.polwithcheck, p.polrelid))::text,
        'UTF8')), 'hex')
"""

HELPERS = """
    public.eden_actor(), public.eden_campus(), public.eden_member(uuid, boolean),
    public.eden_invited(uuid, uuid), public.eden_verification()
"""


def install(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    with schema_editor.connection.cursor() as cursor:
        cursor.execute("ALTER TABLE public.library_readingentry ENABLE ROW LEVEL SECURITY")
        cursor.execute("REVOKE EXECUTE ON FUNCTION " + HELPERS + " FROM PUBLIC")
        for table, commands in POLICIES.items():
            for command, (using, check) in commands.items():
                name = "eden_" + command.lower()
                target = sql.SQL("{} ON public.{}").format(sql.Identifier(name), sql.Identifier(table))
                # Reapply reviewed conditions before recording them. Do not
                # accept the existing database as the source of those rules.
                action = "CREATE POLICY " if table == "library_readingentry" else "ALTER POLICY "
                definition = sql.SQL(action) + target + sql.SQL(" TO PUBLIC")
                if using:
                    definition += sql.SQL(" USING ({})").format(sql.SQL(using))
                if check:
                    definition += sql.SQL(" WITH CHECK ({})").format(sql.SQL(check))
                cursor.execute(definition)
                cursor.execute(
                    sql.SQL("SELECT {} FROM pg_policy p WHERE polrelid = %s::regclass AND polname = %s")
                    .format(sql.SQL(FINGERPRINT)),
                    ["public." + table, name],
                )
                digest = cursor.fetchone()[0]
                cursor.execute(sql.SQL("COMMENT ON POLICY {} IS {}").format(target, sql.Literal(digest)))


def uninstall(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    with schema_editor.connection.cursor() as cursor:
        cursor.execute("DROP POLICY eden_all ON public.library_readingentry")
        cursor.execute("ALTER TABLE public.library_readingentry DISABLE ROW LEVEL SECURITY")
        cursor.execute("GRANT EXECUTE ON FUNCTION " + HELPERS + " TO PUBLIC")
        for table, commands in PREVIOUS.POLICIES.items():
            for command in commands:
                cursor.execute(sql.SQL("COMMENT ON POLICY {} ON public.{} IS NULL").format(
                    sql.Identifier("eden_" + command.lower()), sql.Identifier(table),
                ))


class Migration(migrations.Migration):
    dependencies = [
        ("institutions", "0003_enrolled_course_boundary"),
        ("library", "0002_reading_entry"),
    ]
    operations = [migrations.RunPython(install, uninstall)]
