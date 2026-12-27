import uuid
from importlib import import_module

from django.db import migrations, models
from psycopg import sql

previous = import_module("institutions.migrations.0004_reading_scope")
FINGERPRINT = previous.FINGERPRINT
SELF = "owner_id = public.eden_actor()"
READ = SELF + " OR public.eden_member(institution_id)"
WRITE = SELF + " OR public.eden_member(institution_id, true)"
RULES = {"SELECT": (READ, None), "INSERT": (None, WRITE), "UPDATE": (WRITE, WRITE), "DELETE": (WRITE, None)}
POLICIES = {**previous.POLICIES, "accounts_portrait": RULES}


def protect(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    with schema_editor.connection.cursor() as cursor:
        cursor.execute("ALTER TABLE public.accounts_portrait ENABLE ROW LEVEL SECURITY")
        for command, (using, check) in RULES.items():
            name = "eden_" + command.lower()
            target = sql.SQL("{} ON public.accounts_portrait").format(sql.Identifier(name))
            statement = sql.SQL("CREATE POLICY {} FOR {}").format(target, sql.SQL(command))
            if using:
                statement += sql.SQL(" USING ({})").format(sql.SQL(using))
            if check:
                statement += sql.SQL(" WITH CHECK ({})").format(sql.SQL(check))
            cursor.execute(statement)
            cursor.execute(sql.SQL("SELECT {} FROM pg_policy p WHERE polrelid='public.accounts_portrait'::regclass AND polname=%s")
                           .format(sql.SQL(FINGERPRINT)), [name])
            cursor.execute(sql.SQL("COMMENT ON POLICY {} IS {}").format(target, sql.Literal(cursor.fetchone()[0])))


class Migration(migrations.Migration):
    dependencies = [("accounts", "0004_user_temporary_until"), ("institutions", "0004_reading_scope")]
    operations = [
        migrations.CreateModel(name="Portrait", fields=[
            ("id", models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False, serialize=False)),
            ("owner", models.OneToOneField(null=True, on_delete=models.CASCADE, to="accounts.user")),
            ("institution", models.OneToOneField(null=True, on_delete=models.CASCADE, to="institutions.institution")),
            ("pixels", models.BinaryField(editable=False)),
        ], options={"constraints": [models.CheckConstraint(
            condition=models.Q(owner__isnull=False, institution__isnull=True)
            | models.Q(owner__isnull=True, institution__isnull=False), name="one_portrait_subject",
        )]}),
        migrations.RunPython(protect, migrations.RunPython.noop),
    ]
