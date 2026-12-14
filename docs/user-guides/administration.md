# Administration guide

Create a privileged account explicitly with Django's createsuperuser command; no default administrator password is seeded. Keep development administration local. For Compose, collect static assets before opening /admin/.

Use least privilege and grant only the model permissions necessary for a role. Review institution memberships and published course visibility carefully. Journal entries are intentionally absent from ordinary administration; staff status is not permission to read them.

This release does not provide the full master-specification super-admin console, subscription monitoring, security operations dashboard, backup dashboard, AI cost analytics or complete privacy export/deletion workflows. Do not promise those controls to users before implementation.

Before production, require MFA, log sensitive changes, verify session revocation and recovery, establish moderation/safeguarding operators and rehearse data recovery. Avoid real minor or sensitive spiritual data until the stated release gates pass.

## Publication and test environments

Grant teachers.add_revision and teachers.review_revision separately. [Teachers Hub](../teachers.md) prohibits self-approval, and only approved materials appear to readers. Revisions require a separate [assistant approval](../assistants.md) before local text retrieval. Never assign library administrator privileges as a shortcut to the reviewer role. The [payment sandbox](../billing.md) is available only in development and grants no editorial permissions.

## Français

Créez votre propre compte administrateur avec createsuperuser. Aucun mot de passe privilégié n'est fourni. Appliquez le moindre privilège et vérifiez les appartenances aux établissements. Les journaux privés ne sont pas visibles dans l'administration habituelle. La console complète de supervision reste à développer.

Les rôles de création et de vérification sont distincts. Consultez le [guide enseignant](../teachers.md). Une autorisation séparée s’applique aux [assistants de lecture](../assistants.md). Les [paiements simulés](../billing.md) ne donnent aucun droit de publication.
