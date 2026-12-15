# EDEN NEXUS acceptance evidence

The [December security update](report.md) adds registration email checks, recovery, authenticator enrollment, learning paths, prerequisite enforcement, credential revocation and PostgreSQL row policies. The [service checklist](../operations/service-readiness.md) tracks remaining production gates.

The table below is the historical baseline for the first release. The [deployment guide](../operations/service-readiness.md) covers subsequent account, learning and database changes. A local pass covers only the named workflow, browser or database. The [validation report](report.md) records command outcomes, including failed attempts and security checks.

| Domain | Local workflow | Evidence | Pending production work |
| --- | --- | --- | --- |
| Identity | Session registration, sign-in, logout, CSRF, password rules, throttling and session revocation | Local API and browser checks passed for the tested paths | Recovery, MFA, WebAuthn, verified age and legacy session migration |
| Academy | Public discovery, enrollment, lesson completion, certificate issuance and verification | Local API and browser checks passed for the tested paths | Complete assessment, prerequisites, learning paths and classrooms |
| Instructor studio | Two-language drafts, independent review and publication, archive, server-scored practice | Local API tests passed for the tested paths | Privileged browser walkthrough, assignments, examinations and gradebook |
| Teachers Hub | Rights confirmation, bilingual submissions, version history, review, ratings and reports | Local API and browser checks passed for the tested paths | Secure uploads, malware scanning, projects and portfolios |
| Discipleship | Bilingual learning content, encrypted author-only journals, no staff bypass | Local API and browser checks passed for the tested paths | Consent-driven mentorship, safe prayer communities, ministry programs |
| African Heritage | Date-filtered research prompts, cited readings and evidence categories | Local Chrome workflow passed | Scholarly source review, documented historical claims, archives, map boundaries and expert approval |
| Media | Original bilingual public audio, transcript, speed selection and explicit device download | Local Chrome workflow passed | Protected delivery, transcoding, streaming, captions and provider integration |
| Connect | Private institutional discussion boards, reports and independent review | Local API tests passed for the tested paths | Moderated public community features, safeguarding, verified age and guardian policies, blocking and messaging restrictions |
| Library | Licensed text discovery, resource reading and tenant filtering | Local API and browser checks passed for the tested paths | Protected books, annotations and citation export |
| AI | Eight local keyword modes, source excerpts, content approval, quota and privacy filters | Local API and browser checks passed for the tested paths | pgvector retrieval, approved model provider, safety review, spend controls and evaluation |
| Institutions | Role-based membership, single-use invitations, private access and suspension | Local API and browser checks passed for the tested paths | PostgreSQL direct-access isolation, advanced administration and branding |
| Administration | Django staff access and scoped operational logs | Local API tests passed for the tested paths | Consolidated monitoring, audit review, retention and deletion/export workflows |
| Payments | Local checkout and signed event simulation, coupons, history and replay handling | Local API and browser checks passed for the tested paths | Real card and Mobile Money provider sandbox certification, reconciliation, renewals, refunds and invoices |
| Language | English and French course labels, theme and low-data preferences | Local Chrome workflow passed | Complete bilingual editorial and terminology review, translation administration, additional locales |
| Accessibility | Dialog keyboard operation, error feedback, narrow viewport overflow and menu | Local Chrome workflow passed | Full WCAG 2.2 AA and assistive-technology review |
| PWA | Manifest, icons, worker, no API entries in CacheStorage, offline navigation and saved audio | Local Chrome workflow passed | Physical-device installation matrix, push consent and background sync |
| Operations | Deployment definitions, backup and recovery scripts | See validation report | Live rollout, TLS, monitoring, rollback and isolated restore drill |
| Performance | Local desktop and narrow viewport paint and layout sampling | [Six local samples](local-performance.json) and [HTML smoke run](local-load.md) | Field experience, throttled networks, sustained load and concurrency |
| Documentation | Architecture, database, operations, bilingual user instructions and visual guides | 28 pages rendered and visually reviewed | Refresh captures and guides after each release |

## Executed checks

The browser configuration uses the installed Windows Chrome executable or a Playwright Chromium installation. The workflow in [browser.yml](../../.github/workflows/browser.yml) runs against a disposable test database. Its presence does not establish that a GitHub job has run.

| Date | Check | Environment | Outcome | Limit |
| --- | --- | --- | --- | --- |
| 2026-12-14 | Repository inspection | Windows, empty upstream | Confirmed by implementation team | No existing application to migrate |
| 2026-12-14 | Browser launch and test discovery | Local Headless Chrome 158.0.8127.108, Playwright | Opened a blank page and discovered 11 tests | Preflight only |
| 2026-12-14 | Browser CI definition | Local PyYAML parser | Parsed all 12 workflow steps | No remote run observed |
| 2026-12-14 | Browser test type-check | TypeScript, strict with staged npm dependencies | Passed | Configuration and test source only |
| 2026-12-14 | Presentation layout | Poppler render and visual review | First nine pages passed | Text and diagram pages only |
| 2026-12-14 | API and database | Django, SQLite, Pytest | 57 tests passed | No live PostgreSQL policies or concurrent load exercise |
| 2026-12-14 | Web and browser | Vitest, TypeScript, Next.js, Chrome | 4 unit tests and 11 browser workflows passed on the final run. Build and type checks passed. | See [earlier failures](report.md) and device limitations |
| 2026-12-14 | Screenshot evidence | Local browser and Poppler | 21 application captures, 12 presentation pages and 16 manual pages | Fictional adult accounts and local services only |
| 2026-12-14 | Restore exercise | SQLite database | In-memory restore, integrity, foreign keys and digest passed | PostgreSQL recovery and deployment rehearsal remain open |

## Independent security review targets

These checks guide future independent audits.

- Require valid session and CSRF on every state change. Protect anonymous registration/login against login CSRF too.
- Reject client-controlled role, tenant, owner, publication and completion claims.
- Exclude draft and institutional private content from unrelated users' catalogs and detail/lesson access.
- Make enrollment/completion idempotent. Issue certificates only after server-verified lesson completion.
- Keep journals owner-scoped for staff. Exclude them from generic administration.
- Avoid seeded reusable privileged passwords, secrets in source and real personal data in screenshots.
- Use no-store on sensitive API responses. Keep authenticated data out of the service worker cache.
- Render meaningful errors without internal exception details. Production must disable DEBUG and reject development secrets.
- Block production release on unresolved verified critical/high defects and missing production acceptance evidence.
