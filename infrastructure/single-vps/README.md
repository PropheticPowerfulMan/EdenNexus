# UFALME Group · exploitation sur un VPS unique

Ce profil correspond à l’installation du 26 décembre 2026. Le programme deploy.sh est réservé à la première installation sur la machine désignée par UFALME_TARGET_HOST. Il fixe la version applicative et utilise deux images locales. Une relance réapplique les migrations et recrée les passerelles. Prévoir une fenêtre de maintenance et sauvegarder avant une mise à niveau.

## Installation

Les prérequis sont Ubuntu avec Docker CE et Compose, Bash, OpenSSL, curl, Python 3, flock et systemd. Dans /opt/ufalme, conserver les sources vérifiées dans un dossier nommé par le SHA complet de la version indiquée dans deploy.sh. Construire les images depuis ce dossier, avec RELEASE égal à ce SHA.

~~~sh
docker build --pull -t "ufalme-api:$RELEASE" -f infrastructure/docker/api.Dockerfile .
docker build --pull -t "ufalme-web:$RELEASE" -f infrastructure/docker/web.Dockerfile .
~~~

Copier les fichiers de ce profil dans /opt/ufalme/live, répertoire privé appartenant à root. Exporter UFALME_RELEASE avec le SHA complet. Exporter UFALME_TARGET_HOST avec le nom court vérifié du VPS. Exécuter bash deploy.sh dans ce répertoire. Les images auxiliaires sont figées par empreinte au premier téléchargement. Revoir ces versions lors des mises à jour. Ne jamais archiver le répertoire live dans Git ni afficher les variables Compose développées. Conserver les manuels de gestion dans guides, hors racine web. Les documents des lecteurs restent dans le site.

PostgreSQL et Redis utilisent un réseau interne et TLS. Les clés privées de la base, du cache et de l’autorité locale restent sur le VPS. Contrôler leur validité, renouveler avant expiration et redémarrer les services concernés. Le rôle de migration reste séparé du rôle applicatif. Le premier compte de gestion est créé une seule fois via le service owner et admin.py, en envoyant un tableau JSON contenant adresse et mot de passe sur son entrée standard depuis une interface de saisie privée. Ne pas fournir les identifiants en ligne de commande. Activer le deuxième facteur depuis le site avant d’ouvrir /admin/.

## Contrôles

~~~sh
cd /opt/ufalme/live
docker compose ps
docker compose exec -T api python manage.py check_tenant_access
systemctl status ufalme-backup.timer
journalctl -u ufalme-backup.service --no-pager -n 20
curl -fsS https://ufalmegroup.com/api/v1/health/
curl -I https://www.ufalmegroup.com/
~~~

Caddy gère les certificats et le renouvellement pour les deux noms. La passerelle Nginx accepte les informations de provenance de Caddy, puis Django fait confiance à la seule passerelle. Le port 18080 est réservé à une sonde locale sans identifiants. Les ports internes 5432, 6379, 3000 et 8000 restent privés.

## Sauvegardes et reprise

Le minuteur lance backup.sh à 02 h 40, heure du serveur. Restic crée deux instantanés locaux chiffrés pour la base et pour les fichiers privés de configuration et les livres. La commande bash backup.sh verify effectue aussi une restauration PostgreSQL dans une base temporaire, lit les tables utilisateurs et migrations puis retire uniquement cette base temporaire. Ce contrôle ne simule pas la perte du VPS.

Conserver une copie protégée de backup.key dans un coffre distinct. Répliquer le dépôt backups vers un stockage externe à accès restreint, surveiller son volume et définir une rétention adaptée avant de purger des instantanés. Tester la restauration complète sur un hôte isolé, rétablir les secrets applicatifs et les rôles correspondants, puis vérifier les permissions, le deuxième facteur et l’accès aux livres avant de rétablir les DNS. Ne jamais écraser des commandes reçues après la sauvegarde.

## Limites au lancement

Sans smtp.env validé, la passerelle désactive les inscriptions par courriel et les demandes de récupération. Préparer les variables SMTP du guide de mise en ligne, tester la distribution réelle, puis activer séparément les envois consentis. La vente et les imports commerciaux restent désactivés. Finaliser le stockage hors site, le renouvellement des certificats internes, la supervision et un accès SSH nominatif de secours avant de désactiver la connexion initiale par mot de passe.

Pour revenir à la page de stationnement, restaurer le préréglage Squarespace Defaults après retrait des seules entrées web UFALME. Conserver les MX, TXT et Domain Connect. Le préréglage précédent contenait les quatre IPv4 198.185.159.144, 198.185.159.145, 198.49.23.144 et 198.49.23.145, son enregistrement HTTPS et le CNAME www vers ext-sq.squarespace.com, avec un TTL de quatre heures.

## Maintenance depuis le tableau de bord

Installer control.py, install-control.sh et release.sh dans le répertoire privé live avec les autres fichiers. Le service local ufalme-control reçoit cinq opérations fixes sur un socket Unix privé. Le conteneur web ne reçoit ni le socket Docker ni un accès SSH. L’interface /admin/operations/ demande un compte de direction connecté avec MFA, le mot de passe et un nouveau code. Un seul travail est admis à la fois. Les demandes apparaissent dans le journal administratif. Le dernier résultat est enregistré dans maintenance.json sur le serveur.

Pour une mise à jour, vérifier les tests et la compatibilité ascendante des migrations, construire les deux images sur le serveur sous le SHA exact, puis inscrire ce SHA seul dans approved-release (root, mode 0600). L’administrateur peut alors installer cette version depuis le tableau de bord. Une sauvegarde précède les migrations. En cas d’échec du démarrage, release.sh réactive les images précédentes sans annuler les migrations. Les changements incompatibles exigent une procédure de maintenance distincte. Les correctifs Ubuntu sont installés selon la politique unattended-upgrades de l’hôte. Le bouton de redémarrage agit sur le frontal et les tâches. La gestion matérielle, le mode de secours et les instantanés du fournisseur restent dans LWS.

Le mot de passe initial est temporaire et expire après 24 heures. Le remplacer dans les réglages du compte avant d’activer le deuxième facteur. Une fois connecté, utiliser le lien de changement de mot de passe du tableau de bord.
