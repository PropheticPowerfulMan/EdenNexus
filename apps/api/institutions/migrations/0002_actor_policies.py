"""PostgreSQL's non-owner runtime uses transaction-local authority.

The three narrowly scoped owner functions break cycles in RLS subqueries.
They return only access decisions and the enrollment key for an exact
verification lookup. No caller-supplied SQL or ambient search path is used.
"""

from django.db import migrations


HELPERS = """
CREATE FUNCTION public.eden_actor() RETURNS uuid
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
    SELECT nullif(current_setting('eden.actor', true), '')::uuid
$$;
CREATE FUNCTION public.eden_campus() RETURNS uuid
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
    SELECT nullif(current_setting('eden.campus', true), '')::uuid
$$;
CREATE FUNCTION public.eden_member(org uuid, needs_admin boolean DEFAULT false)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.institutions_membership m
        JOIN public.accounts_user u ON m.user_id = u.id
        WHERE m.user_id = public.eden_actor() AND m.institution_id = org
          AND m.active AND u.is_active AND (NOT needs_admin OR m.role = 'admin')
    )
$$;
CREATE FUNCTION public.eden_invited(org uuid, issuer uuid DEFAULT NULL)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
    SELECT public.eden_actor() IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.campus_invite i
        JOIN public.institutions_membership m
            ON m.user_id = i.issuer_id AND m.institution_id = i.institution_id
        JOIN public.accounts_user u ON u.id = i.issuer_id
        WHERE i.institution_id = org AND (issuer IS NULL OR i.issuer_id = issuer)
          AND m.role = 'admin' AND m.active AND u.is_active
          AND i.digest = nullif(current_setting('eden.invitation', true), '')
          AND i.consumed_at IS NULL AND i.valid_until > statement_timestamp()
    )
$$;
CREATE FUNCTION public.eden_verification() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
    SELECT e.id FROM public.academy_certificate cert
    JOIN public.academy_enrollment e ON e.id = cert.enrollment_id
    JOIN public.academy_course c ON c.id = e.course_id
    WHERE cert.id = nullif(current_setting('eden.certificate', true), '')::uuid
      AND c.status = 'published'
      AND (c.institution_id IS NULL OR public.eden_member(c.institution_id))
$$;
"""

# These are fixed policy definitions, never influenced by request input.
MEMBERS = """user_id = public.eden_actor()
    OR (institution_id = public.eden_campus() AND public.eden_member(institution_id))
    OR public.eden_invited(institution_id, user_id)"""
INVITES = """(institution_id = public.eden_campus() AND public.eden_member(institution_id, true))
    OR (digest = nullif(current_setting('eden.invitation', true), '') AND public.eden_actor() IS NOT NULL)"""
TENANT = "institution_id IS NULL OR public.eden_member(institution_id)"
AUTHOR = """EXISTS (
    SELECT 1 FROM public.institutions_membership m
    WHERE m.id = membership_id AND m.institution_id = public.eden_campus()
      AND public.eden_member(m.institution_id) AND m.active
)"""
ENROLLED = """user_id = public.eden_actor() AND EXISTS (
    SELECT 1 FROM public.academy_course c WHERE c.id = course_id AND c.status = 'published'
)"""
OWN_ENROLLMENT = """EXISTS (
    SELECT 1 FROM public.academy_enrollment e
    WHERE e.id = enrollment_id AND e.user_id = public.eden_actor()
)"""
REVOKER = """EXISTS (
    SELECT 1 FROM public.academy_enrollment e JOIN public.academy_course c ON c.id = e.course_id
    JOIN public.accounts_user u ON u.id = public.eden_actor()
    WHERE e.id = enrollment_id AND e.user_id <> u.id AND u.is_active AND u.is_staff
      AND (c.institution_id IS NULL OR public.eden_member(c.institution_id, true))
)"""

