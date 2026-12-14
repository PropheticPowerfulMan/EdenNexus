# Audio lessons

Open /listen, choose a topic and use the standard audio controls. Select the speed to slow down or speed up playback. Switching between topics preserves the position in the current open player. A language change selects the other recording. The transcript is displayed beneath the player. Low data mode sets audio preload to none.

The six WAV recordings contain only the three original bilingual scripts in apps/web/src/lib/episodes.json. The checked-in files work without a speech service. The optional Windows script scripts/narrate-demo.ps1 uses the locally installed Zira and Hortense voices. Review distribution rights for any production voice and replace the development recordings with approved masters before release.

## Explicit offline access

Saving a recording places a public audio Blob, its title and its transcript in the eden-public-audio IndexedDB database. On the same device, the offline page at /offline.html lists saved recordings, plays them without a connection and supports removal. This data is intentionally public and shared across users of the browser. Signing out clears the authenticated session and application queries. It does not erase these public downloads or language and appearance preferences.

Only the offline page, its script and brand icons are precached. The worker bypasses API requests and never caches rendered account pages or streams. No background replay of private actions is attempted. Protected media, provider authentication, transcoding, HLS/DASH, CDN signing and expiring device authorizations remain outstanding.

## Guide en français

Ouvrez /listen, choisissez un sujet et utilisez le lecteur. Vous pouvez régler la vitesse et lire la transcription. Le changement de langue sélectionne l’autre enregistrement. Le mode économie désactive le préchargement audio.

Pour écouter sans réseau, sélectionnez « Enregistrer hors ligne ». La page /offline.html permet d’écouter ou de supprimer les copies. Ces enregistrements publics sont accessibles à toute personne utilisant le même navigateur et restent disponibles après déconnexion. Les journaux, réponses privées et sessions ne sont pas enregistrés par cette fonction.
