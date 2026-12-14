from django.db import transaction
from django.db.models import Avg, Count, Exists, OuterRef, Q, Subquery, Value
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema, OpenApiParameter
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import AuditEvent
from library.models import Resource
from .models import Revision, Report, Rating, Work
from .serializers import (
    PUBLIC_FIELDS, DraftInput, PublishedOutput, RatingInput, ReportInput,
    ReportOutput, ResolutionInput, ReviewInput, RevisionOutput,
)

WRITE = "teachers.add_revision"
REVIEW = "teachers.review_revision"


def require(user, permission):
    if not user.has_perm(permission):
        raise PermissionDenied()


def validate(serializer_class, request):
    serializer = serializer_class(data=request.data)
    serializer.is_valid(raise_exception=True)
    return serializer.validated_data


def audit(request, action, obj):
    AuditEvent.objects.create(actor=request.user, action="teachers." + action, object_id=str(obj.pk))


def visible_resources(user):
    rows = Resource.objects.filter(published=True, institution__isnull=True)
    score = Rating.objects.filter(resource=OuterRef("pk"), user_id=user.pk).values("score")
    return rows.annotate(
        votes=Count("ratings"), average=Avg("ratings__score"),
        my_score=Subquery(score), mine=Exists(Work.objects.filter(resource=OuterRef("pk"), owner_id=user.pk)),
    ).order_by("title", "pk")


def locked_public_resource(pk):
    return get_object_or_404(Resource.objects.select_for_update(), pk=pk, published=True, institution__isnull=True)


def locked_latest(user, pk, own):
    """Lock the parent before checking the head. A stale draft cannot replace a newer version."""
    works = Work.objects.select_for_update().filter(revisions__pk=pk)
    work = get_object_or_404(works.filter(owner=user) if own else works.exclude(owner=user))
    revision = work.revisions.order_by("-number").first()
    if revision.pk != pk:
        raise ValidationError("A newer version is available. Reload and try again.")
    return work, revision


class HubView(APIView):
    def get_permissions(self):
        return [AllowAny()] if self.request.method in ("GET", "HEAD") else [IsAuthenticated()]

    @extend_schema(
        parameters=[OpenApiParameter("view", str, enum=["published", "mine", "pending", "reports"]),
                    OpenApiParameter("page", int)],
        responses=OpenApiTypes.OBJECT,
    )
    def get(self, request):
        user = request.user
        view = request.query_params.get("view", "published")
        if view == "published":
            queryset, output = visible_resources(user), PublishedOutput
        elif view in ("mine", "pending"):
            require(user, WRITE if view == "mine" else REVIEW)
            newer = Revision.objects.filter(work=OuterRef("work_id"), number__gt=OuterRef("number"))
            queryset = Revision.objects.annotate(latest=~Exists(newer))
            if view == "mine":
                queryset = queryset.filter(work__owner=user)
            else:
                queryset = queryset.filter(status=Revision.State.PENDING).exclude(work__owner=user)
            output = RevisionOutput
        elif view == "reports":
            require(user, REVIEW)
            queryset = Report.objects.filter(
                status=Report.State.OPEN, resource__institution__isnull=True, resource__published=True
            ).exclude(Q(resource__teacher_work__owner=user) | Q(reporter=user)).select_related("resource")
            output = ReportOutput
        else:
            raise ValidationError("Unknown view.")
        paginator = PageNumberPagination()
        paginator.page_size = 8
        records = paginator.paginate_queryset(queryset, request)
        result = paginator.get_paginated_response(output(records, many=True).data)
        result.data.update(can_write=user.has_perm(WRITE), can_review=user.has_perm(REVIEW))
        return result

    @extend_schema(request=DraftInput, responses={201: RevisionOutput})
    @transaction.atomic
    def post(self, request):
        require(request.user, WRITE)
        data = validate(DraftInput, request)
        data.pop("rights_confirmed")
        based_on = data.pop("based_on", None)
        if based_on:
            work, base = locked_latest(request.user, based_on, own=True)
            if base.status == Revision.State.PENDING:
                raise ValidationError("Wait for the current review before revising.")
            number = base.number + 1
            if base.status == Revision.State.DRAFT:
                base.status = Revision.State.REPLACED
                base.save(update_fields=["status"])
        else:
            work, number = Work.objects.create(owner=request.user), 1
        revision = Revision.objects.create(work=work, number=number, **data)
        audit(request, "draft", revision)
        return Response(RevisionOutput(revision).data, status=201)


