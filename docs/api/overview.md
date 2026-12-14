# API guide

Use the base path `/api/v1/`. The [generated OpenAPI document](../../apps/api/openapi.yaml) is also available at `/api/schema/`. Some responses use generic object schemas. The linked domain guides and tests describe their fields and boundaries.

## Sessions

Fetch `GET auth/csrf/` with same-origin cookies. Send the returned `csrfToken` as `X-CSRFToken` on browser writes, including registration and login. Refresh the token after authentication because Django rotates it. Registration accepts `email`, `password`, `display_name` and `locale` (`en` or `fr`). The minimum password length is 12 characters.

| Method | Relative route | Behavior |
| --- | --- | --- |
| POST | `auth/register/`, `auth/login/`, `auth/logout/` | Create an account, establish a session or invalidate it |
| GET | `auth/me/`, `sessions/` | Current account or paginated device labels and expiry times |
| POST | `sessions/{id}/revoke/`, `sessions/others/` | [Revoke other sessions](../sessions.md). Use the public session UUID, never the cookie. |
| GET | `health/` | Process status only |

## Courses and resources

| Method | Relative route | Behavior |
| --- | --- | --- |
| GET | `courses/`, `courses/{slug}/` | Published bilingual lessons and current learner progress, subject to institution membership |
| POST | `courses/{slug}/enroll/` | 201 for new enrollment, 200 on replay |
| POST | `courses/{slug}/lessons/{id}/complete/` | Idempotent completion for an enrolled learner |
| GET | `learning/` | Current account's visible enrollments and completion counts |
| GET | `certificates/{id}/` | Verify completion without learner identity. Private courses require active institution membership. |
| GET, POST | `studio/`, `studio/practice/{slug}/` | [Course drafts and review queues](../studio.md) or enrolled learner practice. GET practice returns 204 if no quiz exists. |
| PUT, POST | `studio/{course_id}/` | Replace an eligible draft or submit a workflow action |
| GET | `resources/`, `heritage/` | Visible teaching materials or published research prompts and sourced readings |
| GET, POST | `teachers/` | [Teaching materials](../teachers.md), version drafts, pending reviews or reports according to permission |
| POST | `teachers/{id}/{action}/` | Use a revision ID for submit/review, resource ID for rate/report, report ID for resolve |
| GET, POST | `journals/` | List or create the authenticated owner's entries |
| GET, PUT, PATCH, DELETE | `journals/{id}/` | Owner-only entry operations |

Catalog pages contain `count`, `next`, `previous` and `results`. Courses support `search` and `category`. Resources support `search` and `kind`. The web client renders certificate QR codes and serves [public audio](../media.md) separately.

## Campus and local adapters

| Method | Relative route | Behavior |
| --- | --- | --- |
| GET | `campus/` | List active memberships |
| POST | `campus/join/`, `campus/{id}/invitations/` | Redeem or issue a one-time [campus invitation](../campus.md) |
| GET, POST | `campus/{id}/` | Read the scoped board or submit a contribution for review |
| POST | `campus/{id}/members/{member_id}/`, `campus/{id}/posts/{post_id}/` | Change local membership or moderate, report, mute or withdraw a contribution |
| GET, POST | `assistants/` | Read remaining quota or [search](../assistants.md) with `mode`, `locale`, `query`. Returns up to three passages or `insufficient_evidence`. |
| GET, POST | `billing/` | List [sandbox](../billing.md) plans and history, or create a simulated checkout with an idempotency UUID |
| POST | `billing/{id}/simulate/`, `billing/webhook/` | Simulate payment outcome or receive a signed development event |

The sandbox webhook authenticates the timestamp and raw request body using an HMAC signature, independently of browser cookies. Sandbox routes return 404 outside development. No card numbers or mobile money credentials are accepted.

## Errors and storage

Handle 400 for validation, 403 for missing session, permission or CSRF failure, 404 for unavailable records and 429 for limits. A private record can return 404 without disclosing its existence. Keep API responses out of persistent browser caches. The [validation record](../../apps/api/VALIDATION.md) describes local checks.
