# UFALME Group · Recette du 23 décembre 2026

## Parcours public

Ces captures proviennent du [site GitHub Pages](https://propheticpowerfulman.github.io/EdenNexus/), version `f3a4d429`, publiée depuis le commit `efb808c`. Les dates du décompte dépendent du moment de la consultation. Les images de l’arbre et des oiseaux illustrent la parabole de Matthieu 13. Le monogramme reprend le dessin transmis par le porteur du projet.

[Accueil sur ordinateur](royaume.png) · [Accueil sur téléphone](royaume-mobile.png) · [Mise à jour](mise-a-jour.png) · [Fiche RDC](calendrier.png) · [Activités](activites.png) · [Forum à 320 px](forum-mobile.png)

Le contrôle Chromium en français a trouvé 55 entrées. Il a suivi le parcours accueil, calendrier, recherche CD, fiche, activités associatives et éditions. Aucune erreur JavaScript non interceptée, aucun appel à l’API connectée et aucun dépassement horizontal sur les écrans mesurés. Le rendu de la boîte de mise à jour a été vérifié puis la navigation a repris après confirmation. Les 11 tests Vitest ont réussi, dont les changements de date à Kinshasa, le changement d’année, les anniversaires simultanés et l’export iCalendar.

## Espace privé

Le tableau de gestion est rendu par Django avec un superutilisateur fictif dans une base SQLite en mémoire. Ces captures montrent l’interface locale. Les compteurs à zéro correspondent à cette base temporaire. Le HTML a été produit par le client de test Django puis affiché dans Chromium avec les ressources statiques locales. Les contrôles d’accès sont appliqués côté serveur. Aucun compte de gestion ne figure dans le site statique.

[Tableau de bord sur ordinateur](gestion.png) · [Tableau de bord sur téléphone](gestion-mobile.png)

## Contrôles et limites

- Le [forum](../../participation.md) a passé les tests locaux de soumission, de modération, de signalement, de consentement et de rappel. Les messages réels sont désactivés.
- Les tests de [gestion des images](../../editorial.md) et de [vente de livres](../../bookshop.md) utilisent des fichiers de test. Aucun PDF commercial n’est enregistré dans ce dépôt.
- Le [premier audit](https://github.com/PropheticPowerfulMan/EdenNexus/actions/runs/51266004789) a identifié [une alerte Pillow](https://github.com/advisories/GHSA-rr9w-vmjp-9cg9). Le traitement des images utilise désormais pyvips. La personnalisation PDF utilise pypdf sans ReportLab. Les dépendances du serveur et des tests ne requièrent plus Pillow. Aucune exclusion ajoutée à l’audit.
- La [première restauration PostgreSQL](https://github.com/PropheticPowerfulMan/EdenNexus/actions/runs/51266004968) a révélé un écart de représentation dans le prédicat d’un index unique, malgré des volumes de données identiques. La migration `bookshop.0002` remplace la condition par deux comparaisons équivalentes. La comparaison des sauvegardes reste stricte.
- Consulter les [contrôles du dernier commit](https://github.com/PropheticPowerfulMan/EdenNexus/actions) pour les suites intégrées. Avant la vente, appliquer la [procédure de mise en ligne](../../mise-en-ligne.md) et vérifier les services externes en préproduction.
