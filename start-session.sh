#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
source venv/bin/activate

DUREE=${1:-3h}
echo "→ session Golfin ($DUREE) — arrêt automatique"
echo "→ URL : https://$(hostname -I | awk '{print $1}'):8000/"
echo

exec timeout "$DUREE" uvicorn main:app \
    --host 0.0.0.0 --port 8000 \
    --ssl-keyfile key.pem --ssl-certfile cert.pem
