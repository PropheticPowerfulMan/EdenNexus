# Navigation and display controls

On phones, tablets and touch screens the top bar stays visible as the page scrolls. Where available, search stays with it. The thin green and gold line shows your position on this page. No reading history is saved. The close button stays at the top when the drawer scrolls. Tab and Shift+Tab move within the open drawer. Dismissing it returns focus to the menu button without losing your place.

Buttons respond at the point of contact or centrally when activated by keyboard. To disable the extra motion, enable reduced motion in your system settings or turn on data saver in the menu. Neither option changes the available destinations.

On desktop, select the panel icon at the start of the top bar to switch between the complete menu and a 76-pixel rail. The logo, links, active destination and display controls stay visible. Hover or focus a link to reveal its name. The choice persists on this browser. On mobile, open the drawer with the menu icon, then dismiss it with the close button, the backdrop, a destination link or Escape. Resizing to a desktop width restores the desktop preference.

Horizontal and vertical scrollbars use an emerald thumb on light surfaces and gold on deep green. The manual, dialogs and lists use the same theme on mouse, touch and hybrid devices. The offline library reads the saved theme. Forced colours and some system overlays retain their native appearance.

The reader keeps the current illustration visible while it decodes the next one. The scroll area retains its height and keyboard focus. Zoom is preserved and a completed page turn starts at the top left. Adjacent illustrations preload only when data saving is off. Failed images fall back to selectable text with a retry action.

The Playwright scenarios in [manual transitions](../../tests/e2e/manual-transitions.spec.ts) cover slow downloads, delayed decoding, rapid changes and image errors. The [Pages check](../../tests/pages/check.mjs) also holds a response and compares the reader dimensions, document position and visible image width across the page turn. At 125% zoom it exercises both axes and switches themes with the reader open.

## Measured responsiveness

A local comparison used the same [Playwright script](../../tests/performance/preferences.mjs) against two compiled builds on the Windows development machine. Each run alternated six on and six off clicks per control. The browser verified each transition. The theme sample measures a change to the root theme attribute, and the low-data sample measures the pressed state. The following values are medians in milliseconds.

| Setting | Click to changed attribute, before | After | Click to next animation frame, before | After |
| --- | ---: | ---: | ---: | ---: |
| Light or dark theme | 12.20 | 0.60 | 38.40 | 31.35 |
| Low data | 14.15 | 2.15 | 33.95 | 24.50 |

See [original samples](preferences-before.json) and [updated samples](preferences-after.json). The test measures browser events, with no CPU or network throttling, and excludes pointer dispatch latency, hardware display output and data transfer savings. Other activity on the machine was uncontrolled. For a fresh check, start the application on port 3000 and run `node tests/performance/preferences.mjs` without a label to print the measurements without replacing these reports.

## En français

Sur téléphone, tablette et écran tactile, la barre supérieure reste visible pendant le défilement. La recherche reste à portée de main sur les pages qui la proposent. Le trait vert et or indique votre position dans la page, sans enregistrer votre historique. La croix reste accessible en haut du menu. Les touches Tab et Maj+Tab parcourent les commandes du volet. Fermez-le avec Échap pour retrouver le bouton du menu sans perdre votre position de lecture.

Une onde apparaît au point de contact ou au centre du bouton si vous utilisez le clavier. Pour désactiver les animations, activez la réduction des mouvements dans les réglages du système ou le mode économie de données du menu. Les mêmes rubriques restent accessibles.

Le lecteur garde la page affichée jusqu’à ce que la suivante soit prête. Le zoom est conservé. En cas d’échec, le texte reste lisible et le bouton **Réessayer** relance le chargement. Le mode économie de données désactive le préchargement des pages voisines. Les barres verticales et horizontales suivent le thème, sauf lorsque le système impose son propre affichage.

Sur ordinateur, utilisez le bouton de la barre supérieure pour réduire ou développer le menu. La barre réduite conserve le logo, les icônes des rubriques et les réglages. Survolez une icône ou placez-y le focus au clavier pour en lire le nom. Ce choix est mémorisé dans le navigateur. Sur mobile, le menu se ferme avec la croix, un appui en dehors du menu, le choix d’une rubrique ou la touche Échap.

Les boutons soleil ou lune et économie de données appliquent immédiatement le réglage choisi. En mode économie, les animations sont limitées et le lecteur ne précharge pas les enregistrements. Sur ordinateur, les barres de défilement utilisent le vert émeraude et l’ivoire en mode clair, l’or et le vert profond en mode sombre. Le menu conserve sa palette vert et or.
