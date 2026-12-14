# Navigation and display controls

On desktop, select the panel icon at the start of the top bar to switch between the complete menu and a 76-pixel rail. The logo, links, active destination and display controls stay visible. Hover or focus a link to reveal its name. The choice persists on this browser. On mobile, open the drawer with the menu icon, then dismiss it with the close button, the backdrop, a destination link or Escape. Resizing to a desktop width restores the desktop preference.

On desktop, the light palette uses an emerald scrollbar thumb on ivory. The dark palette and sidebar use gold on deep green. Scrollbars follow the same palette in the user manual, dialogs and scrollable lists. Touch devices and forced-colour modes keep the system's scrolling interface. The exact rendering depends on the browser and operating system.

## Measured responsiveness

A local comparison used the same [Playwright script](../../tests/performance/preferences.mjs) against two compiled builds on the Windows development machine. Each run alternated six on and six off clicks per control. The browser verified each transition. The theme sample measures a change to the root theme attribute, and the low-data sample measures the pressed state. The following values are medians in milliseconds.

| Setting | Click to changed attribute, before | After | Click to next animation frame, before | After |
| --- | ---: | ---: | ---: | ---: |
| Light or dark theme | 12.20 | 0.60 | 38.40 | 31.35 |
| Low data | 14.15 | 2.15 | 33.95 | 24.50 |

See [original samples](preferences-before.json) and [updated samples](preferences-after.json). The test measures browser events, with no CPU or network throttling, and excludes pointer dispatch latency, hardware display output and data transfer savings. Other activity on the machine was uncontrolled. For a fresh check, start the application on port 3000 and run `node tests/performance/preferences.mjs` without a label to print the measurements without replacing these reports.

## En français

Sur ordinateur, utilisez le bouton de la barre supérieure pour réduire ou développer le menu. La barre réduite conserve le logo, les icônes des rubriques et les réglages. Survolez une icône ou placez-y le focus au clavier pour en lire le nom. Ce choix est mémorisé dans le navigateur. Sur mobile, le menu se ferme avec la croix, un appui en dehors du menu, le choix d’une rubrique ou la touche Échap.

Les boutons soleil ou lune et économie de données appliquent immédiatement le réglage choisi. En mode économie, les animations sont limitées et le lecteur ne précharge pas les enregistrements. Sur ordinateur, les barres de défilement utilisent le vert émeraude et l’ivoire en mode clair, l’or et le vert profond en mode sombre. Le menu conserve sa palette vert et or.
