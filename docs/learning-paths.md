# Learning paths and certificates

## Learners

Open a course and use **Learning path** to find its prerequisite or follow a link to the next course. You can read a published lesson before enrolling. To enrol in a course with a prerequisite, sign in and earn the preceding course's certificate. An active certificate is required again when recording progress or submitting assessed work. The public Pages prototype illustrates the routes between courses. Only the connected application records learning and issues credentials.

Open a certificate link or scan its QR code to check its current status. A published public course allows verification without a learner's name. An institutional certificate requires active membership in the same institution. If a certificate is revoked, a saved printout may be out of date. Consult the verification page.

## Editors and reviewers

After applying the Academy migration, select a published prerequisite in the Django course editor before the first enrolment. A course has at most one direct prerequisite. Courses must share the same institution or both be public. Editors need Django permissions and, for institutional courses, active administrator membership in that institution. A fresh demonstration seed creates three pairs of courses. Rerunning the seed preserves existing editorial choices.

The course API includes a `learning_path` object with the visible prerequisite and up to six published follow-up courses. It evaluates the current learner's eligibility on the server. A client cannot unlock enrolment by changing its local catalogue.

Use the certificate list in Django administration to open **Verify**. On the verification page, choose the reason and confirm revocation only after review. Revocation requires a staff account with `academy.revoke_certificate` and, for an institutional course, active administrator membership. A reviewer cannot revoke their own certificate.

The authenticated `POST /api/v1/certificates/<uuid>/` accepts `{"reason":"issued_in_error"}` or `{"reason":"integrity"}`. It records a revocation and an audit event atomically. Repeated authorized submissions return HTTP 204 without replacing the initial decision. This workflow has no undo. Revoking a prerequisite prevents further assessed progress in its direct successors. Review already issued downstream certificates individually. There is no automatic cascading revocation. Demonstration credentials do not establish accreditation.

---

# Parcours et certificats

## Apprenants

Ouvrez un cours et consultez **Parcours de formation** pour accéder au cours préalable ou au cours suivant. Vous pouvez lire une leçon publiée avant votre inscription. Si un préalable est indiqué, connectez-vous et obtenez le certificat du cours précédent. Ce certificat doit rester valide pour enregistrer votre progression ou remettre un travail évalué. Le prototype sur GitHub Pages permet de parcourir les cours. Seule l’application reliée au serveur enregistre la progression et délivre les certificats.

Ouvrez le lien du certificat ou scannez son code QR pour vérifier sa validité. Pour les cours publics publiés, la vérification se fait sans afficher le nom de l’apprenant. Pour les cours institutionnels, vous devez être membre actif de l’établissement concerné. Une copie imprimée peut précéder une révocation. Consultez la page de vérification.

## Éditeurs et responsables

Dans l’administration Django, choisissez un seul cours préalable publié avant la première inscription. Les deux cours doivent être publics ou relever du même établissement. Pour un cours institutionnel, il faut aussi être administrateur actif de cet établissement. Une nouvelle installation des données de démonstration crée trois paires de cours. Les données existantes sont préservées.

Dans la liste des certificats de l’administration Django, utilisez **Verify**. Après examen du dossier, choisissez le motif et confirmez la révocation sur la page de vérification. Cette opération exige un compte du personnel disposant de la permission `academy.revoke_certificate` et, pour un cours institutionnel, un rôle actif d’administrateur de l’établissement. Vous ne pouvez pas révoquer votre propre certificat.

La révocation est définitive. Elle bloque la poursuite des activités évaluées dans les cours qui exigent directement ce certificat. Examinez séparément les certificats déjà délivrés pour les cours suivants. Les certificats de démonstration ne constituent pas une accréditation.
