# Implementation roadmap

The master specification defines a multi-phase product. A foundation release does not satisfy all final acceptance criteria.

| Phase | Deliverable | Evidence required |
| --- | --- | --- |
| 1 — Foundation | Monorepo, brand, bilingual shell, identity, authorization, database | Runnable app, migrations, permission tests |
| 2 — Educational MVP | Catalog → account → enrollment → lessons → certificate; resource discovery, journals, heritage | API/browser workflows and real screenshots |
| 3 — Community/institutions | Profiles, institutional management, moderation, mentorship, communication | Cross-tenant and minor-safety tests, moderation operations |
| 4 — AI/monetization | Approved-resource RAG, subscriptions, signed webhooks, search | Provider sandbox tests, permissions, idempotency, budgets |
| 5 — Hardening | Accessibility, security, performance, recovery, deployment | Measured tests, restore drill, rollout/rollback evidence |

## Implemented development increments

The first implementation focuses on learning and confidentiality with clearly labeled demonstration content. Exact implemented controls and executed checks appear in the [testing report](../testing/report.md) and acceptance matrix.

The first increment connects accounts to course discovery, enrollment, lesson completion and verification. The second adds bilingual publication and optional practice grading, teacher submissions and reviews, a source-linked timeline, and public audio with offline saving. The third adds institution invitations, roles, discussion moderation and aggregate enrollment counts. A local assistant retrieves approved excerpts. A development-only billing adapter exercises signed event verification and duplicate delivery without charging anyone.

Use the [acceptance matrix](../testing/acceptance-matrix.md) to distinguish these workflows from pending features. The complete production environment, independent accessibility verification, real integrations and restore evidence remain release gates.

## Subsequent implementation

The account module now includes TOTP, recovery codes, a password recovery worker and tracked-session enforcement. Academy adds course links, prerequisite checks and credential revocation. PostgreSQL policies use a dedicated runtime role and actor-scoped transactions. [Deployment procedure and remaining gates](../operations/service-readiness.md).

## Original backlog for reference

1. Validate registration email, recovery delivery, TOTP and shared limits with real infrastructure. Add WebAuthn and review privileged audit events and legacy account ownership.
2. Full assignment marking, exams, prerequisites, learning paths and certificate revocation.
3. Private object storage, upload quarantine, malware scanning and authorized delivery.
4. PostgreSQL tenant policy, direct database-path tests and representative query analysis.
5. Protected media and authorized offline storage with transcripts/subtitles.
6. Consent-driven communities after minor-safety and moderation operations are verified.
7. Permission-filtered semantic retrieval and external provider sandbox validation, reconciling webhook retries and audit events.
8. Production restore, load, accessibility and adversarial validation.

Every increment needs an observable workflow, negative tests, migration/configuration documentation and translated interface copy. External credentials belong in a secret manager. Report commands, environment, outcomes and uncertainty honestly.
