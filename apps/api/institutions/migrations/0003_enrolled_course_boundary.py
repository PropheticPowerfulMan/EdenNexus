"""Keep enrolled courses in place even when RLS hides all learners from the editor."""

from django.db import migrations


def install(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    with schema_editor.connection.cursor() as cursor:
        cursor.execute("""
            CREATE FUNCTION public.eden_guard_enrolled_course() RETURNS trigger
            LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
            BEGIN
                IF EXISTS (SELECT 1 FROM public.academy_enrollment WHERE course_id = OLD.id) THEN
                    RAISE EXCEPTION USING
                        ERRCODE = '23514',
                        CONSTRAINT = 'eden_enrolled_course_boundary',
                        MESSAGE = 'An enrolled course cannot change institution or prerequisite.';
                END IF;
                RETURN NEW;
            END;
            $$;
            REVOKE ALL ON FUNCTION public.eden_guard_enrolled_course() FROM PUBLIC;
            CREATE TRIGGER eden_enrolled_course_boundary
            BEFORE UPDATE OF institution_id, prerequisite_id ON public.academy_course
            FOR EACH ROW WHEN (
                OLD.institution_id IS DISTINCT FROM NEW.institution_id
                OR OLD.prerequisite_id IS DISTINCT FROM NEW.prerequisite_id
            ) EXECUTE FUNCTION public.eden_guard_enrolled_course();
        """)


def uninstall(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    with schema_editor.connection.cursor() as cursor:
        cursor.execute("""
            DROP TRIGGER eden_enrolled_course_boundary ON public.academy_course;
            DROP FUNCTION public.eden_guard_enrolled_course();
        """)


class Migration(migrations.Migration):
    dependencies = [("institutions", "0002_actor_policies")]
    operations = [migrations.RunPython(install, uninstall)]
