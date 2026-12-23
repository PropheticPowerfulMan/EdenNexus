import re

from django.utils import timezone
from rest_framework import serializers

from .calendar_data import countries
from .models import Post


def country_code(value):
    if not any(item["code"] == value for item in countries()):
        raise serializers.ValidationError("Unknown country code.")


def public_text(value):
    if "@" in value or re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f\u202a-\u202e\u2066-\u2069]", value):
        raise serializers.ValidationError("Omit email addresses, handles and control characters.")


class Form(serializers.Serializer):
    def to_internal_value(self, data):
        if isinstance(data, dict) and set(data) - self.fields.keys():
            raise serializers.ValidationError({"detail": "Unexpected fields."})
        return super().to_internal_value(data)


class ConsentField(serializers.BooleanField):
    def to_internal_value(self, data):
        if not isinstance(data, bool):
            self.fail("invalid", input=data)
        return data


class ReportQuery(Form):
    country = serializers.CharField(max_length=2, validators=[country_code])
    year = serializers.IntegerField(min_value=1800, max_value=9999)


class PostQuery(Form):
    country = serializers.CharField(max_length=2, validators=[country_code], required=False)
    year = serializers.IntegerField(min_value=1800, max_value=9999, required=False)
    category = serializers.ChoiceField(choices=Post.Category.choices, required=False)
    parent = serializers.IntegerField(min_value=1, max_value=2**63 - 1, required=False)
    all = serializers.BooleanField(required=False, default=False)
    page = serializers.IntegerField(min_value=1, max_value=1000000, default=1)


class ForumPostForm(Form):
    country = serializers.CharField(max_length=2, validators=[country_code], required=False)
    year = serializers.IntegerField(min_value=1800, max_value=9999, required=False)
    category = serializers.ChoiceField(choices=Post.Category.choices, required=False)
    title = serializers.CharField(min_length=3, max_length=140, validators=[public_text], required=False)
    body = serializers.CharField(min_length=10, max_length=3000, validators=[public_text])
    parent = serializers.IntegerField(min_value=1, max_value=2**63 - 1, required=False)
    adult = ConsentField(write_only=True)

    def validate(self, attrs):
        if not attrs.pop("adult"):
            raise serializers.ValidationError({"adult": "Adults only."})
        fields = {"country", "year", "category", "title"}
        if "parent" in attrs:
            if fields.intersection(attrs):
                raise serializers.ValidationError("Replies inherit the topic.")
        else:
            if not fields.issubset(attrs):
                raise serializers.ValidationError("Specify country, year, category and title.")
            country = next(c for c in countries() if c["code"] == attrs["country"])
            if not country["year"] <= attrs["year"] <= timezone.now().year + 1:
                raise serializers.ValidationError({"year": "Invalid anniversary year."})
        return attrs


class PostOutput(serializers.ModelSerializer):
    replies = serializers.IntegerField(read_only=True)

    class Meta:
        model = Post
        fields = ["id", "country", "year", "category", "title", "body", "parent", "created_at", "replies"]


class PostPage(serializers.Serializer):
    count = serializers.IntegerField()
    results = PostOutput(many=True)


class FlagForm(Form):
    reason = serializers.CharField(min_length=5, max_length=500)


class Preferences(Form):
    newsletter = ConsentField(required=False)
    reminders = ConsentField(required=False)
    countries = serializers.ListField(child=serializers.CharField(max_length=2, validators=[country_code]),
                                      max_length=55, required=False)
    locale = serializers.ChoiceField(choices=["en", "fr"], required=False)
    adult = ConsentField(required=False, write_only=True)

    def validate(self, attrs):
        adult = attrs.pop("adult", False)
        if not attrs:
            raise serializers.ValidationError("Specify at least one preference.")
        if (attrs.get("newsletter") or attrs.get("reminders")) and not adult:
            raise serializers.ValidationError({"adult": "Adults only."})
        return attrs
