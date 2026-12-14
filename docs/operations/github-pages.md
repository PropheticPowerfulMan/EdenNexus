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

- With the Django environment installed, run `python scripts/export_public_catalog.py`. It recreates the seed in isolation and writes apps/web/public/catalog.json. The public build consumes this reviewed file directly.
- Generate the original screenshot set with [Playwright](../../tests/e2e/README.md). French manual captures have a separate folder and capture script at scripts/capture_manual_fr.mjs.
- Run `python scripts/generate_localized_manuals.py` and then `python scripts/render_manual_pages.py` using the [document dependencies](../presentation/README.md). Commit the two PDFs, both rendered page sets and the text index together. The illustrated reader uses the actual rendered PDF pages, with a separate text mode. It does not depend on a browser PDF plug-in.
- The service worker keeps a small offline shell. Users choose which public recordings to save. For offline manual access, explicitly download the desired PDF. Private data has no offline fallback.

## Guide en français

1. Sur [le prototype](https://propheticpowerfulman.github.io/EdenNexus/), passez de EN à FR avec le sélecteur de langue.
2. Choisissez **Se connecter** puis **Installer EDEN NEXUS**. Si le navigateur ne propose pas de fenêtre automatique, suivez les indications pour votre appareil. Sur iPhone ou iPad, utilisez le menu de partage puis l’option d’ajout à l’écran d’accueil. La disponibilité dépend du navigateur et du système.
3. Ouvrez **Manuel d’utilisation** depuis la fenêtre de connexion ou le menu. Choisissez le français ou l’anglais. **Lire en ligne** ouvre le lecteur, avec accès direct aux chapitres, changement de langue, zoom et mode texte. Les flèches du clavier changent de page. Échap ferme le lecteur.
4. **Télécharger le PDF** conserve le manuel sur votre appareil. Pour une écoute hors ligne, enregistrez séparément les contenus audio depuis Eden Média.
5. L’édition publique ne demande aucun mot de passe. Les inscriptions, les comptes, le journal privé et les certificats nécessitent la plateforme reliée à un serveur Django.
