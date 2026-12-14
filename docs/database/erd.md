# Database relationships

The Django models and [migrations](../../apps/api/) define the stored schema. These diagrams show the main foreign keys and one-to-one relationships. Names follow Django models. Campus and Teachers Hub each have their own Report model.

## Accounts, courses and practice

```mermaid
erDiagram
    User ||--o{ AccountSession : tracks
    Session ||--o| AccountSession : identifies
    User ||--o{ PrivateJournal : owns
    User o|--o{ AuditEvent : initiates
    Institution o|--o{ Course : owns
    Course ||--o{ Lesson : contains
    Course ||--o| Submission : authored_in_studio
    User ||--o{ Submission : authors
    Submission ||--o{ Question : defines
    User ||--o{ Enrollment : holds
    Course ||--o{ Enrollment : accepts
    Enrollment ||--o{ LessonCompletion : records
    Lesson ||--o{ LessonCompletion : satisfies
    Enrollment ||--o| PracticeAttempt : saves
    Enrollment ||--o| Certificate : earns
```

Email addresses are unique without regard to case. Session metadata uses a separate UUID. Journal titles and bodies are encrypted. The API assigns ownership and omits journal text from audit events.

Unique constraints cover course enrollment per user, lesson position per course and completion per enrollment and lesson. The completion endpoint checks that each lesson belongs to the selected course. An optional practice score covers up to five questions. It does not affect the lesson completion certificate. The browser renders a QR code linking to the verification page.

## Membership, discussions and teaching materials

```mermaid
erDiagram
    User ||--o{ Membership : holds
    Institution ||--o{ Membership : grants
    Institution ||--o{ Invite : admits
    User ||--o{ Invite : issues
    Membership ||--o{ Contribution : authors
    Contribution ||--o{ CampusReport : receives
    User ||--o{ CampusReport : files
    User ||--o{ Mute : selects
    Membership ||--o{ Mute : targets
    Institution o|--o{ Resource : owns
    User ||--o{ Work : owns
    Work o|--o| Resource : publishes
    Work ||--o{ Revision : versions
    User o|--o{ Revision : reviews
    Resource ||--o{ Rating : receives
    User ||--o{ Rating : assigns
    Resource ||--o{ TeacherReport : receives
    User ||--o{ TeacherReport : files
    User o|--o{ TeacherReport : resolves
```

Each user has at most one membership per institution. Invitations store a unique digest, expiry and redemption time. Campus reports are unique per contribution and reporter. For teaching materials, one work can have at most one pending and one approved version. Ratings range from one to five, with one entry per resource and user. An open report is unique per resource and reporter.

## Reading assistants and development billing

```mermaid
erDiagram
    Lesson o|--o| SourceApproval : eligible_edition
    Resource o|--o| SourceApproval : eligible_edition
    User ||--o{ DailyUsage : consumes
    User ||--o{ Checkout : creates
    Checkout ||--o{ WebhookReceipt : settles
    Checkout ||--o| SandboxSubscription : simulates
```

A database check requires exactly one source per approval. A digest binds approval to the edition. Daily usage counts requests and excerpts per user and UTC date. A checkout key is unique per user. The webhook receipt uses the event UUID as its primary key and stores a payload digest. Simulated subscriptions confer no access rights.

HistoricalArticle stores both language editions, evidence type, period, year, source title and URL. It has no separate citation table. Three paired English and French WAV recordings live in the web app. Explicitly saved copies reside in browser IndexedDB.

## Deployment limits

[Local validation](../../apps/api/VALIDATION.md) used SQLite. Verify locking, query performance, tenant policies and encrypted restoration against PostgreSQL before rollout. Row-level security, vector embeddings, protected media entitlements, formal assessments and production invoices remain open.
