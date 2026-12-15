from rest_framework import serializers
from academy.models import Course, Certificate
from academy.paths import describe_path
from library.models import Resource
from heritage.models import HistoricalArticle
from discipleship.models import PrivateJournal


class CourseSerializer(serializers.ModelSerializer):
    lessons = serializers.SerializerMethodField()
    enrolled = serializers.SerializerMethodField()
    completed_lesson_ids = serializers.SerializerMethodField()
    progress = serializers.SerializerMethodField()
    certificate_id = serializers.SerializerMethodField()
    learning_path = serializers.SerializerMethodField()

    def get_learning_path(self, course) -> dict:
        return describe_path(course)

    class Meta:
        model = Course
        fields = ["id", "slug", "title", "title_fr", "summary", "summary_fr", "category", "level",
                  "duration_minutes", "instructor_name", "image_key", "lessons", "enrolled",
                  "completed_lesson_ids", "progress", "certificate_id", "learning_path"]

    def enrollment(self, course):
        user = self.context["request"].user
        if not user.is_authenticated:
            return None
        return next((item for item in course.enrollments.all() if item.user_id == user.id), None)

    def get_lessons(self, course) -> list[dict]:
        return [{"id": str(item.id), "title": item.title, "title_fr": item.title_fr, "body": item.body,
                 "body_fr": item.body_fr, "position": item.position} for item in course.lessons.all()]

    def get_enrolled(self, course) -> bool:
        return self.enrollment(course) is not None

    def get_completed_lesson_ids(self, course) -> list[str]:
        enrollment = self.enrollment(course)
        return [str(item.lesson_id) for item in enrollment.completions.all()] if enrollment else []

    def get_progress(self, course) -> int:
        total = len(course.lessons.all())
        return round(len(self.get_completed_lesson_ids(course)) / total * 100) if total else 0

    def get_certificate_id(self, course) -> str | None:
        enrollment = self.enrollment(course)
        try:
            return str(enrollment.certificate.id) if enrollment and not enrollment.certificate.revoked_at else None
        except Certificate.DoesNotExist:
            return None


class ResourceSerializer(serializers.ModelSerializer):
    class Meta:
        model = Resource
        exclude = ["institution", "published"]


class HistoricalArticleSerializer(serializers.ModelSerializer):
    class Meta:
        model = HistoricalArticle
        exclude = ["published"]


class JournalSerializer(serializers.ModelSerializer):
    class Meta:
        model = PrivateJournal
        fields = ["id", "title", "body", "created_at", "updated_at"]
        read_only_fields = ["id", "created_at", "updated_at"]
        extra_kwargs = {"body": {"max_length": 20000}, "title": {"allow_blank": False, "max_length": 200}}



