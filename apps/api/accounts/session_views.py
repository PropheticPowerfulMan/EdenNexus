"""Owner-scoped controls for Django's database-backed sessions."""
from django.contrib.auth.signals import user_logged_in
from django.contrib.sessions.models import Session
from django.db import transaction
from django.db.models import Case, F, Value, When
from django.dispatch import receiver
from django.http import Http404
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema, OpenApiParameter
from rest_framework.authentication import SessionAuthentication
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import AuditEvent
from .models import AccountSession


def device_class(request):
    """Keep only a coarse, untrusted hint. Never store the user agent or IP."""
    agent = request.META.get("HTTP_USER_AGENT", "")[:512].lower()
    if "ipad" in agent or "tablet" in agent or ("android" in agent and "mobile" not in agent):
        return "tablet"
    if "mobile" in agent or "iphone" in agent:
        return "phone"
    if any(token in agent for token in ("windows", "macintosh", "x11", "linux")):
        return "desktop"
    return "other"


@receiver(user_logged_in, dispatch_uid="eden.accounts.record_device")
@transaction.atomic
def register_session(request, user, **kwargs):
    # Switching accounts flushes Django's old session and can leave the new
    # session without a database key until response processing.
    if request is None:
        return
    if request.session.session_key is None:
        request.session.save()
    AccountSession.objects.get_or_create(
        user=user, session_id=request.session.session_key, defaults={"label": device_class(request)}
    )


def active_sessions(user):
    return AccountSession.objects.filter(user=user, session__expire_date__gt=timezone.now())


class SessionControl(APIView):
    authentication_classes = [SessionAuthentication]
    permission_classes = [IsAuthenticated]


class SessionListView(SessionControl):
    @extend_schema(parameters=[OpenApiParameter("page", int)], responses=OpenApiTypes.OBJECT)
    def get(self, request):
        # The cookie key and encoded session data are never serialized.
        rows = active_sessions(request.user).annotate(
            current=Case(When(session_id=request.session.session_key, then=Value(True)), default=Value(False)),
            expires_at=F("session__expire_date"),
        ).order_by("-current", "-issued_at", "pk").values("id", "label", "issued_at", "expires_at", "current")
        paginator = PageNumberPagination()
        paginator.page_size = 10
        return paginator.get_paginated_response(paginator.paginate_queryset(rows, request))


@transaction.atomic
def revoke(request, pk=None):
    candidates = active_sessions(request.user).exclude(session_id=request.session.session_key)
    if pk is not None:
        candidates = candidates.filter(pk=pk)
    # The database selects only the authenticated owner's sessions. The
    # foreign key cascades metadata on logout, revocation and clearsessions.
    sessions = Session.objects.filter(pk__in=candidates.values("session_id"))
    _, deleted = sessions.delete()
    count = deleted.get(Session._meta.label, 0)
    if pk is not None and not count:
        raise Http404
    if count:
        AuditEvent.objects.create(
            actor=request.user,
            action="account.revoke_session" if pk else "account.revoke_others",
            object_id=str(pk) if pk else "",
        )
    return Response(status=204)


class RevokeView(SessionControl):
    @extend_schema(request=None, responses={204: None})
    def post(self, request, pk):
        return revoke(request, pk)


class RevokeOthersView(SessionControl):
    @extend_schema(request=None, responses={204: None})
    def post(self, request):
        return revoke(request)
