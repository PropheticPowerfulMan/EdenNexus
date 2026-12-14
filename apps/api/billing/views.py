from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Checkout, SandboxSubscription
from .provider import (
    PLANS, ONE_TIME, LocalSandbox, NewCheckout, Simulation, require_sandbox, start_checkout,
)


class CheckoutOutput(serializers.ModelSerializer):
    class Meta:
        model = Checkout
        fields = ("id", "plan", "amount_minor", "currency", "payment_method", "state",
                  "coupon", "created_at", "settled_at")


class SandboxView(APIView):
    permission_classes = [IsAuthenticated]

    def initial(self, request, *args, **kwargs):
        require_sandbox()
        super().initial(request, *args, **kwargs)


class BillingView(SandboxView):
    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        subscriptions = SandboxSubscription.objects.filter(
            checkout__user=request.user, expires_at__gt=timezone.now(), checkout__state="paid"
        )
        current = subscriptions.select_related("checkout").order_by("-checkout__created_at", "-pk").first()
        paginator = PageNumberPagination()
        paginator.page_size = 8
        orders = paginator.paginate_queryset(Checkout.objects.filter(user=request.user), request)
        response = paginator.get_paginated_response(CheckoutOutput(orders, many=True).data)
        response.data.update(
            sandbox=True, currency="USD", current_plan=current.checkout.plan if current else "free",
            expires_at=current.expires_at if current else None,
            plans=[{"code": code, "amount_minor": amount, "one_time": code in ONE_TIME}
                   for code, amount in PLANS.items()],
        )
        return response

    @extend_schema(request=NewCheckout, responses={200: CheckoutOutput, 201: CheckoutOutput})
    def post(self, request):
        form = NewCheckout(data=request.data)
        form.is_valid(raise_exception=True)
        checkout, created = start_checkout(request.user, form.validated_data)
        return Response(CheckoutOutput(checkout).data, status=201 if created else 200)


class SimulateView(SandboxView):
    @extend_schema(request=Simulation, responses=CheckoutOutput)
    def post(self, request, pk):
        form = Simulation(data=request.data)
        form.is_valid(raise_exception=True)
        checkout = get_object_or_404(Checkout, user=request.user, pk=pk)
        result = LocalSandbox().simulate(checkout, form.validated_data["outcome"])
        return Response(CheckoutOutput(result).data)


class WebhookView(SandboxView):
    authentication_classes = []
    permission_classes = [AllowAny]

    @extend_schema(request=OpenApiTypes.OBJECT, responses={204: None})
    def post(self, request):
        LocalSandbox().accept(
            request.body,
            request.headers.get("X-Eden-Timestamp", ""),
            request.headers.get("X-Eden-Signature", ""),
        )
        return Response(status=204)
