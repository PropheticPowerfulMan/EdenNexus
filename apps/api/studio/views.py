from uuid import uuid4

from django.db import transaction
from django.db.models import Count
from django.shortcuts import get_object_or_404
from django.utils.text import slugify
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema, OpenApiParameter
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from academy.models import Course, Enrollment, Lesson
from academy.paths import require_previous
from django.core.exceptions import ValidationError as ModelValidationError
from core.models import AuditEvent
from core.views import tenant_filter
from .models import PracticeAttempt, Question, Submission
from .serializers import Answers, AuthoredQuestion, Decision, Draft, Prompt


CREATE = "studio.add_submission"
REVIEW = "studio.review_submission"


def require(user, role):
    if not user.has_perm(role):
        raise PermissionDenied()


def audit(user, course, action):
    AuditEvent.objects.create(actor=user, action="studio." + action, object_id=str(course.pk))


def lock_submission(user, pk, review=False):
    require(user, REVIEW if review else CREATE)
    rows = Submission.objects.select_related("course").select_for_update().filter(
        course_id=pk, course__institution__isnull=True
    )
    return get_object_or_404(rows.exclude(owner=user) if review else rows.filter(owner=user))


def save_draft(user, payload, submission=None):
    form = Draft(data=payload)
    form.is_valid(raise_exception=True)
    data = form.validated_data
    lessons = data.pop("lessons")
    questions = data.pop("questions")
    data.pop("distribution_confirmed")
    if submission:
        course = submission.course
        if course.status != Course.Status.DRAFT or course.enrollments.exists():
            raise ValidationError("Only an unpublished draft can be edited.")
        for field, value in data.items():
            setattr(course, field, value)
        course.save(update_fields=list(data))
        course.lessons.all().delete()
        submission.questions.all().delete()
        submission.save(update_fields=["updated_at"])
    else:
        stub = slugify(data["title"])[:34].rstrip("-") or "course"
        course = Course.objects.create(**data, slug=f"{stub}-{uuid4().hex[:12]}", status=Course.Status.DRAFT)
        submission = Submission.objects.create(course=course, owner=user)
    Lesson.objects.bulk_create([
        Lesson(course=course, position=i, **value) for i, value in enumerate(lessons, 1)
    ])
    Question.objects.bulk_create([
        Question(submission=submission, position=i, **value) for i, value in enumerate(questions, 1)
    ])
    audit(user, course, "draft")
    return {"id": str(course.pk), "slug": course.slug, "status": course.status}


class StudioView(APIView):
    @extend_schema(
        parameters=[OpenApiParameter("view", str, enum=["mine", "pending"]), OpenApiParameter("page", int)],
        responses=OpenApiTypes.OBJECT,
    )
    def get(self, request):
        user = request.user
        writer, reviewer = user.has_perm(CREATE), user.has_perm(REVIEW)
        view = request.query_params.get("view", "mine")
        rows = Submission.objects.filter(course__institution__isnull=True)
        if view == "pending":
            require(user, REVIEW)
            rows = rows.filter(course__status=Course.Status.REVIEW).exclude(owner=user)
        elif view == "mine":
            rows = rows.filter(owner=user) if writer else rows.none()
        else:
            raise ValidationError("Unknown view.")
        rows = rows.select_related("course").prefetch_related("course__lessons", "questions").annotate(
            enrolled=Count("course__enrollments")
        ).order_by("-updated_at", "-pk")
        paginator = PageNumberPagination()
        paginator.page_size = 5
        page = paginator.paginate_queryset(rows, request)
        values = [
            {**Draft(item.course).data, "questions": AuthoredQuestion(item.questions.all(), many=True).data,
             "feedback": item.feedback, "enrolled": item.enrolled} for item in page
        ]
        result = paginator.get_paginated_response(values)
        result.data.update(can_create=writer, can_review=reviewer)
        return result

    @extend_schema(operation_id="course_draft", request=Draft, responses={201: OpenApiTypes.OBJECT})
    @transaction.atomic
    def post(self, request):
        require(request.user, CREATE)
        return Response(save_draft(request.user, request.data), status=201)


class CourseActionView(APIView):
    @extend_schema(request=Draft, responses=OpenApiTypes.OBJECT)
    @transaction.atomic
    def put(self, request, pk):
        submission = lock_submission(request.user, pk)
        return Response(save_draft(request.user, request.data, submission))

    @extend_schema(request=Decision, responses={204: None})
    @transaction.atomic
    def post(self, request, pk):
        form = Decision(data=request.data)
        form.is_valid(raise_exception=True)
        action = form.validated_data["action"]
        reviewing = action in ("publish", "return")
        submission = lock_submission(request.user, pk, review=reviewing)
        course = submission.course
        states = Course.Status
        before, after = {
            "submit": (states.DRAFT, states.REVIEW), "publish": (states.REVIEW, states.PUBLISHED),
            "return": (states.REVIEW, states.DRAFT), "archive": (states.PUBLISHED, states.ARCHIVED),
        }[action]
        if course.status != before or (action in ("submit", "publish") and not course.lessons.exists()):
            raise ValidationError("That action is unavailable in the current state.")
        course.status = after
        try:
            course.clean()
        except ModelValidationError as exc:
            raise ValidationError(exc.messages) from exc
        course.save(update_fields=["status"])
        if reviewing:
            submission.feedback = form.validated_data["feedback"]
        submission.save(update_fields=["feedback", "updated_at"])
        audit(request.user, course, action)
        return Response(status=204)


def practice(request, slug, lock=False):
    courses = Course.objects.filter(tenant_filter(request), status=Course.Status.PUBLISHED, slug=slug)
    enrollments = Enrollment.objects.filter(user=request.user, course__in=courses)
    if lock:
        enrollments = enrollments.select_for_update()
    enrollment = get_object_or_404(enrollments)
    if lock:
        require_previous(enrollment.course, request.user)
    questions = list(Question.objects.filter(submission__course_id=enrollment.course_id))
    return enrollment, questions


def practice_response(questions, attempt):
    return {
        "questions": Prompt(questions, many=True).data,
        "attempt": {
            "answers": list(attempt.selections), "score": attempt.score,
            "total": attempt.total, "submitted_at": attempt.submitted_at,
        } if attempt else None,
    }


class PracticeView(APIView):
    @extend_schema(responses={200: OpenApiTypes.OBJECT, 204: None})
    def get(self, request, slug):
        enrollment, questions = practice(request, slug)
        if not questions:
            return Response(status=204)
        attempt = PracticeAttempt.objects.filter(enrollment=enrollment).first()
        return Response(practice_response(questions, attempt))

    @extend_schema(request=Answers, responses=OpenApiTypes.OBJECT)
    @transaction.atomic
    def post(self, request, slug):
        enrollment, questions = practice(request, slug, lock=True)
        form = Answers(data=request.data)
        form.is_valid(raise_exception=True)
        answers = form.validated_data["answers"]
        if len(questions) != len(answers):
            raise ValidationError("Answer each question once.")
        score = sum(q.answer == choice for q, choice in zip(questions, answers))
        attempt, created = PracticeAttempt.objects.get_or_create(
            enrollment=enrollment, defaults={"selections": "".join(answers), "total": len(answers), "score": score}
        )
        if not created and attempt.selections != "".join(answers):
            raise ValidationError("This practice was already submitted.")
        return Response(practice_response(questions, attempt))
