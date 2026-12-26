# Accès UFALME en production

Utilisez https://ufalmegroup.com/#administration puis ouvrez https://ufalmegroup.com/admin/. Une session sans double authentification ne permet pas de lancer les opérations du VPS. Pour les activer, ouvrez Appareils connectés, configurez votre authentificateur et conservez les codes de secours. Le changement du mot de passe temporaire reste obligatoire.

## Exception du propriétaire

Par défaut la double authentification reste obligatoire pour le personnel. Le serveur peut définir UFALME_OPTIONAL_MFA_OWNER_ID dans runtime.env avec l’UUID d’un seul superadministrateur actif. Cette exception ne désactive jamais un authentificateur déjà inscrit. Elle affaiblit la protection des droits de publication, de gestion des comptes et des documents. Retirez cette variable et recréez le conteneur API pour rétablir l’obligation. Révoquez les autres sessions après une intervention.

## Inscriptions sans serveur de messagerie

UFALME_REGISTRATION_MODE=invitation permet une ouverture contrôlée. Activez le mode côté API avant de retirer le blocage Nginx de register. Conservez le blocage de password/reset tant que la messagerie ne fonctionne pas.

1. Dans le tableau de bord, sélectionnez Inviter un membre. Vérifiez indépendamment que cette personne détient son adresse.
2. Saisissez son adresse. Remettez le code en privé à la personne vérifiée. Validité de dix minutes, cinq essais par invitation, usage unique. Une nouvelle invitation remplace la précédente.
3. Le destinataire choisit Se connecter, puis Créer un compte, et saisit la même adresse, son propre mot de passe et le code. Aucun privilège de gestion ne lui est attribué.
4. Pour revenir au courriel, validez la livraison par le worker et le lien de récupération sur une boîte de test, retirez le mode invitation, recréez les services et vérifiez les règles Nginx.

## Librairie

Exécuter infrastructure/single-vps/enable-books.sh sur le VPS Ubuntu configuré avant la publication et installer le backup.sh correspondant. Le script teste ClamAV et la préparation d’une page PDF avant d’activer la configuration Compose. Protéger shop.env et tester sa restauration avec les fichiers chiffrés. En mode members, inscrivez 0 pour un livre gratuit. Pour un livre payant, indiquez un prix en centimes et laissez la publication décochée. La prévisualisation est réservée à la direction. Le filigrane personnalisé ne peut empêcher toute copie après téléchargement.

## Reproduction des captures

Dans PowerShell, définissez $env:UFALME_CAPTURE_LIVE='1' puis exécutez node scripts/capture_public_manual.mjs. Les captures en contexte vierge sont séparées de la version GitHub Pages. Lancez python scripts/ufalme_handbook.py avec les dépendances PDF installées.
