"""Golfin — entraînement au contact et validation en aveugle."""
import io
import json
import os
import wave
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path
from uuid import UUID

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from access import install_access
from parties import router as parties_router

app = FastAPI()
install_access(app)
app.include_router(parties_router)
app.mount("/static", StaticFiles(directory="web"), name="web")
# Sur Vercel, aucune prise ne doit dépendre du disque d’une instance.
BROWSER_STORAGE = os.getenv('VERCEL') == '1' or bool(os.getenv('AWS_LAMBDA_FUNCTION_NAME'))
ROOT = Path("recordings/contact")
LABELS = {'ball', 'ball_only', 'ball_then_mat', 'light', 'heavy', 'unknown', 'unverified'}
THRESHOLD = .40
# Critère exploratoire sur les prises au sand wedge à 50 cm.
POST_SECONDS = .012
BALL_ONLY_MS = 10
DETECTOR_VERSION = 4


def detect(raw):
    # Le télémètre ne doit pas attendre le chargement du traitement audio.
    import numpy as np
    from scipy.signal import butter, sosfilt

    try:
        with wave.open(io.BytesIO(raw)) as audio:
            sr = audio.getframerate()
            if (audio.getnchannels() != 1 or audio.getsampwidth() != 2 or
                    not 32000 <= sr <= 96000 or audio.getnframes() != sr):
                raise ValueError
            pcm = np.frombuffer(audio.readframes(sr), dtype='<i2')
            if len(pcm) != sr:
                raise ValueError
    except (wave.Error, EOFError, ValueError, OverflowError):
        raise HTTPException(422, "WAV mono 16 bits d’une seconde attendu.")
    # Le déclenchement se trouve à 300 ms. Éviter de se caler sur le filet.
    low, high = round(.27*sr), round(.33*sr)
    signal = pcm.astype(float)/32768
    center = low + int(np.argmax(abs(signal[low:high])))
    near = pcm[center-sr//20:center+sr//20]
    metrics = dict(rate=sr, center=center, threshold=THRESHOLD, prediction='unknown',
                   rise=None, reason='', rails=int(((near == 32767) | (near == -32768)).sum()))
    metrics['detector_version'] = DETECTOR_VERSION
    clipped = 'Signal saturé. Éloigne un peu le téléphone.'
    if metrics['rails'] > 1:
        return dict(metrics, reason=clipped)
    if abs(signal[center]) < .10:
        return dict(metrics, reason='Impact trop faible. Vérifie la position du micro.')
    # Même calcul que etude_contact.py. Fenêtres adaptées à la fréquence réelle.
    x = signal[center-round(.1*sr):center+round(.03*sr)]
    hf = sosfilt(butter(4, 6000, btype='high', fs=sr, output='sos'), x)
    width = round(.00025*sr)
    power = np.convolve(hf**2, np.ones(width)/width, 'valid')[round(.07*sr):]
    strong = np.flatnonzero(power >= 10**(-3.5))
    if not len(strong):
        return dict(metrics, reason='Aigus insuffisants pour mesurer le contact.')
    i = int(strong[0])
    # Filtre causal : les échantillons après la dernière fenêtre ne
    # participent pas au calcul. Un seul pic tardif est toléré.
    if metrics['rails']:
        rail = center-sr//20 + int(np.flatnonzero((near == 32767) | (near == -32768))[0])
        end = center-round(.1*sr)+round(.07*sr)+i+width
        if rail < end:
            return dict(metrics, reason=clipped)
        metrics['late_peak_ms'] = round((rail-end+1)*1000/sr, 3)
    a = max(0, i-round(.006*sr))
    j = a + int(np.flatnonzero(power[a:i+1] >= 1e-5)[0])
    if j == a:
        return dict(metrics, reason='Bruit avant l’impact. Recommence au calme.')
    rise = (i-j)*1000/sr
    onset = center-round(.1*sr)+round(.07*sr)+i
    # Durée cumulée des fenêtres RMS actives à partir du premier
    # passage à −35 dBFS. Le dernier calcul utilise width-1 points en plus.
    length = round(POST_SECONDS*sr)
    post = power[i:i+length]
    if len(post) == length and (not metrics['rails'] or rail >= onset+length+width-1):
        active_ms = np.count_nonzero(post >= 1e-5)*1000/sr
        metrics['hf_ms'] = round(active_ms, 4)
    if rise < THRESHOLD:
        brief = metrics.get('hf_ms', BALL_ONLY_MS) < BALL_ONLY_MS
        metrics['contact'] = 'ball_only' if brief else 'uncertain'
    return dict(metrics, rise=round(rise, 4), prediction='ground' if rise >= THRESHOLD else 'ball')


@lru_cache(maxsize=2)
def course_html(stats=False):
    # Une seule requête authentifiée pour lancer le télémètre.
    web = Path("web")
    html = (web/"parcours.html").read_text()
    for name in ("style.css?v=9", "parcours.css"):
        css = (web/name.split("?")[0]).read_text()
        html = html.replace(f'<link rel="stylesheet" href="/static/{name}">', f"<style>{css}</style>")
    for name in ("resume", "ploermel", "parcours", "session"):
        js = (web/f"{name}.js").read_text()
        html = html.replace(f'<script src="/static/{name}.js"></script>', f"<script>{js}</script>")
    if stats:
        html = html.replace('data-screen="course"', 'data-screen="stats"')
        for topic in ("putting", "driver", "irons", "wedges", "scoring"):
            html = html.replace(f"<!-- {topic} -->", (web/f"{topic}.html").read_text())
            html = html.replace("</head>", f"<style>{(web/f'{topic}.css').read_text()}</style></head>")
            script = (web/f"{topic}.js").read_text()
            html = html.replace("<!-- benchmarks -->", f"<script>{script}</script><!-- benchmarks -->")
    return html


@app.get("/")
@app.get("/validation")
def home(request: Request):
    if request.url.path == "/":
        section = request.cookies.get("golfin_view")
        if section == "course":
            return course()
        if section == "stats":
            return stats_page()
    return FileResponse("web/index.html", headers={"Cache-Control": "no-store"})


@app.get("/stats")
def stats_page():
    return HTMLResponse(course_html(stats=True))


@app.get("/parcours")
def course():
    return HTMLResponse(course_html())


@app.get("/parcours-sw.js")
def course_worker():
    return FileResponse("web/parcours-sw.js", media_type="application/javascript",
                        headers={"Cache-Control": "no-cache"})


@app.get("/api/{session}")
def history(session: UUID):
    if BROWSER_STORAGE:
        return JSONResponse([], headers={"X-Golfin-Storage": "browser", "Cache-Control": "no-store"})
    rows = []
    for p in (ROOT/session.hex).glob("*.json"):
        row = json.loads(p.read_text())
        legacy_peak = row.get('detector_version', 1) == 1 and row['rails'] == 1
        if legacy_peak or (row['prediction'] != 'unknown' and row.get('detector_version', 1) < DETECTOR_VERSION):
            row.pop('decay_db', None)
            row.pop('contact', None)
            try:
                revised = detect(p.with_suffix(".wav").read_bytes())
            except (OSError, HTTPException):
                revised = None
            if revised and revised['prediction'] != 'unknown':
                if legacy_peak:
                    row['reanalysis'] = revised
                elif revised['prediction'] == row['prediction']:
                    row.update({k: revised[k] for k in ('contact', 'hf_ms') if k in revised})
        rows.append(row)
    return sorted(rows, key=lambda row: row['time'])


@app.get("/api/{session}/{take}.wav")
def recording(session: UUID, take: UUID):
    path = ROOT/session.hex/(take.hex+'.wav')
    if BROWSER_STORAGE or not path.is_file():
        raise HTTPException(404)
    return FileResponse(path, media_type="audio/wav")


@app.post("/api/{session}/{take}")
async def save(session: UUID, take: UUID, file: UploadFile = File(...),
               label: str = Form(...), club: str = Form(..., max_length=30),
               distance: int = Form(..., ge=10, le=300), settings: str = Form(...,max_length=1500)):
    if label not in LABELS or not club.strip():
        raise HTTPException(422, 'Vérifie les réglages de la séance.')
    folder = ROOT/session.hex
    meta = folder/(take.hex+'.json')
    raw = await file.read(200001)
    if not BROWSER_STORAGE and meta.exists():
        return json.loads(meta.read_text())
    if len(raw)>200000:
        raise HTTPException(413, 'Enregistrement trop long.')
    row = dict(id=take.hex, time=datetime.now(timezone.utc).isoformat(), label=label,
               club=club, distance=distance, settings=settings, **detect(raw))
    if BROWSER_STORAGE:
        return row
    folder.mkdir(parents=True, exist_ok=True)
    meta.with_suffix('.wav').write_bytes(raw)
    tmp = meta.with_suffix('.tmp')
    tmp.write_text(json.dumps(row,ensure_ascii=False,indent=2))
    tmp.replace(meta)
    return row
