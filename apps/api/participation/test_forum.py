import pytest
from django.contrib import admin
from django.contrib.auth.models import Permission
from django.db import IntegrityError, transaction
from django.test import Client, RequestFactory
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from core.models import AuditEvent
from .models import Flag, Issue, Post, Preference


pytestmark = pytest.mark.django_db
BASE = "/api/v1/participation/"
POSTS = BASE + "posts/"
PREFS = BASE + "preferences/"
YEAR = timezone.now().year
REPORT = BASE + f"report/?country=CD&year={YEAR}"
TOPIC = {
    "title": "Public reading", "body": "Reading at the cultural centre.",
    "country": "CD", "category": "activities", "year": YEAR,
}
FORM = {**TOPIC, "adult": True}


@pytest.fixture
def user():
    return User.objects.create_user(username="alice", display_name="Private", email="alice@example.test")


@pytest.fixture
def client(user):
    browser = APIClient(enforce_csrf_checks=True)
    browser.force_login(user)
    token = browser.get("/api/v1/auth/csrf/").data["csrfToken"]
    browser.credentials(HTTP_X_CSRFTOKEN=token)
    return browser


def test_read_public_write_account_and_csrf(user):
    guest = APIClient(enforce_csrf_checks=True)
    assert guest.get(POSTS).data == {"count": 0, "results": []}
    assert guest.get(REPORT).data == {"country": "CD", "year": YEAR, "count": 0, "sections": []}
    assert guest.get(PREFS).status_code == 403
    for authenticated in (False, True):
        if authenticated:
            guest.force_login(user)
        assert guest.post(POSTS, FORM, format="json").status_code == 403
        assert guest.patch(PREFS, {"newsletter": True, "adult": True}, format="json").status_code == 403
    assert not Post.objects.exists() and not Preference.objects.exists()


@pytest.mark.parametrize("changes", [
    {"country": "XX"}, {"year": YEAR + 2}, {"year": 1959}, {"category": "unknown"},
    {"body": "Reach me via alice@example.test"}, {"state": "approved"}, {"adult": "true"}, {"adult": False},
])
def test_invalid_submission_is_never_persisted(client, changes):
    assert client.post(POSTS, {**FORM, **changes}, format="json").status_code == 400
    assert not Post.objects.exists()


def test_review_reply_visibility_anonymity_and_flags(client, user):
    guest = APIClient()
    response = client.post(POSTS, FORM, format="json")
    assert (response.status_code, response.data) == (201, {"status": "pending"})
    topic = Post.objects.get()
    reply = {"adult": True, "parent": topic.pk, "body": "Could we run a workshop?"}
    flag_url = POSTS + f"{topic.pk}/report/"
    assert guest.get(POSTS).data["count"] == guest.get(REPORT).data["count"] == 0
    assert client.post(POSTS, reply, format="json").status_code == 404
    assert client.post(flag_url, {"reason": "Concerns"}, format="json").status_code == 404
    topic.state = Post.State.APPROVED
    topic.save()
    assert client.post(POSTS, {**reply, "country": "NG"}, format="json").status_code == 400
    assert client.post(POSTS, reply, format="json").status_code == 201
    child = topic.responses.get()
    assert child.country == topic.country and child.category == topic.category and child.year == YEAR
    assert guest.get(POSTS).data["results"][0]["replies"] == 0
    child.state = Post.State.APPROVED
    child.save()
    assert guest.get(POSTS).data["results"][0]["replies"] == 1
    assert guest.get(POSTS + f"?parent={topic.pk}").data["results"][0]["body"] == reply["body"]
    assert client.post(POSTS, {**reply, "parent": child.pk}, format="json").status_code == 404
    assert guest.post(flag_url, {"reason": "Concerns"}, format="json").status_code == 403
    for _ in range(2):
        assert client.post(flag_url, {"reason": "Concerns"}, format="json").data == {"status": "reported"}
    assert Flag.objects.count() == 1
    assert AuditEvent.objects.filter(action="participation.report").count() == 1
    assert guest.get(REPORT).data["count"] == 2
    for url in (POSTS + "?all=1", REPORT):
        content = guest.get(url).content.decode()
        for private in (user.email, user.display_name, str(user.pk), user.username, "Concerns"):
            assert private not in content
    topic.state = Post.State.HIDDEN
    topic.save()
    for url in (POSTS + "?all=1", POSTS + f"?parent={topic.pk}", REPORT):
        assert guest.get(url).data["count"] == 0


def test_scoped_aggregation_counts_complete_text_and_pagination(user):
    def add(**changes):
        return Post.objects.create(author=user, **{"state": Post.State.APPROVED, **TOPIC, **changes})
    for i in range(21):
        add(body=f"Quotation {i}")
    add(category="education")
    add(country="NG")
    add(year=YEAR - 1)
    add(state=Post.State.HIDDEN)
    add(state=Post.State.PENDING)
    guest = APIClient()
    report = guest.get(REPORT).data
    assert report["count"] == 22
    assert [s["count"] for s in report["sections"]] == [1, 21]
    assert [q["body"] for q in report["sections"][1]["excerpts"]] == [
        "Quotation 20", "Quotation 19", "Quotation 18",
    ]
    url = POSTS + f"?country=CD&year={YEAR}&category=activities&all=1"
    page = guest.get(url).data
    assert page["count"] == 21 and len(page["results"]) == 20
    assert guest.get(url + "&page=2").data["results"][0]["body"] == "Quotation 0"
    assert guest.get(POSTS + "?country=xx").status_code == 400
    assert guest.get(BASE + "report/").status_code == 400
    user.is_active = False
    user.save()
    assert guest.get(REPORT).data["count"] == 0


