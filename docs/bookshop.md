# Le livre numérique UFALME

Sur GitHub Pages, **Publications** annonce le projet et explique la lecture hors connexion. Ce site statique ne reçoit ni paiement, ni PDF commercial, ni clé. La vente nécessite le site Next.js et l’API Django sous la même origine HTTPS. Aucun titre, prix ni texte réel du livre n’est préchargé.

## Parcours du lecteur

1. Ouvrir **Publications**, puis se connecter ou créer son compte. Vérifier la langue du livre, le nombre de pages et le prix.
2. Choisir **Acheter avec Stripe** puis payer sur la page hébergée. Le site attend la confirmation du prestataire. Si la page indique un paiement en attente, cliquer sur **Vérifier le paiement** avant de relancer une commande.
3. Cliquer sur **Télécharger le PDF**, l’enregistrer sur un appareil personnel et vérifier son ouverture en mode avion. Une copie enregistrée est lisible dans un lecteur PDF sans connexion ni session active. Pour lire lors d’une panne de courant, prévoir une liseuse ou un téléphone chargé, ou une batterie externe. Aucun appareil électronique ne fonctionne sans source d’énergie.
4. Les nouveaux téléchargements exigent de se reconnecter au compte acheteur. Se déconnecter ne supprime pas le PDF enregistré. Éviter les ordinateurs partagés.

**English.** Open **Publishing**, sign in, check the language and price, and choose **Buy with Stripe**. Wait for confirmation. If needed, choose **Check payment** before attempting another purchase. Save **Download PDF** to a personal device. Verify that the file opens in airplane mode and keep your phone or e-reader charged. Signing out does not remove downloaded files. New downloads require your purchasing account.

## Configuration de l’éditeur

Faire fonctionner le déploiement Django existant, PostgreSQL, les migrations, les autorisations du rôle HTTP et Redis partagé avant d’ouvrir les ventes. Le compte de migration doit rester distinct du compte HTTP. Seul le superadministrateur connecté peut importer des éditions, autoriser ou suspendre les ventes et consulter les références de commande. Aucun formulaire public d’envoi de livre n’est prévu.

| Variable du serveur | Utilisation |
| --- | --- |
| `UFALME_BOOK_MODE` | `off` par défaut. `sandbox` strictement en développement, `stripe_test` pour les essais avec Stripe, `stripe_live` hors développement uniquement. Les catalogues et droits sont séparés par mode. |
| `UFALME_BOOK_ROOT` | Chemin absolu d’un répertoire privé existant, hors dépôt, fichiers statiques, web et CDN. Montage partagé en écriture pour le processus d’administration qui importe les fichiers, en lecture seule pour les autres réplicas lorsque ceux-ci sont séparés. |
| `UFALME_CLAMD_SOCKET` | Chemin absolu du socket Unix local de ClamAV. Obligatoire hors développement pour tout nouvel import, y compris en ligne de commande. |
| `UFALME_BOOK_KEY` | Clé Fernet dédiée fournie par le gestionnaire de secrets. Utiliser `Fernet.generate_key()` dans un environnement sûr. Ne pas employer de clé Django, MFA ou de journal. |
| `UFALME_STRIPE_KEY` | Clé secrète serveur du compte commerçant, du mode correspondant. Jamais de variable publique Next.js. |
| `UFALME_STRIPE_WEBHOOK_SECRET` | Secret de signature du point de réception Stripe de cet environnement. |
| `EDEN_WEB_ORIGIN` | Origine HTTPS validée du déploiement complet. Le retour de paiement ouvre `/publishing/`. |

Une configuration de paiement absente ou incohérente ferme le catalogue. Si le fichier est absent, corrompu ou illisible, l’API refuse le départ vers le paiement et le téléchargement. Éviter de désactiver la boutique après ouverture car cela coupe aussi les nouveaux téléchargements et la réception des confirmations. Pour retirer une édition de la vente sans effacer les licences, mettre uniquement `Edition.listed` à `False` au moyen d’une opération contrôlée du propriétaire de la base. Ne jamais changer le prix, le fichier ou le mode d’une édition vendue.

## Gestion dans le tableau de bord

Ouvrir [l’administration des éditions](/admin/bookshop/edition/) sur le domaine de l’API. En production, la connexion d’administration exige l’authentification à deux facteurs. Le lien **Ajouter** ouvre le formulaire d’import sécurisé.

