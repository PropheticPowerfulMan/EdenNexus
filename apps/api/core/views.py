from django.db import transaction
from django.db.models import Prefetch, Q
from django.shortcuts import get_object_or_404
from django.http import Http404
from drf_spectacular.utils import extend_schema
from drf_spectacular.types import OpenApiTypes
from rest_framework import generics, serializers
from rest_framework.exceptions import PermissionDenied
from django.utils import timezone
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from academy.models import Course, Enrollment, Lesson, LessonCompletion, Certificate
from academy.paths import with_paths, require_previous
from institutions.scope import bind_certificate
from library.models import Resource
from heritage.models import HistoricalArticle
from discipleship.models import PrivateJournal
from .models import AuditEvent
from .serializers import CourseSerializer, ResourceSerializer, HistoricalArticleSerializer, JournalSerializer


def tenant_filter(request):
    if request.user.is_authenticated:
        ids = request.user.memberships.filter(active=True).values_list("institution_id", flat=True)
        return Q(institution__isnull=True) | Q(institution_id__in=ids)
    return Q(institution__isnull=True)


def visible_courses(request):
    enrollments = Enrollment.objects.filter(user=request.user).prefetch_related("completions").select_related("certificate") if request.user.is_authenticated else Enrollment.objects.none()
    published = Course.objects.filter(tenant_filter(request), status=Course.Status.PUBLISHED)
    return with_paths(published, request.user).prefetch_related(
        "lessons", Prefetch("enrollments", queryset=enrollments)
    )


class HealthView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = []

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        return Response({"status": "ok", "service": "eden-nexus-api", "version": "0.1.0"})


class CourseListView(generics.ListAPIView):
    permission_classes = [AllowAny]
    serializer_class = CourseSerializer

    def get_queryset(self):
        qs = visible_courses(self.request)
        category = self.request.query_params.get("category")
        query = self.request.query_params.get("search", "").strip()[:200]
        if category:
            qs = qs.filter(category=category)
        if query:
            qs = qs.filter(Q(title__icontains=query) | Q(title_fr__icontains=query) | Q(summary__icontains=query) | Q(summary_fr__icontains=query))
        return qs


class CourseDetailView(generics.RetrieveAPIView):
    permission_classes = [AllowAny]
    serializer_class = CourseSerializer
    lookup_field = "slug"

    def get_queryset(self):
        return visible_courses(self.request)


class EnrollView(APIView):
    @extend_schema(request=None, responses=CourseSerializer)
    def post(self, request, slug):
        with transaction.atomic():
            course = get_object_or_404(visible_courses(request).select_for_update(of=("self",)), slug=slug)
            require_previous(course, request.user)
            enrollment, created = Enrollment.objects.get_or_create(user=request.user, course=course)
            if created:
                AuditEvent.objects.create(actor=request.user, action="course.enroll", object_id=str(course.id))
        course = visible_courses(request).get(pk=course.pk)
        return Response(CourseSerializer(course, context={"request": request}).data, status=201 if created else 200)


class CompleteLessonView(APIView):
    @extend_schema(request=None, responses=CourseSerializer)
    def post(self, request, slug, lesson_id):
        course = get_object_or_404(visible_courses(request), slug=slug)
        lesson = get_object_or_404(Lesson, pk=lesson_id, course=course)
        with transaction.atomic():
            enrollment = get_object_or_404(Enrollment.objects.select_for_update(), user=request.user, course=course)
            require_previous(course, request.user)
            completion, created = LessonCompletion.objects.get_or_create(enrollment=enrollment, lesson=lesson)
            if created:
                AuditEvent.objects.create(actor=request.user, action="lesson.complete", object_id=str(lesson.id))
            total = course.lessons.count()
            if total and enrollment.completions.filter(lesson__course=course).count() == total:
                certificate, issued = Certificate.objects.get_or_create(enrollment=enrollment, defaults={"course_title": course.title, "course_title_fr": course.title_fr})
                if issued:
                    AuditEvent.objects.create(actor=request.user, action="certificate.issue", object_id=str(certificate.id))
        course = visible_courses(request).get(pk=course.pk)
        return Response(CourseSerializer(course, context={"request": request}).data)


class LearningView(APIView):
    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        courses = list(visible_courses(request).filter(enrollments__user=request.user))
        values = CourseSerializer(courses, many=True, context={"request": request}).data
        enrollments = [{"course": value, "progress": value["progress"], "completed_lesson_ids": value["completed_lesson_ids"], "certificate_id": value["certificate_id"]} for value in values]
        return Response({"enrollments": enrollments, "completed_lessons": sum(len(v["completed_lesson_ids"]) for v in values), "certificates": sum(bool(v["certificate_id"]) for v in values)})