# A missing command is denied. Django additionally enforces workflow rules,
# publication, permissions and roles. UPDATE visibility also controls row locks.
POLICIES = {
    "institutions_institution": {
        "SELECT": ("public.eden_member(id) OR public.eden_invited(id)", None),
    },
    "institutions_membership": {
        "SELECT": (MEMBERS, None),
        "INSERT": (None, """user_id = public.eden_actor() AND active AND role = 'student'
                            AND public.eden_invited(institution_id)"""),
        "UPDATE": (MEMBERS, """institution_id = public.eden_campus() AND role <> 'admin'
                               AND public.eden_member(institution_id, true)"""),
    },
    "academy_course": {"ALL": (TENANT, TENANT)},
    "library_resource": {"ALL": (TENANT, TENANT)},
    "academy_lesson": {
        "ALL": ("EXISTS (SELECT 1 FROM public.academy_course c WHERE c.id = course_id)", None),
    },
    "academy_enrollment": {
        "SELECT": ("""EXISTS (
            SELECT 1 FROM public.academy_course c WHERE c.id = course_id AND (
                (user_id = public.eden_actor() AND c.status = 'published')
                OR (c.institution_id = public.eden_campus() AND public.eden_member(c.institution_id, true))
            )
        ) OR id = (SELECT public.eden_verification())""", None),
        "INSERT": (None, ENROLLED),
        "UPDATE": (ENROLLED, ENROLLED),
    },
    "academy_lessoncompletion": {
        "ALL": (OWN_ENROLLMENT, """EXISTS (
            SELECT 1 FROM public.academy_enrollment e
              JOIN public.academy_lesson l ON l.course_id = e.course_id
            WHERE e.id = enrollment_id AND e.user_id = public.eden_actor() AND l.id = lesson_id
        )"""),
    },
    "academy_certificate": {
        "SELECT": ("EXISTS (SELECT 1 FROM public.academy_enrollment e WHERE e.id = enrollment_id)", None),
        "INSERT": (None, OWN_ENROLLMENT),
        # Prerequisite checks lock the learner's certificate. Only a staff
        # revoker can pass WITH CHECK and change it.
        "UPDATE": ("EXISTS (SELECT 1 FROM public.academy_enrollment e WHERE e.id = enrollment_id)", REVOKER),
    },
    "studio_practiceattempt": {
        "ALL": (OWN_ENROLLMENT, OWN_ENROLLMENT),
    },
    "studio_submission": {
        "ALL": ("EXISTS (SELECT 1 FROM public.academy_course c WHERE c.id = course_id)", None),
    },
    "studio_question": {
        "ALL": ("EXISTS (SELECT 1 FROM public.studio_submission s WHERE s.id = submission_id)", None),
    },
    "discipleship_privatejournal": {
        "ALL": ("owner_id = public.eden_actor()", "owner_id = public.eden_actor()"),
    },
    "campus_contribution": {
        "SELECT": (AUTHOR, None),
        "INSERT": (None, """state = 'review' AND EXISTS (
            SELECT 1 FROM public.institutions_membership m
            WHERE m.id = membership_id AND m.user_id = public.eden_actor() AND m.active
              AND m.institution_id = public.eden_campus() AND public.eden_member(m.institution_id)
        )"""),
        "UPDATE": (AUTHOR, AUTHOR),
    },
    "campus_report": {
        "SELECT": ("""EXISTS (SELECT 1 FROM public.campus_contribution c WHERE c.id = contribution_id)
                      AND (reporter_id = public.eden_actor() OR public.eden_member(public.eden_campus(), true))""", None),
        "INSERT": (None, """reporter_id = public.eden_actor()
                            AND EXISTS (SELECT 1 FROM public.campus_contribution c WHERE c.id = contribution_id)"""),
    },
    "campus_mute": {
        "ALL": (f"viewer_id = public.eden_actor() AND ({AUTHOR})", None),
    },
    "campus_invite": {
        "SELECT": (INVITES, None),
        "INSERT": (None, """issuer_id = public.eden_actor() AND institution_id = public.eden_campus()
                            AND public.eden_member(institution_id, true)"""),
        "UPDATE": (INVITES, INVITES),
    },
}


def install(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    with schema_editor.connection.cursor() as cursor:
        cursor.execute(HELPERS)
        for table, commands in POLICIES.items():
            cursor.execute(f'ALTER TABLE public."{table}" ENABLE ROW LEVEL SECURITY')
            for action, (visible, accepted) in commands.items():
                name = "eden_" + action.lower()
                statement = f'CREATE POLICY {name} ON public."{table}" FOR {action}'
                if visible:
                    statement += f" USING ({visible})"
                if accepted:
                    statement += f" WITH CHECK ({accepted})"
                cursor.execute(statement)


def uninstall(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    with schema_editor.connection.cursor() as cursor:
        for table, commands in POLICIES.items():
            for action in commands:
                cursor.execute(f'DROP POLICY eden_{action.lower()} ON public."{table}"')
            cursor.execute(f'ALTER TABLE public."{table}" DISABLE ROW LEVEL SECURITY')
        cursor.execute("""
            DROP FUNCTION public.eden_verification();
            DROP FUNCTION public.eden_invited(uuid, uuid);
            DROP FUNCTION public.eden_member(uuid, boolean);
            DROP FUNCTION public.eden_actor();
            DROP FUNCTION public.eden_campus();
        """)


class Migration(migrations.Migration):
    dependencies = [
        ("institutions", "0001_initial"),
        ("academy", "0003_learning_paths"),
        ("campus", "0001_initial"),
        ("library", "0001_initial"),
        ("discipleship", "0001_initial"),
        ("studio", "0001_initial"),
    ]
    operations = [migrations.RunPython(install, uninstall)]
