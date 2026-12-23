"""Read-only, public API. No staff details, form state or originals leave this app."""
import hashlib
import re

from django.http import Http404, HttpResponse
from django.urls import reverse
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.permissions import AllowAny
from rest_framework.renderers import BaseRenderer
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView

from .models import Homepage, TEXT_FIELDS


class LocalizedHomepage(serializers.Serializer):
    welcome = serializers.CharField(allow_blank=True, max_length=120)
    headline = serializers.CharField(allow_blank=True, max_length=130)
    emphasis = serializers.CharField(allow_blank=True, max_length=90)
    introduction = serializers.CharField(allow_blank=True, max_length=1200)
    tagline = serializers.CharField(allow_blank=True, max_length=200)
    foundations = serializers.CharField(allow_blank=True, max_length=1200)
    generations = serializers.CharField(allow_blank=True, max_length=1200)
    heroAlt = serializers.CharField(allow_blank=True, max_length=240)


class HomepageOutput(serializers.Serializer):
    en = LocalizedHomepage()
    fr = LocalizedHomepage()
    hero = serializers.CharField(allow_null=True)
    logo = serializers.CharField(allow_null=True)


def image_url(slot, digest):
    if not digest:
        return None
    return reverse("editorial:image", kwargs={"slot": slot, "digest": digest})


def localized_copy(page, locale):
    return {
        ("heroAlt" if key == "hero_alt" else key): getattr(page, f"{key}_{locale}")
        for key in TEXT_FIELDS
    }


class HomepageRate(AnonRateThrottle):
    # Every hard navigation reads this public resource, including signed-in users.
    # It must never consume the global anonymous allowance for account requests.
    scope = "homepage"
    rate = "120/hour"


class HomepageView(APIView):
    throttle_classes = (HomepageRate,)
    permission_classes = (AllowAny,)
    authentication_classes = ()

    @extend_schema(responses=HomepageOutput)
    def get(self, request):
        """Current bilingual copy. Empty strings and null images select the built-in defaults."""
        page = Homepage.objects.defer("hero", "logo").filter(pk=1).first() or Homepage()
        return Response({
            "en": localized_copy(page, "en"),
            "fr": localized_copy(page, "fr"),
            "hero": image_url("hero", page.hero_digest),
            "logo": image_url("logo", page.logo_digest),
        })


class WebPRenderer(BaseRenderer):
    media_type = "image/webp"
    format = "webp"
    charset = None

    def render(self, data, accepted_media_type=None, renderer_context=None):
        # Only DRF errors reach this renderer. Never return error details as image bytes.
        return b""


class HomepageImageView(APIView):
    throttle_classes = (HomepageRate,)
    permission_classes = (AllowAny,)
    authentication_classes = ()
    renderer_classes = (WebPRenderer,)

    @extend_schema(responses={(200, "image/webp"): OpenApiTypes.BINARY, 404: None})
    def get(self, request, slot, digest):
        """Return the current hero or logo. Removed and superseded versions return 404."""
        if slot not in ("hero", "logo") or not re.fullmatch("[a-f0-9]{64}", digest):
            raise Http404
        blob = Homepage.objects.filter(
            pk=1, **{f"{slot}_digest": digest},
        ).values_list(slot, flat=True).first()
        if not blob or hashlib.sha256(blob).hexdigest() != digest:
            raise Http404
        content = bytes(blob)
        if content[:4] != b"RIFF" or content[8:12] != b"WEBP":
            raise Http404
        response = HttpResponse(content, content_type="image/webp")
        response["Content-Disposition"] = f'inline; filename="{slot}.webp"'
        response["Content-Length"] = str(len(content))
        response["X-Content-Type-Options"] = "nosniff"
        return response
