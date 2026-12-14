from django.urls import path
from .views import StudioView, CourseActionView, PracticeView

urlpatterns = [
    path("", StudioView.as_view()),
    path("<uuid:pk>/", CourseActionView.as_view()),
    path("practice/<slug:slug>/", PracticeView.as_view()),
]
