# Golfin sur Vercel

Un seul projet FastAPI sert l’entraînement sur `/`, les résultats, le parcours sur `/parcours` et l’analyse sur `/api`. Le téléphone utilise le domaine HTTPS du projet. L’ordinateur peut rester éteint.

## Depuis GitHub

1. Inclure dans le commit `main.py`, `requirements.txt`, `vercel.json`, `.vercelignore`, `.gitignore` et tout `web/`, dont Leaflet et sa licence. Vérifier que les fichiers PEM et `recordings/` restent exclus du dépôt.
2. Importer `roidesmonts/golfin` dans Vercel depuis la racine du dépôt. Choisir **FastAPI**. Pour un projet déjà configuré en site statique, enlever les surcharges Install Command, Build Command et Output Directory. Ne pas utiliser l’ancien script de construction statique.
3. Déployer et ouvrir le domaine HTTPS de production. Aucune clé applicative à configurer. Laisser activées les variables système Vercel. Autoriser le micro dans Locale et la localisation dans Parcours.

[Guide FastAPI de Vercel](https://vercel.com/docs/frameworks/backend/fastapi)

## Données

- Chaque prise conservée envoie une seconde de son au serveur pour analyse. En mode Vercel, le serveur renvoie le résultat sans écrire le WAV ni les métadonnées sur disque. Le navigateur conserve les prises et résultats ensemble dans IndexedDB, les réglages et parties dans localStorage.
- Conserver le même navigateur et le même domaine. Effacer les données du site supprime les historiques. Les appareils, domaines de prévisualisation et anciennes séances du serveur local restent indépendants. Il n’y a pas de sauvegarde distante.
- L’application ne gère pas de comptes. Sur un domaine public, toute personne ayant l’URL peut utiliser le détecteur et consommer des ressources du projet. Pour limiter l’accès, utiliser la protection de déploiement disponible sur le compte Vercel.
- En local, `./start-session.sh` conserve le fonctionnement avec les fichiers de `recordings/contact/`.

## Vérification locale

Avec les dépendances Python de `requirements.txt`, lancer `VERCEL=1 uvicorn main:app --port 8181`. Dans un deuxième terminal avec Playwright et Chromium installés, exécuter `node --test test_parcours.cjs test_vercel.cjs`. Les tests simulent le GPS et un impact au micro. Exécuter également `python -m unittest test_contact` pour le détecteur.

Après modification des ressources hors connexion, incrémenter la version du cache dans `web/parcours-sw.js`.
