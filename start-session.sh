#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
source venv/bin/activate

if [[ -z "${GOLFIN_PASSWORD:-}" ]]; then
    read -rs -p "Mot de passe local (12 caractères minimum) : " GOLFIN_PASSWORD
    echo
fi
if (( ${#GOLFIN_PASSWORD} < 12 )); then echo "Mot de passe trop court."; exit 1; fi
export GOLFIN_PASSWORD
export GOLFIN_SESSION_SECRET="${GOLFIN_SESSION_SECRET:-$(openssl rand -hex 32)}"

DUREE=${1:-3h}
echo "→ session Golfin ($DUREE) — arrêt automatique"
echo "→ URL : https://$(hostname -I | awk '{print $1}'):8000/"
echo

exec timeout "$DUREE" uvicorn main:app \
    --host 0.0.0.0 --port 8000 \
    --ssl-keyfile key.pem --ssl-certfile cert.pem
