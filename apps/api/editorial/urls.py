from django.urls import path

from .views import HomepageImageView, HomepageView

app_name = "editorial"
urlpatterns = [
    path("", HomepageView.as_view(), name="homepage"),
    path("<str:slot>/<str:digest>.webp", HomepageImageView.as_view(), name="image"),
]
