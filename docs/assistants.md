# EDEN AI • Local reading assistants

The development adapter at `/assistants` performs keyword retrieval over approved text. It makes no provider calls, creates no vector embeddings and generates no new prose. The two published language editions supply comparison passages in Translator mode. The other modes select the following sources.

| Focus | Eligible text |
|---|---|
| Teacher | Lesson plans and worksheets |
| Student tutor | Published course lessons |
| Historian | Heritage lessons |
| Bible study | Discipleship lessons |
| Research | Lessons and library materials |
| Translator | Lessons and library materials in both editions |
| Content creator | Lessons and library materials with attribution |
| Career mentor | Academy lessons |

Choose a focus, type short keywords in your interface language, and select **Find passages**. The suggested keyword button fills the field without consuming a search. Follow the link to the course or library and locate the cited title or lesson number for context. Demonstration content may aid study but does not establish historical facts. Bible study extracts are educational readings with no claims of divine authority.

## Guide en français

Ouvrez `/assistants`, choisissez un domaine, saisissez quelques mots-clés en français et sélectionnez **Trouver des passages**. Le bouton d’exemple remplit le champ sans consommer votre quota. Les résultats indiquent le titre, l’auteur et, pour une leçon, son numéro. Consultez le contenu entier pour vérifier le contexte. Le domaine Traducteur juxtapose des éditions existantes. Ce service local ne produit aucun nouveau texte et n’interroge aucun fournisseur externe. Le mode Étude biblique présente des lectures éducatives sans leur attribuer d’autorité divine. Chaque compte dispose de 20 recherches par jour, avec renouvellement à minuit UTC.

## Access, retention and usage

The authenticated endpoint `GET /api/v1/assistants/` returns the daily limit, remaining searches, adapter identifier and external cost. POST to the same URL with session, CSRF header and a JSON body such as `{"mode":"tutor","locale":"en","query":"active recall"}`. Accepted modes are `teacher`, `tutor`, `historian`, `bible`, `research`, `translator`, `creator` and `career`. Results are exact extracts with source labels. An empty retrieval yields `insufficient_evidence`. HTTP 429 indicates throttling. Valid searches, including empty results, count toward the 20 per-account daily total. A conditional database update enforces the budget across workers. Only the account, UTC date, request count and returned excerpt count are retained in the usage table. Deleting the account cascades its usage records. Configure retention cleanup before deployment. No prompt history is stored. Disable body capture at any external proxy or telemetry provider.

Only the specifically approved edition can be retrieved. A SHA-256 digest binds both language editions, public attribution and tenant scope. Archiving, hiding, changing the edition or revoking membership excludes material on the next request. An enrollment alone confers no tenant access. Queries always filter by publication and active membership before ranking. Only the lesson and library models can be searched. Student records, private messages and journal entries are excluded. Source text is quoted as plain text. No model, tool interpreter or external request follows embedded instructions.

Development seeding approves exact demonstration editions. Additional approval is a trusted operator action. After reviewing rights, attribution and both language versions, load the specific lesson or resource by its UUID in the Django shell and call `assistants.approvals.approve(instance)`. Revoke by deleting that edition’s `assistant_approval` relation. Publishing new teacher material does not automatically approve it for assistant use.

The adapter considers up to 120 authorized candidates of each type, scores keyword overlap in titles and paragraphs and returns at most three extracts. A comparison-language excerpt may come from another paragraph in the same edition. Keyword overlap cannot verify a claim or guarantee relevance. Production vector retrieval, audited approval tooling, automated retention, evaluated safety, human translation review, provider cost accounting, redaction and any generative integration remain pending.
