from django.urls import path

from .security_views import ChangePassword, Confirm, Disable, RenewRecoveryCodes, Setup, ResetConfirm, ResetRequest


urlpatterns = [
    path("mfa/setup/", Setup.as_view()),
    path("mfa/confirm/", Confirm.as_view()),
    path("mfa/disable/", Disable.as_view()),
    path("mfa/recovery/", RenewRecoveryCodes.as_view()),
    path("password/change/", ChangePassword.as_view()),
    path("password/reset/", ResetRequest.as_view()),
    path("password/confirm/", ResetConfirm.as_view()),
]
