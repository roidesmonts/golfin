# Golfin

Application de détection acoustique des grattes sur tapis. Lancer `./start-session.sh` pour trois heures de HTTPS local. Le certificat et sa clé restent locaux. Ouvrir la racine depuis le téléphone sur le même réseau de confiance. Le serveur vérifie la session signée sur chaque requête privée. Voir DEPLOIEMENT.md pour les secrets.

## Architecture

- `web/index.html`, `web/style.css`, `web/app.js` composent l’interface de séance. Le fragment de l’adresse identifie la séance. Le navigateur conserve la liste des séances visitées.
- `web/recorder.js` est un AudioWorklet. Après une seconde de préparation, le premier échantillon de valeur absolue supérieure ou égale à 0,10 déclenche la prise de 300 ms avant et 700 ms après. En mains libres, le flux est déconnecté de l’analyse pendant le retour sonore.
- `main.py` sert les fichiers et les routes `/api/{session}`, `/api/{session}/{take}` et `/api/{session}/{take}.wav`. Sur Vercel, FastAPI analyse la prise et le navigateur conserve audio et résultat dans IndexedDB (voir DEPLOIEMENT.md). En local, chaque prise conservée donne un WAV et un JSON dans `recordings/contact/<session>/`.
- `venv/bin/python -m unittest test_contact` teste le détecteur, y compris les prises pilotes si disponibles. Le script exploratoire `etude_contact.py` concerne uniquement les anciens WAV de 8 s à 48 kHz dans `recordings/validation/` et nécessite matplotlib.

## Protocole

Conserver le même club et le même placement du téléphone, à 50 cm sur le côté lors de l’étude pilote. En validation, l’utilisateur décrit la trace avant le verdict. Viser 10 prises exploitables par groupe, en alternant les exercices. Les deux intensités de gratte sont des observations du joueur. Le détecteur donne un verdict binaire ou s’abstient. Les prises incertaines, indéterminées et en entraînement restent hors bilan.

Le filtre passe-haut de Butterworth d’ordre 4 à 6 kHz est causal. Sur les fenêtres RMS de 0,25 ms, chercher le premier passage à −35 dBFS autour de la crête, puis la première fenêtre à −50 dBFS dans les 6 ms précédentes. Une montée de 0,40 ms ou plus indique une gratte probable. Les signaux saturés, faibles ou ambigus peuvent être rejetés. La règle reste expérimentale et ne mesure pas la position du point bas.

## Parcours

Ouvrir `/parcours` sur le téléphone. La première partie charge les 9 trous du Lac au Duc à Ploërmel. Le format 18 trous reprend deux fois les 9 greens. Les contours de web/ploermel.js proviennent des chemins OpenStreetMap indiqués par way (ODbL), associés aux fins des tracés golf=hole. Le centre est le centroïde du contour. Les distances entrée et fond suivent l’axe joueur-centre. Les pars et greens sont fixes. Le GPS démarre automatiquement quand Parcours est visible. Toucher un club pour saisir un coup, « Incident » pour enregistrer une pénalité, puis « Fin du trou » pour les putts et la distance facultative du premier putt au trou. Dans « Mes parties », créer une partie de 9 ou 18 trous, saisir une carte passée ou modifier une carte terminée. Le score relatif inclut tous les trous avec au moins un coup, y compris le trou en cours, si leurs pars sont renseignés.

Les parties restent en cache local et se synchronisent via GET et PUT /api/parties avec SQLite en local ou Turso sur Vercel (voir DEPLOIEMENT.md). Un coup enregistre la position et la précision GPS si disponibles. Le mode « Partie passée » conserve le score déclaré indépendamment de la liste des clubs, sans générer de positions ni d’horodatages de coups fictifs. Dans Stats → Analyse, les distances par club proviennent de deux positions consécutives du même trou. Stats → Stats générales présente les tableaux de putting de Lou Stagner et Arccos. Les données sont transcrites dans web/putting.js avec les bornes en pieds, converties en mètres à l’affichage. Les sources sont liées dans web/putting.html. Le thème Driver utilise les tableaux Arccos 2026 dans web/driver.js. Les distances incluent la roule et sont converties des yards en mètres. Les pénalités et recentrages sont publiés pour les hommes tous âges confondus. Fers présente les distances P-Avg de Shot Scope par club et les greens touchés selon Lou Stagner nº 23, tous clubs confondus. Wedges compare les portées sans roule du PW et du SW (Shot Scope), les approches tous clubs confondus (nº 126) et les chips au PW (nº 33).

Garder la page ouverte en cas de coupure. Une connexion est requise pour la rouvrir. Le service worker de transition supprime les anciennes copies publiques du parcours.

### Détail du parcours

Le fichier web/lac-detail.json est téléchargé à la première ouverture de Détail. Il contient les tuiles JPEG de la Géoplateforme IGN (ORTHOIMAGERY.ORTHOPHOTOS, PM 18, colonnes 129314 à 129321, lignes 91173 à 91187, extraction du 29 décembre 2026) et les géométries © contributeurs OpenStreetMap sous ODbL 1.0. Les coordonnées sont relatives au coin nord-ouest de la première tuile, avec 128 unités par tuile. Les zones de départ sont regroupées par trou, sans affectation des couleurs. Les longueurs Bluegreen sont indépendantes de la vue aérienne.
