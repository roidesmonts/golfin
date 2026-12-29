"""Cartes de score personnelles. Une partie et ses coups forment une écriture atomique."""
import json
import os
import sqlite3
from contextlib import closing
from pathlib import Path
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator

router = APIRouter(prefix='/api/parties')
SCHEMA = """CREATE TABLE IF NOT EXISTS parties (
    id TEXT PRIMARY KEY, version TEXT NOT NULL, joue_le INTEGER NOT NULL,
    carte TEXT NOT NULL
)"""


class Model(BaseModel):
    model_config = ConfigDict(extra='forbid', allow_inf_nan=False)


class Shot(Model):
    club: str = Field(min_length=1, max_length=40)
    incident: Literal["lost", "water", "unplayable"] | None = None
    time: int | None = Field(default=None, ge=0)
    firstPuttRange: Literal["to1.5", "1.5-3", "3-6", "over6"] | None = None
    firstPuttM: float | None = Field(default=None, gt=0, le=100)
    distance: int | None = Field(default=None, ge=0)
    point: tuple[float, float] | None = None
    accuracy: float | None = Field(default=None, ge=0)


class Hole(Model):
    validatedAt: int | None = Field(default=None, ge=0, le=8640000000000000)
    par: int | None = Field(default=None, ge=3, le=6)
    way: int | None = None
    green: tuple[float, float] | None = None
    start: tuple[float, float] | None = None
    diameter: float | None = Field(default=None, ge=0.5, le=100)
    score: int | None = Field(default=None, ge=1, le=99)
    shots: list[Shot] = Field(max_length=99)


class Card(Model):
    id: UUID
    version: UUID
    name: str = Field(min_length=1, max_length=60)
    date: int = Field(ge=0, le=8640000000000000)
    index: int = Field(ge=0)
    finishedAt: int | None = Field(default=None, ge=0, le=8640000000000000)
    done: bool = False
    manual: bool = False
    courseId: str | None = Field(default=None, min_length=1, max_length=64)
    holes: list[Hole] = Field(min_length=1, max_length=18)

    @model_validator(mode='after')
    def check_card(self):
        if self.index >= len(self.holes) or (not self.courseId and len(self.holes) not in (9, 18)):
            raise ValueError('Nombre de trous incorrect')
        for h in self.holes:
            if self.courseId and (not h.green or not h.par):
                raise ValueError('Green et par obligatoires')
            if h.score is not None and (not self.manual or h.score < len(h.shots)):
                raise ValueError('Score incompatible avec les coups saisis')
            first_putt = next((s for s in h.shots if s.club == 'Putter'), None)
            for i, shot in enumerate(h.shots):
                if shot.firstPuttM is not None and shot.firstPuttRange:
                    raise ValueError('Distance et tranche de putt incompatibles')
                if (shot.firstPuttM is not None or shot.firstPuttRange) and shot is not first_putt:
                    raise ValueError('Distance réservée au premier putt')
                if shot.incident and (shot.club != 'Pénalité' or not i or
                                      h.shots[i-1].club in ('Pénalité', 'Putter')):
                    raise ValueError('Incident sans coup associé')
            for pos in [h.green, h.start, *(s.point for s in h.shots)]:
                if pos and (abs(pos[0]) > 90 or abs(pos[1]) > 180):
                    raise ValueError('Coordonnées invalides')
        return self


def connect():
    url = os.getenv('TURSO_DATABASE_URL')
    token = os.getenv('TURSO_AUTH_TOKEN')
    if url or token:
        if not url or not token or not url.startswith(('libsql://', 'https://')):
            raise HTTPException(503, 'Configuration Turso incomplète.')
        import libsql
        return libsql.connect(url, auth_token=token)
    if os.getenv('VERCEL') or os.getenv('AWS_LAMBDA_FUNCTION_NAME'):
        return None
    path = Path(os.getenv('GOLFIN_DB', 'recordings/parties.sqlite3'))
    path.parent.mkdir(parents=True, exist_ok=True)
    return sqlite3.connect(path)


@router.get('')
def list_cards():
    db = connect()
    if db is None:
        return {'storage': 'browser', 'cards': []}
    with closing(db):
        db.execute(SCHEMA)
        db.commit()
        cards = db.execute('SELECT id, carte FROM parties ORDER BY joue_le DESC').fetchall()
    return {'storage': 'turso' if os.getenv('TURSO_DATABASE_URL') else 'sqlite',
            'cards': [json.loads(raw) for _, raw in cards if raw != 'null'],
            'deleted': [uid for uid, raw in cards if raw == 'null']}


@router.delete('/{uid}')
def delete_card(uid: UUID, previous: UUID):
    db = connect()
    if db is None:
        raise HTTPException(503, 'Base non configurée.')
    with closing(db):
        db.execute(SCHEMA)
        # Garder l'identifiant pour empêcher la réimportation par un ancien cache.
        removed = db.execute('''UPDATE parties SET carte='null', joue_le=0
            WHERE id=? AND version=? RETURNING id''', (str(uid), str(previous))).fetchone()
        db.commit()
    if not removed:
        raise HTTPException(409, 'Partie modifiée sur un autre appareil.')
    return {'deleted': uid}


@router.put('')
def put_card(card: Card, previous: UUID | None = None):
    db = connect()
    if db is None:
        raise HTTPException(503, 'Base non configurée.')
    with closing(db):
        db.execute(SCHEMA)
        # Rejouer une requête après une coupure ne doit pas créer de doublon.
        saved = db.execute("""INSERT INTO parties(id, version, joue_le, carte) VALUES (?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET version=excluded.version,
            joue_le=excluded.joue_le, carte=excluded.carte
            WHERE parties.carte!='null' AND (parties.version=? OR parties.version=excluded.version)
            RETURNING id""",
            (str(card.id), str(card.version), card.date, card.model_dump_json(exclude_none=True),
             str(previous) if previous else None)).fetchall()
        db.commit()
        if not saved and db.execute("SELECT 1 FROM parties WHERE id=? AND carte='null'",
                                    (str(card.id),)).fetchone():
            raise HTTPException(410, 'Partie supprimée.')
    if not saved:
        raise HTTPException(409, 'Partie modifiée sur un autre appareil.')
    return {'version': card.version}
