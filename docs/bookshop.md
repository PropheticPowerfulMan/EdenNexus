# Librairie numérique UFALME · UFALME digital bookshop

**Site connecté** — Ouvrir **Éditions → Les livres d’UFALME**. Le catalogue peut contenir plusieurs livres et plusieurs versions linguistiques. Chaque PDF constitue une édition distincte. Une licence payante couvre l’édition achetée.

**GitHub Pages** — L’aperçu public explique le fonctionnement de la librairie. Il ne reçoit ni paiement, ni PDF privé, ni clé. La lecture des livres nécessite le site connecté à Django. Le manuel d’utilisation public reste accessible indépendamment de la librairie.

## Lire et télécharger un livre

1. Choisissez **Se connecter**, ou créez votre compte. Repérez le titre, la langue, le nombre de pages et le tarif. Utilisez **Suivant** et **Précédent** pour parcourir le catalogue.
2. Pour une édition **Gratuit pour les membres**, passez directement à la lecture. Aucune commande ni carte bancaire n’est nécessaire.
3. Pour une édition payante, choisissez **Acheter avec Stripe** et terminez le paiement sur la page du prestataire. Si vous avez déjà payé, attendez la confirmation et utilisez **Vérifier le paiement**. Réservez **Reprendre la commande** à un paiement inachevé. Une édition **Acheté** reste disponible sur le compte acheteur, même après le retrait de la vente, tant que la licence et le service sont actifs.
4. **Lire en ligne** ouvre le lecteur PDF.js dans une fenêtre dédiée. Choisissez une page, utilisez les flèches, le zoom de 75 à 250 % ou le plein écran si le navigateur le propose. **Texte** dépend de la présence de texte extractible dans le PDF. Pour une page numérisée ou difficile à afficher, revenez à **Illustrations** ou utilisez **Ouvrir avec le lecteur PDF de l’appareil**.
5. **Télécharger le PDF** enregistre votre exemplaire personnel depuis le catalogue ou le lecteur. Pendant que vous êtes connecté, vérifiez que le fichier est bien présent dans **Fichiers** ou **Téléchargements**. Ouvrez-le ensuite en mode avion sur un appareil chargé. L’installation de la PWA seule ne sauvegarde pas les livres.

Un nouveau téléchargement ou une nouvelle ouverture en ligne demande une session valide. Une édition gratuite retirée du catalogue cesse d’être accessible aux membres. La déconnexion ne supprime pas les copies déjà enregistrées. Évitez les appareils partagés.

## Read and download a book

On the connected site, go to **Publishing → UFALME books**. GitHub Pages is a public preview. It cannot process payments or deliver private PDFs.

1. **Sign in** or create an account. Check the title, language, page count and price. Each PDF is a separate edition. Use **Next** and **Previous** to browse.
2. **Free for members** gives immediate access while the edition is listed. No order or payment card is required.
3. For a paid edition, select **Buy with Stripe**. If you have already paid, wait for confirmation and select **Check payment**. Use **Resume checkout** only for an unfinished purchase. A **Purchased** edition remains available to the purchasing account after sales stop, provided the licence and service remain active.
4. **Read online** opens PDF.js in a dedicated window. Use the page selector, arrows, 75–250% zoom and fullscreen where supported. **Text** requires extractable text. For scanned pages or rendering problems, switch to **Illustrated** or **Open with the device’s PDF reader**.
5. Choose **Download PDF** from the catalogue or reader while online. Save the file on a personal device. Open it from **Files** or **Downloads** in airplane mode to check offline access. Installing the PWA alone does not save books. Keep the device charged.

Opening a new online copy or downloading again requires a valid session. Members lose online access to a free edition when it is unpublished. Signing out does not delete files saved on the device. Avoid shared computers.

## Configuration de l’éditeur

En production, servir Next.js et Django sous la même origine HTTPS. Vérifier PostgreSQL, la migration `bookshop.0003_member_editions`, les autorisations du rôle HTTP et Redis partagé. Le compte de migration reste distinct du compte HTTP. Le formulaire d’import est réservé au superadministrateur connecté avec la double authentification en production.

