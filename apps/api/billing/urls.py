from django.urls import path
from .views import BillingView, SimulateView, WebhookView

urlpatterns = [
    path("", BillingView.as_view()),
    path("<uuid:pk>/simulate/", SimulateView.as_view()),
    path("webhook/", WebhookView.as_view()),
]
