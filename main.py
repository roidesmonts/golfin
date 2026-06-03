from fastapi import FastAPI, UploadFile, File
from fastapi.responses import JSONResponse, FileResponse
from fastapi.staticfiles import StaticFiles
import shutil, os
import numpy as np
import scipy.io.wavfile as wav
from scipy.signal import savgol_filter, find_peaks
from pathlib import Path

app = FastAPI()
os.makedirs("recordings", exist_ok=True)
os.makedirs("static", exist_ok=True)

RESULT_FILE = Path("recordings/last_result.json")

def _load_result() -> dict:
    try:
        return __import__("json").loads(RESULT_FILE.read_text()) if RESULT_FILE.exists() else {}
    except Exception:
        return {}

def _save_result(r: dict) -> None:
    RESULT_FILE.write_text(__import__("json").dumps(r))

last_result: dict = _load_result()

app.mount("/static", StaticFiles(directory="static"), name="static")

DISTANCE_M = 2.0  # distance balle → drap en mètres

def detect_impacts(samples, sr):
    env = np.abs(samples)
    env_smooth = savgol_filter(env, window_length=101, polyorder=2)
    deriv = np.gradient(env_smooth) * sr

    min_gap = int(0.020 * sr)  # 20ms min entre deux impacts
    deriv_peaks, _ = find_peaks(deriv, height=2.0, distance=min_gap, prominence=1.0)

    if len(deriv_peaks) < 2:
        return None

    # Les deux pics de dérivée les plus forts = les deux impacts
    top2 = sorted(np.argsort(deriv[deriv_peaks])[-2:])
    peak1, peak2 = deriv_peaks[top2[0]], deriv_peaks[top2[1]]
    if peak1 > peak2:
        peak1, peak2 = peak2, peak1

    onset1 = find_onset(env_smooth, deriv, peak1, sr=sr, threshold_pct=0.25)
    onset2 = find_onset(env_smooth, deriv, peak2, floor_idx=peak1, sr=sr, threshold_pct=0.45)

    dt_s  = (onset2 - onset1) / sr
    speed = DISTANCE_M / dt_s  # m/s

    return {
        "impact1_ms": round(onset1 / sr * 1000, 1),
        "impact2_ms": round(onset2 / sr * 1000, 1),
        "delta_ms":   round(dt_s * 1000, 1),
        "speed_ms":   round(speed, 1),
        "speed_kmh":  round(speed * 3.6, 0),
    }

def find_onset(env_smooth, deriv, peak_idx, floor_idx=0, window_s=0.040, sr=48000, threshold_pct=0.25):
    search_start = max(floor_idx, peak_idx - int(window_s * sr))
    local_min = search_start + int(np.argmin(env_smooth[search_start:peak_idx]))
    threshold = deriv[peak_idx] * threshold_pct
    for i in range(local_min, peak_idx):
        if deriv[i] > threshold:
            return i
    return local_min


@app.get("/")
def root():
    return FileResponse("static/index.html")

@app.get("/analyse")
def analyse():
    return FileResponse("static/analyse.html")

@app.get("/last_result")
def get_last_result():
    if not last_result:
        return JSONResponse({"error": "aucun résultat"}, status_code=404)
    return JSONResponse(last_result)

@app.get("/last_shot")
def last_shot():
    path = Path("recordings/last_shot.wav")
    if not path.exists():
        return JSONResponse({"error": "aucun fichier"}, status_code=404)
    return FileResponse(path, media_type="audio/wav", filename="last_shot.wav")

@app.post("/analyze")
async def analyze(file: UploadFile = File(...)):
    global last_result
    path = "recordings/last_shot.wav"
    with open(path, "wb") as f:
        shutil.copyfileobj(file.file, f)

    sr, data = wav.read(path)
    samples = data.astype(np.float32) / 32768.0
    if samples.ndim > 1:
        samples = samples[:, 0]

    result = detect_impacts(samples, sr)

    if result is None:
        return JSONResponse({"status": "erreur", "detail": "deux impacts non détectés"})

    last_result = result
    _save_result(result)
    return JSONResponse({"status": "ok", **result})
