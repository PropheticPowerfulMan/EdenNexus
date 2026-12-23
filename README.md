# UFALME Group

**Advancing Knowledge - Upholding Truth - Transforming Generations.**

> “The fear of the LORD is the beginning of knowledge.” Proverbs 1:7 (KJV)

Founder and Concept Designer: **LOKALA LOMBOTO Jonathan**

## Where Faith, Knowledge, and Creativity Meet

At UFALME Group, we believe that true education goes beyond the acquisition of knowledge. It develops wisdom, strengthens character, cultivates creativity, and prepares individuals to serve God and humanity.

Grounded in a biblical worldview, we are committed to developing educational resources, publications, and media content that promote truth, academic excellence, critical thinking, moral integrity, and cultural understanding.

We seek to equip present and future generations with the knowledge, values, and perspectives necessary to understand the world, appreciate its rich cultural heritage, and contribute meaningfully to society.

## Public prototype

[Open UFALME Group](https://propheticpowerfulman.github.io/EdenNexus/) · [Read the illustrated manual in English or French](https://propheticpowerfulman.github.io/EdenNexus/manual/)

| English | Français | Path |
|---|---|---|
| Home | Accueil | `/` |
| About Us | À propos | `/about` |
| Education | Éducation | `/education` |
| Publishing | Éditions | `/publishing` |
| Media | Médias | `/media` |
| Projects | Projets | `/projects` |
| Contact | Contact | `/contact` |
| Forum | Forum | `/forum` |

The app retains its `/EdenNexus/` scope. The [African calendar](https://propheticpowerfulman.github.io/EdenNexus/calendar/) includes an annual iCalendar export, sourced country records and a diaspora directory. Public hosting offers discussion questions. The connected site adds moderated posts and reports, invitations and a newsletter with separate opt-ins, a private bookshop and a superuser workspace at `/admin/`. Contact prepares a draft for review. Set the optional public variable `NEXT_PUBLIC_UFALME_CONTACT_EMAIL` at build time to prefill its recipient.

Consultez le [guide de mise en ligne et de configuration du domaine](docs/mise-en-ligne.md), le [calendrier](docs/anniversaries.md), le [forum et les envois](docs/participation.md), la [librairie](docs/bookshop.md) et la [gestion éditoriale](docs/editorial.md). Les comptes, les envois et les ventes nécessitent le serveur connecté. Les références aux associations ne constituent pas des partenariats.

The [English PDF](docs/user-guides/public/eden-nexus-en.pdf) and [French PDF](docs/user-guides/public/eden-nexus-fr.pdf) each have 18 pages, a linked table of contents and 16 screenshots captured at 3840 × 2160. Page 3 shows the same eight sections as the public site. Open the online reader to change language or use text mode. Download a PDF for offline access.

For a deployment with Django, use the connected user guide in [English](apps/web/public/manual/eden-nexus-en.pdf) or [French](apps/web/public/manual/eden-nexus-fr.pdf). Both user guides end with subscription preferences. The administration manual is distributed separately. See [deployment and verification](docs/operations/github-pages.md).

[Manuel en français](https://propheticpowerfulman.github.io/EdenNexus/manual/#guide=fr-1) · [User manual in English](https://propheticpowerfulman.github.io/EdenNexus/manual/#guide=en-1)

## Security and learning update

The [library](docs/library.md) includes bilingual search, resource filters and citation downloads. On the connected server, readers can save bookmarks and encrypted private notes. Password changes and recovery-code renewal end sessions on other devices. The [connected services drill](scripts/check_connected_services.py) checks authentication, mail dispatch and private data using isolated PostgreSQL, Redis, Celery and SMTP services.

The connected app checks email ownership before production self-registration. It supports authenticator setup under **Signed-in devices**, one-use recovery codes and password recovery. Staff must enroll before accessing production administration. The classroom release adds prerequisite checks and certificate revocation. Public Pages includes bilingual learning paths and a script policy generated from the exported HTML. It accepts no account credentials.

Read the [deployment and key rotation guide](docs/operations/service-readiness.md), [account controls](docs/security/identity.md) and [database isolation guide](docs/security/tenants.md) before configuring services. Use a separate database owner for migrations and the restricted runtime role for requests. The development Compose file is for local demonstrations.

## Current milestone

This is a bilingual development build for local use with fictional adult accounts. It uses a Django modular monolith and a Next.js App Router client. The PostgreSQL deployment and external integrations have not been qualified for production.

| Area | Available locally | Important limits |
| --- | --- | --- |
| Academy | Register, sign in, enroll, complete lessons, print and verify a certificate with QR, [publish bilingual courses and practice quizzes](docs/studio.md) | Completion is based on lesson activity. Formal exams and accredited credentials are outside this release. |
| Teachers Hub and Library | [Submit licensed text, version resources, review, rate and report](docs/teachers.md) | No uploaded binary files or protected books |
| Discipleship | Courses and encrypted, owner-only journals | Use fictional content. No age verification, pastoral care or mentorship infrastructure |
| African heritage | Filter by date, browse three research prompts and three cited readings in both languages | Expert review pending. No historical boundaries or archive licensing claims |
| Media | [Three audio lessons in two languages](docs/media.md), transcript, speed, explicit offline saving | Public originals only. No protected video or adaptive delivery |
| Connect and Institutions | [Single-use campus invitations, membership roles, moderation and course totals](docs/campus.md), [PostgreSQL access policies](docs/security/tenants.md) | No direct messaging. Child safeguarding and real deployment permissions still need independent verification. |
| Assistants | [Eight modes for approved-source retrieval](docs/assistants.md), citations, bilingual comparison, daily quota | Local search without a generative model, embeddings or third-party calls |
| Membership | [Signed sandbox billing simulation](docs/billing.md) for cards and mobile money | No funds, paid privileges or production accounts |
| Administration | Superuser workspace at /admin/ on the API origin, homepage editor, book and moderation tools, role management and audit events | Production access review and disaster recovery exercises remain open |

Read the [roadmap](docs/architecture/roadmap.md), [acceptance matrix](docs/testing/acceptance-matrix.md) and [test report](docs/testing/report.md). No live provider credentials are needed.

## Try the learning journey

Open [the local application](http://127.0.0.1:3000) after starting both services. Create a fictional adult account with an unused example.test email and a unique password. Choose **Learning how to learn**, select **Enroll for free**, read the three chapters and mark each one complete. Open **View certificate** to inspect the verification record. The QR code points to the current site, so a phone cannot resolve a laptop’s loopback address.

Switch to French in the header and reopen the course under **Mes formations**. To test offline listening, open **Eden Media** while connected and save a recording. Use the saved audio link before disconnecting. See the [illustrated guide](output/pdf/eden-nexus-illustrated-user-manual.pdf) for the full walkthrough.

## Local prerequisites

- Node.js 24 and npm, with the committed package lock.
- Python 3.11+ for local development; Python 3.12 is used in the container/CI.
- SQLite for the local adapter; PostgreSQL/Redis through Docker Compose for integration.
- Docker Engine with Compose is optional for local use and required for the container instructions.

The selected Django 5.2 LTS line supports the available Python 3.11 host; the latest major framework is not automatically compatible with that host. Apply security patch updates through reviewed dependency changes.

## Run locally on Windows

From the repository root:

```powershell
python -m venv apps/api/.venv
.\apps\api\.venv\Scripts\python.exe -m pip install -r apps/api/requirements-dev.txt
npm ci
$env:DJANGO_ENV = 'development'
$env:DJANGO_DEBUG = 'true'
.\apps\api\.venv\Scripts\python.exe apps/api/manage.py migrate
.\apps\api\.venv\Scripts\python.exe apps/api/manage.py seed_demo
.\apps\api\.venv\Scripts\python.exe apps/api/manage.py runserver 127.0.0.1:8000
```

In a second terminal at the repository root:

```powershell
npm run dev
```

For the compiled local preview, stop the dev server and run `npm run build` followed by `npm start`. On Windows stop the preview before rebuilding so that the standalone output folder is unlocked. The launcher copies public files and static chunks and binds to loopback. Select the account avatar to review and [revoke sessions](docs/sessions.md).

Open [the application](http://127.0.0.1:3000). Keep the same hostname throughout a session. The browser uses /api/v1/ through Next's rewrite to 127.0.0.1:8000. The API health endpoint is [health](http://127.0.0.1:8000/api/v1/health/) and the OpenAPI schema is [schema](http://127.0.0.1:8000/api/schema/).

The seed creates six courses, three open resources, three history research prompts and three cited readings, not privileged users or passwords. Register an account through the interface. The server refuses to boot outside development unless production secrets and explicit PostgreSQL and HTTPS settings are provided. If administration is needed, create your own superuser explicitly:

```powershell
$env:DJANGO_ENV = 'development'
.\apps\api\.venv\Scripts\python.exe apps/api/manage.py createsuperuser
```

Keep development mode local. Set a unique journal encryption key for persistent journal data as documented by the API settings; do not rotate it without a verified data migration.

## Container development

```powershell
.\scripts\initialize-dev.ps1
docker compose build
docker compose up -d db redis
docker compose run --rm api python manage.py migrate
docker compose run --rm api python manage.py seed_demo
docker compose run --rm api python manage.py collectstatic --noinput
docker compose up -d
```

Open [the local gateway](http://localhost:8080). The generated .env contains local secrets and must remain private. The gateway binds loopback only and uses HTTP for development. Do not expose it as a production service. Database/Redis ports are not published. Container runtime validation is recorded separately; Docker was unavailable on the initial development host.

## Validate

```powershell
$env:DJANGO_ENV = 'development'
.\apps\api\.venv\Scripts\python.exe -m pytest apps/api
npm run typecheck
npm test
npm run build
npm run test:e2e
```

Start the compiled preview with npm start in a second terminal before running the browser tests. Use the [Playwright setup guide](tests/e2e/README.md) and check the [test report](docs/testing/report.md). CI source checks are defined in [.github/workflows/ci.yml](.github/workflows/ci.yml). Definitions alone are not proof that CI ran.

## Repository

```text
apps/web/                 Next.js App Router, strict TypeScript, Tailwind
apps/api/                 Django domain apps, DRF, migrations and tests
packages/                 Shared design and configuration boundaries
infrastructure/docker/    Non-root application images
infrastructure/nginx/     Same-origin local reverse proxy
infrastructure/monitoring/ Monitoring rollout requirements
scripts/                  Local secret initialization and database procedures
tests/e2e/                Browser workflow tests
docs/                     Architecture, ERD, security, operations and guides
```

## Documentation

- [Architecture](docs/architecture/overview.md) and [roadmap](docs/architecture/roadmap.md)
- [Database and ERD](docs/database/erd.md)
- [API contract](docs/api/overview.md)
- [Security architecture](docs/security/architecture.md) and [assessment](docs/security/assessment.md)
- [Deployment](docs/operations/deployment.md), [backup/recovery](docs/operations/backup-recovery.md) and [maintenance](docs/operations/maintenance.md)
- [Student](docs/user-guides/student.md), [teacher](docs/user-guides/teacher.md), [administrator](docs/user-guides/administration.md) and [institutional](docs/user-guides/institutional.md) guides
- [French quick start](docs/user-guides/demarrage-fr.md)
- [Project presentation](output/pdf/eden-nexus-project-presentation.pdf), [illustrated manual](output/pdf/eden-nexus-illustrated-user-manual.pdf), [application screenshots](docs/screenshots/) and [regeneration guide](docs/presentation/)
- [Security reporting](SECURITY.md) and [contribution](CONTRIBUTING.md)

The owner must choose a distribution license; the current [license notice](LICENSE) reserves rights pending that decision. Third-party licenses remain applicable.
