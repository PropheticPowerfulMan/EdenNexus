from django.urls import path
from . import views

urlpatterns = [
    path("", views.HubView.as_view()),
    path("<uuid:pk>/submit/", views.SubmitView.as_view()),
    path("<uuid:pk>/review/", views.ReviewView.as_view()),
    path("<uuid:pk>/rate/", views.RateView.as_view()),
    path("<uuid:pk>/report/", views.ReportView.as_view()),
    path("<uuid:pk>/resolve/", views.ResolveView.as_view()),
]
