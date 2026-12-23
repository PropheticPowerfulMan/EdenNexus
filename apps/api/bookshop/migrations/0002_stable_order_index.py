from django.db import migrations, models


class Migration(migrations.Migration):
    # PostgreSQL rewrites the varchar array casts in an IN predicate on reload.
    # Use two equivalent comparisons so pg_get_indexdef also round-trips exactly.
    dependencies = [("bookshop", "0001_initial")]

    operations = [
        migrations.RemoveConstraint(model_name="order", name="book_one_current_order"),
        migrations.AddConstraint(
            model_name="order",
            constraint=models.UniqueConstraint(
                fields=["user", "edition"],
                condition=models.Q(state="open") | models.Q(state="paid"),
                name="book_one_current_order",
            ),
        ),
    ]
