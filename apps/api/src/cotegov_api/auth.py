from __future__ import annotations

import hashlib
import hmac
import json
import logging
import secrets
import time
from datetime import datetime, timezone
from typing import Any
from urllib.parse import urlencode

import asyncpg
import httpx
from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import RedirectResponse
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
_SSO_USERS: dict[str, dict[str, str]] = {}
_OIDC_STATES: dict[str, float] = {}
_OIDC_STATE_TTL_SECONDS = 600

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
        await conn.execute(
            """
            CREATE TABLE IF NOT EXISTS sso_users (
                email TEXT PRIMARY KEY,
                profile_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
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


async def _persist_sso_user(record: dict[str, str]) -> None:
    email = record["email"]
    _SSO_USERS[email] = record
    conn = await _get_db()
    if conn is not None:
        try:
            await conn.execute(
                """
                INSERT INTO sso_users (email, profile_json, updated_at)
                VALUES ($1, $2, $3)
                ON CONFLICT (email) DO UPDATE
                SET profile_json = EXCLUDED.profile_json,
                    updated_at = EXCLUDED.updated_at
                """,
                email,
                json.dumps(record, ensure_ascii=False),
                _now_iso(),
            )
        finally:
            await conn.close()


async def _create_session(email: str, response: Response) -> str:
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
    return token


async def resolve_session_user(request: Request) -> dict[str, Any] | None:
    token = (
        request.cookies.get(SESSION_COOKIE_NAME)
        or request.headers.get("X-Session-Token")
        or ""
    ).strip()
    if not token:
        return None

    email: str | None = None
    sso_record: dict[str, str] | None = None
    conn = await _get_db()
    if conn is not None:
        try:
            row = await conn.fetchrow(
                "SELECT user_email FROM user_sessions WHERE token = $1", token
            )
            if row:
                email = row["user_email"]
                if email and email not in DEV_USERS and email not in _SSO_USERS:
                    sso_row = await conn.fetchrow(
                        "SELECT profile_json FROM sso_users WHERE email = $1", email
                    )
                    if sso_row:
                        parsed = json.loads(sso_row["profile_json"])
                        if isinstance(parsed, dict):
                            sso_record = {str(k): str(v) for k, v in parsed.items()}
                            _SSO_USERS[email] = sso_record
        finally:
            await conn.close()
    else:
        sess = _MEMORY_SESSIONS.get(token)
        if sess:
            email = sess["user_email"]

    if not email:
        return None
    record = DEV_USERS.get(email) or _SSO_USERS.get(email) or sso_record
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

    await _create_session(email, response)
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


def _is_oidc_configured() -> bool:
    settings = get_settings()
    return bool(settings.oidc_issuer_url.strip() and settings.oidc_client_id.strip())


def _prune_expired_oidc_states() -> None:
    now = time.monotonic()
    expired = [key for key, exp in _OIDC_STATES.items() if now > exp]
    for key in expired:
        _OIDC_STATES.pop(key, None)


def _compute_initials(name: str) -> str:
    parts = [part for part in name.strip().split() if part]
    if len(parts) >= 2:
        return f"{parts[0][0]}{parts[-1][0]}".upper()
    if len(parts) == 1:
        return parts[0][:2].upper()
    return "SS"


async def _discover_oidc_endpoints(issuer_url: str) -> dict[str, str]:
    base = issuer_url.rstrip("/")
    fallback = {
        "authorization_endpoint": f"{base}/authorize",
        "token_endpoint": f"{base}/token",
        "userinfo_endpoint": f"{base}/userinfo",
    }
    discovery_url = f"{base}/.well-known/openid-configuration"
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.get(discovery_url)
            if resp.status_code == 200:
                data = resp.json()
                if isinstance(data, dict):
                    return {
                        "authorization_endpoint": str(
                            data.get("authorization_endpoint")
                            or fallback["authorization_endpoint"]
                        ),
                        "token_endpoint": str(
                            data.get("token_endpoint") or fallback["token_endpoint"]
                        ),
                        "userinfo_endpoint": str(
                            data.get("userinfo_endpoint")
                            or fallback["userinfo_endpoint"]
                        ),
                    }
    except (httpx.HTTPError, ValueError) as exc:
        logger.debug(
            "OIDC discovery fallback for %s: %s",
            issuer_url,
            type(exc).__name__,
        )
    return fallback


async def _exchange_oidc_code(code: str) -> dict[str, Any]:
    settings = get_settings()
    endpoints = await _discover_oidc_endpoints(settings.oidc_issuer_url.strip())
    token_endpoint = endpoints["token_endpoint"]

    form_data: dict[str, str] = {
        "grant_type": "authorization_code",
        "code": code,
        "redirect_uri": settings.oidc_redirect_uri.strip(),
        "client_id": settings.oidc_client_id.strip(),
    }
    if settings.oidc_client_secret.strip():
        form_data["client_secret"] = settings.oidc_client_secret.strip()

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(token_endpoint, data=form_data)
            resp.raise_for_status()
            payload = resp.json()
            if not isinstance(payload, dict):
                raise ValueError("Invalid token response payload")
            return payload
    except (httpx.HTTPError, ValueError) as exc:
        logger.warning("OIDC token exchange failed: %s", type(exc).__name__)
        raise HTTPException(
            status_code=502,
            detail="Falha ao trocar código de autorização OIDC.",
        ) from exc


async def _fetch_oidc_userinfo(access_token: str) -> dict[str, Any]:
    settings = get_settings()
    endpoints = await _discover_oidc_endpoints(settings.oidc_issuer_url.strip())
    userinfo_endpoint = endpoints["userinfo_endpoint"]

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(
                userinfo_endpoint,
                headers={"Authorization": f"Bearer {access_token}"},
            )
            resp.raise_for_status()
            payload = resp.json()
            if not isinstance(payload, dict):
                raise ValueError("Invalid userinfo response payload")
            return payload
    except (httpx.HTTPError, ValueError) as exc:
        logger.warning("OIDC userinfo lookup failed: %s", type(exc).__name__)
        raise HTTPException(
            status_code=502,
            detail="Falha ao consultar perfil do usuário no provedor OIDC.",
        ) from exc


@router.get("/oidc/config")
async def get_oidc_config() -> dict[str, Any]:
    settings = get_settings()
    return {
        "configured": _is_oidc_configured(),
        "providerName": settings.oidc_provider_name,
        "issuerUrl": settings.oidc_issuer_url.strip(),
        "startUrl": "/api/auth/oidc/start",
    }


@router.get("/oidc/start")
async def start_oidc_login() -> RedirectResponse:
    if not _is_oidc_configured():
        raise HTTPException(
            status_code=503,
            detail=(
                "SSO OIDC não configurado. Defina OIDC_ISSUER_URL e "
                "OIDC_CLIENT_ID no arquivo .env."
            ),
        )

    settings = get_settings()
    _prune_expired_oidc_states()
    state = secrets.token_urlsafe(24)
    _OIDC_STATES[state] = time.monotonic() + _OIDC_STATE_TTL_SECONDS

    endpoints = await _discover_oidc_endpoints(settings.oidc_issuer_url.strip())
    auth_endpoint = endpoints["authorization_endpoint"]
    query = urlencode(
        {
            "response_type": "code",
            "client_id": settings.oidc_client_id.strip(),
            "redirect_uri": settings.oidc_redirect_uri.strip(),
            "scope": settings.oidc_scopes.strip(),
            "state": state,
        }
    )
    separator = "&" if "?" in auth_endpoint else "?"
    return RedirectResponse(url=f"{auth_endpoint}{separator}{query}", status_code=302)


@router.get("/oidc/callback")
async def oidc_callback(code: str = "", state: str = "") -> RedirectResponse:
    _prune_expired_oidc_states()
    expires_at = _OIDC_STATES.pop(state, None) if state else None
    if expires_at is None or time.monotonic() > expires_at:
        raise HTTPException(
            status_code=400,
            detail="Parâmetro state OIDC inválido ou expirado.",
        )

    if not code.strip():
        raise HTTPException(
            status_code=400,
            detail="Código de autorização OIDC ausente.",
        )

    token_data = await _exchange_oidc_code(code.strip())
    access_token = str(token_data.get("access_token") or "").strip()
    if not access_token:
        raise HTTPException(
            status_code=502,
            detail="Token de acesso OIDC ausente na resposta do provedor.",
        )

    userinfo = await _fetch_oidc_userinfo(access_token)
    email = str(
        userinfo.get("email") or userinfo.get("preferred_username") or ""
    ).strip().lower()
    if not email:
        raise HTTPException(
            status_code=400,
            detail="Perfil OIDC sem e-mail institucional.",
        )

    name = str(userinfo.get("name") or email.split("@")[0]).strip()
    role = str(userinfo.get("role") or "Servidor(a) · SSO").strip()
    unit = str(
        userinfo.get("unit") or userinfo.get("department") or "Órgão Integrado"
    ).strip()

    record = {
        "id": f"sso-{hashlib.sha256(email.encode('utf-8')).hexdigest()[:10]}",
        "email": email,
        "name": name,
        "initials": _compute_initials(name),
        "role": role,
        "unit": unit,
        "access_level": "SSO Institucional",
    }
    await _persist_sso_user(record)

    redirect = RedirectResponse(url="/bots", status_code=302)
    await _create_session(email, redirect)
    return redirect