class SubmitView(APIView):
    @extend_schema(request=None, responses={204: None})
    @transaction.atomic
    def post(self, request, pk):
        require(request.user, WRITE)
        _, revision = locked_latest(request.user, pk, own=True)
        if revision.status != Revision.State.DRAFT:
            raise ValidationError("Only a current draft can be submitted.")
        revision.status = Revision.State.PENDING
        revision.save(update_fields=["status"])
        audit(request, "submit", revision)
        return Response(status=204)


class ReviewView(APIView):
    @extend_schema(request=ReviewInput, responses={204: None})
    @transaction.atomic
    def post(self, request, pk):
        require(request.user, REVIEW)
        data = validate(ReviewInput, request)
        work, revision = locked_latest(request.user, pk, own=False)
        if revision.status != Revision.State.PENDING:
            raise ValidationError("This submission is no longer pending.")
        if data["decision"] == "approve":
            # The catalog is a projection of reviewed content. Drafts never reach it.
            fields = {key: getattr(revision, key) for key in PUBLIC_FIELDS}
            if work.resource_id:
                resource = get_object_or_404(
                    Resource.objects.select_for_update(), pk=work.resource_id, institution__isnull=True
                )
                if Report.objects.filter(resource=resource, status=Report.State.OPEN).exists():
                    raise ValidationError("Resolve the existing reports before replacing this resource.")
                Resource.objects.filter(pk=resource.pk).update(**fields, published=True)
            else:
                work.resource = Resource.objects.create(**fields, published=True)
                work.save(update_fields=["resource"])
            work.revisions.filter(status=Revision.State.APPROVED).update(status=Revision.State.REPLACED)
            revision.status = Revision.State.APPROVED
        else:
            revision.status = Revision.State.REJECTED
        revision.reviewer, revision.review_note = request.user, data["note"]
        revision.reviewed_at = timezone.now()
        revision.save(update_fields=["status", "reviewer", "review_note", "reviewed_at"])
        audit(request, data["decision"], revision)
        return Response(status=204)


class RateView(APIView):
    @extend_schema(request=RatingInput, responses={204: None})
    @transaction.atomic
    def post(self, request, pk):
        score = validate(RatingInput, request)["score"]
        resource = locked_public_resource(pk)
        if Work.objects.filter(resource=resource, owner=request.user).exists():
            raise PermissionDenied()
        Rating.objects.update_or_create(resource=resource, user=request.user, defaults={"score": score})
        return Response(status=204)


class ReportView(APIView):
    @extend_schema(request=ReportInput, responses={204: None})
    @transaction.atomic
    def post(self, request, pk):
        reason = validate(ReportInput, request)["reason"]
        resource = locked_public_resource(pk)
        report, created = Report.objects.get_or_create(
            reporter=request.user, resource=resource, status=Report.State.OPEN, defaults={"reason": reason}
        )
        if created:
            audit(request, "report", report)
        return Response(status=204)


class ResolveView(APIView):
    @extend_schema(request=ResolutionInput, responses={204: None})
    @transaction.atomic
    def post(self, request, pk):
        require(request.user, REVIEW)
        decision = validate(ResolutionInput, request)["decision"]
        report = get_object_or_404(Report.objects.exclude(reporter=request.user), pk=pk, status=Report.State.OPEN)
        resource = locked_public_resource(report.resource_id)
        if Work.objects.filter(resource=resource, owner=request.user).exists():
            raise Http404
        open_reports = Report.objects.filter(resource=resource, status=Report.State.OPEN)
        if not open_reports.filter(pk=pk).exists():
            raise Http404
        if decision == "remove":
            resource.published = False
            resource.save(update_fields=["published"])
            Revision.objects.filter(work__resource=resource, status=Revision.State.APPROVED).update(
                status=Revision.State.WITHDRAWN
            )
            status = Report.State.REMOVED
        else:
            open_reports = open_reports.filter(pk=pk)
            status = Report.State.DISMISSED
        open_reports.update(status=status, resolver=request.user, resolved_at=timezone.now())
        audit(request, decision, report)
        return Response(status=204)
