import editorial.models
from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True

    dependencies = [
    ]

    operations = [
        migrations.CreateModel(
            name='Homepage',
            fields=[
                ('id', models.PositiveSmallIntegerField(default=1, editable=False, primary_key=True, serialize=False)),
                ('welcome_fr', models.CharField(blank=True, max_length=120, validators=[editorial.models.validate_plain_text], verbose_name='Accueil')),
                ('headline_fr', models.CharField(blank=True, max_length=130, validators=[editorial.models.validate_plain_text], verbose_name='Titre')),
                ('emphasis_fr', models.CharField(blank=True, max_length=90, validators=[editorial.models.validate_plain_text], verbose_name='Fin du titre en relief')),
                ('introduction_fr', models.TextField(blank=True, max_length=1200, validators=[editorial.models.validate_plain_text], verbose_name='Introduction')),
                ('tagline_fr', models.CharField(blank=True, max_length=200, validators=[editorial.models.validate_plain_text], verbose_name='Devise')),
                ('foundations_fr', models.TextField(blank=True, max_length=1200, validators=[editorial.models.validate_plain_text], verbose_name='Fondements')),
                ('generations_fr', models.TextField(blank=True, max_length=1200, validators=[editorial.models.validate_plain_text], verbose_name='Générations')),
                ('hero_alt_fr', models.CharField(blank=True, max_length=240, validators=[editorial.models.validate_plain_text], verbose_name='Description de l’image pour les lecteurs d’écran')),
                ('welcome_en', models.CharField(blank=True, max_length=120, validators=[editorial.models.validate_plain_text], verbose_name='Accueil')),
                ('headline_en', models.CharField(blank=True, max_length=130, validators=[editorial.models.validate_plain_text], verbose_name='Titre')),
                ('emphasis_en', models.CharField(blank=True, max_length=90, validators=[editorial.models.validate_plain_text], verbose_name='Fin du titre en relief')),
                ('introduction_en', models.TextField(blank=True, max_length=1200, validators=[editorial.models.validate_plain_text], verbose_name='Introduction')),
                ('tagline_en', models.CharField(blank=True, max_length=200, validators=[editorial.models.validate_plain_text], verbose_name='Devise')),
                ('foundations_en', models.TextField(blank=True, max_length=1200, validators=[editorial.models.validate_plain_text], verbose_name='Fondements')),
                ('generations_en', models.TextField(blank=True, max_length=1200, validators=[editorial.models.validate_plain_text], verbose_name='Générations')),
                ('hero_alt_en', models.CharField(blank=True, max_length=240, validators=[editorial.models.validate_plain_text], verbose_name='Description de l’image pour les lecteurs d’écran')),
                ('hero', models.BinaryField(null=True)),
                ('hero_digest', models.CharField(default='', editable=False, max_length=64)),
                ('logo', models.BinaryField(null=True)),
                ('logo_digest', models.CharField(default='', editable=False, max_length=64)),
            ],
            options={
                'verbose_name': 'page d’accueil',
                'verbose_name_plural': 'page d’accueil',
                'constraints': [models.CheckConstraint(condition=models.Q(('id', 1)), name='editorial_homepage_singleton')],
            },
        ),
    ]
