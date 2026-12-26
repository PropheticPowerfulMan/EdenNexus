import uuid
from django.utils import timezone
from django.contrib.auth import authenticate, get_user_model, login, logout
from django.db import IntegrityError, transaction
from django.middleware.csrf import get_token
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from drf_spectacular.utils import extend_schema
from drf_spectacular.types import OpenApiTypes
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from core.models import AuditEvent
from . import factors, registration
from .serializers import RegistrationSerializer, LoginSerializer, UserSerializer


@method_decorator(ensure_csrf_cookie, name="dispatch")
class CSRFView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        return Response({"csrfToken": get_token(request)})


@method_decorator(csrf_protect, name="dispatch")
class RegisterView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    @extend_schema(request=RegistrationSerializer, responses={
        201: UserSerializer, 202: OpenApiTypes.OBJECT, 400: OpenApiTypes.OBJECT, 503: OpenApiTypes.OBJECT,
    })
    def post(self, request):
        serializer = RegistrationSerializer(data=request.data)
        gated = registration.requires_confirmation()
        challenge = {"email_verification_required": True}
        if not serializer.is_valid():
            if gated and "email_code" in serializer.errors:
                return Response(challenge, status=400)
            return Response(serializer.errors, status=400)
        values = serializer.validated_data
        values.pop("email_code", None)
        if registration.invitation_mode():
            challenge["invitation_required"] = True
            if "email_code" not in request.data:
                return Response(challenge, status=202)
            if not registration.redeem(values["email"], request.data["email_code"]):
                return Response(challenge, status=400)
        elif gated:
            if "email_code" not in request.data:
                if not registration.issue(request.session, values["email"]):
                    return Response({"detail": "Registration temporarily unavailable."}, status=503)
                return Response(challenge, status=202)
            if not registration.verify(request.session, values["email"], request.data["email_code"]):
                return Response(challenge, status=400)
        try:
            with transaction.atomic():
                user = get_user_model().objects.create_user(username=str(uuid.uuid4()), **values)
                AuditEvent.objects.create(actor=user, action="account.register")
        except IntegrityError:
            if gated:
                return Response(challenge, status=400)
            return Response({"detail": "An account with these details cannot be created."}, status=400)
        login(request, user)
        return Response(UserSerializer(user).data, status=status.HTTP_201_CREATED)


@method_decorator(csrf_protect, name="dispatch")
class LoginView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    @extend_schema(request=LoginSerializer, responses={200: UserSerializer, 400: OpenApiTypes.OBJECT})
    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = serializer.validated_data
        email = values["email"].strip()
        factors.limit("login", email, maximum=12)
        candidate = get_user_model().objects.filter(email__iexact=email).first()
        username = candidate.username if candidate else "__invalid__"
        user = authenticate(request, username=username, password=values["password"])
        if user is None or user != candidate:
            return Response({"detail": "Invalid email or password."}, status=400)
        with transaction.atomic():
            # Re-check active status and password version after acquiring the lock.
            locked = get_user_model().objects.select_for_update().filter(
                pk=user.pk, is_active=True, password=user.password
            ).first()
            if locked is None or (locked.temporary_until and locked.temporary_until <= timezone.now()):
                return Response({"detail": "Invalid email or password."}, status=400)
            if locked.mfa_enabled:
                code = values.get("code", "")
                if code:
                    factors.limit("factor", locked.pk)
                method = factors.consume(locked, code)
                if not method:
                    if code:
                        AuditEvent.objects.create(actor=locked, action="account.mfa_rejected")
                    return Response({"mfa_required": True, "detail": "A valid verification code is required."}, status=400)
                AuditEvent.objects.create(actor=locked, action="account.login_" + method)
            login(request, locked)
            if locked.mfa_enabled:
                request.session[factors.VERIFIED] = str(locked.pk)
            AuditEvent.objects.create(actor=locked, action="account.login")
            return Response(UserSerializer(locked).data)


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(request=None, responses={204: None})
    def post(self, request):
        AuditEvent.objects.create(actor=request.user, action="account.logout")
        logout(request)
        return Response(status=204)


class MeView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(responses=UserSerializer)
    def get(self, request):
        return Response(UserSerializer(request.user).data)


