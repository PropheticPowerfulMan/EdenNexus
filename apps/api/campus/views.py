from datetime import timedelta
import hashlib
import secrets

from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from drf_spectacular.types import OpenApiTypes
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from academy.models import Course, Enrollment
from core.models import AuditEvent
from institutions.models import Membership
from institutions.scope import bind_invitation, bind_membership
from .models import Contribution, Invite, Mute, Report


class JoinForm(serializers.Serializer):
    code = serializers.CharField(max_length=100)


class PostForm(serializers.Serializer):
    question = serializers.CharField(max_length=240)
    body = serializers.CharField(max_length=3000)


class ActionForm(serializers.Serializer):
    action = serializers.ChoiceField(choices=["publish", "hide", "mute", "report", "withdraw"])
    reason = serializers.CharField(max_length=500, required=False)


class RoleForm(serializers.Serializer):
    role = serializers.ChoiceField(choices=["student", "teacher", "suspend"])


def membership(request, pk, admin=False):
    members = Membership.objects.select_related("institution")
    if request.method == "POST":
        # Hold the authorizing membership until the write and audit are complete.
        members = members.select_for_update(of=("self",))
    entry = get_object_or_404(members, institution_id=pk, active=True, user=request.user, user__is_active=True)
    if admin and entry.role != "admin":
        raise PermissionDenied()
    bind_membership(entry)
    return entry


def audit(request, operation, entity):
    AuditEvent.objects.create(actor=request.user, action="campus." + operation, object_id=str(entity.pk))


class Communities(APIView):
    @extend_schema(operation_id="campus_memberships", responses=OpenApiTypes.OBJECT)
    def get(self, request):
        memberships = request.user.memberships.filter(active=True).select_related("institution").order_by("institution__name")
        return Response({"results": [{"id": m.institution_id, "name": m.institution.name, "role": m.role}
                                     for m in memberships]})


class InviteMember(APIView):
    @extend_schema(request=None, responses=OpenApiTypes.OBJECT)
    @transaction.atomic
    def post(self, request, pk):
        member = membership(request, pk, admin=True)
        code = secrets.token_urlsafe(32)
        invitation = Invite.objects.create(institution=member.institution, issuer=request.user,
                                           digest=hashlib.sha256(code.encode()).hexdigest(),
                                           valid_until=timezone.now()+timedelta(hours=24))
        audit(request, "invitation", invitation)
        return Response({"code": code, "valid_until": invitation.valid_until}, status=201)


class Redeem(APIView):
    @extend_schema(request=JoinForm, responses=OpenApiTypes.OBJECT)
    @transaction.atomic
    def post(self, request):
        form = JoinForm(data=request.data)
        form.is_valid(raise_exception=True)
        digest = hashlib.sha256(form.validated_data["code"].encode()).hexdigest()
        bind_invitation(digest)
        invitation = get_object_or_404(Invite.objects.select_for_update(), consumed_at=None,
            valid_until__gt=timezone.now(), digest=digest)
        if not Membership.objects.select_for_update(of=("self",)).filter(user_id=invitation.issuer_id, user__is_active=True,
                role="admin", institution=invitation.institution, active=True).exists():
            raise PermissionDenied()
        member, created = Membership.objects.get_or_create(user=request.user,
            institution=invitation.institution, defaults={"role": "student"})
        if not created:
            raise ValidationError("Contact the institution administrator.")
        invitation.consumed_at = timezone.now()
        invitation.save(update_fields=["consumed_at"])
        audit(request, "join", member)
        return Response({"id": member.institution_id}, status=201)


class ManageMember(APIView):
    @extend_schema(request=RoleForm, responses=OpenApiTypes.OBJECT)
    @transaction.atomic
    def post(self, request, pk, member_id):
        membership(request, pk, admin=True)
        form = RoleForm(data=request.data)
        form.is_valid(raise_exception=True)
        target = get_object_or_404(Membership.objects.select_for_update().exclude(role="admin"),
                                   institution_id=pk, pk=member_id, active=True)
        role = form.validated_data["role"]
        if role == "suspend":
            target.active = False
        else:
            target.role = role
        target.save(update_fields=["role", "active"])
        audit(request, role, target)
        return Response({"ok": True})


class Board(APIView):
    @extend_schema(responses=OpenApiTypes.OBJECT)
    @transaction.atomic
    def get(self, request, pk):
        actor = membership(request, pk)
        admin = actor.role == "admin"
        members = Membership.objects.filter(institution_id=pk, active=True, user__is_active=True)
        posts = Contribution.objects.filter(membership__in=members).select_related("membership")
        if admin:
            posts = posts.exclude(state="hidden").prefetch_related("report_set")
        else:
            posts = posts.filter(Q(state="visible") | Q(state="review", membership=actor)).exclude(
                membership__in=Mute.objects.filter(viewer=request.user).values("membership"))
        result = {"name": actor.institution.name, "role": actor.role, "posts": [
            {"id": post.pk, "question": post.question, "body": post.body, "state": post.state,
             "mine": post.membership_id == actor.pk, "created_at": post.created_at,
             "reports": [r.reason for r in post.report_set.all()] if admin else []}
            for post in posts[:50]]}
        if admin:
            result["members"] = [{"id": m.pk, "name": m.user.display_name, "role": m.role}
                                 for m in members.select_related("user").order_by("pk")[:100]]
            courses = Course.objects.filter(institution_id=pk, status="published")
            enrolled = Enrollment.objects.filter(course__in=courses, user__in=members.values("user"))
            result["metrics"] = {"members": members.count(), "courses": courses.count(),
                "enrollments": enrolled.count(), "completions": enrolled.filter(
                    certificate__isnull=False, certificate__revoked_at__isnull=True).count()}
        return Response(result)

    @extend_schema(request=PostForm, responses=OpenApiTypes.OBJECT)
    @transaction.atomic
    def post(self, request, pk):
        member = membership(request, pk)
        form = PostForm(data=request.data)
        form.is_valid(raise_exception=True)
        item = Contribution.objects.create(membership=member, **form.validated_data)
        audit(request, "submit", item)
        return Response({"id": item.pk, "state": item.state}, status=201)


class Action(APIView):
    @extend_schema(request=ActionForm, responses=OpenApiTypes.OBJECT)
    @transaction.atomic
    def post(self, request, pk, item):
        member = membership(request, pk)
        form = ActionForm(data=request.data)
        form.is_valid(raise_exception=True)
        op = form.validated_data["action"]
        posts = Contribution.objects.select_for_update(of=("self",)).filter(membership__institution_id=pk,
            membership__active=True, membership__user__is_active=True)
        if op in ("mute", "report"):
            posts = posts.filter(state="visible").exclude(membership=member)
        elif op == "withdraw":
            posts = posts.filter(membership=member)
        elif member.role != "admin":
            raise PermissionDenied()
        post = get_object_or_404(posts, pk=item)
        if op == "mute":
            Mute.objects.get_or_create(viewer=request.user, membership=post.membership)
        elif op == "report":
            if not form.validated_data.get("reason"):
                raise ValidationError({"reason": "Required"})
            Report.objects.get_or_create(reporter=request.user, contribution=post,
                                         defaults={"reason": form.validated_data["reason"]})
            post.state = "review"
        elif op == "publish":
            if post.membership_id == member.pk or post.state != "review":
                raise PermissionDenied()
            post.state = "visible"
        else:
            post.state = "hidden"
        if op != "mute":
            post.save(update_fields=["state"])
        audit(request, op, post)
        return Response({"state": post.state})
