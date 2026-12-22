import hashlib
import json

from django.conf import settings
from django.db import transaction

from academy.models import Course, Lesson
from library.models import Resource
from .models import SourceApproval


def fingerprint(source):
    fields = [source.id, source.title, source.title_fr, source.body, source.body_fr]
    if isinstance(source, Lesson):
        course = source.course
        fields.extend([course.id, course.title, course.title_fr, course.category, course.slug,
                       course.institution_id, course.instructor_name, source.position])
    else:
        fields.extend([source.institution_id, source.kind, source.license, source.author,
                       source.description, source.description_fr])
    return hashlib.sha256(json.dumps(fields, default=str).encode("utf-8")).hexdigest()


def approve(source):
    if isinstance(source, Lesson):
        key = {"lesson": source}
    elif isinstance(source, Resource):
        key = {"resource": source}
    else:
        raise TypeError("Only lessons and resources can be approved.")
    SourceApproval.objects.update_or_create(**key, defaults={"digest": fingerprint(source)})


@transaction.atomic
def approve_demo_materials(courses, resources):
    """Never auto-approve an existing publication on title or slug alone."""
    if not settings.DEVELOPMENT:
        return
    for slug, title, french, category, _, _, _, _, lessons in courses:
        course = Course.objects.filter(slug=slug, institution=None, status=Course.Status.PUBLISHED,
                                       title=title, title_fr=french, category=category).first()
        if not course:
            continue
        for position, (name, name_fr, body, body_fr) in enumerate(lessons, 1):
            lesson = course.lessons.filter(position=position, title=name, title_fr=name_fr,
                                           body=body, body_fr=body_fr).first()
            if lesson:
                approve(lesson)
    for name, french, kind, desc, desc_fr, body, body_fr in resources:
        resource = Resource.objects.filter(
            institution=None, published=True, title=name, title_fr=french, kind=kind,
            description=desc, description_fr=desc_fr, body=body, body_fr=body_fr,
            license="CC BY 4.0 — original demonstration material",
            author="UFALME Group demonstration editorial team · fictional",
        ).first()
        if resource:
            approve(resource)
