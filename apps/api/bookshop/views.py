from datetime import timedelta

from django.db import transaction
from django.db.models import Q
from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from pypdf.errors import PdfReadError
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView

from core.models import AuditEvent
from .models import Edition, Order
from .provider import Unavailable, begin, mode, receive, set_state
from .storage import BookError, load_pdf, personalize, read_master


class EditionOutput(serializers.ModelSerializer):
    class Meta:
        model = Edition
        fields = ("id", "title", "language", "pages", "currency", "amount_minor", "mode")


class Catalogue(APIView):
    permission_classes = [AllowAny]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        books = Edition.objects.filter(mode=mode())
        owned = {}
        if request.user.is_authenticated:
            purchases = Order.objects.filter(user=request.user, edition__mode=mode(), state=Order.State.PAID)
            books = books.filter(Q(listed=True) | Q(pk__in=purchases.values("edition_id")))
        else:
            books = books.filter(listed=True)
        paginator = PageNumberPagination()
        rows = paginator.paginate_queryset(books, request)
        if request.user.is_authenticated:
            owned = dict(Order.objects.filter(
                user=request.user, edition__in=rows, state__in=[Order.State.OPEN, Order.State.PAID],
            ).values_list("edition_id", "state"))
        return paginator.get_paginated_response([
            {**EditionOutput(row).data, "access": owned.get(row.pk)} for row in rows
        ])


class PurchaseRate(UserRateThrottle):
    scope = "book_purchase"
    rate = "10/minute"


class DownloadRate(UserRateThrottle):
    scope = "book_pdf"
    rate = "4/minute"


class Purchase(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [PurchaseRate]

    @extend_schema(request=None, responses=OpenApiTypes.OBJECT)
    @transaction.atomic
    def post(self, request, pk):
        if request.data:
            raise ValidationError("No payment data expected.")
        edition = get_object_or_404(Edition, pk=pk, mode=mode(), listed=True)
        active = Order.objects.select_for_update().filter(
            user=request.user, edition=edition, state__in=[Order.State.OPEN, Order.State.PAID],
        )
        current = active.first()
        if (current and current.state == Order.State.OPEN and not current.session_id
                and current.created_at < timezone.now() - timedelta(hours=23)):
            set_state(current, Order.State.EXPIRED)
        order, created = active.get_or_create(user=request.user, edition=edition)
        if created:
            AuditEvent.objects.create(actor=request.user, action="book.open", object_id=str(order.pk))
        return Response({"id": order.pk, "status": order.state})


class Checkout(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [PurchaseRate]

    @extend_schema(request=None, responses=OpenApiTypes.OBJECT)
    @transaction.atomic
    def post(self, request, pk):
        if request.data:
            raise ValidationError("No payment data expected.")
        order = get_object_or_404(
            Order.objects.select_related("edition").select_for_update(of=("self",)),
            pk=pk, user=request.user, edition__mode=mode(), edition__listed=True,
        )
        if order.state == Order.State.PAID:
            return Response({"status": "paid"})
        try:
            read_master(order.edition)
        except BookError as exc:
            raise Unavailable() from exc
        return Response(begin(order))


class Download(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [DownloadRate]

    @extend_schema(responses={(200, "application/pdf"): OpenApiTypes.BINARY})
    def get(self, request, pk):
        if request.headers.get("Sec-Fetch-Site") not in (None, "same-origin", "none"):
            raise Http404
        order = get_object_or_404(
            Order.objects.select_related("edition"), user=request.user, edition_id=pk,
            edition__mode=mode(), state=Order.State.PAID,
        )
        try:
            copy = personalize(load_pdf(read_master(order.edition)), order.id)
        except (BookError, OSError, PdfReadError, ValueError, TypeError, KeyError) as exc:
            raise Unavailable() from exc
        if not Order.objects.filter(pk=order.pk, state=Order.State.PAID).exists():
            raise Http404
        AuditEvent.objects.create(actor=request.user, action="book.download", object_id=str(order.pk))
        return FileResponse(copy, content_type="application/pdf", as_attachment=True,
                            filename=f"UFALME-{order.edition_id.hex[:12]}.pdf")


class Webhook(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    # Stripe sends legitimate bursts from shared addresses. Enforce body/rate limits at ingress.
    throttle_classes = []

    @extend_schema(request=OpenApiTypes.OBJECT, responses={204: None})
    def post(self, request):
        if mode() not in ("stripe_test", "stripe_live"):
            raise Http404
        receive(request.body, request.headers.get("Stripe-Signature", ""))
        return Response(status=204)
