# EDEN NEXUS on GitHub Pages

[Open the public prototype](https://propheticpowerfulman.github.io/EdenNexus/) · [Read the manual](https://propheticpowerfulman.github.io/EdenNexus/manual/) · [Français](#guide-en-français)

## Scope

The public build uses the same Next.js components as the connected platform. It has a fixed repository prefix and an anonymous catalogue generated from an isolated, empty in-memory database populated by the demonstration seed. Only public lessons, teaching materials, cited readings, audio, installation tools and documentation belong on this host. The static client sends no requests to Django. The sign-in dialog explains the limit and offers the install button and guide. It accepts no credentials. There are no published private certificate identifiers.

Use the [server instructions](../../README.md) to run the connected edition on a separate trusted origin. Do not put session tokens, student data, signed media links, original databases or private uploads in the export. Other projects on the same GitHub Pages host share a browser origin. Scope isolates worker navigation and cache names, but it cannot provide a separate security boundary for authenticated applications.

## Release procedure

The [Pages workflow](../../.github/workflows/pages.yml) runs on main when the web app, its dependencies, the verification script or the workflow changes. A manual dispatch also works. GitHub Pages must use GitHub Actions as its publishing source. Configure the repository environment to permit deployment from main. Only the tested apps/web/out directory goes into the Pages artifact. GitHub receives no application secrets from this build.

For a local release check, install the root dependencies, use Node.js 24 and install Playwright Chromium if no compatible Chrome is present. Stop any process using the existing Next standalone build. Run in PowerShell from the repository root.

```powershell
$env:EDEN_PAGES = 'true'
npm run build
node scripts/prepare-pages.mjs
node tests/pages/check.mjs
Remove-Item Env:EDEN_PAGES
```

The check starts a temporary loopback server under /EdenNexus/, visits both manual languages and a nested course, verifies downloaded PDF bytes, checks the worker scope and offline page, and rejects private API traffic. After publication, run `node tests/pages/check.mjs --published` against this repository's fixed public URL. Rebuild with EDEN_PAGES unset before starting the connected edition. To roll back, revert the relevant application commit through normal review and republish the resulting tested build. Verify both editions of the manual again.

## Refreshing public resources

### Required application updates

The Pages export places a small, CSP-hashed recovery script ahead of Next.js. If a same-origin JavaScript chunk fails before the interface starts, it retries with a fresh URL. On a second failure or after 25 seconds without application startup, the page offers a bilingual retry action. It never enters an automatic page reload loop. The Pages service worker also checks that the browser can read a successful script response through its last byte before passing it on. This covers compressed responses that fail after an HTTP 200. The worker restricts this handling to static application scripts under the project path and keeps them out of its offline cache.

While the dialog is open, the client continues to check for a superseding version. A confirmation in another tab dismisses it only when that tab and the local bundle run the same release. A reload request is bound to the initiating tab and expires after ten minutes. A copied URL alone cannot confirm an update.

Public guide files carry a build identifier so an installed app can fetch the latest edition. After deployment, the workflow checks the live reader index, both PDF files and all 24 page images against the repository. The browser suite follows every documented menu destination in English and French with expanded, collapsed and mobile navigation. Reader bookmarks such as [the menu chapter](https://propheticpowerfulman.github.io/EdenNexus/manual/#guide=en-3) encode only the page, language, text mode and zoom in the URL fragment.

Each build emits an app-version.json manifest. The client checks it on startup, on return to the foreground or network and every minute while visible. **User manual → Check for updates** runs the same check on demand and shows the first eight characters of the running version. GitHub builds derive the identifier from the commit and scope. Local builds use web inputs. Rollbacks therefore trigger the same update procedure. Keep the manifest, worker and site in one release. Reverse proxies must forward manifest queries without caching them.

The dialog has no dismissal action. A one-time two-minute window lets someone finish an edited form. In-flight API writes prevent an update. The user must confirm any remaining edits before proceeding. The updater never copies typed values into a draft. It checks the network again, updates only the matching worker and reloads the current URL once on request. A failed update offers a retry. This is a client compatibility control. The API remains responsible for access control.

The client compares a valid release with both the running bundle and the release last confirmed in this browser under this application path. On the first visit it records the current release without prompting. An existing installation can be recognized by its EDEN worker or standalone mode. The first migration on Pages also recognizes a saved EDEN language preference from before startup. Returning to a new version requires confirmation even when the new code loaded while the app was closed. The client records acceptance after a matching reload. This state stores release identifiers only. Blocking or clearing browser storage can prevent recognition of previous visits.

An unavailable or malformed manifest alone never triggers an update. The browser checks in tests/e2e/updates.spec.ts and tests/pages/check.mjs cover active sessions and relaunches. To verify an actual publication, run `node tests/pages/restart.mjs before` on the old release, publish, then run `node tests/pages/restart.mjs after`. The separate test profile under tmp/pages-restart uses the live site, closes without confirming once, confirms on restart and reopens to check for repeat prompts. Keep this profile out of Git.

- With the Django environment installed, run `python scripts/export_public_catalog.py`. It recreates the seed in isolation and writes apps/web/public/catalog.json. The public build consumes this reviewed file directly.
- For the public edition, capture both languages with `node scripts/capture_public_manual.mjs`. The default target is the public site. To document an upcoming change, point `EDEN_PUBLIC_PREVIEW` at a local static export served under `/EdenNexus/`. Review the navigation and instructions in `scripts/generate_public_manual.py`, then run `python scripts/generate_public_manual.py` with the [document dependencies](../presentation/README.md). Commit the screenshots and checksums in [public-manual](../screenshots/public-manual/) together with both PDFs, the WebP pages and the text index in [public](../user-guides/public/).
- `scripts/prepare-pages.mjs` replaces the guide assets in the static export only. The Pages test compares the seven actual navigation links, in order, with the guide and screenshot records in each language. It checks the rendered menu examples and both downloaded PDFs against the repository. Run this check before publishing any navigation change.
- For the connected edition only, capture the [Playwright examples](../../tests/e2e/README.md) and run `node scripts/capture_manual_fr.mjs`, `python scripts/generate_localized_manuals.py` and `python scripts/render_manual_pages.py`. The 18-page manuals in apps/web/public/manual describe the server-backed application.
- The service worker keeps a small offline shell. Users choose which public recordings to save. For offline manual access, explicitly download the desired PDF. Private data has no offline fallback.

## Guide en français

Un lien direct vers [les sept rubriques du manuel](https://propheticpowerfulman.github.io/EdenNexus/manual/#guide=fr-3) ouvre la page 3. L’adresse conserve la page, la langue du guide, le mode texte et le zoom après une mise à jour. Vous pouvez l’ajouter aux favoris. Un autre onglet qui utilise déjà la même version reconnaît votre confirmation sans se recharger. Un onglet qui exécute encore l’ancienne version doit être actualisé.

Dans **Manuel d’utilisation**, choisissez **Vérifier les mises à jour**. Si une version attend votre confirmation, choisissez **Mettre à jour**. La page en cours se rouvre et le numéro de version apparaît dans le manuel. Si le navigateur indique **Application à jour**, aucune autre confirmation n’est attendue. Les PDF téléchargés restent des copies locales. Utilisez **Télécharger le PDF** pour récupérer la nouvelle édition.

Le manuel public de 12 pages reprend les sept rubriques visibles sur GitHub Pages. La page 3 présente le menu complet, la page 5 sa version réduite et la page 11 le volet sur téléphone. Les cours se trouvent dans **Découvrir**. Le guide de 18 pages concerne la plateforme connectée à Django.

1. Sur [le prototype](https://propheticpowerfulman.github.io/EdenNexus/), passez de EN à FR avec le sélecteur de langue.
2. Choisissez **Se connecter** puis **Installer EDEN NEXUS**. Si le navigateur ne propose pas de fenêtre automatique, suivez les indications pour votre appareil. Sur iPhone ou iPad, utilisez le menu de partage puis l’option d’ajout à l’écran d’accueil. La disponibilité dépend du navigateur et du système.
3. Ouvrez **Manuel d’utilisation** depuis la fenêtre de connexion ou le menu. Choisissez le français ou l’anglais. **Lire en ligne** ouvre le lecteur, avec accès direct aux chapitres, changement de langue, zoom et mode texte. Les flèches du clavier changent de page. Échap ferme le lecteur.
4. **Télécharger le PDF** conserve le manuel sur votre appareil. Pour une écoute hors ligne, enregistrez séparément les contenus audio depuis Eden Média.
5. L’édition publique ne demande aucun mot de passe. Les inscriptions, les comptes, le journal privé et les certificats nécessitent la plateforme reliée à un serveur Django.
6. Si la fenêtre **Mise à jour obligatoire** apparaît, choisissez **Mettre à jour**. L’application revient à la même page. Si vous étiez en train de remplir un formulaire, **Terminer ma saisie** vous laisse deux minutes pour sauvegarder votre travail. Les données non enregistrées peuvent être perdues pendant le rechargement. En cas de coupure, rétablissez la connexion puis choisissez **Réessayer**. Une application déjà à jour ne demande rien.
