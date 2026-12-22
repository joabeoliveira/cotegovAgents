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
_MANAGED_USERS: dict[str, dict[str, Any]] = {}
VALID_USER_ROLES = {"servidor", "revisor", "gestor", "admin"}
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
        "active": record.get("active", True) not in (False, "false"),
        "org_unit": record.get("org_unit", record.get("unit", "")),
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
            """CREATE TABLE IF NOT EXISTS managed_users (
                id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
                role TEXT NOT NULL, org_unit TEXT NOT NULL, active BOOLEAN NOT NULL DEFAULT TRUE,
                password_hash TEXT NOT NULL
            );"""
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
    managed = _MANAGED_USERS.get(email)
    if managed is None and conn is None:
        managed = _MANAGED_USERS.get(email)
    record = DEV_USERS.get(email) or _SSO_USERS.get(email) or sso_record
    if managed:
        record = {**managed, "role": managed["role"], "unit": managed["org_unit"]}
    elif conn is not None:
        db_conn = await _get_db()
        if db_conn is not None:
            try:
                managed_row = await db_conn.fetchrow("SELECT * FROM managed_users WHERE email = $1", email)
                if managed_row:
                    managed = dict(managed_row)
                    if not managed["active"]:
                        return None
                    record = {**managed, "role": managed["role"], "unit": managed["org_unit"]}
            finally:
                await db_conn.close()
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


class CreateManagedUserRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=160)
    email: str = Field(..., min_length=3, max_length=160)
    org_unit: str = Field(..., min_length=1, max_length=160)
    role: str
    password: str = Field(..., min_length=8, max_length=128)


class UpdateManagedUserRequest(BaseModel):
    role: str | None = None
    org_unit: str | None = Field(default=None, min_length=1, max_length=160)
    active: bool | None = None


async def _require_settings_admin(request: Request) -> dict[str, Any]:
    user = await resolve_session_user(request)
    if not user or "manage_settings" not in user.get("permissions", []):
        raise HTTPException(status_code=403, detail="Acesso restrito a administradores.")
    return user


def _managed_public(record: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": record["id"], "name": record["name"], "email": record["email"],
        "role": record["role"], "org_unit": record["org_unit"],
        "active": bool(record["active"]),
    }


@router.get("/users")
async def list_managed_users(request: Request) -> dict[str, Any]:
    await _require_settings_admin(request)
    users = [_managed_public(u) for u in _MANAGED_USERS.values()]
    conn = await _get_db()
    if conn is not None:
        try:
            rows = await conn.fetch("SELECT id, name, email, role, org_unit, active FROM managed_users ORDER BY name")
            users = [_managed_public(dict(row)) for row in rows]
        finally:
            await conn.close()
    # Include built-in accounts while keeping their credential fields private.
    known = {u["email"] for u in users}
    for record in DEV_USERS.values():
        if record["email"] not in known:
            role = "admin" if "admin" in record["role"].lower() else "revisor"
            users.append({"id": record["id"], "name": record["name"], "email": record["email"], "role": role, "org_unit": record["unit"], "active": True})
    return {"users": users}


@router.post("/users", status_code=201)
async def create_managed_user(payload: CreateManagedUserRequest, request: Request) -> dict[str, Any]:
    await _require_settings_admin(request)
    email = payload.email.strip().lower()
    role = payload.role.strip().lower()
    if "@" not in email:
        raise HTTPException(status_code=422, detail="Informe um e-mail válido.")
    if role not in VALID_USER_ROLES:
        raise HTTPException(status_code=422, detail="Perfil inválido.")
    if email in DEV_USERS or email in _SSO_USERS or email in _MANAGED_USERS:
        raise HTTPException(status_code=409, detail="Já existe um servidor com este e-mail.")
    record: dict[str, Any] = {
        "id": f"usr-{secrets.token_hex(8)}", "name": payload.name.strip(), "email": email,
        "initials": _compute_initials(payload.name), "role": role,
        "org_unit": payload.org_unit.strip(), "unit": payload.org_unit.strip(),
        "active": True, "password_hash": _hash_password(payload.password),
    }
    conn = await _get_db()
    if conn is not None:
        try:
            await conn.execute("INSERT INTO managed_users (id,email,name,role,org_unit,active,password_hash) VALUES ($1,$2,$3,$4,$5,TRUE,$6)", record["id"], email, record["name"], role, record["org_unit"], record["password_hash"])
        except asyncpg.UniqueViolationError as exc:
            raise HTTPException(status_code=409, detail="Já existe um servidor com este e-mail.") from exc
        finally:
            await conn.close()
    _MANAGED_USERS[email] = record
    return {"user": _managed_public(record)}


