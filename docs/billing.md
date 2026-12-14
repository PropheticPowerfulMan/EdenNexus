# EDEN membership sandbox

The checkout at `/billing` is for local testing. All prices are fictional USD amounts. A simulation can never process real funds, grant a Django permission, enroll someone in a course, change institutional access or upgrade a real service. The API returns 404 outside development, even if a test signing key has been configured. Set `DJANGO_ENV=development` only in the development environment.

## Try the workflow

1. Sign in with a fictional account. Open the membership page. Choose a 30-day plan, a one-time donation or a sponsorship. Select the card or Mobile Money simulation. Neither option collects a phone number or payment credentials.
2. For a subscription, optionally select the EDEN-DEMO test coupon. The server applies a 20% discount to its own price. Choose **Prepare simulation** and review the amount.
3. Select **Simulate success** or **Simulate failure**. A successful subscription produces a sandbox status record with a 30-day expiry. Failed checkouts, donations and sponsorships do not change the simulated membership. The free tier remains accessible.
4. Browse **Simulation history**. Open a row to inspect the reference, amount and status or return to an unfinished checkout. Only the signed-in account can see its history.

## Guide en français

1. Connectez-vous avec un compte fictif et ouvrez `/billing`. Les tarifs affichés sont fictifs. Aucun débit réel n’est possible. Ne saisissez ni coordonnées bancaires ni numéro de téléphone.
2. Choisissez une formule de 30 jours, un don ou un parrainage. Sélectionnez Carte ou Mobile Money. Pour un abonnement, le code de test EDEN-DEMO applique une réduction de 20 %.
3. Cliquez sur **Préparer la simulation** et vérifiez le montant calculé par le serveur. Choisissez **Simuler un succès** ou **Simuler un échec**.
4. Ouvrez une ligne de l’historique pour consulter le résultat ou reprendre une simulation en attente. Les simulations ne modifient aucun droit d’accès.

## Adapter and checks

The base route is `/api/v1/billing/`. Session endpoints require authentication and the standard CSRF header on POST.

| Method | Path | Behavior |
|---|---|---|
| GET | `?page=1` | Current sandbox tier, synthetic plans, expiry and one page of owner-only history. |
| POST | `./` | Accepts a plan code, payment method (`card` or `mobile_money`), browser-generated UUID `idempotency_key` and optional `coupon`. Unknown fields are rejected. A repeated key with identical input returns the existing checkout. |
| POST | `<checkout UUID>/simulate/` | Accepts `outcome` of `paid` or `failed` for an owned checkout. The server generates a signed sandbox event and uses the same verifier as the webhook. |
| POST | `webhook/` | Accepts only authenticated provider events via the sandbox HMAC protocol described below. Session credentials confer no authority here. |

The optional `EDEN_SANDBOX_WEBHOOK_KEY` must be an independent, randomly generated test secret of at least 32 bytes, provided exclusively to the server and authorized test sender. Without it the adapter uses a random, per-process key and the in-process simulation works without configuration. Never reuse the application secret or journal key. Shared-key webhook testing across processes needs a consistent test key. No secret is sent to the browser.

The sandbox protocol uses `X-Eden-Timestamp` as Unix seconds and `X-Eden-Signature` as the hexadecimal HMAC-SHA256 of the ASCII timestamp, a period and the exact raw JSON bytes. Events include UUID fields `event_id` and `checkout_id`, `outcome`, `amount_minor`, `currency` and `payment_method`. The verifier rejects absent, invalid or stale signatures, timestamps more than five minutes in either direction, and mismatched order details. Receipt creation and order settlement share one transaction and a row lock. Duplicate deliveries cannot multiply subscriptions. Event IDs reused with another payload are rejected. Logs store references and decisions only. There is no stored webhook body or raw payment credential.

## Remaining production work

Implement separately approved provider adapters for card and African Mobile Money platforms using each provider’s documented authentication scheme. Provider credentials, reconciliation, refunds, taxes, legal invoices, scholarships, renewals, cancellation, entitlement policy, revenue reporting and production payment operations are outside this simulation. Verify provider test environments and operational controls before any release. The included adapter stays disabled outside development.
