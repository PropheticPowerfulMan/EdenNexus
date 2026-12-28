"""One explicit PostgreSQL access profile for the HTTP server and its workers."""
from collections import defaultdict

from django.core.exceptions import ImproperlyConfigured
from django.db import connection
from psycopg import sql

# New tables, owner operations and sandbox payments receive no implicit access.
# SELECT FOR UPDATE requires UPDATE. Audit and learning history stay append-only
# except for the enrollment and certificate locks required by the Academy.
TABLE_GROUPS = {
    "SELECT": (
        "auth_permission", "django_content_type", "assistants_sourceapproval",
        "institutions_institution",
    ),
    "SELECT, INSERT": (
        "core_auditevent", "core_guideasset", "django_admin_log", "academy_lessoncompletion",
        "campus_report", "campus_mute", "studio_practiceattempt",
        "bookshop_receipt",
    ),
    "SELECT, UPDATE": ("editorial_homepage",),
    "SELECT, INSERT, DELETE": (
        "accounts_accountsession", "accounts_user_groups", "accounts_user_user_permissions",
        "auth_group_permissions", "studio_question", "participation_follow",
    ),
    "SELECT, INSERT, UPDATE": (
        "accounts_user", "institutions_membership", "academy_enrollment", "academy_certificate",
        "assistants_dailyusage", "campus_invite", "campus_contribution", "studio_submission",
        "teachers_work", "teachers_revision", "teachers_report", "teachers_rating",
        "bookshop_order", "participation_post", "participation_flag", "participation_preference",
        "participation_issue", "participation_delivery",
        "bookshop_edition",
    ),
    "SELECT, INSERT, UPDATE, DELETE": (
        "accounts_portrait", "django_session", "auth_group", "academy_course", "academy_lesson", "library_resource",
        "library_readingentry", "heritage_historicalarticle", "discipleship_privatejournal",
    ),
}
SEQUENCES = tuple(table + "_id_seq" for table in (
    "django_admin_log", "auth_group", "auth_group_permissions", "accounts_user_groups",
    "accounts_user_user_permissions", "institutions_membership", "academy_lessoncompletion",
    "core_auditevent", "teachers_rating", "studio_submission", "studio_question",
    "studio_practiceattempt", "campus_invite", "campus_mute", "campus_report",
    "assistants_dailyusage",
    "participation_post", "participation_flag", "participation_preference", "participation_issue",
    "participation_delivery", "participation_follow",
))
GRANTS = {name: set(permissions.split(", ")) for permissions, names in TABLE_GROUPS.items() for name in names}
GRANTS.update({name: {"USAGE"} for name in SEQUENCES})

# The runtime role is independent. No inherited roles or optional SET ROLE
# path to more privileged credentials. NOLOGIN is allowed for disposable CI.
ROLE_CHECK = """
    NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication)
    AND NOT EXISTS (SELECT 1 FROM pg_auth_members m WHERE m.member = r.oid)
    AND NOT has_database_privilege(r.oid, current_database(), 'CREATE')
    AND NOT has_schema_privilege(r.oid, 'public', 'CREATE')
    AND has_schema_privilege(r.oid, 'public', 'USAGE')
    AND current_schemas(false) = ARRAY['public']::name[]
"""


def validate_role(cursor, name):
    cursor.execute(sql.SQL("SELECT r.oid FROM pg_roles r WHERE r.rolname = %s AND {}").format(
        sql.SQL(ROLE_CHECK),
    ), [name])
    role = cursor.fetchone()
    if not role:
        raise ImproperlyConfigured("Expected a restricted standalone runtime role and the public schema.")
    return role[0]


def validate_grants(cursor, role_id):
    # Verify both absent and excessive grants, including PUBLIC, column ACLs
    # and privileges such as TRIGGER, TRUNCATE and MAINTAIN.
    cursor.execute("""
        SELECT c.relname, acl.privilege_type, acl.is_grantable,
               c.relowner = %s, acl.grantee = 0
          FROM pg_class c
          LEFT JOIN LATERAL aclexplode(c.relacl) acl ON acl.grantee IN (%s, 0)
         WHERE c.relnamespace = 'public'::regnamespace
           AND c.relkind IN ('r', 'p', 'S', 'v', 'm', 'f')
    """, [role_id, role_id])
    found = defaultdict(set)
    for name, privilege, grantable, owned, public in cursor.fetchall():
        if grantable or owned or public:
            raise ImproperlyConfigured("Unsafe grant or object ownership on " + name)
        if privilege:
            found[name].add(privilege)
    different = sorted(name for name in set(GRANTS) | set(found) if found.get(name) != GRANTS.get(name))
    if different:
        raise ImproperlyConfigured("Unexpected or missing runtime grants on " + ", ".join(different))
    cursor.execute("""
        SELECT c.relname FROM pg_attribute a
          JOIN pg_class c ON c.oid = a.attrelid
          CROSS JOIN LATERAL aclexplode(a.attacl) acl
         WHERE c.relnamespace = 'public'::regnamespace AND acl.grantee IN (%s, 0)
         LIMIT 1
    """, [role_id])
    if cursor.fetchone():
        raise ImproperlyConfigured("Unexpected column-level runtime or PUBLIC grant.")


def provision(role):
    if connection.vendor != "postgresql":
        raise ImproperlyConfigured("Runtime grants require PostgreSQL.")
    with connection.cursor() as cursor:
        role_id = validate_role(cursor, role)
        cursor.execute("""
            SELECT count(*) FROM pg_class
             WHERE relnamespace = 'public'::regnamespace AND relname = ANY(%s)
               AND relowner = (SELECT oid FROM pg_roles WHERE rolname = current_user)
        """, [list(GRANTS)])
        if cursor.fetchone()[0] != len(GRANTS):
            raise ImproperlyConfigured("Migrate first and provision as the schema object owner.")
        target = sql.Identifier(role)
        for permissions, tables in TABLE_GROUPS.items():
            cursor.execute(sql.SQL("GRANT {} ON TABLE {} TO {}").format(
                sql.SQL(permissions),
                sql.SQL(", ").join(sql.Identifier("public", table) for table in tables),
                target,
            ))
        cursor.execute(sql.SQL("GRANT USAGE ON SEQUENCE {} TO {}").format(
            sql.SQL(", ").join(sql.Identifier("public", sequence) for sequence in SEQUENCES),
            target,
        ))
        cursor.execute(sql.SQL("""
            GRANT EXECUTE ON FUNCTION public.eden_actor(), public.eden_campus(),
              public.eden_member(uuid, boolean), public.eden_invited(uuid, uuid),
              public.eden_verification() TO {}
        """).format(target))
        validate_grants(cursor, role_id)
