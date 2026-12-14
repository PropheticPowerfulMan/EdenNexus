from rest_framework import serializers

from library.models import Resource
from .models import Revision, Report, Rating

PUBLIC_FIELDS = ("title", "title_fr", "description", "description_fr", "body", "body_fr", "kind", "author", "license")


class DraftInput(serializers.ModelSerializer):
    based_on = serializers.UUIDField(required=False)
    rights_confirmed = serializers.BooleanField(required=True)

    class Meta:
        model = Revision
        fields = (*PUBLIC_FIELDS, "based_on", "rights_confirmed")

    def validate_rights_confirmed(self, confirmed):
        if not confirmed:
            raise serializers.ValidationError("Permission to publish is required.")
        return confirmed


class RevisionOutput(serializers.ModelSerializer):
    latest = serializers.BooleanField(read_only=True)

    class Meta:
        model = Revision
        fields = ("id", *PUBLIC_FIELDS, "number", "status", "review_note", "created_at", "latest")


class PublishedOutput(serializers.ModelSerializer):
    average = serializers.FloatField(read_only=True, allow_null=True)
    votes = serializers.IntegerField(read_only=True)
    my_score = serializers.IntegerField(read_only=True, allow_null=True)
    mine = serializers.BooleanField(read_only=True)

    class Meta:
        model = Resource
        fields = ("id", *PUBLIC_FIELDS, "average", "votes", "my_score", "mine")


class ReportOutput(serializers.ModelSerializer):
    resource = PublishedOutput()

    class Meta:
        model = Report
        fields = ("id", "resource", "created_at", "reason")


class ReviewInput(serializers.Serializer):
    decision = serializers.ChoiceField(choices=["approve", "reject"])
    note = serializers.CharField(max_length=500)


class RatingInput(serializers.ModelSerializer):
    class Meta:
        model = Rating
        fields = ("score",)
        extra_kwargs = {"score": {"min_value": 1, "max_value": 5}}


class ReportInput(serializers.ModelSerializer):
    class Meta:
        model = Report
        fields = ("reason",)


class ResolutionInput(serializers.Serializer):
    decision = serializers.ChoiceField(choices=["remove", "dismiss"])