@router.patch("/users/{user_id}")
async def update_managed_user(user_id: str, payload: UpdateManagedUserRequest, request: Request) -> dict[str, Any]:
    await _require_settings_admin(request)
    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=422, detail="Informe ao menos uma alteração.")
    if "role" in changes:
        changes["role"] = str(changes["role"]).strip().lower()
        if changes["role"] not in VALID_USER_ROLES:
            raise HTTPException(status_code=422, detail="Perfil inválido.")
    record = next((u for u in _MANAGED_USERS.values() if u["id"] == user_id), None)
    if record is None:
        demo = next((u for u in DEV_USERS.values() if u["id"] == user_id), None)
        if demo:
            record = {**demo, "org_unit": demo["unit"], "active": True}
    conn = await _get_db()
    if conn is not None:
        try:
            row = await conn.fetchrow("SELECT * FROM managed_users WHERE id = $1", user_id)
            if row is None and record is not None:
                row = await conn.fetchrow("SELECT * FROM managed_users WHERE email = $1", record["email"])
            if row:
                record = dict(row)
                for key, value in changes.items(): record[key] = value
                await conn.execute("UPDATE managed_users SET role=$2, org_unit=$3, active=$4 WHERE id=$1", user_id, record["role"], record["org_unit"], record["active"])
            elif record is not None:
                for key, value in changes.items(): record[key] = value
                await conn.execute("INSERT INTO managed_users (id,email,name,role,org_unit,active,password_hash) VALUES ($1,$2,$3,$4,$5,$6,$7)", record["id"], record["email"], record["name"], record["role"], record["org_unit"], record["active"], record["password_hash"])
        finally:
            await conn.close()
    if not record:
        raise HTTPException(status_code=404, detail="Servidor não encontrado.")
    if conn is None:
        for key, value in changes.items(): record[key] = value
    _MANAGED_USERS[record["email"]] = record
    return {"user": _managed_public(record)}


@router.get("/accounts")
async def list_demo_accounts() -> dict[str, Any]:
    """Expose non-sensitive demo account list for local development quick-login."""
    if get_settings().environment != "development":
        return {"accounts": []}
    return {"accounts": [_public_user(u) for u in DEV_USERS.values()]}


@router.post("/login")
async def login(payload: LoginRequest, response: Response) -> dict[str, Any]:
    email = payload.email.strip().lower()
    record = _MANAGED_USERS.get(email) or DEV_USERS.get(email)
    if record is None:
        conn = await _get_db()
        if conn is not None:
            try:
                row = await conn.fetchrow("SELECT * FROM managed_users WHERE email=$1", email)
                if row:
                    record = dict(row)
                    _MANAGED_USERS[email] = record
            finally:
                await conn.close()
    candidate_hash = _hash_password(payload.password)
    if not record or record.get("active", True) is False or not hmac.compare_digest(record["password_hash"], candidate_hash):
        raise HTTPException(
            status_code=401,
            detail="E-mail institucional ou senha inválidos.",
        )

    await _create_session(email, response)
    public_record = {**record, "unit": record.get("org_unit", record.get("unit", ""))}
    return {"authenticated": True, "user": _public_user(public_record)}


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
