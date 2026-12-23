# Passerelle HTTPS sur un VPS LWS

Le [manifeste LWS](compose.lws.yml) est autonome. Le Compose à la racine et [default.conf](default.conf) restent réservés à la démonstration locale. Ne pas fusionner ces profils. Ce déploiement suppose un [VPS KVM avec Docker](https://aide.lws.fr/base/serveurs-dedies-vps-kvm/Demarrage/comment-installer-docker-vps-lws-avec-template-docker) et Docker Compose 2.30 ou ultérieur, un PostgreSQL privé déjà migré, un Redis privé et un service SMTP opérationnel. Les données et sauvegardes restent à provisionner séparément.

## Flux d’accès

Le [proxy](lws.conf) reçoit directement les connexions sur les ports TCP 80 et 443. Le certificat doit couvrir `ufalmegroup.com` et `www.ufalmegroup.com`. Les requêtes HTTP et `www` rejoignent l’origine canonique en HTTPS. Utiliser la validation DNS pour le certificat, ou intégrer séparément un gestionnaire de challenge. Vérifier le renouvellement et le rechargement Nginx. Activer les sous-domaines en HTTPS avant la bascule puisque HSTS les couvre.

Le proxy transmet `/admin/`, son manuel privé et `/api/` à Django, sert `/static/` depuis le volume collecté et envoie les pages publiques à Next.js. Seul l’import d’édition accepte 34 Mio par requête pour un PDF de 32 Mio. Les droits et le second facteur restent contrôlés par Django.

Nginx remplace les en-têtes de transfert. Django accepte uniquement son adresse privée `10.90.0.5/32`. En cas de conflit réseau, adapter ensemble le sous-réseau, l’adresse du proxy et la valeur de `EDEN_TRUSTED_PROXIES`. Ne pas placer un autre proxy, une terminaison TLS ou un CDN devant cette configuration sans revoir la chaîne de confiance. Voir les [conditions Django pour reconnaître HTTPS](https://docs.djangoproject.com/en/5.2/ref/settings/#secure-proxy-ssl-header).

## Paramètres du déploiement

Préparer hors du dépôt et du contexte de compilation un fichier de paramètres privé pour Compose. Ne pas y recopier les identifiants applicatifs.

| Variable | Valeur attendue |
| --- | --- |
| `UFALME_RELEASE` | Identifiant immuable du code vérifié, par exemple le SHA du commit. |
| `UFALME_NGINX_IMAGE` | Image officielle Nginx stable Alpine vérifiée et épinglée par son empreinte. |
| `UFALME_TLS_DIR` | Répertoire absolu contenant `fullchain.pem` et `privkey.pem`, lisibles dans le montage sans liens vers des chemins externes. |
| `UFALME_RUNTIME_ENV` | Chemin absolu du fichier des paramètres Django, journal, MFA, SMTP et connexions privées nécessaires à l’API et aux tâches. |
| `UFALME_SHOP_ENV` | Fichier absolu des paramètres de [librairie](../../docs/bookshop.md), réservé à l’API. Laisser `UFALME_BOOK_MODE=off` avant ouverture. |
| `UFALME_BOOK_DIR` | Répertoire privé chiffré, accessible en écriture par l’UID de l’API. |
| `UFALME_GUIDE_DIR` | Répertoire privé absolu hors dépôt, éventuellement vide, monté en lecture seule dans `/app/management_guides` pour l’API uniquement. |
| `UFALME_CLAMAV_DIR` | Répertoire de l’hôte contenant `clamd.ctl`, accessible à l’UID de l’API. |

Les deux fichiers applicatifs utilisent une ligne `NOM=valeur` par variable, sans guillemets ajoutés, avec permissions restreintes. Utiliser les clés distinctes et les rôles décrits dans le [guide de mise en ligne](../../docs/mise-en-ligne.md). Fournir à `DATABASE_URL` le rôle d’exécution restreint, avec [vérification TLS du nom et du certificat](https://www.postgresql.org/docs/current/libpq-ssl.html) et une autorité de confiance disponible dans les conteneurs. Exemple de paramètres pour une chaîne publiquement reconnue avec libpq compatible, `sslmode=verify-full&sslrootcert=system`. Pour `REDIS_URL`, exiger [TLS avec contrôle du certificat](https://docs.celeryq.dev/en/stable/userguide/configuration.html#redis-backend-settings) via `rediss` et `ssl_cert_reqs=required`. Laisser les envois automatiques désactivés jusqu’à leur validation. Préparer les migrations et les droits dans un processus privé distinct avant de démarrer la nouvelle version.

## Contrôles sur le VPS

Depuis la racine de la version retenue, avec `UFALME_DEPLOY_ENV` pointant vers le fichier privé de paramètres Compose, exécuter d’abord en préproduction. Adapter tous les noms de domaine pour cette préproduction ou employer une résolution DNS privée contrôlée. Éviter l’affichage de la configuration développée qui contiendrait les secrets.

```sh
lws() {
  docker compose --env-file "$UFALME_DEPLOY_ENV" -f infrastructure/nginx/compose.lws.yml "$@"
}
lws config --quiet
lws pull proxy
lws build --pull api web
lws run --rm --no-deps proxy nginx -t
lws up -d --no-build --wait
lws ps
```

Vérifier le certificat, les réponses de `/api/v1/health/`, les styles de `/static/admin/`, le renvoi des visiteurs non connectés depuis `/admin/` et le tableau de bord avec une session habilitée. Confirmer que les ports internes 3000 et 8000 ne sont pas publiés. Le contrôle de santé du conteneur valide seulement l’écoute de l’API. Après renouvellement du certificat, vérifier `lws exec proxy nginx -t` puis recharger avec `lws exec proxy nginx -s reload`. En cas de problème, revenir au manifeste et aux images de la dernière version compatible avec le schéma de données. Conserver les sauvegardes avant toute migration.

Pour tester le routage local sans joindre le domaine réel, exécuter `python -m pytest infrastructure/nginx/test_lws.py` avec les dépendances de développement de l’API et `UFALME_TEST_NGINX` pointant vers un binaire Nginx vérifié. Le test emploie un certificat éphémère, des ports de boucle locale et deux serveurs de test. Sans ce binaire, seul le contrôle YAML s’exécute.
