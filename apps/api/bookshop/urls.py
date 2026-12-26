from django.urls import path

from .views import Catalogue, Checkout, PersonalPDF, Purchase, Webhook

urlpatterns = [
    path("", Catalogue.as_view()),
    path("<uuid:pk>/order/", Purchase.as_view()),
    path("orders/<uuid:pk>/checkout/", Checkout.as_view()),
    path("<uuid:pk>/read/", PersonalPDF.as_view(), name="book-read"),
    path("<uuid:pk>/download/", PersonalPDF.as_view(attachment=True), name="book-download"),
    path("webhook/", Webhook.as_view()),
]
