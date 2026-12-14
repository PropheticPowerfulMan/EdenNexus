from rest_framework import serializers

from academy.models import Course, Lesson
from .models import Question


class LessonData(serializers.ModelSerializer):
    body = serializers.CharField(max_length=12000)
    body_fr = serializers.CharField(max_length=12000)

    class Meta:
        model = Lesson
        fields = ("title", "title_fr", "body", "body_fr")


class Prompt(serializers.ModelSerializer):
    class Meta:
        model = Question
        fields = ("prompt", "prompt_fr", "first", "first_fr", "second", "second_fr")


class AuthoredQuestion(Prompt):
    class Meta(Prompt.Meta):
        fields = (*Prompt.Meta.fields, "answer")

    def validate(self, attrs):
        if (attrs["first"].casefold() == attrs["second"].casefold() or
                attrs["first_fr"].casefold() == attrs["second_fr"].casefold()):
            raise serializers.ValidationError("Choose two distinct answers per language.")
        return attrs


class Draft(serializers.ModelSerializer):
    lessons = LessonData(many=True, min_length=1, max_length=10)
    questions = AuthoredQuestion(many=True, max_length=5, write_only=True, required=False, default=list)
    distribution_confirmed = serializers.BooleanField(required=True, write_only=True)
    duration_minutes = serializers.IntegerField(min_value=1, max_value=7200)
    summary = serializers.CharField(max_length=1200)
    summary_fr = serializers.CharField(max_length=1200)

    class Meta:
        model = Course
        fields = ("id", "slug", "status", "title", "title_fr", "summary", "summary_fr",
                  "duration_minutes", "instructor_name", "category", "lessons", "questions", "distribution_confirmed")
        read_only_fields = ("id", "slug", "status")

    def validate_distribution_confirmed(self, value):
        if not value:
            raise serializers.ValidationError("Confirm rights before creating the draft.")
        return value


class Decision(serializers.Serializer):
    action = serializers.ChoiceField(choices=["submit", "publish", "return", "archive"])
    feedback = serializers.CharField(max_length=600, required=False, default="", allow_blank=True)

    def validate(self, attrs):
        if attrs["action"] in ("publish", "return") and not attrs["feedback"]:
            raise serializers.ValidationError("Editorial feedback is required.")
        return attrs


class Answers(serializers.Serializer):
    answers = serializers.ListField(child=serializers.ChoiceField(choices=["A", "B"]), min_length=1, max_length=5)
