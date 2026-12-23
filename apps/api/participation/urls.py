from django.urls import path

from .views import Forum, PreferencesView, Report, ReportPost

urlpatterns = [
    path("posts/", Forum.as_view()),
    path("posts/<int:pk>/report/", ReportPost.as_view()),
    path("report/", Report.as_view()),
    path("preferences/", PreferencesView.as_view()),
]
