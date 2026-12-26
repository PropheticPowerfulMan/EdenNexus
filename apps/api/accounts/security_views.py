"""Account recovery and consent-based two-step verification."""
import logging
import time

from django.conf import settings
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils.crypto import constant_time_compare
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework.exceptions import PermissionDenied, Throttled
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import AuditEvent
from . import factors
from .models import AccountSession, User
from .serializers import (
    ChangePasswordSerializer, CodeSerializer, CodesResponseSerializer, DisableSerializer, PasswordProofSerializer,
    ResetConfirmSerializer, ResetRequestSerializer, SetupResponseSerializer,
)
from .tasks import account_stamp, deliver_reset, tokens

logger = logging.getLogger(__name__)


def locked_owner(request):
    user = User.objects.select_for_update().filter(pk=request.user.pk, is_active=True).first()
    if not user or not AccountSession.objects.filter(user=user, session_id=request.session.session_key).exists():
        raise PermissionDenied()
    return user


def rejected(user, action="account.mfa_rejected"):
    AuditEvent.objects.create(actor=user, action=action)
    return Response({"detail": "Verification failed."}, status=400)


class FactorView(APIView):
    permission_classes = [IsAuthenticated]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        factors.limit("factor", request.user.pk)


class Setup(FactorView):
    @extend_schema(request=PasswordProofSerializer, responses=SetupResponseSerializer)
    @transaction.atomic
    def post(self, request):
        form = PasswordProofSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        user = locked_owner(request)
        if user.mfa_enabled or not user.check_password(form.validated_data["password"]):
            return rejected(user)
        result = factors.prepare(user, request.session)
        AuditEvent.objects.create(actor=user, action="account.mfa_setup")
        return Response(result)


class Confirm(FactorView):
    @extend_schema(request=CodeSerializer, responses=CodesResponseSerializer)
    @transaction.atomic
    def post(self, request):
        form = CodeSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        user = locked_owner(request)
        if user.mfa_enabled:
            return rejected(user)
        codes = factors.activate(user, request.session, form.validated_data["code"])
        if not codes:
            return rejected(user)
        factors.rotate(request, user)
        AuditEvent.objects.create(actor=user, action="account.mfa_enabled")
        return Response({"recovery_codes": codes})


class RenewRecoveryCodes(FactorView):
    @extend_schema(request=DisableSerializer, responses={
        200: CodesResponseSerializer, 400: OpenApiTypes.OBJECT, 403: OpenApiTypes.OBJECT, 429: OpenApiTypes.OBJECT,
    })
    @transaction.atomic
    def post(self, request):
        form = DisableSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        user = locked_owner(request)
        if not user.mfa_enabled or not user.check_password(data["password"]) or not factors.consume(user, data["code"]):
            return rejected(user)
        codes = factors.replace_recovery_codes(user)
        factors.rotate(request, user)
        AuditEvent.objects.create(actor=user, action="account.mfa_codes_renewed")
        return Response({"recovery_codes": codes})


class ChangePassword(FactorView):
    @extend_schema(request=ChangePasswordSerializer, responses={
        204: None, 400: OpenApiTypes.OBJECT, 403: OpenApiTypes.OBJECT, 429: OpenApiTypes.OBJECT,
    })
    @transaction.atomic
    def post(self, request):
        form = ChangePasswordSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        user = locked_owner(request)
        new_password = data["new_password"]
        # Policy feedback must not reveal whether the current password matched.
        if constant_time_compare(data["password"], new_password):
            return Response({"new_password": ["Choose a different password."]}, status=400)
        try:
            validate_password(new_password, user)
        except ValidationError as error:
            return Response({"new_password": error.messages}, status=400)
        if not user.check_password(data["password"]):
            return rejected(user, "account.password_change_rejected")
        # Do not burn a one-time code when the candidate password fails validation.
        if user.mfa_enabled and not factors.consume(user, data.get("code")):
            return rejected(user)
        user.set_password(new_password)
        user.temporary_until = None
        user.save(update_fields=["password", "temporary_until"])
        factors.rotate(request, user)
        AuditEvent.objects.create(actor=user, action="account.password_changed")
        return Response(status=204)


class Disable(FactorView):
    @extend_schema(request=DisableSerializer, responses={204: None})
    @transaction.atomic
    def post(self, request):
        form = DisableSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        user = locked_owner(request)
        if user.mfa_required_by_policy:
            raise PermissionDenied("Staff must keep two-step verification enabled.")
        data = form.validated_data
        if not user.check_password(data["password"]) or not factors.consume(user, data["code"]):
            return rejected(user)
        user.mfa_secret = ""
        user.mfa_recovery_hashes = []
        user.mfa_last_step = -1
        user.save(update_fields=["mfa_secret", "mfa_recovery_hashes", "mfa_last_step"])
        factors.rotate(request, user)
        AuditEvent.objects.create(actor=user, action="account.mfa_disabled")
        return Response(status=204)


@method_decorator(csrf_protect, name="dispatch")
class ResetRequest(APIView):
    permission_classes = [AllowAny]

    @extend_schema(request=ResetRequestSerializer, responses={202: OpenApiTypes.OBJECT})
    def post(self, request):
        form = ResetRequestSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        email = form.validated_data["email"]
        factors.limit("recovery-source", request.META.get("REMOTE_ADDR", ""), maximum=12)
        result = Response({"detail": "If eligible, you will receive an email."}, status=202)
        try:
            factors.limit("recovery-address", email, maximum=3, seconds=1800)
        except Throttled:
            return result
        user = User.objects.filter(email__iexact=email, is_active=True).first()
        issued = int(time.time())
        payload = (str(user.pk), issued, account_stamp(user, issued)) if user else (None, issued, "")
        if settings.DEVELOPMENT:
            deliver_reset(*payload)
        else:
            try:
                deliver_reset.apply_async(args=payload, expires=settings.PASSWORD_RESET_TIMEOUT,
                                          argsrepr="(redacted)", retry=False)
            except Exception:
                logger.error("Password recovery dispatcher unavailable")
                return Response({"detail": "Mail service unavailable."}, status=503)
        return result


@method_decorator(csrf_protect, name="dispatch")
class ResetConfirm(APIView):
    permission_classes = [AllowAny]

    @extend_schema(request=ResetConfirmSerializer, responses={204: None})
    @transaction.atomic
    def post(self, request):
        form = ResetConfirmSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        factors.limit("reset-verify", data["uid"])
        user = User.objects.select_for_update().filter(pk=data["uid"], is_active=True).first()
        password = data["password"]
        if not user or not user.has_usable_password() or not tokens.check_token(user, data["token"]):
            return Response({"detail": "Invalid or expired link."}, status=400)
        try:
            validate_password(password, user)
        except ValidationError as error:
            return Response({"password": error.messages}, status=400)
        user.set_password(password)
        user.temporary_until = None
        user.save(update_fields=["password", "temporary_until"])
        if request.user.is_authenticated and request.user.pk == user.pk:
            request.session.flush()
        factors.revoke_sessions(user)
        AuditEvent.objects.create(actor=user, action="account.password_reset")
        return Response(status=204)
