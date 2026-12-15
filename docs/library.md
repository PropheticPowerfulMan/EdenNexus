# Digital library

In the public catalogue, choose a resource type or search in English and French. Open the document and use **Export citation (.ris)** to download its reference. The export includes the localized title, language, listed author and licence when available. It contains no private annotations or reading history. Review the metadata before using a reference in a publication. The current catalogue contains demonstration resources.

Dans le catalogue public, filtrez par type de ressource ou recherchez en anglais et en français. Ouvrez la ressource et choisissez **Exporter la référence (.ris)**. Le fichier contient le titre, la langue et, si disponibles, l’auteur et la licence. Les annotations privées en sont exclues. Vérifiez les métadonnées avant publication. Le catalogue actuel présente des contenus de démonstration.

## Reader guide

Sign in to the connected application and open **Digital library**. Use **Add bookmark** on a resource, then **Bookmarks** to find saved titles. Open **Read resource** to read the licensed text and write a **Private note**. Choose **Save note** before closing. Each resource supports one note of up to 5,000 characters. Use **My notes** to find annotated resources. Searches match titles and descriptions in both languages, plus author names. They never search personal notes.

**Remove bookmark** leaves the note intact. **Delete note** asks for confirmation and leaves the bookmark intact. Once both have been removed, the personal entry is deleted. If another session changes an entry, copy your unsaved draft somewhere private before loading the latest version. Drafts are held in memory. Closing the tab or signing out can discard unsaved text.

Only published resources you currently have permission to read are available. Losing institution membership or publication access hides an entry until access returns. The public GitHub Pages prototype offers reading without private accounts, bookmarks or notes.

## Guide de lecture

Connectez-vous à l’application reliée au serveur et ouvrez **Bibliothèque**. Utilisez **Ajouter aux favoris** sur une ressource puis **Favoris** pour la retrouver. Choisissez **Lire la ressource** pour lire le texte sous licence et rédiger une **Note privée**. Cliquez sur **Enregistrer la note** avant de fermer. Chaque ressource accepte une note de 5 000 caractères maximum. **Mes notes** regroupe les ressources annotées. La recherche porte sur les titres et les descriptions dans les deux langues ainsi que sur les auteurs. Les notes restent exclues de la recherche.

**Retirer des favoris** conserve la note. **Supprimer la note** demande confirmation et conserve le favori. Quand vous enlevez les deux, l’entrée personnelle est supprimée. Si une autre session a modifié votre note, copiez votre brouillon dans un espace privé avant de charger la dernière version. Les brouillons restent en mémoire et peuvent être perdus à la fermeture de l’onglet ou à la déconnexion.

Vous avez accès aux ressources publiées que vous êtes autorisé à consulter. Si votre adhésion à l’établissement prend fin ou si la ressource est dépubliée, la note et le favori deviennent inaccessibles jusqu’au rétablissement des droits. Le prototype public sur GitHub Pages permet la lecture sans compte, sans favoris ni notes privées.

## Connected API

All routes below use the existing Django session. Send the CSRF token on writes. Responses are private and marked `no-store`.

| Request | Behaviour |
| --- | --- |
| `GET /api/v1/library/?filter=all&page=1` | Paginated cards with bookmark and note indicators and an opaque revision. Use `filter=saved`, `filter=notes` or `search` for narrower results. No note text is returned. |
| `GET /api/v1/library/<resource_id>/` | Returns the resource, personal bookmark state, optional annotation and revision. |
| `PATCH /api/v1/library/<resource_id>/` | Requires the last revision and at least one of `bookmarked` and `annotation`. Returns HTTP 204. Fetch the new revision after saving. |

Create an entry with `{"revision":null,"bookmarked":true}`. Submit the latest revision UUID on later edits. Setting `annotation` to `null` deletes the note. Setting `bookmarked` to `false` removes the bookmark. Empty notes are rejected. A stale revision produces HTTP 409. A missing, unpublished or inaccessible resource produces HTTP 404.

## Operations and privacy

Run all Django migrations before enabling the routes. A single entry per reader and resource is enforced in the database. The application rechecks ownership and resource access on every request. For PostgreSQL, use the non-owner role and policies in [tenant isolation](security/tenants.md). The reading table is absent from Django administration. Public exports and the shared resource API omit personal fields. Reading activity is sensitive. Audit events store actor, time, action and an opaque entry ID without note text, resource ID or title.

Annotations use authenticated server-side encryption through the existing private-text keyring. Bookmark flags, user and resource identifiers, revisions and timestamps remain queryable. This protection requires trusted server and key administrators. No end-to-end encryption is provided. Revoked access does not erase the underlying entry. Deleting a reader or resource cascades to reading entries. Apply the organization's retention policy to backups as well.

For key rotation, install the new `JOURNAL_ENCRYPTION_KEY` and retain existing decryption keys in `JOURNAL_PREVIOUS_KEYS`. Use the isolated maintenance role. The following commands from `apps/api` inspect, rewrap and verify both journals and library notes. The first command reports outstanding work without changing records. The final command exits with an error if any old-key records remain.

```sh
python manage.py rotate_journal_keys
python manage.py rotate_journal_keys --apply --batch-size 100
python manage.py rotate_journal_keys --require-current
```

Keep old keys protected for any retained encrypted backups. Remove retired keys from the running application's keyring only after every writer has switched keys and verification has succeeded. Rewrapping a note preserves its revision.
