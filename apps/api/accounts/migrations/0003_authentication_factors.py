from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("accounts", "0002_accountsession")]

    operations = [
        migrations.AddField(
            model_name="user", name="mfa_secret",
            field=models.TextField(blank=True, editable=False),
        ),
        migrations.AddField(
            model_name="user", name="mfa_last_step",
            field=models.BigIntegerField(default=-1, editable=False),
        ),
        migrations.AddField(
            model_name="user", name="mfa_recovery_hashes",
            field=models.JSONField(default=list, editable=False),
        ),
    ]
