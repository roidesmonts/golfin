"""Accès personnel à Golfin, sans table de sessions."""
import asyncio
import hashlib
import hmac
import os
import secrets
from pathlib import Path

from fastapi import FastAPI, Form, Request
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse, Response
from itsdangerous import BadSignature, TimestampSigner

COOKIE = '__Host-golfin'
LIFETIME = 90 * 24 * 60 * 60
PUBLIC = {'/login', '/static/style.css', '/static/course.svg', '/parcours-sw.js'}
DESTINATIONS = {'/', '/validation', '/parcours', '/stats'}


def install_access(app: FastAPI):
    password = os.getenv('GOLFIN_PASSWORD', '').encode()
    secret = os.getenv('GOLFIN_SESSION_SECRET', '').encode()
    configured = len(password) >= 12 and len(secret) >= 32
    # Une rotation de l’un ou l’autre secret invalide les sessions précédentes.
    key = hmac.digest(secret, password, 'sha256')
    signer = TimestampSigner(key, salt='golfin-session-v1', digest_method=hashlib.sha256)
    template = Path('web/login.html').read_text(encoding='utf-8')

    def authorized(request):
        token = request.cookies.get(COOKIE, '')
        if not configured or not token or not token.isascii():
            return False
        try:
            signer.unsign(token, max_age=LIFETIME)
            return True
        except BadSignature:
            return False

    def destination(request):
        path = request.query_params.get('next')
        return path if path in DESTINATIONS else '/'

    @app.middleware('http')
    async def guard(request: Request, call_next):
        path = request.url.path
        if request.method not in ('GET', 'HEAD') and request.headers.get('sec-fetch-site') == 'cross-site':
            response = Response(status_code=403)
        elif path in PUBLIC or authorized(request):
            response = await call_next(request)
        elif path in DESTINATIONS and request.method == 'GET':
            response = RedirectResponse('/login?next=' + path, status_code=303)
        else:
            response = JSONResponse({'detail': 'Connexion requise.'}, status_code=401)
        response.headers['Cache-Control'] = 'private, no-store'
        response.headers['X-Frame-Options'] = 'DENY'
        response.headers['X-Content-Type-Options'] = 'nosniff'
        response.headers['Referrer-Policy'] = 'same-origin'
        return response

    def page(message='', status=200):
        if not configured:
            message = 'Accès non configuré. Vérifie les secrets du serveur.'
            status = 503
        return HTMLResponse(template.replace('<!--message-->', message), status_code=status)

    @app.get('/login', include_in_schema=False)
    def login_page(request: Request):
        if authorized(request):
            return RedirectResponse(destination(request), status_code=303)
        if 'error' in request.query_params:
            return page('Mot de passe incorrect. Réessaie.')
        return page()

    @app.post('/login', include_in_schema=False)
    async def login(request: Request, code: str = Form(default='')):
        if not configured:
            return page()
        if not hmac.compare_digest(code.encode(), password):
            await asyncio.sleep(1)
            return RedirectResponse('/login?error=1&next=' + destination(request), status_code=303)
        response = RedirectResponse(destination(request), status_code=303)
        token = signer.sign(secrets.token_urlsafe(24)).decode()
        response.set_cookie(COOKIE, token, max_age=LIFETIME, secure=True,
                            httponly=True, samesite='lax', path='/')
        return response

    @app.post('/logout', include_in_schema=False)
    def logout():
        response = RedirectResponse('/login', status_code=303)
        response.delete_cookie(COOKIE, path='/', secure=True, httponly=True, samesite='lax')
        return response

    @app.get('/session', include_in_schema=False)
    def session():
        return Response(status_code=204)
