from django.contrib import admin
from core.management_release import management_version
from core.management_profile import my_profile
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView
from core.management_guide import management_guide
from core.management_language import management_language
from core.guide_distribution import publish_asset
from core.operations import operations
from accounts.session_views import SessionListView, RevokeView, RevokeOthersView
from accounts.invitations import invitation
from accounts.photos import ProfilePhoto
from accounts.views import CSRFView, RegisterView, LoginView, LogoutView, MeView
from core.views import (HealthView, CourseListView, CourseDetailView, EnrollView, CompleteLessonView,
                        LearningView, CertificateView, ResourceListView, HeritageListView,
                        JournalListView, JournalDetailView, APIGuideView)

urlpatterns = [
    path("api/v1/auth/photo/", ProfilePhoto.as_view(), name="profile-photo"),
    path("api/v1/campus/<uuid:pk>/photo/", ProfilePhoto.as_view(), name="campus-photo"),
    path("admin/my-profile/", my_profile, name="management-profile"),
    path("admin/invitations/", invitation, name="management-invitation"),
    path("api/v1/editorial/", include("editorial.urls")),
    path("api/v1/participation/", include("participation.urls")),
    path("api/v1/bookshop/", include("bookshop.urls")),
    path("api/v1/auth/", include("accounts.urls")),
    path("api/v1/sessions/", SessionListView.as_view()),
    path("api/v1/sessions/others/", RevokeOthersView.as_view()),
    path("api/v1/sessions/<uuid:pk>/revoke/", RevokeView.as_view()),
    path("api/v1/studio/", include("studio.urls")),
    path("api/v1/billing/", include("billing.urls")),
    path("api/v1/campus/", include("campus.urls")),
    path("api/v1/assistants/", include("assistants.urls")),
    path("api/v1/teachers/", include("teachers.urls")),
    path("api/v1/library/", include("library.urls")),
    path("api/v1/releases/management-guide/", publish_asset, name="publish-management-guide"),
    path("admin/management-guide/", management_guide, name="management-guide"),
    path("admin/management-guide/<str:language>/", management_guide, name="management-guide-language"),
    path("admin/management-guide/<str:language>/download/", management_guide,
         {"download": True}, name="management-guide-download"),
    path("admin/management-guide/<str:language>/page/<int:number>.webp",
         management_guide, name="management-guide-page"),
    path("admin/operations/", operations, name="management-operations"),
    path("admin/management-language/", admin.site.admin_view(management_language), name="management-language"),
    path("admin/management-version/", admin.site.admin_view(management_version), name="management-version"),
    path("admin/", admin.site.urls),
    path("api/v1/health/", HealthView.as_view()),
    path("api/v1/auth/csrf/", CSRFView.as_view()),
    path("api/v1/auth/register/", RegisterView.as_view()),
    path("api/v1/auth/login/", LoginView.as_view()),
    path("api/v1/auth/logout/", LogoutView.as_view()),
    path("api/v1/auth/me/", MeView.as_view()),
    path("api/v1/courses/", CourseListView.as_view()),
    path("api/v1/courses/<slug:slug>/", CourseDetailView.as_view()),
    path("api/v1/courses/<slug:slug>/enroll/", EnrollView.as_view()),
    path("api/v1/courses/<slug:slug>/lessons/<uuid:lesson_id>/complete/", CompleteLessonView.as_view()),
    path("api/v1/learning/", LearningView.as_view()),
    path("api/v1/certificates/<uuid:certificate_id>/", CertificateView.as_view()),
    path("api/v1/resources/", ResourceListView.as_view()),
    path("api/v1/heritage/", HeritageListView.as_view()),
    path("api/v1/journals/", JournalListView.as_view()),
    path("api/v1/journals/<uuid:pk>/", JournalDetailView.as_view()),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", APIGuideView.as_view()),
]


