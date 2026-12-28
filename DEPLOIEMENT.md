# Golfin sur Vercel

Un seul projet FastAPI sert l’entraînement sur `/validation`, le parcours sur `/parcours`, les statistiques sur `/stats` et l’analyse audio sur `/api`. Le téléphone utilise le domaine HTTPS du projet. L’ordinateur peut rester éteint.

## Depuis GitHub

1. Inclure dans le commit `access.py`, `parties.py`, `main.py`, `requirements.txt`, `vercel.json`, `.vercelignore`, `.gitignore` et tout `web/`. Vérifier que les fichiers PEM et `recordings/` restent exclus du dépôt.
2. Importer `roidesmonts/golfin` dans Vercel depuis la racine du dépôt. Choisir **FastAPI**. Pour un projet déjà configuré en site statique, enlever les surcharges Install Command, Build Command et Output Directory. Ne pas utiliser l’ancien script de construction statique.
3. Définir les secrets de production `GOLFIN_PASSWORD` (mot de passe unique de 12 caractères minimum) et `GOLFIN_SESSION_SECRET` (clé aléatoire distincte de 32 caractères minimum). Déployer et ouvrir le domaine HTTPS de production. Laisser activées les variables système Vercel. Autoriser le micro dans Local et la localisation dans Parcours.

[Guide FastAPI de Vercel](https://vercel.com/docs/frameworks/backend/fastapi)

## Données

- Chaque prise conservée envoie une seconde de son au serveur pour analyse. En mode Vercel, le serveur renvoie le résultat sans écrire le WAV ni les métadonnées sur disque. Le navigateur conserve les prises et résultats ensemble dans IndexedDB, les réglages et parties dans localStorage.
- Conserver le même navigateur et le même domaine. Effacer les données du site supprime les historiques locaux. Seules les cartes de score peuvent être synchronisées à distance avec Turso.
- Chaque navigateur doit se connecter avec le mot de passe partagé. Une session signée reste valable 90 jours, sans renouvellement automatique. Sans les deux secrets, l’accès est fermé. Les prévisualisations nécessitent leurs propres secrets si on souhaite les utiliser.
- Se déconnecter depuis les réglages de Local ou depuis Mes parties supprime le cookie sur ce navigateur. Les données locales restent sur l’appareil. Pour révoquer toutes les sessions, remplacer le mot de passe dans Vercel puis redéployer. Les anciennes URL de déploiement restent indépendantes, vérifier leur protection dans Vercel.
- Une partie déjà ouverte fonctionne en cas de coupure, le rechargement nécessite Internet pour vérifier la session.
- En local, `./start-session.sh` conserve le fonctionnement avec les fichiers de `recordings/contact/`.

## Vérification locale

Avec les dépendances Python de `requirements.txt`, exporter des valeurs de test pour les deux secrets et lancer `VERCEL=1 uvicorn main:app --port 8181`. Dans un deuxième terminal avec le même `GOLFIN_PASSWORD` de test, Playwright et Chromium installés, exécuter `node --test test_access.cjs test_parcours.cjs test_vercel.cjs test_resume.cjs`. Les tests simulent le GPS et un impact au micro. Exécuter également `python -m unittest test_contact` pour le détecteur.

## Activer Turso pour les parties

1. Créer une base **libSQL** nommée `golfin` dans [Turso](https://app.turso.tech/). La bibliothèque Python utilisée ici cible le moteur libSQL. Avec la CLI Turso connectée, utiliser `turso db create golfin`, sans option `--tursodb`.
2. Dans la fiche de la base, copier l’URL `libsql://…` puis générer un jeton de lecture et écriture pour cette base. Les commandes équivalentes sont `turso db show golfin --url` et `turso db tokens create golfin`.
3. Dans Vercel → golfin → Settings → Environment Variables, ajouter `TURSO_DATABASE_URL` et `TURSO_AUTH_TOKEN` en Production. Marquer le jeton comme sensible. Ne jamais le placer dans Git ou le code du navigateur. Conserver les deux secrets de connexion Golfin.
4. Redéployer la branche main. Ouvrir Parcours sur le navigateur qui contient les parties. Vérifier Mes parties sur un autre appareil. La table `parties` est créée automatiquement. Les deux appareils accèdent au même historique privé.

Sans ces deux variables sur Vercel, les cartes restent dans le navigateur. Les cartes locales sont envoyées à la première connexion à Turso, y compris les positions GPS associées aux coups. Les enregistrements audio restent dans le navigateur. Les écritures en attente reprennent à la reconnexion, à la réouverture de Parcours ou à la modification suivante. Si une même carte est modifiée simultanément sur deux appareils, la seconde version est conservée avec la mention « (copie) ». Vérifier les deux cartes avant de poursuivre.

Lors d’un lancement local sans Turso, SQLite utilise `recordings/parties.sqlite3`. Pour tester la synchronisation, utiliser une base temporaire vide avec `GOLFIN_DB` et démarrer un serveur local sans `VERCEL` sur le port 8182. Lancer `node --test test_parties.cjs` avec le même mot de passe de test. Ne jamais utiliser une base de production pour ce test.

## Reprise après interruption

Ouvrir la racine du site sur le même navigateur pour retrouver la dernière section après authentification. Le cookie `golfin_view` indique la section à servir sans redirection. Les liens directs `/parcours`, `/stats` et `/validation` ouvrent les sections correspondantes. Le trou affiché, les fenêtres, les brouillons et les préférences de reprise restent propres à l'appareil. Une carte passée est synchronisée uniquement après validation. Fermer explicitement sa fenêtre abandonne le brouillon.

Parcours redemande automatiquement une position fraîche au retour au premier plan. Le micro ne repart jamais seul. En mode Vercel, une prise déjà captée reste temporairement dans IndexedDB jusqu'à sa validation ou son abandon. Un enregistrement interrompu avant la fin de la capture ne peut pas être récupéré.
