from django.db import transaction
from django.db.models import F
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.exceptions import Throttled
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import DailyUsage
from .retrieval import MODES, retrieve


DAILY_LIMIT = 20


class SearchInput(serializers.Serializer):
    mode = serializers.ChoiceField(choices=MODES)
    query = serializers.CharField(min_length=3, max_length=300)
    locale = serializers.ChoiceField(choices=["en", "fr"])


class AssistantView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        usage = DailyUsage.objects.filter(user=request.user, day=timezone.localdate()).first()
        return Response({
            "adapter": "local-extract", "limit": DAILY_LIMIT,
            "remaining": max(0, DAILY_LIMIT - (usage.requests if usage else 0)), "external_cost": 0,
        })

    @extend_schema(request=SearchInput, responses=OpenApiTypes.OBJECT)
    def post(self, request):
        form = SearchInput(data=request.data)
        form.is_valid(raise_exception=True)
        # Conditional increment enforces the same budget across concurrent modes and workers.
        with transaction.atomic():
            usage, _ = DailyUsage.objects.get_or_create(user=request.user, day=timezone.localdate())
            updated = DailyUsage.objects.filter(pk=usage.pk, requests__lt=DAILY_LIMIT).update(
                requests=F("requests") + 1
            )
            if not updated:
                raise Throttled(detail="Daily search limit reached. Resets at 00:00 UTC.")
            usage.refresh_from_db(fields=["requests"])
        matches = retrieve(request.user, **form.validated_data)
        if matches:
            DailyUsage.objects.filter(pk=usage.pk).update(excerpts=F("excerpts") + len(matches))
        return Response({
            "adapter": "local-extract", "mode": form.validated_data["mode"],
            "status": "matches" if matches else "insufficient_evidence",
            "sources": matches, "remaining": DAILY_LIMIT - usage.requests,
            "limit": DAILY_LIMIT, "external_cost": 0,
        })
