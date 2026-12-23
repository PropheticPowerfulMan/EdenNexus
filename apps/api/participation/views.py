from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Count, F, Q, Window
from django.db.models.functions import RowNumber
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticatedOrReadOnly
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle, UserRateThrottle
from rest_framework.views import APIView

from accounts.factors import limit
from core.models import AuditEvent
from .models import Flag, Follow, Post, Preference
from .serializers import FlagForm, ForumPostForm, PostOutput, PostPage, PostQuery, Preferences, ReportQuery

PAGE_SIZE = 20


def validated(form, data):
    serializer = form(data=data)
    serializer.is_valid(raise_exception=True)
    return serializer.validated_data


def audit(user, action, obj):
    AuditEvent.objects.create(actor=user, action="participation." + action, object_id=str(obj.pk))


class Forum(APIView):
    permission_classes = [IsAuthenticatedOrReadOnly]

    @extend_schema(parameters=[PostQuery], responses=PostPage)
    def get(self, request):
        filters = validated(PostQuery, request.query_params)
        start = (filters.pop("page") - 1) * PAGE_SIZE
        if not filters.pop("all"):
            filters.setdefault("parent", None)
        posts = Post.public().filter(**filters)
        rows = posts.annotate(replies=Count("responses", filter=Q(
            responses__state=Post.State.APPROVED, responses__author__is_active=True,
        ))).order_by("-pk")[start:start + PAGE_SIZE]
        return Response({"count": posts.count(), "results": PostOutput(rows, many=True).data})

    @extend_schema(request=ForumPostForm, responses={201: OpenApiTypes.OBJECT})
    @transaction.atomic
    def post(self, request):
        limit("forum-post", request.user.pk, maximum=10)
        values = validated(ForumPostForm, request.data)
        if "parent" in values:
            parent = get_object_or_404(
                Post.public().select_for_update(of=("self",)), parent=None, pk=values.pop("parent"),
            )
            values.update(parent=parent, country=parent.country, year=parent.year,
                          category=parent.category, title=parent.title)
        post = Post.objects.create(author=request.user, **values)
        audit(request.user, "submit", post)
        return Response({"status": post.state}, status=201)


class ReportPost(APIView):
    @extend_schema(request=FlagForm, responses=OpenApiTypes.OBJECT)
    @transaction.atomic
    def post(self, request, pk):
        limit("forum-report", request.user.pk, maximum=10)
        if not 0 < pk < 2**63:
            raise NotFound()
        values = validated(FlagForm, request.data)
        post = get_object_or_404(Post.public(), pk=pk)
        flag, created = Flag.objects.get_or_create(post=post, reporter=request.user, defaults=values)
        if created:
            audit(request.user, "report", flag)
        return Response({"status": "reported"})


class ReportRate(AnonRateThrottle):
    scope = "country_reports"
    rate = "120/hour"


class Report(APIView):
    throttle_classes = [ReportRate, UserRateThrottle]
    permission_classes = [AllowAny]

    @extend_schema(parameters=[ReportQuery], responses=OpenApiTypes.OBJECT)
    def get(self, request):
        filters = validated(ReportQuery, request.query_params)
        # One snapshot for both counts and quotations. No generated claims.
        latest = Post.public().filter(**filters).annotate(
            total=Window(Count("pk"), partition_by=["category"]),
            position=Window(RowNumber(), partition_by=["category"], order_by=F("pk").desc()),
        ).filter(position__lte=3).order_by("category", "-pk").values(
            "id", "title", "body", "total", "category"
        )
        sections = {}
        for row in latest:
            category = row.pop("category")
            section = sections.setdefault(category, {
                "category": category, "count": row.pop("total"), "excerpts": [],
            })
            section["excerpts"].append(row)
        return Response({
            **filters, "count": sum(section["count"] for section in sections.values()),
            "sections": [sections[c] for c in Post.Category.values if c in sections],
        })


def preferences(user, record):
    if not record or not record.matches(user):
        return {"newsletter": False, "reminders": False, "countries": [], "locale": user.locale}
    return {
        "newsletter": record.newsletter_since is not None,
        "reminders": record.reminders_since is not None,
        "countries": sorted(record.follows.values_list("country", flat=True)),
        "locale": record.locale,
    }


class PreferencesView(APIView):
    @extend_schema(responses=Preferences)
    def get(self, request):
        return Response(preferences(request.user, Preference.objects.filter(user=request.user).first()))

    @extend_schema(request=Preferences, responses=Preferences)
    @transaction.atomic
    def patch(self, request):
        changes = validated(Preferences, request.data)
        user = get_object_or_404(get_user_model().objects.select_for_update(), pk=request.user.pk, is_active=True)
        record = Preference.objects.select_for_update().filter(user=user).first()
        previous = preferences(user, record)
        values = {**previous, **changes}
        choices = sorted(set(values["countries"]))
        if values["reminders"] and not choices:
            raise ValidationError({"countries": "Select at least one country."})
        if not record:
            record = Preference(user=user)
        record.locale = values["locale"]
        record.address_key = Preference.fingerprint(user)
        now = timezone.now()
        for kind in ("newsletter", "reminders"):
            field = kind + "_since"
            since = getattr(record, field) if previous[kind] else now
            setattr(record, field, since if values[kind] else None)
        record.save()
        record.follows.exclude(country__in=choices).delete()
        current = set(record.follows.values_list("country", flat=True))
        Follow.objects.bulk_create([Follow(preference=record, country=c) for c in choices if c not in current])
        for kind in ("newsletter", "reminders"):
            if values[kind] != previous[kind]:
                audit(user, kind + (".subscribe" if values[kind] else ".unsubscribe"), record)
        return Response({**values, "countries": choices})
