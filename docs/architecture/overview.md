# EDEN NEXUS architecture

**LOKALA LOMBOTO Jonathan**, Founder and Concept Designer  
Educate the Mind. Transform the Soul. Restore the Identity.

## Request flow

The modular monolith has one Next.js App Router client and one Django REST API. Local browser requests use relative URLs and Next forwards `/api/` to Django. The Compose configuration routes these requests through Nginx. Django authenticates sessions, checks permissions and scopes queries to the requesting account.

```mermaid
flowchart LR
    Browser[Browser or installed PWA] --> Web[Next.js]
    Web -->|Local API rewrite| API[Django REST Framework]
    Browser -->|Compose entry point| Proxy[Nginx]
    Proxy --> Web
    Proxy -->|API and admin| API
    API --> DB[(SQLite locally)]
    API -. Compose .-> Postgres[(PostgreSQL)]
    API -. configured cache and broker .-> Redis[(Redis)]
    Redis -. task transport .-> Worker[Celery]
    Browser -->|User saves public audio| Local[(IndexedDB)]
```

Redis, PostgreSQL and the worker are configured deployment paths. Local tests used SQLite and an in-memory cache. Channels has an in-memory layer. Live messaging, media jobs, vector search and shared workload behavior still require implementation or validation.

## Domain ownership

| Area | Current behavior | Remaining scope |
| --- | --- | --- |
| Identity and administration | Private profiles, Django permissions, [session listing and revocation](../sessions.md), selected audit events and Django admin | Recovery, MFA, comprehensive privileged-action audit |
| Academy | [Studio](../studio.md) authors bilingual courses with independent review. Learners enroll, complete lessons, take optional practice and verify certificates by QR or link. | Assignments, exams, learning paths and institutional authoring |
| Teachers and library | [Teachers Hub](../teachers.md) manages licensed revisions, review, ratings and reports. Library serves published texts subject to membership. | Scanned uploads, protected books and annotations |
| Discipleship and heritage | Courses and encrypted personal reflections. Heritage includes three research prompts and three sourced sample readings. | Safeguarded mentoring, expert validation, maps and oral archives |
| Institutions and Connect | [Campus](../campus.md) supports expiring invitations, membership management, moderated discussions, reports, mutes and aggregate counts. | Age assurance, safeguarding operations, verified invitations and messaging |
| Media | [Audio player](../media.md) offers three locally narrated demo scripts in English and French with transcripts, playback speed and explicit offline saves. | Approved masters, signed access, transcoding and streaming |
| Assistants | [Eight modes](../assistants.md) use local keyword search over approved, visible editions with daily limits. | Generative models, pgvector, provider safeguards and cost controls |
| Billing | [Local sandbox](../billing.md) simulates payment methods, subscriptions, one-time gifts, coupons, signatures and replay handling. | Payment providers, actual entitlements, reconciliation and invoices |

## Boundaries

Global catalog entries require publication. Institutional visibility also requires active membership. A campus teacher role is separate from global authoring permissions. Studio and Teachers Hub enforce independent reviewers through their APIs. Direct access to Django admin must stay restricted.

English and French content fields travel together. Interface translations live in source. Centralized translation review and additional locales remain open. The service worker precaches the offline page, its script and icons. Saved public audio persists across sign-outs on the device. Authenticated responses and journals stay outside that cache.

Consult the [API guide](../api/overview.md), [database relationships](../database/erd.md), [security assessment](../security/assessment.md) and [validation record](../../apps/api/VALIDATION.md). Production deployment still requires verified database isolation, TLS, secret management, monitoring, recovery exercises and operational review.