class RevocationInput(serializers.Serializer):
    reason = serializers.ChoiceField(choices=["issued_in_error", "integrity"])


class CertificateView(APIView):
    permission_classes = [AllowAny]

    def certificate(self, request, certificate_id, lock=False):
        bind_certificate(certificate_id)
        rows = Certificate.objects.select_related("enrollment__course").filter(
            enrollment__course__status=Course.Status.PUBLISHED
        )
        if lock:
            rows = rows.select_for_update(of=("self",))
        certificate = get_object_or_404(rows, pk=certificate_id)
        institution_id = certificate.enrollment.course.institution_id
        if institution_id and (not request.user.is_authenticated or not request.user.memberships.filter(institution_id=institution_id, active=True).exists()):
            raise Http404
        return certificate

    def can_revoke(self, user, certificate):
        institution = certificate.enrollment.course.institution_id
        return bool(user.is_staff and user.pk != certificate.enrollment.user_id
                    and user.has_perm("academy.revoke_certificate") and (
                        not institution or user.memberships.filter(
                            institution_id=institution, active=True, role="admin",
                        ).exists()
                    ))

    @extend_schema(responses=OpenApiTypes.OBJECT)
    @transaction.atomic
    def get(self, request, certificate_id):
        certificate = self.certificate(request, certificate_id)
        if certificate.revoked_at:
            return Response({"verification_id": str(certificate.id), "valid": False, "status": "revoked"})
        return Response({"verification_id": str(certificate.id), "course_title": certificate.course_title,
                         "course_title_fr": certificate.course_title_fr, "issued_at": certificate.issued_at,
                         "can_revoke": self.can_revoke(request.user, certificate),
                         "valid": True, "type": "Course completion", "issuer": "UFALME Group",
                         "notice": "Demonstration learning certificate; not an accredited qualification. Learner identity is private."})

    @extend_schema(request=RevocationInput, responses={204: None})
    @transaction.atomic
    def post(self, request, certificate_id):
        if not request.user.is_staff or not request.user.has_perm("academy.revoke_certificate"):
            raise PermissionDenied()
        certificate = self.certificate(request, certificate_id, lock=True)
        if not self.can_revoke(request.user, certificate):
            raise PermissionDenied()
        form = RevocationInput(data=request.data)
        form.is_valid(raise_exception=True)
        if not certificate.revoked_at:
            certificate.revoked_at = timezone.now()
            certificate.revoked_by = request.user
            certificate.revocation_reason = form.validated_data["reason"]
            certificate.save(update_fields=["revoked_at", "revoked_by", "revocation_reason"])
            AuditEvent.objects.create(actor=request.user, action="certificate.revoke", object_id=str(certificate.id))
        return Response(status=204)


class ResourceListView(generics.ListAPIView):
    permission_classes = [AllowAny]
    serializer_class = ResourceSerializer

    def get_queryset(self):
        qs = Resource.objects.filter(tenant_filter(self.request), published=True)
        query = self.request.query_params.get("search", "").strip()[:200]
        if query:
            qs = qs.filter(Q(title__icontains=query) | Q(title_fr__icontains=query) | Q(description__icontains=query) | Q(description_fr__icontains=query))
        kind = self.request.query_params.get("kind")
        return qs.filter(kind=kind) if kind else qs


class HeritageListView(generics.ListAPIView):
    permission_classes = [AllowAny]
    serializer_class = HistoricalArticleSerializer
    queryset = HistoricalArticle.objects.filter(published=True)


class JournalListView(generics.ListCreateAPIView):
    serializer_class = JournalSerializer

    def get_queryset(self):
        return PrivateJournal.objects.filter(owner=self.request.user)

    @transaction.atomic
    def perform_create(self, serializer):
        journal = serializer.save(owner=self.request.user)
        AuditEvent.objects.create(actor=self.request.user, action="journal.create", object_id=str(journal.id))


class JournalDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = JournalSerializer

    def get_queryset(self):
        return PrivateJournal.objects.filter(owner=self.request.user)

    @transaction.atomic
    def perform_update(self, serializer):
        journal = serializer.save()
        AuditEvent.objects.create(actor=self.request.user, action="journal.update", object_id=str(journal.id))

    @transaction.atomic
    def perform_destroy(self, instance):
        AuditEvent.objects.create(actor=self.request.user, action="journal.delete", object_id=str(instance.id))
        instance.delete()


class APIGuideView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        return Response({"name": "UFALME Group API", "version": "0.1.0",
                         "schema": "/api/schema/", "base_url": "/api/v1/",
                         "authentication": "Same-origin Django session and X-CSRFToken",
                         "documentation": "See apps/api/README.md in the repository.",
                         "status": "Development vertical slice; production acceptance pending."})

