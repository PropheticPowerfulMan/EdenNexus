"""Personal library. The ordinary resource catalogue never returns private data."""
from uuid import uuid4

from django.db import transaction
from django.db.models import Exists, OuterRef, Q, Subquery
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics, serializers
from rest_framework.exceptions import APIException
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import AuditEvent
from core.serializers import ResourceSerializer
from core.views import tenant_filter
from .models import ReadingEntry, Resource


class BookCard(serializers.ModelSerializer):
    bookmarked = serializers.BooleanField(read_only=True)
    annotated = serializers.BooleanField(read_only=True)
    revision = serializers.UUIDField(read_only=True, allow_null=True)

    class Meta:
        model = Resource
        fields = ["id", "title", "title_fr", "description", "description_fr", "license",
                  "author", "kind", "bookmarked", "annotated", "revision"]


class ReaderState(serializers.Serializer):
    resource = ResourceSerializer(read_only=True)
    revision = serializers.UUIDField(allow_null=True)
    bookmarked = serializers.BooleanField()
    annotation = serializers.CharField(allow_null=True)


class EditEntry(serializers.Serializer):
    revision = serializers.UUIDField(allow_null=True)
    bookmarked = serializers.BooleanField(required=False)
    annotation = serializers.CharField(required=False, allow_null=True, max_length=5000)

    def validate(self, attrs):
        if set(self.initial_data) - set(self.fields) or len(attrs) == 1:
            raise serializers.ValidationError("Supply a revision and only the fields you wish to change.")
        return attrs


class VersionConflict(APIException):
    status_code = 409
    default_detail = "Your library changed. Reload this resource before saving."


def available(request):
    return Resource.objects.filter(tenant_filter(request), published=True)


class ReaderList(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = BookCard

    @extend_schema(parameters=[
        OpenApiParameter("filter", str, enum=["all", "saved", "notes"]),
        OpenApiParameter("search", str),
    ])
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    def get_queryset(self):
        # No note text is decrypted when listing or filtering the collection.
        mine = ReadingEntry.objects.filter(user=self.request.user, resource_id=OuterRef("pk"))
        resources = available(self.request).defer("body", "body_fr").annotate(
            bookmarked=Exists(mine.filter(bookmarked=True)),
            annotated=Exists(mine.filter(annotation__isnull=False)),
            revision=Subquery(mine.values("revision")[:1]),
        )
        mode = self.request.query_params.get("filter", "all")
        if mode == "saved":
            resources = resources.filter(bookmarked=True)
        elif mode == "notes":
            resources = resources.filter(annotated=True)
        elif mode != "all":
            raise serializers.ValidationError({"filter": "Unknown library filter."})
        search = self.request.query_params.get("search", "").strip()[:200]
        if search:
            resources = resources.filter(
                Q(title__icontains=search) | Q(title_fr__icontains=search)
                | Q(description__icontains=search) | Q(description_fr__icontains=search)
                | Q(author__icontains=search)
            )
        return resources.order_by("title", "id")


class ReaderDetail(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(responses=ReaderState)
    def get(self, request, resource_id):
        resource = get_object_or_404(available(request), pk=resource_id)
        entry = ReadingEntry.objects.filter(
            user=request.user, resource=resource, resource__in=available(request),
        ).first()
        return Response(ReaderState({
            "resource": resource,
            "revision": entry.revision if entry else None,
            "bookmarked": entry.bookmarked if entry else False,
            "annotation": entry.annotation if entry else None,
        }).data)

    @extend_schema(request=EditEntry, responses={204: None})
    @transaction.atomic
    def patch(self, request, resource_id):
        form = EditEntry(data=request.data)
        form.is_valid(raise_exception=True)
        changes = form.validated_data
        # Lock the parent even on the first save when no entry exists yet.
        resource = get_object_or_404(
            available(request).select_for_update(of=("self",)), pk=resource_id,
        )
        entry = ReadingEntry.objects.select_for_update().filter(user=request.user, resource=resource).first()
        if changes.pop("revision") != (entry.revision if entry else None):
            raise VersionConflict()
        if not entry:
            entry = ReadingEntry(user=request.user, resource=resource)
        if all(getattr(entry, key) == value for key, value in changes.items()):
            return Response(status=204)
        for key, value in changes.items():
            setattr(entry, key, value)
        # Log the opaque entry ID only. Resource, text and title stay out of audit data.
        if not entry.bookmarked and entry.annotation is None:
            AuditEvent.objects.create(actor=request.user, action="library.delete", object_id=str(entry.id))
            entry.delete()
        else:
            entry.revision = uuid4()
            entry.save()
            AuditEvent.objects.create(actor=request.user, action="library.save", object_id=str(entry.id))
        return Response(status=204)
