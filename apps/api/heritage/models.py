import uuid
from django.db import models


class HistoricalArticle(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    slug = models.SlugField(unique=True)
    title = models.CharField(max_length=200)
    title_fr = models.CharField(max_length=200)
    summary = models.TextField()
    summary_fr = models.TextField()
    body = models.TextField()
    body_fr = models.TextField()
    evidence_type = models.CharField(max_length=30, choices=[("verified-fact", "Verified fact"), ("interpretation", "Scholarly interpretation"), ("oral-tradition", "Oral tradition"), ("demonstration", "Demonstration content")])
    source_title = models.CharField(max_length=200, blank=True)
    source_url = models.URLField(blank=True)
    period = models.CharField(max_length=80)
    year = models.IntegerField()
    published = models.BooleanField(default=False)

    class Meta:
        ordering = ["year", "title"]
