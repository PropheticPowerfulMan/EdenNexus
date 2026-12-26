"""Refuse stale, unindexed or password-only privileged sessions."""
from django.conf import settings
from django.contrib.auth import logout
from django.http import HttpResponseForbidden, HttpResponseRedirect, JsonResponse
from django.utils import translation, timezone

from .factors import VERIFIED
from .models import AccountSession


def password_change_in_app(request):
    if request.method in ("GET", "HEAD"):
        return HttpResponseRedirect(settings.EDEN_WEB_ORIGIN.rstrip("/") + "/sessions")
    return HttpResponseForbidden(
        "Use Signed-in devices in UFALME Group. Utilisez Appareils connectés dans UFALME Group.",
        content_type="text/plain; charset=utf-8",
    )


class AccountSecurityMiddleware:
    def process_view(self, request, view_func, view_args, view_kwargs):
        # The stock Django admin form cannot verify a second factor.
        match = request.resolver_match
        if match and match.view_name == "admin:login" and not settings.DEVELOPMENT:
            if request.method not in ("GET", "HEAD"):
                return HttpResponseForbidden()
            # Never relay a caller-supplied redirect or collect passwords here.
            return HttpResponseRedirect(settings.EDEN_WEB_ORIGIN.rstrip("/") + "/#administration")
        if match and match.view_name == "admin:password_change" and request.user.is_staff:
            return password_change_in_app(request)
        return None

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        user = request.user
        if user.is_authenticated:
            if user.must_change_password:
                if user.temporary_until <= timezone.now():
                    logout(request)
                    return JsonResponse({"detail": "Temporary password expired."}, status=403)
                if request.path_info not in {
                    "/api/v1/auth/password/change/", "/api/v1/auth/me/", "/api/v1/auth/logout/",
                    "/api/v1/auth/csrf/", "/api/v1/sessions/",
                }:
                    return JsonResponse({"detail": "Change the temporary password first."}, status=403)
            tracked = AccountSession.objects.filter(
                user=user, session_id=request.session.session_key
            ).exists()
            verified = request.session.get(VERIFIED) == str(user.pk)
            if not tracked or (user.mfa_enabled and not verified):
                logout(request)
            elif user.mfa_enrollment_required and not request.path_info.startswith(
                ("/api/v1/auth/", "/api/v1/sessions/", "/static/")
            ):
                if (request.path_info in ("/admin/", "/admin/login/")
                        and request.method in ("GET", "HEAD")
                        and "text/html" in request.headers.get("Accept", "")):
                    return HttpResponseRedirect(settings.EDEN_WEB_ORIGIN.rstrip("/") + "/sessions")
                response = JsonResponse(
                    {"detail": "Two-step verification required.", "mfa_enrollment_required": True},
                    status=403,
                )
                response["Cache-Control"] = "no-store, private"
                return response
            elif user.is_staff and request.path_info.startswith("/admin/"):
                # Scope Django's standard navigation and model labels to this request.
                with translation.override(user.locale):
                    return self.get_response(request)
        return self.get_response(request)
