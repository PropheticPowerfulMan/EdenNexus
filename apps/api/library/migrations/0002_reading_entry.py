import uuid

from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion
import core.fields


class Migration(migrations.Migration):
    dependencies = [
        ("library", "0001_initial"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="ReadingEntry",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("bookmarked", models.BooleanField(default=False)),
                ("annotation", core.fields.EncryptedTextField(blank=True, max_length=5000, null=True)),
                ("revision", models.UUIDField(default=uuid.uuid4, editable=False)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("resource", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="reading_entries", to="library.resource")),
                ("user", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to=settings.AUTH_USER_MODEL)),
            ],
            options={
                "indexes": [models.Index(fields=["user", "bookmarked", "resource"], name="reader_bookmarks")],
                "constraints": [
                    models.UniqueConstraint(fields=("user", "resource"), name="one_entry_per_reader"),
                    models.CheckConstraint(condition=models.Q(bookmarked=True) | models.Q(annotation__isnull=False), name="nonempty_reading_entry"),
                ],
            },
        ),
    ]
