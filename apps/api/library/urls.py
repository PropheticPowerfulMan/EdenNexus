from django.urls import path

from .views import ReaderList, ReaderDetail

urlpatterns = [
    path("", ReaderList.as_view()),
    path("<uuid:resource_id>/", ReaderDetail.as_view()),
]
