"""Refuse stale, unindexed or password-only privileged sessions."""
from django.contrib.auth import logout
from django.http import JsonResponse

from .factors import VERIFIED
from .models import AccountSession


class AccountSecurityMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        user = request.user
        if user.is_authenticated:
            tracked = AccountSession.objects.filter(
                user=user, session_id=request.session.session_key
            ).exists()
            verified = request.session.get(VERIFIED) == str(user.pk)
            if not tracked or (user.mfa_enabled and not verified):
                logout(request)
            elif user.mfa_enrollment_required and not request.path_info.startswith(
                ("/api/v1/auth/", "/api/v1/sessions/", "/static/")
            ):
                response = JsonResponse(
                    {"detail": "Two-step verification required.", "mfa_enrollment_required": True},
                    status=403,
                )
                response["Cache-Control"] = "no-store, private"
                return response
        return self.get_response(request)
