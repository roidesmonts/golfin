# Golfin

Golfin permet de suivre ses parties de golf, de consulter ses statistiques et de travailler le contact sur tapis.

## Déploiement après chaque changement

**Après chaque modification terminée, y compris une mise à jour de la documentation, créer un commit et le pousser sur `origin/main` pour déclencher le déploiement en production sur Vercel.** Appliquer cette consigne sans attendre de rappel, sauf demande explicite de garder le travail en local.

1. Exécuter les vérifications adaptées au changement et relire le diff.
2. Inclure uniquement les fichiers concernés dans le commit.
3. Depuis `main`, exécuter `git push origin main` et vérifier que le commit est présent sur GitHub.
4. Vérifier que le déploiement Vercel de production correspondant à ce commit atteint l’état `READY`. Signaler tout blocage et préciser ce qui reste à faire.

Voir le [guide de déploiement](DEPLOIEMENT.md) pour la configuration de Vercel et les tests locaux.
