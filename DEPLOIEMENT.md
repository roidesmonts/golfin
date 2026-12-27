# Golfin sur Vercel

Un seul projet FastAPI sert l’entraînement sur `/`, les résultats, le parcours sur `/parcours` et l’analyse sur `/api`. Le téléphone utilise le domaine HTTPS du projet. L’ordinateur peut rester éteint.

## Depuis GitHub

1. Inclure dans le commit `access.py`, `main.py`, `requirements.txt`, `vercel.json`, `.vercelignore`, `.gitignore` et tout `web/`, dont Leaflet et sa licence. Vérifier que les fichiers PEM et `recordings/` restent exclus du dépôt.
2. Importer `roidesmonts/golfin` dans Vercel depuis la racine du dépôt. Choisir **FastAPI**. Pour un projet déjà configuré en site statique, enlever les surcharges Install Command, Build Command et Output Directory. Ne pas utiliser l’ancien script de construction statique.
3. Déployer et ouvrir le domaine HTTPS de production. Aucune clé applicative à configurer. Laisser activées les variables système Vercel. Autoriser le micro dans Locale et la localisation dans Parcours.

[Guide FastAPI de Vercel](https://vercel.com/docs/frameworks/backend/fastapi)

## Données

- Chaque prise conservée envoie une seconde de son au serveur pour analyse. En mode Vercel, le serveur renvoie le résultat sans écrire le WAV ni les métadonnées sur disque. Le navigateur conserve les prises et résultats ensemble dans IndexedDB, les réglages et parties dans localStorage.
- Conserver le même navigateur et le même domaine. Effacer les données du site supprime les historiques. Les appareils, domaines de prévisualisation et anciennes séances du serveur local restent indépendants. Il n’y a pas de sauvegarde distante.
- Chaque navigateur doit se connecter avec le mot de passe partagé. Une session signée reste valable 90 jours, sans renouvellement automatique. Sans les deux secrets, l’accès est fermé. Les prévisualisations nécessitent leurs propres secrets si on souhaite les utiliser.
- Se déconnecter depuis les réglages de Locale ou depuis Mes parties supprime le cookie sur ce navigateur. Les données locales restent sur l’appareil. Pour révoquer toutes les sessions, remplacer le mot de passe dans Vercel puis redéployer. Les anciennes URL de déploiement restent indépendantes, vérifier leur protection dans Vercel.
- Une partie déjà ouverte fonctionne en cas de coupure, le rechargement nécessite Internet pour vérifier la session.
- En local, `./start-session.sh` conserve le fonctionnement avec les fichiers de `recordings/contact/`.

## Vérification locale

Avec les dépendances Python de `requirements.txt`, exporter des valeurs de test pour les deux secrets et lancer `VERCEL=1 uvicorn main:app --port 8181`. Dans un deuxième terminal avec le même `GOLFIN_PASSWORD` de test, Playwright et Chromium installés, exécuter `node --test test_access.cjs test_parcours.cjs test_vercel.cjs`. Les tests simulent le GPS et un impact au micro. Exécuter également `python -m unittest test_contact` pour le détecteur.
