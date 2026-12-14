# EDEN Teachers Hub

At `/teachers`, visitors can read published, globally shared teaching materials in English and French. Signed-in readers can submit one editable score from 1 to 5 per resource and report a concern. An author cannot rate their own Hub work. Report reasons are private to authorized reviewers, and the reviewer queue excludes the reporter and the author.

## Assign roles

In Django administration create groups for contributors and reviewers. Assign **Teachers → revision → Can add revision** (`teachers.add_revision`) to contributors. Assign **Teachers → revision → Review submissions and resolve public resource reports** (`teachers.review_revision`) to reviewers. Add the desired accounts to those groups. A user can hold both capabilities but must never approve their own work. Sign in at the web app with the relevant account. Ordinary contributors and reviewers need neither Django staff status nor direct library write permission. Reserve direct library administration for trusted operators because it can bypass this publication workflow.

## Publish a resource

1. Choose **Create material** and provide a public byline, material type, titles, descriptions, instructions, and rights-cleared English and French text. Use a pen name and omit personal information. Choose an available Creative Commons license and confirm permission to publish.
2. Save the draft. Under **My versions**, use **Create a new version** for a correction or **Submit for review** to freeze the current draft. The previously approved edition, if any, stays visible while a change is being considered.
3. A different reviewer opens **Review queue**, reads both language editions, chooses an action, and adds feedback. Approval publishes to both the Hub and the digital library in the same transaction. A rejected version can be revised and resubmitted.
4. To flag a published item, open **Read material** and **Report a problem**. A reviewer in **Reports** can dismiss a report or withdraw the item from the two catalogs. Resolve existing reports before replacing a published edition. Withdrawal does not delete the revision history. Ratings refer to the resource across editions.

## Guide en français

Dans `/teachers`, les visiteurs peuvent consulter les ressources publiques du monde entier. Les lecteurs connectés peuvent attribuer une note de 1 à 5, la modifier ou signaler un problème. Le motif du signalement est réservé aux personnes habilitées à l’examiner.

1. Dans l’administration Django, affectez le droit `teachers.add_revision` au groupe des auteurs et `teachers.review_revision` au groupe de vérification. Ajoutez les utilisateurs aux groupes concernés. Aucune autorisation de modification directe de la bibliothèque n’est nécessaire.
2. Choisissez **Créer une ressource**. Indiquez une signature publique et les deux versions linguistiques. Omettez les données personnelles et confirmez vos droits de publication sous la licence choisie. Enregistrez le brouillon.
3. Dans **Mes versions**, créez une nouvelle version ou choisissez **Soumettre pour vérification**. La version publique précédente reste disponible durant la vérification.
4. Une autre personne habilitée lit les deux versions dans **À vérifier** et saisit une décision motivée. Une approbation rend le contenu visible dans la bibliothèque et l’espace enseignants. Une demande de modification permet une nouvelle soumission.
5. Pour signaler une difficulté, ouvrez **Lire la ressource**, puis **Signaler un problème**. Dans **Signalements**, une personne indépendante peut classer le dossier ou retirer la ressource des deux catalogues.

## API and limits

All paths below are relative to `/api/v1/teachers/`. POST requests require the same session cookie and CSRF header as other learning mutations.

| Method | Path | Access and result |
|---|---|---|
| GET | `?view=published&page=1` | Global publications with average, vote count and caller’s rating. Page size 8. Also returns role flags. |
| GET | `?view=mine` | Author’s revision history with review notes. |
| GET | `?view=pending` or `?view=reports` | Reviewer’s queue, excluding conflicts of interest. |
| POST | `./` | Contributor saves a draft. Send `title`, `description`, `body`, their `_fr` counterparts, `kind`, `author`, `license`, `rights_confirmed: true` and optionally `based_on` with the latest revision ID. |
| POST | `<revision>/submit/` | Owner submits current draft. |
| POST | `<revision>/review/` | Independent reviewer sends `decision` (approve or reject) and `note`. |
| POST | `<resource>/rate/` or `<resource>/report/` | Reader sends `score` or `reason`. |
| POST | `<report>/resolve/` | Reviewer sends `decision` (remove or dismiss). |

The Hub handles text only. It excludes institutional resources, even for tenant members. The author’s profile and contact address are not used as the public byline. Editorial decisions and report actions write audit events without copying material, reviewer notes or report text to logs. Rights confirmation is self-attested. Legal review, automated scanning, educator credential verification, binary uploads, public written reviews, collaborative authoring and a dispute process remain future work.
