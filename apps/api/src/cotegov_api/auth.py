from __future__ import annotations

import hashlib
import hmac
import logging
import secrets
from datetime import datetime, timezone
from typing import Any

import asyncpg
from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field

from cotegov_api.config import get_settings

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/auth", tags=["auth"])

SESSION_COOKIE_NAME = "cotegov_session"
_DEV_SALT = "cotegov-local-prototype-salt"


def _hash_password(raw: str) -> str:
    return hashlib.sha256(f"{_DEV_SALT}:{raw}".encode("utf-8")).hexdigest()


# Local development/prototype accounts (never reuse passwords outside local dev)
_DEV_PASS_HASH = _hash_password("cotegov123")

DEV_USERS: dict[str, dict[str, str]] = {
    "joabe@cotegov.gov.br": {
        "id": "usr-jo",
        "email": "joabe@cotegov.gov.br",
        "name": "Joabe Oliveira",
        "initials": "JO",
        "role": "Administrador / Coordenação",
        "unit": "Secretaria de Gestão Pública",
        "access_level": "Admin / Coordenação",
        "password_hash": _DEV_PASS_HASH,
    },
    "ana.paula@cotegov.gov.br": {
        "id": "usr-ap",
        "email": "ana.paula@cotegov.gov.br",
        "name": "Ana Paula Mendes",
        "initials": "AP",
        "role": "Pregoeira",
        "unit": "Coordenação de Licitações",
        "access_level": "Revisor Humano",
        "password_hash": _DEV_PASS_HASH,
    },
    "carlos.silva@cotegov.gov.br": {
        "id": "usr-cs",
        "email": "carlos.silva@cotegov.gov.br",
        "name": "Carlos Silva",
        "initials": "CS",
        "role": "Fiscal de Contratos",
        "unit": "Gestão e Fiscalização Contratual",
        "access_level": "Revisor Humano",
        "password_hash": _DEV_PASS_HASH,
    },
    "marina.costa@cotegov.gov.br": {
        "id": "usr-mc",
        "email": "marina.costa@cotegov.gov.br",
        "name": "Marina Costa",
        "initials": "MC",
        "role": "Analista Financeira",
        "unit": "Orçamento e Finanças",
        "access_level": "Revisor Humano",
        "password_hash": _DEV_PASS_HASH,
    },
}

_MEMORY_SESSIONS: dict[str, dict[str, str]] = {}

ADMIN_PERMISSIONS: list[str] = [
    "review_drafts",
    "manage_workspace",
    "manage_connectors",
    "manage_settings",
    "view_metrics",
]
OPERATIONAL_PERMISSIONS: list[str] = [
    "review_drafts",
    "manage_workspace",
    "view_metrics",
]
VIEWER_PERMISSIONS: list[str] = [
    "review_drafts",
    "view_metrics",
]


def get_permissions_for_role(role: str) -> list[str]:
    """Resolve RBAC permission slugs for a given institutional role."""
    normalized = (role or "").strip().lower()
    if "admin" in normalized or "administrador" in normalized:
        return list(ADMIN_PERMISSIONS)
    if any(
        token in normalized
        for token in (
            "pregoeir",
            "fiscal",
            "gestor",
            "coordena",
            "especialista",
            "operacional",
        )
    ):
        return list(OPERATIONAL_PERMISSIONS)
    if any(
        token in normalized
        for token in ("analista", "leitura", "viewer", "observador", "auditor")
    ):
        return list(VIEWER_PERMISSIONS)
    return list(VIEWER_PERMISSIONS)


def _public_user(record: dict[str, str]) -> dict[str, Any]:
    return {
        "id": record["id"],
        "email": record["email"],
        "name": record["name"],
        "initials": record["initials"],
        "role": record["role"],
        "unit": record["unit"],
        "access_level": record["access_level"],
        "permissions": get_permissions_for_role(record["role"]),
    }


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


async def _get_db() -> asyncpg.Connection | None:
    try:
        conn = await asyncpg.connect(get_settings().database_url, timeout=2)
        await conn.execute(
            """
            CREATE TABLE IF NOT EXISTS user_sessions (
                token TEXT PRIMARY KEY,
                user_email TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            """
        )
        return conn
    except (asyncpg.PostgresError, OSError, TimeoutError, ValueError) as exc:
        logger.debug(
            "Using in-memory session store (DB unavailable): %s",
            type(exc).__name__,
        )
        return None


async def resolve_session_user(request: Request) -> dict[str, Any] | None:
    token = (
        request.cookies.get(SESSION_COOKIE_NAME)
        or request.headers.get("X-Session-Token")
        or ""
    ).strip()
    if not token:
        return None

    email: str | None = None
    conn = await _get_db()
    if conn is not None:
        try:
            row = await conn.fetchrow(
                "SELECT user_email FROM user_sessions WHERE token = $1", token
            )
            if row:
                email = row["user_email"]
        finally:
            await conn.close()
    else:
        sess = _MEMORY_SESSIONS.get(token)
        if sess:
            email = sess["user_email"]

    if not email:
        return None
    record = DEV_USERS.get(email)
    return _public_user(record) if record else None


async def require_permission(request: Request, permission: str) -> dict[str, Any] | None:
    """Enforce RBAC for authenticated sessions while preserving anonymous local dev mode."""
    user = await resolve_session_user(request)
    if user is None:
        return None
    if permission not in user.get("permissions", []):
        raise HTTPException(
            status_code=403,
            detail=f"Permissão insuficiente ({permission}) para o perfil {user['role']}.",
        )
    return user


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=160)
    password: str = Field(..., min_length=3, max_length=128)


@router.get("/accounts")
async def list_demo_accounts() -> dict[str, Any]:
    """Expose non-sensitive demo account list for local development quick-login."""
    if get_settings().environment != "development":
        return {"accounts": []}
    return {"accounts": [_public_user(u) for u in DEV_USERS.values()]}


@router.post("/login")
async def login(payload: LoginRequest, response: Response) -> dict[str, Any]:
    email = payload.email.strip().lower()
    record = DEV_USERS.get(email)
    candidate_hash = _hash_password(payload.password)
    if not record or not hmac.compare_digest(record["password_hash"], candidate_hash):
        raise HTTPException(
            status_code=401,
            detail="E-mail institucional ou senha inválidos.",
        )

    token = secrets.token_urlsafe(32)
    now = _now_iso()

    conn = await _get_db()
    if conn is not None:
        try:
            await conn.execute(
                """
                INSERT INTO user_sessions (token, user_email, created_at)
                VALUES ($1, $2, $3)
                """,
                token,
                email,
                now,
            )
        finally:
            await conn.close()
    else:
        _MEMORY_SESSIONS[token] = {"user_email": email, "created_at": now}

    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
        path="/",
        max_age=60 * 60 * 24 * 7,
    )
    return {"authenticated": True, "user": _public_user(record)}


@router.get("/me")
async def get_me(request: Request) -> dict[str, Any]:
    user = await resolve_session_user(request)
    return {"authenticated": user is not None, "user": user}


@router.post("/logout")
async def logout(request: Request, response: Response) -> dict[str, bool]:
    token = (request.cookies.get(SESSION_COOKIE_NAME) or "").strip()
    if token:
        conn = await _get_db()
        if conn is not None:
            try:
                await conn.execute(
                    "DELETE FROM user_sessions WHERE token = $1", token
                )
            finally:
                await conn.close()
        else:
            _MEMORY_SESSIONS.pop(token, None)

    response.delete_cookie(key=SESSION_COOKIE_NAME, path="/")
    return {"authenticated": False}
