# EDEN Academy course studio

The instructor workspace at `/studio` publishes public bilingual courses. It is separate from the [Teachers Hub](teachers.md), which handles individual teaching materials.

## Permissions

An administrator assigns the Django permission `studio.add_submission` to an instructor or instructor group and `studio.review_submission` to an editorial reviewer or review group. These permissions do not require Django staff access. An account with both permissions cannot review its own work. Direct administration of course models is reserved for trusted operators because it can bypass the review interface.

## Author and review a course

1. Choose **New course** and enter a public byline, category, estimated duration, title and summary. Supply English and French versions of every lesson. A course supports 1–10 text lessons.
2. Optionally add up to five practice questions. Enter two distinct choices in each language and choose the correct letter. Both editions share the answer key. Verify each translation, check rights, avoid personal information and confirm permission to publish.
3. Save the draft, inspect both editions under **My courses**, and edit if needed. Select **Submit for review** when ready. The course stays out of the published catalog during review. Pending and published records cannot be edited through Studio.
4. A separate reviewer opens **Review queue** and reads both editions. Choose **Request revisions** to return a course to draft or **Publish publicly** to release it. Provide feedback in either case. Publication makes the course visible through the existing Academy catalog.
5. An instructor may archive their published course after confirmation. This removes it from the catalog and enrolled learners’ dashboards. Progress and prior attempts stay in the database. Studio does not restore or edit archived courses. It never manages pre-existing courses or institution-owned courses.

## Practice

An enrolled learner may answer a published course’s optional questions once. The API grades every choice server-side. A duplicate submission with identical choices returns the existing result. A conflicting resubmission is rejected. Practice is independent of lesson completion and certificates. The instructor sees an enrollment count, with neither individual responses nor learner identities. The six demonstration courses require no quiz.

## Guide en français

Les droits `studio.add_submission` et `studio.review_submission` sont attribués séparément par un administrateur. Une personne ne peut pas publier son propre cours.

1. Ouvrez `/studio` et choisissez **Nouveau cours**. Indiquez un nom public, une catégorie, une durée, les titres et les résumés. Préparez une à dix leçons en anglais et en français.
2. Ajoutez éventuellement jusqu’à cinq questions comportant deux réponses distinctes par langue. La lettre de la bonne réponse doit être identique dans les deux langues. Vérifiez les droits de publication.
3. Enregistrez le brouillon. Dans **Mes cours**, vérifiez les deux versions et choisissez **Soumettre pour vérification**. Le cours reste privé pendant l’examen.
4. Une autre personne habilitée lit le contenu dans **À vérifier**. Elle choisit de le publier ou de demander des corrections et donne son avis.
5. Un cours publié peut être archivé par son auteur. Il disparaît alors du catalogue et des tableaux des inscrits. Les enregistrements antérieurs sont conservés.

Un apprenant inscrit peut réaliser un exercice facultatif une seule fois. Le serveur calcule et enregistre le résultat sans modifier la progression ni la délivrance du certificat. Le nombre d’inscrits est visible dans l’atelier. Les réponses individuelles et les noms des apprenants y restent confidentiels.

## API scope

Session authentication and CSRF protection apply to all writes. Use `GET /api/v1/studio/?view=mine` or `?view=pending` for role-scoped pages. POST a new draft to `/api/v1/studio/`, PUT a replacement draft at `/api/v1/studio/<course UUID>/` and POST an action there (`submit`, `publish`, `return`, `archive`). Review actions require feedback. `GET /api/v1/studio/practice/<slug>/` returns the questions and current learner’s saved attempt, or HTTP 204 when no quiz exists. POST an ordered array such as `{"answers":["A","B"]}` to the same path. All course actions are transactional and audited. Private practice answers are excluded from audit payloads.

Course revision history after publication, formal examinations, assignments, repeated practice attempts, accommodations, manual grading and institution-specific course authoring remain future work.
