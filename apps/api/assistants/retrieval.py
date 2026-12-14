"""Bounded local text retrieval. Query and source text are always treated as data."""
import re
import unicodedata

from django.db.models import Q

from academy.models import Course, Lesson
from library.models import Resource
from .approvals import fingerprint


MODES = ("teacher", "tutor", "historian", "bible", "research", "translator", "creator", "career")
LESSON_CATEGORIES = {"historian": "heritage", "bible": "discipleship", "career": "academy"}
STOP_WORDS = set("""
    the and what how does with for this that there about where when can could would should why
    which from who are was have explain please find give show some you your has into using help
    les des une que est comment pourquoi avec sur dans pour qui quel quelle quels quelles
    cette ces aux mes son ses mon notre par vous moi faire puis mon plus peut trouver
""".split())


def terms(value):
    normalized = unicodedata.normalize("NFKD", value.casefold())
    text = "".join(c for c in normalized if not unicodedata.combining(c))
    return {word for word in re.findall(r"[^\W_]+", text)
            if 3 <= len(word) <= 56 and word not in STOP_WORDS}


def authorized(user, mode):
    # Explicit membership subqueries are part of both source queries before ranking.
    memberships = user.memberships.filter(active=True).values("institution_id")
    if mode != "teacher":
        lessons = Lesson.objects.filter(
            Q(course__institution__isnull=True) | Q(course__institution_id__in=memberships),
            course__status=Course.Status.PUBLISHED, assistant_approval__isnull=False,
        ).select_related("course", "assistant_approval")
        if mode in LESSON_CATEGORIES:
            lessons = lessons.filter(course__category=LESSON_CATEGORIES[mode])
        yield from lessons.order_by("pk")[:120]
    if mode in ("teacher", "research", "translator", "creator"):
        resources = Resource.objects.filter(
            Q(institution__isnull=True) | Q(institution_id__in=memberships),
            published=True, assistant_approval__isnull=False,
        ).select_related("assistant_approval")
        if mode == "teacher":
            resources = resources.filter(kind__in=["lesson-plan", "worksheet"])
        yield from resources.order_by("pk")[:120]


def retrieve(user, query, mode, locale):
    keywords = terms(query)
    if not keywords:
        return []
    ranked = []
    for source in authorized(user, mode):
        if fingerprint(source) != source.assistant_approval.digest:
            continue
        french = locale == "fr"
        title = source.title_fr if french else source.title
        body = source.body_fr if french else source.body
        if not body.strip():
            continue
        label = ""
        if isinstance(source, Lesson):
            label = source.course.title_fr if french else source.course.title
        title_terms = terms(title + " " + label)
        paragraphs = [p.strip() for p in body[:30000].split("\n\n") if p.strip()]
        if not paragraphs:
            continue
        excerpt = max(paragraphs, key=lambda paragraph: len(terms(paragraph) & keywords))
        matches = (terms(excerpt) | title_terms) & keywords
        if not matches or len(matches) < min(2, len(keywords)) and len(keywords) > 3:
            continue
        score = len(matches) * 2 + len(title_terms & keywords)
        evidence = {
            "id": str(source.pk), "title": title, "excerpt": excerpt[:480],
            "truncated": len(excerpt) > 480, "label": label,
        }
        if isinstance(source, Lesson):
            evidence.update(kind="lesson", href="/courses/" + source.course.slug,
                            position=source.position, author=source.course.instructor_name)
        else:
            evidence.update(kind="resource", href="/library", license=source.license, author=source.author)
        if mode == "translator":
            evidence["alternate_title"] = source.title if french else source.title_fr
            evidence["alternate_excerpt"] = (source.body if french else source.body_fr)[:480]
        ranked.append((score, evidence))
    ranked.sort(key=lambda pair: -pair[0])
    return [evidence for _, evidence in ranked[:3]]
