# Héberger UFALME Group chez LWS

## Quel compte utiliser ?

**Pour ce projet distinct de l’école, ouvrez un compte client LWS dédié à UFALME et commandez un nouveau VPS.** Indiquez le véritable titulaire du contrat et ses coordonnées de facturation. Conservez le domaine `ufalmegroup.com` chez Squarespace.

L’adresse e-mail de connexion à Squarespace et celle de LWS peuvent être différentes. C’est le DNS qui relie le site au serveur. Vous pouvez reprendre l’adresse utilisée chez Squarespace si elle est réservée à UFALME, disponible pour un nouveau compte LWS et accessible même en cas de panne du VPS. Sécurisez les deux comptes avec des mots de passe distincts et la double authentification.

Un deuxième VPS sur le compte de l’école ne convient que si le titulaire, la facturation et les responsables des deux projets sont les mêmes. [Le panneau LWS ne sépare pas les droits de plusieurs utilisateurs](https://aide.lws.fr/base/Espace-Client/Acces-LWS-Panel/Comment-connecter-compte-LWS) et [les factures arrivent à l’adresse de contact](https://aide.lws.fr/faq). Si le VPS a déjà été acheté sur le mauvais compte, [LWS permet de transférer la gestion du seul VPS](https://aide.lws.fr/base/Espace-Client/Espace-Client/Deplacer-un-service-ou-un-hebergement-sans-domaine-sur-un-autre-compte-LWS).

## Commander et préparer le serveur

1. Ouvrez une fenêtre de navigation privée pour éviter de reprendre la session de l’école. Dans les [offres Docker LWS](https://www.lws.fr/vps-docker.php), choisissez **Commander** puis créez le compte UFALME. Vérifiez le titulaire avant paiement. Ne réinstallez jamais le VPS de l’école pour cette opération.
2. Comme base de départ, le **KVM L** propose 6 vCore, 12 Go de mémoire et 200 Go de SSD. Le 26 décembre 2026, LWS affiche 29,99 € HT par mois, soit 35,99 € avec la TVA affichée. Vérifiez le total exigible, les options, la fiscalité applicable et la [périodicité du renouvellement](https://aide.lws.fr/base/Contrat-Facturation/Renouveler/Renouvellement-automatique--Activer--Desactiver--Gerer?lang=fr). Prévoyez les coûts des services complémentaires. Validez la capacité avec les PDF et la fréquentation attendue.
3. Choisissez [Docker CE sur Ubuntu 24.04](https://aide.lws.fr/base/serveurs-dedies-vps-kvm/Demarrage/comment-installer-docker-vps-lws-avec-template-docker), avec une clé SSH dédiée. Dans **Serveurs → Gérer**, relevez l’IPv4 publique du nouveau VPS.
4. Suivez le [profil de production](../infrastructure/nginx/README.md). Préparez séparément PostgreSQL et Redis privés, le courrier sortant, ClamAV, le stockage privé et les sauvegardes. Le compte client LWS et le compte d’administration du site ont des fonctions différentes.
5. Avant de changer le DNS web, obtenez le certificat pour le domaine et `www` par validation DNS. Testez avec une résolution locale temporaire vers la nouvelle IPv4, y compris la connexion, les droits des membres, la lecture et le téléchargement d’un PDF fictif. Vérifiez la restauration et les paiements en mode test.

## Raccorder uniquement le site web

Le contrôle DNS public du 26 décembre 2026 indique des serveurs de noms Squarespace et une messagerie Google. Refaites ce contrôle avant la bascule. Sauvegardez la zone complète. Ouvrez [le domaine dans Squarespace](https://account.squarespace.com/domains/managed/ufalmegroup.com) puis **DNS → Paramètres DNS**.

| Hôte | Type | Valeurs observées à revérifier | Valeur cible |
| --- | --- | --- | --- |
| `@` | A | `198.185.159.144`, `198.185.159.145`, `198.49.23.144`, `198.49.23.145` | Une seule entrée vers l’IPv4 réelle du VPS UFALME |
| `www` | CNAME | `ext-sq.squarespace.com` | `ufalmegroup.com` |

Conservez les serveurs de noms, le MX `smtp.google.com`, les entrées SPF, DKIM, DMARC et les autres validations. Aucun AAAA n’a été observé à la racine. N’ajoutez une adresse IPv6 qu’après validation de toute la chaîne. Consultez les [instructions Squarespace](https://support.squarespace.com/hc/fr-fr/articles/215744668-Rediriger-un-domaine-Squarespace-vers-un-autre-site) et la [méthode de pointage du site seul chez LWS](https://aide.lws.fr/base/Serveur-Dedie-VPS-avec-ISP-Config/Gestion-des-domaines/ISPconfig-associer-nom-de-domaine-a-serveur-VPS).

Après propagation, contrôlez les deux adresses en HTTPS, l’envoi et la réception des courriels et l’accès au site depuis un autre réseau. En cas d’échec, suspendez les ventes et rétablissez les valeurs web sauvegardées. Conservez toutes les commandes reçues.
