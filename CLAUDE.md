# Golfin

Mesure de vitesse de balle de golf par analyse audio. Un micro capte deux impacts : club sur balle, puis balle sur un drap tendu à 2 mètres. Le Δt entre les deux donne la vitesse.

## Architecture

```
Client (ordi golf, navigateur)
    └── HTTPS → Serveur Ubuntu (ce poste)
                └── FastAPI / uvicorn :8000
```

- Le navigateur capture le micro via Web Audio API
- Détecte automatiquement un impact fort, enregistre ~600ms (200ms pré-buffer + 400ms post)
- Envoie le WAV au serveur → analyse scipy → retour JSON vitesse

## Lancer le serveur

```bash
cd "/home/adrien-lhomme/code projects/golfin"
source venv/bin/activate
uvicorn main:app --host 0.0.0.0 --port 8000 --reload --ssl-keyfile key.pem --ssl-certfile cert.pem
```

HTTPS obligatoire : le navigateur refuse l'accès micro en HTTP. Certificat auto-signé → le client doit accepter l'exception de sécurité au premier accès.

## URLs

| URL | Description |
|-----|-------------|
| `https://IP:8000/` | Page de capture (micro + détection) |
| `https://IP:8000/analyse` | Visualisation du dernier coup |
| `https://IP:8000/last_shot` | Télécharger/écouter le dernier WAV |
| `https://IP:8000/last_result` | JSON du dernier résultat d'analyse |

## Fichiers

```
main.py               Serveur FastAPI + algorithme de détection
static/index.html     Page capture : micro, niveau sonore, sélection club
static/analyse.html   Page analyse : waveform interactive, lecture, marqueurs, résultats
recordings/
  last_shot.wav       Dernier enregistrement (écrasé à chaque coup)
  last_result.json    Dernier résultat (persiste aux redémarrages)
key.pem / cert.pem    Certificat SSL auto-signé
```

## Algorithme de détection (`detect_impacts`)

1. Enveloppe lissée (Savitzky-Golay, 101 samples ~2ms)
2. Dérivée de l'enveloppe → pics = onsets d'impacts
3. Les **2 pics de dérivée les plus forts** = impact 1 (club/balle) et impact 2 (balle/drap)
4. Pour chaque pic, `find_onset` remonte au vrai début de la montée :
   - Fenêtre de 40ms avant le pic
   - Minimum local dans cette fenêtre
   - Premier point où `dérivée > seuil%` du pic
5. **Seuil impact 1 : 25%** — frappe club/balle, montée rapide et propre
6. **Seuil impact 2 : 45%** — réception drap, montée plus douce, reverb impact 1 encore présente
7. `Δt = onset2 - onset1`, vitesse = 2m / Δt

### Problème connu : impact 2

L'impact 2 est souvent partiellement masqué par la décroissance du reverb de l'impact 1. Le seuil à 45% est un compromis calibré sur plusieurs enregistrements. La réception sur le drap génère un son fluctuant (selon tension du drap, angle, vitesse) → piste d'amélioration principale.

### Paramètres clés

```python
DISTANCE_M = 2.0          # distance balle → drap
PRE_BUFFER_MS = 200       # pré-buffer avant impact détecté
POST_BUFFER_MS = 400      # capture après impact
COOLDOWN_MS = 2500        # délai avant prochaine détection
SEUIL_DETECTION = -5 dB  # seuil micro (slider dans l'UI)
```

## Page capture (`index.html`)

- Sélection du micro parmi les devices disponibles
- Seuil de détection réglable (défaut -5 dB, fonctionne bien à 0 dB pour éviter les faux déclenchements)
- **Sélection du club** (Driver → SW), persistée en localStorage, envoyée avec le WAV
- Pas de waveform live — uniquement la barre de niveau sonore (RMS → dB)
- Détection sur le **pic** du buffer (pas RMS)
- Après détection : stop micro + redirect automatique vers `/analyse`

## Page analyse (`analyse.html`)

- Chargement auto de `last_shot.wav` + `last_result`
- Résultat affiché :
  - Ligne 1 : badge club + plage attendue (vitesse et distance)
  - Ligne 2 : vitesse mesurée (km/h) + distance carry estimée (m et yards)
  - Ligne 3 : IMPACT 1, IMPACT 2, Δt (empilés)
- Vue waveform unique (pleine durée) avec graduation ms, marqueurs AUTO et manuels
- Deux marqueurs AUTO : IMPACT (bleu) et DRAP (jaune) placés par le serveur
- Lecture normale, ½× et ¼×
- Marqueurs manuels ajoutables par clic (shift+clic pour supprimer)
- Calcule et affiche le Δt et la vitesse entre les deux premiers marqueurs AUTO

## Modèle carry distance (Phase 5)

```python
carry_m = k × speed_kmh   # k = coefficient par club
```

Coefficients `CARRY_COEFF` calibrés sur les moyennes TrackMan (PGA Tour). Modèle linéaire — l'angle de lancement et le spin sont implicitement absorbés dans `k`. Précision ±15% pour un amateur.

Plages de vitesse `SPEED_RANGES` par club = spectre amateur → bon niveau. Retournées dans le JSON (`speed_range`, `carry_range`) pour affichage dans l'UI. La fonction `_enrich()` dans `/last_result` recalcule ces champs à la volée si absents (compatibilité résultats anciens).

### JSON retourné par `/analyze`

```json
{
  "status": "ok",
  "impact1_ms": 82.3,
  "impact2_ms": 108.7,
  "delta_ms": 26.4,
  "speed_ms": 75.8,
  "speed_kmh": 273.0,
  "club": "driver",
  "club_label": "Driver",
  "carry_m": 214,
  "carry_yards": 234,
  "speed_range": [140, 250],
  "carry_range": [110, 196]
}
```

## Phases réalisées

- ✅ Phase 1 — Serveur FastAPI minimal
- ✅ Phase 2 — Page web micro + visu niveau sonore
- ✅ Phase 3 — Détection auto + capture + envoi
- ✅ Phase 4 — Analyse scipy, détection des 2 onsets, calcul vitesse
- ✅ Phase 5 — Sélection du club + carry distance (modèle linéaire TrackMan) + plages attendues
