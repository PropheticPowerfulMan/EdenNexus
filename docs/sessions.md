# Signed-in devices

Open `/sessions` after signing in. The current session appears first. Review each device type, sign-in time and expiry. Device types are estimates based on browser hints. A single physical device can have several browser sessions. Select **End session** and confirm to remove one other sign-in, or select **Sign out all other devices** to remove every other tracked sign-in on the account. Use the main **Sign out** control for this browser.

Revocation removes the server-side authentication record. The next authenticated request from an affected browser will be denied. Information already displayed in a tab is not remotely erased. Password reset, multifactor authentication and device attestation are separate controls.

## Français

Après connexion, ouvrez `/sessions`. La session actuelle apparaît en premier. Vérifiez le type d’appareil, l’heure de connexion et l’expiration. Le type d’appareil est une estimation et un appareil peut contenir plusieurs sessions. Choisissez **Fermer la session** pour déconnecter une autre session ou **Déconnecter les autres appareils** pour fermer toutes les autres connexions suivies de ce compte. Confirmez votre choix. Pour quitter la session actuelle, utilisez la commande principale de déconnexion.

La révocation prend effet dès la requête authentifiée suivante sur l’appareil concerné. Elle ne peut pas effacer à distance les informations déjà affichées.

## Server behavior

Django authentication emits a login signal for registration, ordinary sign-in and administration. The session index records an opaque UUID, owner, creation time, coarse device class and a one-to-one reference to the database session. Querysets start from the authenticated owner. They exclude expired sessions and never enumerate or decode the entire session table. No IP address or raw user-agent value is retained in this index. Session cookie values and encoded payloads are absent from the API and audit events. Single-device audit events reference the public UUID.

| Request | Result |
|---|---|
| GET `/api/v1/sessions/?page=1` | Up to ten tracked sessions, current session first, with sign-in and expiry timestamps. |
| POST `/api/v1/sessions/<uuid>/revoke/` | Ends another active session belonging to this account. Current, absent and unrelated handles return 404. |
| POST `/api/v1/sessions/others/` | Ends other tracked sessions for this account. A repeated request with no remaining targets succeeds without another audit event. |

All controls use same-origin session authentication. Both POST endpoints require CSRF protection and accept an empty body. No staff override is provided.

Session tracking requires Django’s database session backend. Logout and session deletion cascade to index records. Run Django’s `clearsessions` maintenance command regularly to remove expired rows. Sessions created before this migration have no index row, so revocation covers only tracked sessions. Plan an explicit session cutover when upgrading an existing deployment. An independent cache-only or signed-cookie session backend would require a different revocation strategy.
