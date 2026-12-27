"""Server-only management summaries. Never put operational data in the static build."""
from django import template
from django.urls import reverse

from accounts.registration import invitation_mode
from bookshop.models import Edition, Order
from bookshop.provider import catalogue_modes, mode as book_mode
from core.management_guide import guide_available
from participation.models import Post, Preference

register = template.Library()


@register.simple_tag(takes_context=True)
def management_data(context):
    user = context["request"].user
    if not user.is_active or not user.is_staff or not user.is_superuser:
        return {}
    fr = user.locale == "fr"

    def tr(en, french):
        return french if fr else en

    def url(name):
        return reverse("admin:" + name + "_changelist")

    mode = book_mode()
    editions = Edition.objects.filter(mode__in=catalogue_modes())
    if mode == "members":
        editions = editions | Edition.objects.filter(mode="stripe_live", listed=False)
    metrics = [
        (tr("Pending review", "À modérer"), Post.objects.filter(state=Post.State.PENDING).count(), "participation_post"),
        (tr("Newsletter opt-ins", "Abonnements"), Preference.objects.filter(newsletter_since__isnull=False).count(), "participation_issue"),
        (tr("Published books", "Livres publiés"), editions.filter(listed=True).count(), "bookshop_edition"),
        (tr("Paid orders", "Commandes payées"), Order.objects.filter(edition__mode=mode, state=Order.State.PAID).count(), "bookshop_order"),
    ]
    links = [
        ("editorial_homepage", tr("Homepage", "Accueil"), tr("Texts, photo and logo", "Textes, photo et logo")),
        ("bookshop_edition", tr("Bookshop", "Librairie"), tr("Import and publish books", "Importer et publier les livres")),
        ("participation_post", "Forum", tr("Review contributions", "Modérer les contributions")),
        ("participation_flag", tr("Safety", "Sécurité"), tr("Handle reports", "Traiter les signalements")),
        ("participation_issue", tr("Newsletter", "Lettre d’information"), tr("Prepare a bilingual issue", "Préparer une édition bilingue")),
        ("participation_delivery", tr("Email", "Courriels"), tr("Monitor deliveries", "Suivre les envois")),
        ("accounts_user", tr("Accounts", "Comptes"), tr("Manage users", "Gérer les utilisateurs")),
        ("auth_group", tr("Access", "Accès"), tr("Groups and permissions", "Groupes et autorisations")),
    ]
    return {
        "fr": fr,
        "invitations": invitation_mode(),
        "book_mode": mode,
        "sandbox": mode == "sandbox",
        "books": editions.order_by("-created_at", "id")[:4],
        "preview": context["request"].META.get("ufalme.private_preview", False),
        "has_guide": guide_available(),
        "metrics": [{"value": count, "title": label, "url": url(model)} for label, count, model in metrics],
        "links": [{"icon": model, "section": section, "title": label, "url": url(model)} for model, section, label in links],
    }
