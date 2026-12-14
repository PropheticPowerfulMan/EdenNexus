from django.urls import path
from .views import Communities, Board, Redeem, InviteMember, Action, ManageMember

urlpatterns = [
    path("", Communities.as_view()),
    path("join/", Redeem.as_view()),
    path("<uuid:pk>/", Board.as_view()),
    path("<uuid:pk>/invitations/", InviteMember.as_view()),
    path("<uuid:pk>/members/<int:member_id>/", ManageMember.as_view()),
    path("<uuid:pk>/posts/<uuid:item>/", Action.as_view()),
]
