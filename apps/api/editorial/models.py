import re

from django.core.exceptions import ValidationError
from django.db import models

TEXT_FIELDS = (
    "welcome", "headline", "emphasis", "introduction", "tagline",
    "foundations", "generations", "hero_alt",
)


def validate_plain_text(value):
    """Accept multilingual text, line breaks and punctuation, without markup."""
    if re.search(r"[<>\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]", value):
        raise ValidationError("Utilisez du texte simple sans balises ni caractères de contrôle.")


class Homepage(models.Model):
    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    welcome_fr = models.CharField(
        "Accueil", max_length=120, blank=True, validators=[validate_plain_text],
    )
    headline_fr = models.CharField(
        "Titre", max_length=130, blank=True, validators=[validate_plain_text],
    )
    emphasis_fr = models.CharField(
        "Fin du titre en relief", max_length=90, blank=True, validators=[validate_plain_text],
    )
    introduction_fr = models.TextField(
        "Introduction", max_length=1200, blank=True, validators=[validate_plain_text],
    )
    tagline_fr = models.CharField(
        "Devise", max_length=200, blank=True, validators=[validate_plain_text],
    )
    foundations_fr = models.TextField(
        "Fondements", max_length=1200, blank=True, validators=[validate_plain_text],
    )
    generations_fr = models.TextField(
        "Générations", max_length=1200, blank=True, validators=[validate_plain_text],
    )
    hero_alt_fr = models.CharField(
        "Description de l’image pour les lecteurs d’écran", max_length=240, blank=True, validators=[validate_plain_text],
    )

    welcome_en = models.CharField(
        "Accueil", max_length=120, blank=True, validators=[validate_plain_text],
    )
    headline_en = models.CharField(
        "Titre", max_length=130, blank=True, validators=[validate_plain_text],
    )
    emphasis_en = models.CharField(
        "Fin du titre en relief", max_length=90, blank=True, validators=[validate_plain_text],
    )
    introduction_en = models.TextField(
        "Introduction", max_length=1200, blank=True, validators=[validate_plain_text],
    )
    tagline_en = models.CharField(
        "Devise", max_length=200, blank=True, validators=[validate_plain_text],
    )
    foundations_en = models.TextField(
        "Fondements", max_length=1200, blank=True, validators=[validate_plain_text],
    )
    generations_en = models.TextField(
        "Générations", max_length=1200, blank=True, validators=[validate_plain_text],
    )
    hero_alt_en = models.CharField(
        "Description de l’image pour les lecteurs d’écran", max_length=240, blank=True, validators=[validate_plain_text],
    )

    hero = models.BinaryField(null=True)
    hero_digest = models.CharField(max_length=64, default="", editable=False)
    logo = models.BinaryField(null=True)
    logo_digest = models.CharField(max_length=64, default="", editable=False)

    class Meta:
        verbose_name = "page d’accueil"
        verbose_name_plural = "page d’accueil"
        constraints = [
            models.CheckConstraint(condition=models.Q(id=1), name="editorial_homepage_singleton"),
        ]

    def __str__(self):
        return "Page d’accueil"
