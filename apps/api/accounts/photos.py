from django.core.exceptions import ValidationError as BadImage
from django.db import transaction
from django.http import HttpResponse
from drf_spectacular.utils import extend_schema
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView

from campus.views import membership
from core.models import AuditEvent
from editorial.images import encode_upload
from .models import Portrait


class UploadRate(UserRateThrottle):
    scope = "portrait"
    rate = "10/minute"


class ProfilePhoto(APIView):
    parser_classes = [MultiPartParser]

    def get_throttles(self):
        return [UploadRate()] if self.request.method == "POST" else []

    def subject(self, request, pk):
        if pk is None:
            return {"owner": request.user}
        membership(request, pk, admin=request.method == "POST")
        return {"institution_id": pk}

    @extend_schema(responses={(200, "image/webp"): bytes, 204: None})
    def get(self, request, pk=None):
        pixels = Portrait.objects.filter(**self.subject(request, pk)).values_list("pixels", flat=True).first()
        result = HttpResponse(bytes(pixels) if pixels else b"", content_type="image/webp", status=200 if pixels else 204)
        result["Cache-Control"] = "private, no-store"
        result["X-Content-Type-Options"] = "nosniff"
        return result

    @extend_schema(request={"multipart/form-data": {"type": "object", "properties": {
        "photo": {"type": "string", "format": "binary"}, "remove": {"type": "string"}}}}, responses={204: None})
    @transaction.atomic
    def post(self, request, pk=None):
        subject = self.subject(request, pk)
        if request.data.get("remove") == "1" and not request.FILES:
            Portrait.objects.filter(**subject).delete()
            action = "remove"
        else:
            if len(request.FILES.getlist("photo")) != 1 or "remove" in request.data:
                raise ValidationError("Choose one photo.")
            try:
                pixels = encode_upload(request.FILES["photo"], "portrait")
            except BadImage as error:
                raise ValidationError(error.messages) from error
            Portrait.objects.update_or_create(**subject, defaults={"pixels": pixels})
            action = "save"
        AuditEvent.objects.create(actor=request.user, action="photo." + action, object_id=str(pk or request.user.pk))
        return Response(status=204)