| Variable du serveur | Utilisation |
| --- | --- |
| `UFALME_BOOK_MODE` | Sélectionner un mode dans le tableau ci-dessous. La valeur par défaut est `off`. |
| `UFALME_BOOK_ROOT` | Chemin absolu d’un répertoire privé existant, hors dépôt, fichiers statiques, web et CDN. Montage partagé en écriture pour le processus d’administration qui importe les fichiers, en lecture seule pour les autres réplicas lorsque ceux-ci sont séparés. |
| `UFALME_CLAMD_SOCKET` | Chemin absolu du socket Unix local de ClamAV. Obligatoire hors développement pour tout nouvel import, y compris en ligne de commande. |
| `UFALME_BOOK_KEY` | Clé Fernet dédiée fournie par le gestionnaire de secrets. Utiliser `Fernet.generate_key()` dans un environnement sûr. Ne pas employer de clé Django, MFA ou de journal. |
| `UFALME_STRIPE_KEY` | Clé secrète serveur du compte commerçant, du mode correspondant. Jamais de variable publique Next.js. |
| `UFALME_STRIPE_WEBHOOK_SECRET` | Secret de signature du point de réception Stripe de cet environnement. |
| `EDEN_WEB_ORIGIN` | Origine HTTPS validée du déploiement complet. Le retour de paiement ouvre `/publishing/`. |

| Mode | Catalogue et paiements |
| --- | --- |
| `off` | Catalogue fermé. Plus de nouvelles lectures, téléchargements, commandes ou confirmations Stripe. |
| `members` | Éditions gratuites réservées aux comptes. Aucune clé Stripe nécessaire. Import payant refusé. |
| `sandbox` | Développement uniquement. Livres gratuits et achats simulés sans débit. Catalogue et licences isolés. |
| `stripe_test` | Essais avec les clés et le point de réception Stripe de test. Catalogue et licences isolés, y compris les livres gratuits. |
| `stripe_live` | Hors développement uniquement. Éditions payantes réelles et collection gratuite `members`. Les nouveaux livres gratuits rejoignent cette collection. |

En mode Stripe, des clés absentes ou incohérentes ferment le catalogue. Un fichier absent, illisible ou corrompu bloque la remise du PDF et le départ vers le paiement. **Pour suspendre la vente d’un seul livre, retirez sa publication.** Désactiver toute la librairie ou revenir de `stripe_live` à `members` empêche aussi les acheteurs de récupérer leur exemplaire et coupe la réception des événements de paiement.

## Gestion dans le tableau de bord

### Ajouter, prévisualiser et publier

1. Sur le site connecté, dans **Éditions**, choisissez **Ajouter un livre PDF**. Vérifiez le mode du serveur. Saisissez le titre, la langue, la devise et le prix en centimes. Entrez **0** pour les membres ou un montant de **100 à 99 999 999** pour une vente. Par exemple, 500 en EUR correspond à 5,00 €. Les devises acceptées sont EUR, USD, GBP et CAD.
2. Sélectionnez le PDF final. Confirmez les droits, la relecture et la vérification de sécurité. Laissez **Publier dans la librairie** décoché pour enregistrer un brouillon. Répétez l’import avec un fichier distinct pour chaque livre ou version linguistique.
3. Dans **Gérer les éditions**, utilisez **Lire** ou **Télécharger** pour vérifier votre exemplaire personnel avant publication. Dans le catalogue de l’éditeur, les brouillons portent la mention **Hors catalogue · Aperçu de l’éditeur**. L’aperçu ne crée ni commande ni paiement et ne délivre jamais le fichier maître.
4. Ouvrez l’édition, cochez **Publier dans la librairie** et enregistrez. Vérifiez le parcours avec un compte de lecteur ordinaire. Décochez cette case pour suspendre la diffusion. Ce réglage est le seul modifiable. Un changement de contenu ou de tarif demande une nouvelle édition distincte. Le même PDF ne peut pas être importé deux fois dans un catalogue, y compris entre les collections `members` et `stripe_live`.

### Add, preview and publish

1. In **Publishing**, select **Add a PDF book**. Confirm the environment, title, language, currency and price. Enter **0** for free member access or **100–99,999,999** minor units for a paid edition. For example, 500 in EUR means €5.00.
2. Select the final PDF and confirm rights, editorial and security review. Leave **Publish in bookshop** unchecked to save a draft. Repeat with a distinct PDF for each book or translation.
3. Use **Manage editions → Read** or **Download** to review a personal copy. Drafts show **Unpublished · Publisher preview** in the publisher’s catalogue. Previewing creates no order and never exposes the master.
4. Check **Publish in bookshop** and save. Verify the reader experience with an ordinary member account. Uncheck to stop distribution. Only publication status can be changed. A revised book or a new price requires a distinct edition. The same PDF cannot be listed twice in one catalogue.

### Import et protection du fichier maître

L’import contrôle le format, teste le filigrane et chiffre le maître avant stockage. Le téléversement peut utiliser le dossier temporaire de Django. Le dédier au processus, hors du serveur de fichiers, avec des droits restreints et du stockage chiffré. Les imports, changements de publication, lectures et téléchargements sont consignés dans le journal d’audit.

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
| `GET /<édition>/read/` | PDF personnel en lecture en ligne selon les droits. |
| `GET /<édition>/download/` | PDF personnel en pièce jointe selon les mêmes droits. |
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
