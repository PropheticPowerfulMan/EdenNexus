# UFALME Group • Forum, country reports and mail

The GitHub Pages build has no database, accounts, moderation or mail transport. These workflows require the Django service under the same origin as the full web application. Public posts are independent of private campus discussions, messages and journals. Never import members or infer a nationality, diaspora affiliation or mailing preference from other records.

## Utilisation

1. Dans le forum, choisissez le pays, l’année et un thème. Pour participer, créez un compte et confirmez avoir 18 ans ou plus. Les textes sont destinés à être publics après modération. Évitez les coordonnées personnelles. Référencez vos sources et distinguez un témoignage d’un fait vérifié.
2. Pour présenter une activité, précisez l’association, la ville, la date, le public visé, le programme et une source publique. Obtenez l’accord de l’association. Pour signaler un contenu, expliquez le problème sans inclure de données sensibles.
3. Dans les préférences du forum, choisissez indépendamment la lettre d’information et les rappels des pays suivis. Indiquez la langue et enregistrez. Pour vous désabonner, décochez l’option et enregistrez. Le lien en fin de courrier renvoie à ces préférences après connexion.
4. La fiche annuelle reprend les contributions approuvées, y compris les réponses. Les nombres indiquent des textes et ne mesurent ni la population, ni l’opinion nationale. Consultez tout le fil pour lire le contexte.

## Access and moderation

Authenticated, active account holders self-declare that they are adults for submissions and subscriptions. This declaration does not verify age. The API accepts plain text, blocks ordinary email-address syntax and withholds account names, IDs and addresses from public responses. It cannot identify every personal detail in free text. Before launch appoint trained moderators and establish an age-assurance policy, privacy notices, retention periods, removal process, appeal route and rules for community representatives.

- Staff with `view_post` and `change_post` review each pending submission in the Django administration site. Approve only after checking identifiable details, safeguarding, consent, association authorization, accuracy, relevant sources, respectful language and unsafe links. Hide unsuitable posts. Text cannot be silently rewritten through this interface.
- Staff with `view_flag` and `change_flag` inspect reports, open the linked post, take action and mark a case resolved. Deactivating an author or hiding a parent suppresses the corresponding public entries and their replies immediately. Pending and hidden material remains in the database until managed retention or erasure.
- A report is generated at read time for one country and year. It shows counts by topic and the three newest visible texts in each category, verbatim. There is no editorial inference, AI scoring or use of private records. Display subject and body as text, never raw HTML. Keep source IDs so a reader can find the thread.

## API at `/api/v1/participation/`

Use JSON with the existing Django session and CSRF token for all writes. Guests can read posts and reports. The default throttles apply, with an additional 10 submissions and 10 reports per account per five minutes.

| Method and path | Input | Result |
|---|---|---|
| GET `posts/` | Optional `country`, `year`, `category`, `page` starting at 1. Add `parent=123` for replies or `all=1` to include both. | `count`, `results` ordered by descending submission ID, 20 at a time |
| POST `posts/` | `adult:true`, `body` of 10–3000 characters, plus `country`, `year`, `category`, `title` of 3–140 characters for a topic or `parent` for a reply | HTTP 201, `status=pending` |
| POST `posts/{id}/report/` | `reason` of 5–500 characters | One flag per reporting user and post |
| GET `report/?country=CD&year=2026` | Both required | `country`, `year`, `count`, `sections` with category, count and excerpts |
| GET or PATCH `preferences/` | Partial `newsletter`, `reminders`, `countries` (ISO alpha-2 list), `locale` (en or fr). Include `adult:true` when opting in. | The four current settings of the caller |

Categories are `progress`, `mistakes`, `outlook`, `heritage`, `education`, `activities`, `other`. The reminder channel requires at least one country. To stop just one channel, send `{"newsletter":false}` or `{"reminders":false}`. Changing the account email invalidates the old consent. The address binding uses the Django secret, so rotating that key will also require fresh consent. Consent changes are audited without message contents.

## Operating the mailing service

1. Run migrations using the schema owner. Apply the repository's PostgreSQL runtime grants. Ensure the canonical calendar and IANA time zone database are installed in both API and worker images.
2. Start the normal Django service, a Celery worker (`celery -A config worker -l INFO`) and one scheduler (`celery -A config beat -l INFO`) with shared Redis and identical configuration. Alternatively run `python manage.py dispatch_participation` on a schedule. Development always uses Django's in-memory outbox for these two campaigns, even if an SMTP host is configured. The simulated deliveries are recorded. Keep development and production databases separate.
3. Assign `view_issue`, `add_issue` and `change_issue` to editors. Save subject and plain text in both languages. A separate publisher with `view_issue` and `publish_issue` selects reviewed drafts and queues them. Queuing freezes each issue. Do not queue test drafts on a production database.
4. Before turning on real delivery configure verified sign-up, SMTP, a verified sender, the public HTTPS origin (`EDEN_WEB_ORIGIN`), DNS sender authentication, bounce and complaint handling, recipient support, required notices and provider-specific unsubscribe requirements. The built-in unsubscribe flow requires sign-in. There is no provider-level one-click header. Check the requirements of your provider and jurisdictions before sending. Check queued issues for stale drafts before activation.
5. Production dispatch is off until `UFALME_PARTICIPATION_MAIL=true` is set for the process executing mail tasks. Restart workers after configuration changes. The newsletter job checks every five minutes for queued issues and targets only active, previously subscribed accounts whose consent still matches their current address. Reminder jobs run hourly on the local calendar day 30, 7 or 1 day before each commemoration in the selected country's reference zone. Each opted-in account gets at most one message for that country, year and lead time. There is no automatic catch-up for a missed day.
6. Review delivery states with `view_delivery`. Each recipient is addressed individually. A database uniqueness constraint reserves each campaign and subscriber pair before SMTP. A crash may leave a reservation, and an SMTP timeout may hide a successful acceptance. These attempts are deliberately not retried automatically. Reconcile failed or stale reservations with the provider before considering recovery. Processed issues have completed an attempt pass, not proof of inbox delivery. An already handed-off message cannot be recalled by opting out.

These tasks currently iterate over recipients serially. Measure throughput and provider quotas before large campaigns, plan batching and transport monitoring, and define how long to retain delivery attempts, follow choices, reports and audit records. The app does not automatically contact outside organizations or publish unverified event listings.

## Local verification

From `apps/api` run `python -m pytest participation`. Tests exercise public/private boundaries, CSRF, review, flags, replies, reports, consent, scheduling, duplicate suppression and failure handling without a live SMTP server.

On 23 December 2026 the integrated local run under Python 3.11, Django 5.2 and the SQLite test database passed all 20 participation tests. These include anonymous, delegated staff and superuser HTTP requests, immutable queued drafts, cross-account tampering, changed email addresses, and suppression of duplicate campaign deliveries. Django system checks reported no issues and the app's migration check reported no pending changes.

Earlier attempts encountered a missing ReportLab import and temporarily unavailable editorial routes while those modules were being integrated. An isolated run of 18 tests passed before the two administrative and impersonation tests were added. Schema review identified duplicate names for the forum request form and category choices. The form now has its own schema name and the course and forum categories have distinct enum references.

These checks did not exercise a live SMTP relay, Redis workers, multiple competing PostgreSQL workers or a production deployment. Verify those separately with controlled recipients and staged infrastructure before enabling dispatch.
