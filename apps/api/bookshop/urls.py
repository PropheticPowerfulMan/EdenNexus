from django.urls import path

from .views import Catalogue, Checkout, Download, Purchase, Webhook

urlpatterns = [
    path("", Catalogue.as_view()),
    path("<uuid:pk>/order/", Purchase.as_view()),
    path("orders/<uuid:pk>/checkout/", Checkout.as_view()),
    path("<uuid:pk>/download/", Download.as_view()),
    path("webhook/", Webhook.as_view()),
]