1. Saisir le titre officiel, la langue, le prix en centimes et la devise. Vérifier le mode de paiement du serveur avant import. Ce réglage reste attaché à l’édition.
2. Sélectionner le PDF final puis attester les droits et la vérification éditoriale. Laisser **Mettre en vente** décoché pour enregistrer une édition privée. Le système vérifie le format, analyse le fichier, essaie le filigrane et chiffre le document avant son stockage. Le téléversement peut utiliser le dossier temporaire de Django. Le dédier au processus, hors du serveur de fichiers, avec des droits restreints et du stockage chiffré.
3. Ouvrir ensuite l’édition pour activer ou suspendre la vente. Seule cette disponibilité est modifiable. Le retrait ne détruit ni les commandes ni les licences existantes. L’import et les changements de disponibilité sont consignés dans le journal d’audit. Le fichier maître ne dispose d’aucune URL de lecture dans l’administration.

Pour le déploiement, diriger la route `/admin/bookshop/edition/add/` vers le processus autorisé à écrire dans le volume. Limiter la taille maximale de la requête à 34 Mio sur cette seule route au proxy. Prévoir un délai d’exécution adapté à l’analyse antivirus et au test du PDF. L’application refuse les fichiers dépassant 32 Mio. Configurer le démon ClamAV avec des signatures à jour, les contrôles PDF actifs, `StreamMaxLength` et `MaxFileSize` au moins égaux à 32 Mio, une limite d’analyse suffisante et l’alerte si cette limite est dépassée. Le protocole local [INSTREAM de ClamAV](https://docs.clamav.net/manual/Usage/ClamdProtocol.html) n’envoie aucune donnée à un service tiers. Hors développement, l’import est refusé si le socket manque, si le service est indisponible ou si sa réponse ne confirme pas un document sain. En développement uniquement, l’absence de socket autorise les essais locaux sans antivirus. La vérification antivirus diminue le risque sans l’annuler.

## Import en ligne de commande et vérifications

1. Réunir le manuscrit validé, les droits numériques, le titre définitif, la langue, le prix, les conditions d’utilisation et la politique de remboursement. Vérifier le pays d’établissement et les [pays pris en charge par Stripe](https://stripe.com/global), la devise de règlement, les obligations fiscales, factures et mentions applicables avant toute vente. Ce module ne calcule pas la fiscalité et ne crée pas de factures réglementaires.
2. Exporter un PDF final accessible, sans mot de passe, formulaire, pièce jointe, script ni lien externe, de 1 à 800 pages et 32 Mio maximum. Prévoir des pages sans rotation de dimensions minimales 240 × 240 points et une marge basse libre de 14 points pour la licence. Conserver le fichier original hors dépôt et hors dossier servi. Analyser le document avec un antivirus à jour et le contrôler manuellement avant import. Les contrôles structurels ne remplacent pas cette analyse. Voir les [recommandations OWASP sur les fichiers](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html).
3. En premier lieu, utiliser un document d’essai sans valeur commerciale dans l’environnement de développement, en mode `sandbox`. Depuis `apps/api`, l’exemple suivant emploie un montant fictif en centimes. L’option `--approved` confirme les vérifications de l’éditeur. Les devises prises en charge ici sont EUR, USD, GBP et CAD.

```sh
python manage.py migrate
python manage.py import_book /private/essai.pdf --title "Exemplaire technique" --language fr --currency EUR --amount-minor 700 --approved
```

4. Tester un achat, un autre compte, la couverture, toutes les pages, les signets, l’ordre de lecture, le filigrane, la lecture hors connexion et le rétablissement d’une sauvegarde sur une instance isolée. L’import génère un nom opaque, chiffre le maître et enregistre son empreinte SHA‑256. Une même empreinte est refusée deux fois dans un même mode. Une panne entre écriture et validation SQL peut laisser un fichier chiffré orphelin. Réconcilier les noms avec les identifiants d’édition avant toute suppression.
5. Installer le point HTTPS `POST /api/v1/bookshop/webhook/` dans Stripe avec les événements v1 complets `checkout.session.completed`, `checkout.session.expired`, `charge.refunded` et `charge.dispute.created`. Conserver le corps brut et l’en-tête `Stripe-Signature` au proxy, synchroniser l’horloge et exclure le cache. Limiter le débit à l’entrée en tenant compte des rafales légitimes. Suivre [la documentation des webhooks](https://docs.stripe.com/webhooks), [les événements Stripe](https://docs.stripe.com/api/events/types) et [le traitement après paiement](https://docs.stripe.com/checkout/fulfillment).
6. Effectuer les essais de bout en bout dans l’environnement de test du prestataire avec `stripe_test`, ses clés dédiées et son propre point de réception. Contrôler la redirection, l’annulation, l’expiration, la confirmation différée, les doublons, les remboursements et les litiges. Ensuite seulement, avec un compte commerçant approuvé, monter le volume définitif, installer les secrets réels et importer le PDF approuvé au tarif validé dans `stripe_live`. Ne pas transférer les comptes ou commandes de test.

## Garanties et limites

- Les commandes ne contiennent pas de numéro de carte. Les seules données commerciales envoyées à Stripe par l’application sont le titre, le prix, la devise, la référence opaque de commande et les paramètres techniques du paiement. La page de paiement collecte les données du client chez le prestataire. Aucun script Stripe n’est nécessaire sur le site.
- Le serveur fixe le prix. Une seule commande active par compte et édition est autorisée. Une nouvelle tentative vers Stripe conserve la [clé d’idempotence de commande](https://docs.stripe.com/api/idempotent_requests). Le retour navigateur n’accorde aucun droit. En mode Stripe, seuls les événements authentifiés liés à la session, au montant, à la devise et à la commande sont acceptés. Les événements dupliqués sont enregistrés une seule fois. Un remboursement, même partiel, ou une ouverture de litige suspend les futurs téléchargements de cette commande, même si cet événement arrive avant la confirmation. Les litiges gagnés et remboursements annulés nécessitent une réconciliation manuelle.
- Après achat, chaque téléchargement vérifie le compte et l’état actuel de la commande. La copie porte une référence de licence sur chaque page, sans afficher de nom ni d’adresse électronique. Éviter toute diffusion non autorisée. Le filigrane décourage la redistribution et permet de retrouver une commande. Il ne peut empêcher les captures, la suppression par un utilisateur déterminé ou la circulation d’un fichier déjà enregistré. Une copie hors ligne demeure lisible après remboursement. Les lecteurs qui ont besoin d’une protection supplémentaire peuvent chiffrer le stockage de leur appareil.
- Le système ne définit aucune quantité maximale à vendre. Les limites d’usage sont de dix opérations d’achat et quatre générations de PDF par minute et par compte. Une commande normale utilise deux opérations. La capacité réelle dépend du matériel, des quotas du prestataire et du déploiement. Le [chiffrement Fernet](https://cryptography.io/en/latest/fernet/) et le filigrane requièrent le document en mémoire. Mesurer le coût sur le vrai PDF avant lancement. Pour de forts volumes, isoler la génération dans des travailleurs à mémoire limitée et stocker les copies uniquement dans un espace privé à durée de conservation contrôlée.
- Sauvegarder séparément le volume chiffré, la base et la clé protégée. Tester leur restauration conjointe. Ne jamais remplacer la clé sans procédure de rechiffrement et de vérification. Surveiller les erreurs du webhook, les commandes non confirmées, l’espace du volume et les temps de génération. Prévoir le support client, la réconciliation des litiges et une procédure documentée de conservation et d’effacement des données de vente. Les commandes protègent actuellement le compte associé contre une suppression en cascade.

## Contrat API et essais locaux

| Requête sous `/api/v1/bookshop/` | Résultat |
| --- | --- |
| `GET /` | Catalogue paginé. L’état de commande éventuel est limité au compte courant. |
| `POST /<édition>/order/` | Commande de l’utilisateur, existante ou nouvelle. Corps vide. |
| `POST /orders/<commande>/checkout/` | URL hébergée, état de la session ou simulation locale. Corps vide. |
| `GET /<édition>/download/` | PDF personnel en pièce jointe après confirmation. |
| `POST /webhook/` | Réception Stripe exclusivement. |

Les essais locaux ne contactent pas Stripe. Ils utilisent un PDF synthétique, le SDK officiel pour vérifier les signatures de test et un double local des appels sortants.

```sh
cd apps/api
python -m pytest bookshop
```


### Vérifications locales du 23 décembre 2026

| Contrôle | Résultat observé |
| --- | --- |
| `python -m pytest bookshop` | 13 cas réussis sous SQLite après remplacement de ReportLab par les opérations typées de pypdf. La référence de licence est contrôlée et tient sur une page de 240 points. La fixture qui dupliquait la session a été corrigée. |
| `python manage.py check` | Aucun problème signalé. |
| TypeScript strict, compilation ciblée du composant `bookshop.tsx` avec la configuration Next.js et `noEmit` | Réussie. Le contrôle initial de l’ensemble du site avait été lancé pendant la création des modules Forum et calendrier. Ce contrôle ciblé ne valide que le composant et ses dépendances. |

Les essais couvrent la séparation des comptes et des environnements, l’intégrité du fichier, la présence du filigrane, les montants et signatures, les événements dupliqués ou reçus dans le désordre, les remboursements, les litiges, les droits d’administration, la protection CSRF, la suspension des ventes et les réponses simulées de l’antivirus.

Les vérifications suivantes restent nécessaires sur l’hébergement cible avant ouverture commerciale. Tester l’intégration Stripe avec son environnement de test, le véritable démon ClamAV, les autorisations PostgreSQL et du volume, le PDF définitif, les débits concurrents, la lecture hors connexion sur les appareils visés, la restauration et les conditions de vente.
