# Accès UFALME en production

Utilisez https://ufalmegroup.com/#administration puis ouvrez https://ufalmegroup.com/admin/. Une session sans double authentification ne permet pas de lancer les opérations du VPS. Pour les activer, ouvrez Appareils connectés, configurez votre authentificateur et conservez les codes de secours. Le changement du mot de passe temporaire reste obligatoire.

## Exception du propriétaire

Par défaut la double authentification reste obligatoire pour le personnel. Le serveur peut définir UFALME_OPTIONAL_MFA_OWNER_ID dans runtime.env avec l’UUID d’un seul superadministrateur actif. Cette exception ne désactive jamais un authentificateur déjà inscrit. Elle affaiblit la protection des droits de publication, de gestion des comptes et des documents. Retirez cette variable et recréez le conteneur API pour rétablir l’obligation. Révoquez les autres sessions après une intervention.

## Inscription directe

UFALME_REGISTRATION_MODE=direct ouvre les inscriptions sans invitation. Chaque membre fournit son nom complet, son e-mail et son mot de passe. Une adresse déclarée ne constitue pas une preuve d’identité. Ne jamais attribuer de droits sur la seule base de cette adresse. Les nouveaux comptes restent privés et sans privilèges. Les doublons sont refusés.

Le mode invitation reste une option de repli. Pour rétablir la confirmation par courriel, configurez et testez la messagerie, retirez le mode direct et recréez les services. Conservez le blocage Nginx de la récupération du mot de passe tant que la livraison ne fonctionne pas. Vérifiez séparément les comptes historiques avant de leur donner des droits sensibles.

## Librairie

Exécuter infrastructure/single-vps/enable-books.sh sur le VPS Ubuntu configuré avant la publication et installer le backup.sh correspondant. Le script teste ClamAV et la préparation d’une page PDF avant d’activer la configuration Compose. Protéger shop.env et tester sa restauration avec les fichiers chiffrés. En mode members, inscrivez 0 pour un livre gratuit. Pour un livre payant, indiquez un prix en centimes et laissez la publication décochée. La prévisualisation est réservée à la direction. Le filigrane personnalisé ne peut empêcher toute copie après téléchargement.

## Reproduction des captures

Dans PowerShell, définissez $env:UFALME_CAPTURE_LIVE='1' puis exécutez node scripts/capture_public_manual.mjs. Les captures en contexte vierge sont séparées de la version GitHub Pages. Lancez python scripts/ufalme_handbook.py avec les dépendances PDF installées.
