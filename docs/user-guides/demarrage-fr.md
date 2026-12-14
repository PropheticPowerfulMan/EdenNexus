# Démarrage rapide — EDEN NEXUS

**Éduquer l'esprit. Transformer l'âme. Restaurer l'identité.**  
Fondateur et concepteur : **LOKALA LOMBOTO Jonathan**

Cette version de développement propose un premier parcours d'apprentissage. Elle ne constitue pas la plateforme complète prête pour la production. Les contenus de démonstration sont identifiés; aucun partenariat, témoignage ou agrément n'est prétendu.

## Installation locale Windows

Installez Node.js 24 et Python 3.11 ou version compatible. Depuis la racine :

```powershell
python -m venv apps/api/.venv
.\apps\api\.venv\Scripts\python.exe -m pip install -r apps/api/requirements-dev.txt
npm ci
$env:DJANGO_ENV = 'development'
$env:DJANGO_DEBUG = 'true'
.\apps\api\.venv\Scripts\python.exe apps/api/manage.py migrate
.\apps\api\.venv\Scripts\python.exe apps/api/manage.py seed_demo
.\apps\api\.venv\Scripts\python.exe apps/api/manage.py runserver 127.0.0.1:8000
```

Dans un second terminal, exécutez npm run dev puis ouvrez http://127.0.0.1:3000. Conservez le même nom d'hôte pendant la session.

Créez un compte avec des données fictives, choisissez un cours, inscrivez-vous puis validez les leçons terminées. La progression est liée à votre compte. Le certificat de démonstration n'est pas une accréditation.

N'utilisez aucune donnée personnelle sensible réelle. Les paiements réels, l'IA externe, les médias protégés, la messagerie et le mentorat complet restent à intégrer. Consultez le README, la feuille de route et le rapport de tests pour les limites actuelles.

## Sécurité et exploitation

Le fichier .env et les clés doivent rester privés. Le mode de développement est réservé à un environnement local. Avant la production : HTTPS, secrets gérés, MFA, isolation des établissements, sauvegardes chiffrées et restauration vérifiée, protection des mineurs, audit de sécurité et accessibilité.

Les procédures de déploiement et de sauvegarde sont documentées dans docs/operations. Les scripts ne remplacent jamais une restauration testée.

## Autres parcours disponibles

- [Atelier de cours](../studio.md) pour créer un cours bilingue et le faire valider par une autre personne.
- [Campus](institutional.md) pour rejoindre un établissement et participer à un espace modéré.
- [Écoute](../media.md) pour conserver des enregistrements publics hors ligne.
- [Sessions](../sessions.md) pour fermer les autres connexions de son compte.
- [Espace enseignants](../teachers.md) pour lire et noter les supports publics, signaler une difficulté ou proposer une version bilingue avec les autorisations nécessaires.
- [Assistants de lecture](../assistants.md) pour rechercher des extraits approuvés, avec indication des sources et sans modèle externe.
- [Simulation de paiement](../billing.md) pour tester les abonnements et dons fictifs sans paiement réel.
