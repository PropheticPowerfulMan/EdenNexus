from datetime import timedelta
import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APIClient
from institutions.models import Institution, Membership
from .models import Invite

pytestmark = pytest.mark.django_db


@pytest.fixture
def campus():
    school = Institution.objects.create(name="Demo Campus", slug="demo-campus")
    users = [get_user_model().objects.create_user(username=str(n), email=f"u{n}@example.test",
        display_name=f"Learner {n}") for n in range(4)]
    clients = []
    for user in users:
        client = APIClient()
        client.force_authenticate(user)
        clients.append(client)
    Membership.objects.create(user=users[0], institution=school, role="admin")
    Membership.objects.create(user=users[1], institution=school, role="student")
    Membership.objects.create(user=users[2], institution=school, role="teacher")
    return f"/api/v1/campus/{school.pk}/", clients


def test_invitation_is_expiring_single_use_and_cannot_restore_suspension(campus):
    url, (admin, learner, teacher, guest) = campus
    assert teacher.post(url+"invitations/").status_code == 403
    join = "/api/v1/campus/join/"
    code = admin.post(url+"invitations/").data["code"]
    assert Invite.objects.get().digest != code
    Invite.objects.update(valid_until=timezone.now()-timedelta(seconds=1))
    assert guest.post(join, {"code": code}).status_code == 404
    code = admin.post(url+"invitations/").data["code"]
    assert guest.post(join, {"code": code, "role": "admin"}).status_code == 201
    assert guest.get(url).data["role"] == "student"
    assert learner.post(join, {"code": code}).status_code == 404
    member = admin.get(url).data["members"][-1]
    manage = url + f"members/{member['id']}/"
    assert learner.post(manage, {"role": "teacher"}).status_code == 403
    assert admin.post(manage, {"role": "suspend"}).status_code == 200
    assert guest.get(url).status_code == 404
    code = admin.post(url+"invitations/").data["code"]
    assert guest.post(join, {"code": code}).status_code == 400


def test_review_tenant_boundaries_and_report_privacy(campus):
    url, (admin, learner, teacher, guest) = campus
    assert guest.get(url).status_code == 404
    assert "members" not in learner.get(url).data
    post = learner.post(url, {"question":"Reading methods?", "body":"Compare sources.", "state":"visible"})
    assert post.data["state"] == "review"
    action = url + f"posts/{post.data['id']}/"
    assert teacher.get(url).data["posts"] == []
    assert learner.post(action, {"action":"publish"}).status_code == 403
    assert guest.post(action, {"action":"publish"}).status_code == 404
    assert admin.post(action, {"action":"publish"}).status_code == 200
    assert teacher.get(url).data["posts"][0]["question"] == "Reading methods?"
    assert teacher.post(action, {"action":"report", "reason":"Check wording"}).status_code == 200
    assert teacher.get(url).data["posts"] == []
    assert learner.get(url).data["posts"][0]["reports"] == []
    assert admin.get(url).data["posts"][0]["reports"] == ["Check wording"]
    assert admin.post(action, {"action":"hide"}).status_code == 200
    assert admin.post(action, {"action":"publish"}).status_code == 403
    assert learner.get(url).data["posts"] == []


def test_no_self_approval_or_cross_institution_moderation(campus):
    url, (admin, learner, teacher, guest) = campus
    second = Institution.objects.create(name="Second", slug="second")
    Membership.objects.create(user=get_user_model().objects.get(username="3"), institution=second, role="admin")
    item = admin.post(url, {"question":"Teaching?", "body":"Example"}).data["id"]
    path = f"posts/{item}/"
    assert admin.post(url+path, {"action":"publish"}).status_code == 403
    assert guest.post(f"/api/v1/campus/{second.pk}/"+path, {"action":"hide"}).status_code == 404
