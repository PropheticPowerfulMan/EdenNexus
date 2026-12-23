from django.db import migrations


def seed_homepage(apps, schema_editor):
    page = apps.get_model("editorial", "Homepage")
    page.objects.using(schema_editor.connection.alias).get_or_create(pk=1)


class Migration(migrations.Migration):
    dependencies = [("editorial", "0001_initial")]

    operations = [migrations.RunPython(seed_homepage, migrations.RunPython.noop)]
