# Local verification report

## 15 December 2026 · Connected services and private library

The [database and worker exercise](https://github.com/PropheticPowerfulMan/EdenNexus/actions/runs/49644533015) at revision 0bde26e passed 125 tests on PostgreSQL. The restored manifest matched across 39 tables, 272 synthetic rows, 144 constraints, 142 indexes, 28 row policies and 21 sequences. The separate web login passed the permission check. A Celery worker, Redis and a loopback SMTP receiver using STARTTLS handled registration and recovery messages. Tests checked secure cookie attributes, private writing, concurrent edits, reset link reuse, rejection of a previous password, session invalidation and a new sign-in.

The [source job](https://github.com/PropheticPowerfulMan/EdenNexus/actions/runs/49644533098) passed 102 SQLite cases with 23 PostgreSQL-only skips. Local targeted checks covered credential rotation, protected library entries, deployment controls, migration consistency, OpenAPI validation, TypeScript and Bandit. The [dependency checks](https://github.com/PropheticPowerfulMan/EdenNexus/actions/runs/49644533084) passed. The [initial browser run](https://github.com/PropheticPowerfulMan/EdenNexus/actions/runs/49644533123) passed 25 scenarios and flagged contrast and accessible names in the new axe test. The follow-up adjusts the text palette, book covers and labels, retaining the same rules. See [browser results for main](https://github.com/PropheticPowerfulMan/EdenNexus/actions/workflows/browser.yml?query=branch%3Amain) for the run on each revision.

The [accessibility test](../../tests/e2e/accessibility.spec.ts) covers the discovery screen, sign-in dialog, public library and French mobile views. Automated checks do not establish full WCAG conformance. Further work includes screen-reader and switch-device testing, credential delivery in the real hosting environment, key recovery, age safeguards, load testing and an independent assessment. See the [service qualification guide](../operations/service-readiness.md).

## 15 December 2026 · Security and learning paths

The full-stack prototype at [6ddd282](https://github.com/PropheticPowerfulMan/EdenNexus/commit/6ddd2821e852603f2acbf62deecae151f3554e02) passed the following checks.

| Scope | Observed outcome |
| --- | --- |
| [Django, OpenAPI, TypeScript, Vitest and builds](https://github.com/PropheticPowerfulMan/EdenNexus/actions/runs/49625945093) | 89 SQLite tests passed. Eight tests need PostgreSQL. Four web unit tests passed. The deployment settings check used temporary keys. |
| [Chromium](https://github.com/PropheticPowerfulMan/EdenNexus/actions/runs/49625945190) | 24 scenarios passed, including authenticator activation, recovery code reuse rejection, course links and form behaviour. The email verification UI uses a controlled HTTP fixture. Separate Django tests use the test mailbox and a simulated queue. |
| [Dependency and source checks](https://github.com/PropheticPowerfulMan/EdenNexus/actions/runs/49625945148) | Bandit at medium and high severity, pip-audit on API requirements and npm audit passed. These tools do not cover all business logic or infrastructure risks. |
| [Public build and deployment](https://github.com/PropheticPowerfulMan/EdenNexus/actions/runs/49625945091) | 25 HTML pages received CSPs. Public smoke tests passed, with no private API requests. The HTTPS version matched that commit using `node tests/pages/release.mjs`. |

Local checks included the Django suite, migration checks, schema validation, targeted admin and deployment tests, account tests, billing, Academy, TypeScript and Bandit on the database access changes. The first [Pages build](https://github.com/PropheticPowerfulMan/EdenNexus/actions/runs/49623577825) rejected a script policy violation. An older local export reproduced the Zod runtime probe, then returned 404 for its release descriptor. Disabling the probe fixed the policy violation in a clean CI export.

The [first database run](https://github.com/PropheticPowerfulMan/EdenNexus/actions/runs/49623577772) correctly refused the migration owner in a production-mode billing test. The revised test explicitly uses the restricted database role. The [next run](https://github.com/PropheticPowerfulMan/EdenNexus/actions/runs/49625945049) passed the PostgreSQL tests and restored the data. The manifest comparison then stopped on a different rendering of the certificate CHECK constraint. Both observed renderings matched under the revised comparison locally. An altered reason was rejected. The [current PostgreSQL job](https://github.com/PropheticPowerfulMan/EdenNexus/actions/workflows/postgres.yml?query=branch%3Amain) records the final restore result, revision and counts in its run summary after the restricted role check.

See the [service checklist](../operations/service-readiness.md) for outstanding qualification. No live mail, transactions, production records, or production key material were used.

## Earlier local baseline

14 December 2026 · Windows · Node.js 24.14.1 · Python 3.11.9 · SQLite

This evidence applies to the local development build and fictional data. The [backend verification log](../../apps/api/VALIDATION.md) records the command lines, intermediate failures and package upgrades. The [acceptance matrix](acceptance-matrix.md) separates browser checks from the outstanding release requirements.

## Subsequent GitHub checks

The [PostgreSQL integration and restore job](postgres.md) now passes on a disposable runner after correcting a strict schema comparison for an equivalent CHECK expression. Earlier local results below refer to the first development release. See [GitHub Pages](../operations/github-pages.md) for the public export and its separate smoke test.

## Public navigation and installation update

The [deployed build](https://github.com/PropheticPowerfulMan/EdenNexus/actions/runs/49372681172) at c3dffb0 passed all five workflows. The [browser suite](https://github.com/PropheticPowerfulMan/EdenNexus/actions/runs/49372681359) passed 13 scenarios. The [source checks](https://github.com/PropheticPowerfulMan/EdenNexus/actions/runs/49372681181) passed 4 Vitest tests and 57 SQLite tests with three PostgreSQL-only skips. The [PostgreSQL suite and restore](https://github.com/PropheticPowerfulMan/EdenNexus/actions/runs/49372681180) and [dependency and Python scans](https://github.com/PropheticPowerfulMan/EdenNexus/actions/runs/49372681267) passed on the same revision. This evidence concerns a prototype with demonstration data.

On Windows, the web build and TypeScript checks passed. Three targeted Playwright tests passed for French navigation, the persistent desktop rail with an independent mobile drawer, and the sign-in dialog with installation and guide controls. A previous browser run had exposed the registration form clearing newly typed text. The form now resets when changing modes, before the new fields appear. See [display measurements](display-controls.md) and the [compact menu on the deployed site](../screenshots/pages-compact.png).

The HTTPS check downloaded both PDFs and verified their SHA-256 digests against the committed files. Chromium sometimes reports the hover colour for scrollbar pseudo-elements following pointer input. The check verifies both palette values and accepts either corresponding rendered state. During one simulated network loss the previously opened manual remained available instead of the offline library. A repeat passed. The revised check disables the browser HTTP cache through request routing, targets a fresh URL, cuts off the worker's network request and requires the actual cached offline page to come from the service worker. Device installation and physical network loss remain unverified.

## Published prototype

[GitHub Pages deployment](https://github.com/PropheticPowerfulMan/EdenNexus/actions/runs/49350691500) published this [public edition](https://propheticpowerfulman.github.io/EdenNexus/). A fresh headless Chromium session ran node tests/pages/check.mjs --published on the actual HTTPS site. It loaded the signed-out catalogue, checked manifest and worker scope, checked the absence of credential fields, opened the reader, switched between languages, changed page and zoom, opened text mode, verified the 390-pixel layout, opened a nested course and checked the French audio URL. No private API calls were observed. Both downloads matched the committed PDF bytes and SHA-256 digests. No actual operating-system installation was attempted.

The first static build failed because the certificate route had no public parameters. Its sole exported page now explains verification, with no certificate data. The first local browser check detected missing Next.js route prefetch payloads. The build now supplies matching static filenames. A live offline check initially reopened the previously loaded manual from the HTTP cache. A fresh, uncached URL then correctly displayed the offline library. The test now explicitly checks this case.

The first connected browser workflow had an intermittent registration timeout. A repeat passed. After the catalogue export was introduced, the separate standalone browser job reported missing assets even though the published static build passed. CI now starts with the same launcher as local development and checks both the manifest and a PDF before executing the connected browser suite. See [browser workflow history](https://github.com/PropheticPowerfulMan/EdenNexus/actions/workflows/browser.yml) for each exact revision.

## Application checks

| Check | Outcome and scope |
| --- | --- |
| Dependency installation | The original downloads were incomplete. A clean npm lockfile was generated from the workspace manifests. A fresh staging directory installed 125 packages using npm ci. The verified dependencies were used in the workspace. The Django environment passed pip check. |
| Server validation | System checks and migration drift checks passed. Strict OpenAPI generation passed. The [generated schema](../../apps/api/openapi.yaml) is available for review. The development API returned six courses and six heritage entries. |
| Pytest | 57 passed in 52.36 s. Covers access boundaries, owner-only journals, login and CSRF, session revocation, course publication, enrollment and progress, quiz grading, certificates, institution groups, moderation, teacher resources, assistant approval and billing. One invalid checkout validation path failed in an earlier run and was fixed. |
| Frontend units | npm test passed four Vitest tests covering localization, subject grouping, CSRF failure and token refresh for a private request. |
| TypeScript | npm run typecheck passed. Browser tests were type-checked separately. |
| Build and proxy | The first webpack production build succeeded. A readiness probe found a Django trailing-slash redirect loop in the Next proxy. Added the trailing slash to the rewrite destination. A rebuild first encountered a locked standalone folder on Windows. Stopping the preview unlocked it. The subsequent build passed and the standalone preview returned 200 for the homepage, health, course catalogue and CSRF bootstrap. The API responses carried the private and no-store directives. |
| SQLite restore drill | python scripts/verify_sqlite_restore.py passed on the seeded database. It completed an in-memory backup and restore, compared logical data, checked foreign keys and ran the integrity check. No PostgreSQL recovery time or data loss objective has been measured. |
| Local tooling | PowerShell parsed the infrastructure scripts. Compose and all three workflow YAML files parsed using PyYAML in the API virtual environment. The base interpreter lacked PyYAML. Docker was unavailable, so the stack was not started. |
| Browser and visual checks | All 11 Playwright workflows passed in the final run using the standalone build. See the investigation below, the [21 browser captures](../screenshots/) and the [capture log](../screenshots/capture-log.jsonl). |

## Browser investigation

Playwright used one worker, headless Chrome 158, a compiled Next.js application and the Django development server on this computer. Tests used synthetic accounts and the local SQLite database. The development server was restarted between the second and third runs to begin with fresh in-process throttle counters. Rate settings stayed unchanged.

1. Nine of eleven tests passed on the first full run. The campus invitation check matched both the error and the framework's empty route announcement. The mobile test focused the skip link, then tried to click a menu underneath it. Scoped the error assertion to the main region and tested keyboard navigation from the skip link through Tab and Enter. No forced clicks were used.
2. Ten of eleven passed on the second run. Both adjusted checks passed. A recording returned HTTP 206 and showed a duration, but its playback clock did not advance within 20 seconds. The same journey had passed on the previous run. The test now mutes device output and still requires playback time to advance with no media error for both HTTP and offline blob sources. The exact cause of the intermittent stall is unconfirmed. Hardware output quality and final-device compatibility require separate listening checks.

3. The final run of all 11 workflows passed in 4.7 minutes. It exercised the application through the same origin, including the revocation of a second session on the same account, learner actions, ratings, citations, sandbox billing, invalid invitations, French preferences, keyboard recovery from errors and explicit offline audio. The browser test TypeScript check passed. Successful clock movement in a muted browser does not rule out a device-specific fault.

## Visual documents

The original [presentation](../../output/pdf/eden-nexus-project-presentation.pdf) contains 12 pages. The current [illustrated user manual](../../output/pdf/eden-nexus-illustrated-user-manual.pdf) combines French and English editions of 18 pages each. The separate 11-page management manual uses its own Django reader. Use the [generation and verification steps](../presentation/README.md) to check image hashes, dimensions, navigation, language indexes and the separation between the two audiences. See the [generated verification record](../../output/pdf/verification.json) for the presentation and combined manual.

## Local performance observations

The [browser samples](local-performance.json) came from six fresh Chrome 158 contexts on this Windows computer. Three runs per viewport used the standalone Next.js build and Django development server on loopback. No CPU or network throttling was applied. Service workers were blocked. Other verification processes were running on the same host.

| Median | 1440 × 1000 | 390 × 844 |
| --- | ---: | ---: |
| First contentful paint | 816 ms | 724 ms |
| Largest contentful paint | 868 ms | 816 ms |
| Layout shift score | 0.0065 | 0.0426 |
| Course link visible | 2,249.5 ms | 2,254.1 ms |
| Catalogue request | 47.7 ms | 46.7 ms |

The narrow viewport used a desktop browser. Rendering the large hero preceded course discovery by more than a second in these samples. Future checks should measure interaction readiness and catalogue loading on slower physical devices. These measurements do not establish field Core Web Vitals.

The [local HTTP smoke test](local-load.md) made 16 requests with two workers to four public HTML routes. All returned HTTP 200 with the expected application content. Median local latency was 26.82 ms. This small check excludes scripts, media and the API and does not measure concurrent learner capacity.

## Security checks

- npm audit --package-lock-only returned no known advisories in 239 dependencies. The underlying index is time-dependent.
- pip-audit --local initially reported vulnerable dependencies. After upgrades to five packages and compatible supporting packages, the local scan returned no known advisories.
- Bandit found no medium or high severity findings in 3,503 lines. It flagged 242 test assertions and one fixed development key as low severity. The production settings reject this development key. The development environment is unsuitable for real sensitive information.
- Django deployment settings passed a strict check with ephemeral credentials, explicit HTTPS origins, PostgreSQL and Redis settings and HSTS preload enabled. The default intentionally leaves preload disabled, which raises W021. The check did not connect to production infrastructure.
- The institution certificate endpoint was tightened during review so inactive or unrelated members cannot access private-course metadata. Regression coverage passed. Session revocation depends on the index created at login. A migration of existing sessions needs a forced sign-in cutover.

## Outstanding gates

A passing local build cannot establish production readiness. Open gates include live PostgreSQL tenant enforcement, concurrency and restore exercises, managed keys, storage and upload scanning, authentication recovery and MFA, safeguarding, human historical review, external provider qualification, load and resilience testing, full accessibility review, physical-device PWA tests, and deployment and rollback rehearsals. Semgrep, Gitleaks, Trivy, ZAP and external penetration testing have no completed results here. GitHub workflows have not been observed running remotely.

See the [security assessment](../security/assessment.md), [restore guide](../operations/backup-recovery.md), and [browser reproduction guide](../../tests/e2e/README.md).
