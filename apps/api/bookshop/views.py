from datetime import timedelta
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import OuterRef, Q, Subquery
from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from pypdf.errors import PdfReadError
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from rest_framework.negotiation import DefaultContentNegotiation
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView

from core.models import AuditEvent
from .models import Edition, Order
from .provider import Unavailable, begin, catalogue_modes, mode, receive, set_state
from .storage import BookError, load_pdf, personalize, read_master


class EditionOutput(serializers.ModelSerializer):
    class Meta:
        model = Edition
        fields = ("id", "title", "language", "pages", "currency", "amount_minor", "mode", "free", "listed")


def catalogue_for(user):
    books = Edition.objects.filter(mode__in=catalogue_modes())
    if not user.is_authenticated:
        return books.filter(listed=True)
    if user.can_manage_site:
        if mode() == "members":
            return books | Edition.objects.filter(mode="stripe_live", listed=False)
        return books
    # The partial unique constraint ensures at most one current order.
    active = Order.objects.filter(user=user, edition_id=OuterRef("pk"),
                                  state__in=(Order.State.OPEN, Order.State.PAID))
    return books.annotate(
        order_status=Subquery(active.values("state")[:1]),
        order_reference=Subquery(active.values("id")[:1]),
    ).filter(Q(listed=True) | Q(order_status=Order.State.PAID))


def access_for(user, book):
    if not user.is_authenticated:
        return None
    if user.can_manage_site:
        return "preview"
    if book.free:
        return "member" if book.listed else None
    return book.order_status


class Catalogue(APIView):
    permission_classes = [AllowAny]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        paginator = PageNumberPagination()
        rows = paginator.paginate_queryset(catalogue_for(request.user), request)
        return paginator.get_paginated_response([
            {**EditionOutput(row).data, "access": access_for(request.user, row)} for row in rows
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
        edition = get_object_or_404(Edition, pk=pk, mode=mode(), listed=True, free=False)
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
            pk=pk, user=request.user, edition__mode=mode(), edition__listed=True, edition__free=False,
        )
        if order.state == Order.State.PAID:
            return Response({"status": "paid"})
        try:
            read_master(order.edition)
        except BookError as exc:
            raise Unavailable() from exc
        return Response(begin(order))


class PDFNegotiation(DefaultContentNegotiation):
    def get_accept_list(self, request):
        # A PDF is streamed by FileResponse. DRF serializes only errors as JSON,
        # including for readers which send Accept: application/pdf exclusively.
        media = super().get_accept_list(request)
        if any(item.split(";")[0] == "application/pdf" for item in media):
            media.append("application/json")
        return media


class PersonalPDF(APIView):
    attachment = False
    permission_classes = [IsAuthenticated]
    throttle_classes = [DownloadRate]
    content_negotiation_class = PDFNegotiation

    @extend_schema(responses={(200, "application/pdf"): OpenApiTypes.BINARY})
    def get(self, request, pk):
        if request.headers.get("Sec-Fetch-Site") not in (None, "same-origin", "none"):
            raise Http404
        book = get_object_or_404(catalogue_for(request.user), pk=pk)
        access = access_for(request.user, book)
        if access not in (Order.State.PAID, "preview", "member"):
            raise Http404
        # Never expose a member identifier in a document. Paid licences keep
        # their original order reference. Other copies receive an audit token.
        paid = access == Order.State.PAID
        reference = book.order_reference if paid else uuid4()
        try:
            copy = personalize(load_pdf(read_master(book)), reference)
        except (BookError, OSError, PdfReadError, ValueError, TypeError, KeyError) as exc:
            raise Unavailable() from exc
        # Rendering can take time. Recheck the actual entitlement just before
        # delivery in case of a refund, unpublication or staff role change.
        if paid:
            allowed = Order.objects.filter(
                pk=reference, user=request.user, edition=book, state=Order.State.PAID,
            ).exists()
        elif access == "preview":
            allowed = get_user_model().objects.filter(
                pk=request.user.pk, is_active=True, is_staff=True, is_superuser=True,
            ).exists()
        else:
            allowed = Edition.objects.filter(pk=book.pk, free=True, listed=True).exists()
        if not allowed or not get_user_model().objects.filter(pk=request.user.pk, is_active=True).exists():
            copy.close()
            raise Http404
        AuditEvent.objects.create(
            actor=request.user, action="book.download" if self.attachment else "book.read",
            object_id=str(reference) if paid else f"{book.id.hex}:{reference.hex}",
        )
        return FileResponse(copy, content_type="application/pdf", as_attachment=self.attachment,
                            filename=f"UFALME-{book.id.hex[:12]}.pdf")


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
