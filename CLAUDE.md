# Golfin

Application de détection acoustique des grattes sur tapis. Lancer `./start-session.sh` pour trois heures de HTTPS local. Le certificat et sa clé restent locaux. Ouvrir la racine depuis le téléphone sur le même réseau de confiance. Le serveur ne gère pas d’authentification.

## Architecture

- `web/index.html`, `web/style.css`, `web/app.js` composent l’interface de séance. Le fragment de l’adresse identifie la séance. Le navigateur conserve la liste des séances visitées.
- `web/recorder.js` est un AudioWorklet. Après une seconde de préparation, le premier échantillon de valeur absolue supérieure ou égale à 0,10 déclenche la prise de 300 ms avant et 700 ms après. En mains libres, le flux est déconnecté de l’analyse pendant le retour sonore.
- `main.py` sert les fichiers et les routes `/api/{session}`, `/api/{session}/{take}` et `/api/{session}/{take}.wav`. Sur Vercel, FastAPI analyse la prise et le navigateur conserve audio et résultat dans IndexedDB (voir DEPLOIEMENT.md). En local, chaque prise conservée donne un WAV et un JSON dans `recordings/contact/<session>/`.
- `venv/bin/python -m unittest test_contact` teste le détecteur, y compris les prises pilotes si disponibles. Le script exploratoire `etude_contact.py` concerne uniquement les anciens WAV de 8 s à 48 kHz dans `recordings/validation/` et nécessite matplotlib.

## Protocole

Conserver le même club et le même placement du téléphone, à 50 cm sur le côté lors de l’étude pilote. En validation, l’utilisateur décrit la trace avant le verdict. Viser 10 prises exploitables par groupe, en alternant les exercices. Les deux intensités de gratte sont des observations du joueur. Le détecteur donne un verdict binaire ou s’abstient. Les prises incertaines, indéterminées et en entraînement restent hors bilan.

Le filtre passe-haut de Butterworth d’ordre 4 à 6 kHz est causal. Sur les fenêtres RMS de 0,25 ms, chercher le premier passage à −35 dBFS autour de la crête, puis la première fenêtre à −50 dBFS dans les 6 ms précédentes. Une montée de 0,40 ms ou plus indique une gratte probable. Les signaux saturés, faibles ou ambigus peuvent être rejetés. La règle reste expérimentale et ne mesure pas la position du point bas.

## Parcours

Ouvrir `/parcours` sur le téléphone. La première partie charge les 9 trous du Lac au Duc à Ploërmel. Le format 18 trous reprend deux fois les 9 greens. Les contours de web/ploermel.js proviennent des chemins OpenStreetMap indiqués par way (ODbL), associés aux fins des tracés golf=hole. Le centre est le centroïde du contour. Les distances entrée et fond suivent l’axe joueur-centre. Déplacer la cible manuellement masque ces deux distances pour le trou modifié. Dans « Mes parties », créer une partie de 9 ou 18 trous ou choisir « Rejouer » dans la liste des parcours pour reprendre uniquement les pars et les greens. Le score relatif inclut tous les trous avec au moins un coup, y compris le trou en cours, si leurs pars sont renseignés.

Les parties, les coordonnées des greens et les distances au moment des coups restent dans le stockage local du navigateur pour cette origine. La position du joueur reste en mémoire. La carte charge les images satellite Esri en ligne à l’ouverture du sélecteur. Leaflet 1.9.4 est fourni dans `web/leaflet` avec sa licence.

Pour rouvrir la page loin du serveur, utiliser une origine HTTPS de confiance avec une adresse stable. Un certificat auto-signé accepté via un avertissement peut bloquer le service worker. Avant de partir, attendre le message de disponibilité hors connexion, enregistrer les greens, puis tester le rechargement de `/parcours` en mode avion. Le mode Locale a toujours besoin du serveur. Incrémenter la version du cache dans `web/parcours-sw.js` lors des modifications des fichiers mis en cache.
