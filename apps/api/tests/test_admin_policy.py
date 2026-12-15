import pytest
from django.contrib import admin
from django.contrib.auth.models import Group, Permission
from django.contrib.contenttypes.models import ContentType
from django.test import RequestFactory

from accounts.models import User


@pytest.mark.django_db
@pytest.mark.parametrize("model", [User, Group])
def test_delegated_administrators_cannot_assign_roles_or_manage_credentials(model):
    user = User.objects.create_user(
        username="editor", email="editor@example.test", is_staff=True,
    )
    perms = Permission.objects.filter(content_type=ContentType.objects.get_for_model(model))
    user.user_permissions.set(perms.exclude(codename__startswith="view_"))
    request = RequestFactory().get("/admin/")
    request.user = User.objects.get(pk=user.pk)
    policy = admin.site._registry[model]
    assert not policy.has_view_permission(request)
    user.user_permissions.set(perms)
    request.user = User.objects.get(pk=user.pk)
    assert policy.has_view_permission(request)
    for permission in (policy.has_add_permission, policy.has_change_permission, policy.has_delete_permission):
        assert not permission(request)
    request.user.is_superuser = True
    assert policy.has_add_permission(request)
    assert policy.has_change_permission(request)
    assert policy.has_delete_permission(request)
