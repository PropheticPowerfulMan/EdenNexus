# Institutional administrator guide

Use fictional adult accounts only. An operator must create the institution and assign its first administrator in Django. Set up a second administrator to review the first administrator's posts. See the [institution group reference](../campus.md) for limits and responsibilities.

## Invite a member

1. Sign in at [Campus](http://127.0.0.1:3000/campus) and choose the intended institution.
2. Create an invitation and give the code privately to the intended student. Anyone with the code can claim it. The code expires after 24 hours and works once.
3. The recipient signs in and redeems the code on the same page. Confirm the new membership before granting any additional role.
4. Promote a member to a local teaching role when appropriate. This role does not grant publishing permissions across Teachers Hub. Suspend access if someone leaves. An operator handles restoration and administrator assignments.

## Review discussions

A second administrator must approve a submitted post before members can read it. A report hides a post pending review. Treat reports as confidential. Removing a contribution hides it and retains its record. Members may also hide another contributor's posts in their own feed.

Use the totals to check active memberships and published courses. Up to 100 active members and 50 recent contributions appear. For a local access check, compare the private course catalogue of an active member with that of an unrelated account and a suspended member. PostgreSQL row isolation, invitation recipient verification, safeguarding and recovery still require validation before live onboarding.

## Guide en français

Utilisez uniquement des comptes adultes fictifs. Un opérateur crée l'établissement et attribue les droits d'administration dans Django. Prévoyez deux administrateurs pour assurer une révision indépendante.

1. Connectez-vous à [Campus](http://127.0.0.1:3000/campus) et sélectionnez l'établissement.
2. Créez une invitation. Transmettez le code en privé à la personne concernée. Toute personne qui le détient peut l'utiliser. Il expire au bout de 24 heures et ne fonctionne qu'une seule fois.
3. La personne invitée se connecte et saisit le code sur la même page. Vérifiez son adhésion avant de lui donner des droits supplémentaires.
4. Le rôle enseignant est limité à l'établissement. Il ne donne aucun droit de publication sur l'ensemble de la plateforme. Suspendez les accès en cas de départ. Un opérateur peut les rétablir ou désigner un administrateur.
5. Faites approuver chaque contribution par un autre administrateur. Un signalement masque la publication pendant sa révision. Gardez les signalements confidentiels. Retirer une contribution la masque sans effacer son enregistrement.

Les compteurs indiquent les membres actifs et les cours publiés. La liste affiche au maximum 100 membres actifs et 50 contributions récentes. Comparez les accès avec un compte membre, un compte externe et un compte suspendu. La vérification des destinataires, l'isolation dans PostgreSQL, la protection des mineurs et la reprise après incident restent à valider avant toute utilisation réelle.
