from django.conf import settings
from django.db import models
from django.db.models import F, Q


class Submission(models.Model):
    course = models.OneToOneField("academy.Course", on_delete=models.PROTECT, related_name="studio")
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    feedback = models.CharField(max_length=600, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        permissions = [("review_submission", "Review a course submitted by another instructor")]
        ordering = ["-updated_at", "-pk"]


class Question(models.Model):
    submission = models.ForeignKey(Submission, on_delete=models.CASCADE, related_name="questions")
    position = models.PositiveSmallIntegerField()
    prompt = models.CharField(max_length=500)
    prompt_fr = models.CharField(max_length=500)
    first = models.CharField(max_length=180)
    first_fr = models.CharField(max_length=180)
    second = models.CharField(max_length=180)
    second_fr = models.CharField(max_length=180)
    answer = models.CharField(max_length=1, choices=[("A", "A"), ("B", "B")])

    class Meta:
        ordering = ["position"]
        constraints = [
            models.UniqueConstraint(fields=["submission", "position"], name="studio_question_order"),
            models.CheckConstraint(condition=Q(answer__in=["A", "B"]), name="studio_valid_answer"),
        ]


class PracticeAttempt(models.Model):
    enrollment = models.OneToOneField("academy.Enrollment", on_delete=models.CASCADE)
    selections = models.CharField(max_length=5)
    total = models.PositiveSmallIntegerField()
    score = models.PositiveSmallIntegerField()
    submitted_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.CheckConstraint(condition=Q(total__gte=1, total__lte=5, score__lte=F("total")),
                                   name="studio_valid_grade"),
        ]