def test_admin_review_does_not_rewrite_source_or_disclose_authors(user):
    post = Post.objects.create(author=user, **TOPIC)
    policy = admin.site._registry[Post]
    request = RequestFactory().post("/admin/")
    request.user = user
    assert not policy.has_change_permission(request, post)
    assert not policy.has_add_permission(request)
    assert not policy.has_delete_permission(request)
    assert "author" not in policy.fields
    user.is_staff = user.is_superuser = True
    assert policy.has_change_permission(request, post)
    post.state, post.title = "approved", "Rewritten title"
    policy.save_model(request, post, None, True)
    post.refresh_from_db()
    assert post.title == TOPIC["title"] and post.state == "approved"
    assert AuditEvent.objects.filter(action="participation.moderation.approved").exists()


def test_consent_is_separate_scoped_and_revocable(client, user):
    def update(**values):
        return client.patch(PREFS, values, format="json")

    initial = {"newsletter": False, "reminders": False, "locale": "en", "countries": []}
    assert client.get(PREFS).data == initial
    for changes in ({"newsletter": True}, {"newsletter": 1, "adult": True},
                    {"reminders": True, "adult": True}, {"countries": ["ZZ"]}, {"email": user.email}):
        assert update(**changes).status_code == 400
    assert not Preference.objects.exists()
    chosen = {**initial, "newsletter": True, "countries": ["CD"], "locale": "fr"}
    assert update(newsletter=True, locale="fr", countries=["CD", "CD"], adult=True).data == chosen
    assert update(reminders=True, adult=True).data == {**chosen, "reminders": True}
    assert update(countries=[]).status_code == 400
    assert update(newsletter=False).data == {**chosen, "newsletter": False, "reminders": True}
    assert update(reminders=False, countries=[]).data == {**initial, "locale": "fr"}
    assert user.preference.follows.count() == 0
    assert AuditEvent.objects.filter(action="participation.newsletter.unsubscribe", actor=user).exists()
    second = User.objects.create_user(username="bob", email="bob@example.test")
    other = APIClient()
    other.force_login(second)
    assert other.get(PREFS).data == initial
    with pytest.raises(IntegrityError), transaction.atomic():
        Preference.objects.create(user=user, locale="fr", address_key="duplicate")


def test_no_cross_account_subscriptions_or_consent_transfer(client, user):
    other = User.objects.create_user(username="second", email="second@example.test")
    data = {"adult": True, "newsletter": True, "countries": ["CD"], "reminders": True}
    for field, value in (("email", other.email), ("user", str(other.pk)), ("user_id", str(other.pk))):
        assert client.patch(PREFS, {**data, field: value}, format="json").status_code == 400
    assert not Preference.objects.exists()
    assert client.patch(PREFS, data, format="json").status_code == 200
    user.email = "changed@example.test"
    user.save()
    assert client.get(PREFS).data == {"newsletter": False, "reminders": False, "locale": "en", "countries": []}
    assert client.patch(PREFS, {"newsletter": True}, format="json").status_code == 400
    assert client.patch(PREFS, {"newsletter": True, "adult": True}, format="json").data == {
        "newsletter": True, "reminders": False, "locale": "en", "countries": [],
    }
    assert not Preference.objects.filter(user=other).exists()


def test_admin_superuser_paths_and_delegated_access(user):
    prefix = "/admin/participation/"
    browser = Client()
    topic = Post.objects.create(author=user, **TOPIC)
    Flag.objects.create(post=topic, reporter=user, reason="Review this post")
    for model in ("post", "flag", "issue", "delivery"):
        assert browser.get(prefix + model + "/").status_code == 302
    viewer = User.objects.create_user(username="viewer", email="viewer@example.test", is_staff=True)
    viewer.user_permissions.add(Permission.objects.get(content_type__app_label="participation", codename="view_post"))
    browser.force_login(viewer)
    assert browser.get(prefix + "post/").status_code == 200
    assert browser.get(prefix + "issue/").status_code == 403
    moderate = prefix + f"post/{topic.pk}/change/"
    assert browser.post(moderate, {"state": "approved"}).status_code == 403
    assert Post.objects.get(pk=topic.pk).state == "pending"

    owner = User.objects.create_user(username="owner", email="owner@example.test", is_staff=True, is_superuser=True)
    browser.force_login(owner)
    for model in ("post", "flag", "issue", "delivery"):
        response = browser.get(prefix + model + "/")
        assert response.status_code == 200
        assert user.email.encode() not in response.content
    assert browser.post(moderate, {"state": "approved", "title": "Unauthorized rewrite"}).status_code == 302
    topic.refresh_from_db()
    assert topic.state == "approved" and topic.title == TOPIC["title"]
    drafts = {"subject_en": "Edition", "subject_fr": "Édition", "body_en": "Weekly", "body_fr": "Hebdo"}
    assert browser.post(prefix + "issue/add/", drafts).status_code == 302
    article = Issue.objects.get()
    assert browser.post(prefix + "issue/", {"action": "queue", "_selected_action": article.pk}).status_code == 302
    article.refresh_from_db()
    assert article.queued_at and article.processed_at is None
    assert browser.post(prefix + f"issue/{article.pk}/change/", drafts).status_code == 403
