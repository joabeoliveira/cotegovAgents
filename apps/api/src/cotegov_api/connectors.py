from __future__ import annotations

import logging
import re
import secrets
import time
from datetime import datetime, timezone
from typing import Any, Literal
from urllib.parse import quote_plus, urlencode, urlparse

import asyncpg
import httpx
from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field

from cotegov_api.auth import require_permission
from cotegov_api.config import get_settings
from cotegov_api.crypto import decrypt_secret, encrypt_secret, get_encryption_status
from cotegov_api.public_tools import mask_cpf

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/connectors", tags=["connectors"])

# Catálogo oficial mantido pela API para integrações que usam credenciais próprias.
OFFICIAL_CONNECTORS: list[dict[str, Any]] = [
    {
        "id": "conn-github",
        "name": "GitHub",
        "auth_type": "api_key",
        "mode": "Somente leitura (A0)",
        "description": "Consulta repositórios, issues, pull requests e arquivos no GitHub em modo somente leitura.",
        "capabilities": [
            "Consultar repositórios, issues e pull requests.",
            "Ler arquivos e código-fonte sem modificar conteúdo.",
        ],
    }
]

# Read-only OAuth scopes aligned with A0 governance
GOOGLE_SCOPES: dict[str, list[str]] = {
    "conn-gmail": [
        "openid",
        "email",
        "profile",
        "https://www.googleapis.com/auth/gmail.readonly",
    ],
    "conn-google-drive": [
        "openid",
        "email",
        "profile",
        "https://www.googleapis.com/auth/drive.readonly",
    ],
    "conn-google-docs": [
        "openid",
        "email",
        "profile",
        "https://www.googleapis.com/auth/documents.readonly",
    ],
    "conn-google-sheets": [
        "openid",
        "email",
        "profile",
        "https://www.googleapis.com/auth/spreadsheets.readonly",
    ],
    "conn-google-calendar": [
        "openid",
        "email",
        "profile",
        "https://www.googleapis.com/auth/calendar.readonly",
    ],
}

MICROSOFT_SCOPES: dict[str, list[str]] = {
    "conn-ms-teams": ["openid", "profile", "email", "offline_access", "User.Read", "Team.ReadBasic.All"],
    "conn-onedrive": ["openid", "profile", "email", "offline_access", "User.Read", "Files.Read"],
}

# In-memory fallback when local Postgres is offline
_MEMORY_ACCOUNTS: dict[str, dict[str, Any]] = {}
_MEMORY_TOOLS: dict[str, dict[str, Any]] = {}
_OAUTH_STATES: dict[str, dict[str, str]] = {}


def _mask_secret(secret: str) -> str:
    clean = secret.strip()
    if not clean:
        return ""
    if len(clean) <= 4:
        return "••••"
    return f"••••{clean[-4:]}"


def _read_decrypted_secret(record: dict[str, Any]) -> str:
    """Decrypt a persisted connector/tool secret for internal server-side verification only."""
    return decrypt_secret(str(record.get("secret_value", "")))


def _now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%d/%m/%Y %H:%M UTC")


async def _get_db() -> asyncpg.Connection | None:
    try:
        conn = await asyncpg.connect(get_settings().database_url, timeout=2)
        await conn.execute(
            """
            CREATE TABLE IF NOT EXISTS connector_accounts (
                id TEXT PRIMARY KEY,
                connector_id TEXT NOT NULL,
                auth_type TEXT NOT NULL,
                account_label TEXT NOT NULL,
                base_url TEXT DEFAULT '',
                secret_value TEXT DEFAULT '',
                secret_hint TEXT DEFAULT '',
                extra_id TEXT DEFAULT '',
                status TEXT NOT NULL DEFAULT 'connected',
                verification_note TEXT DEFAULT '',
                verified_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS custom_tools (
                id TEXT PRIMARY KEY,
                kind TEXT NOT NULL,
                name TEXT NOT NULL,
                method TEXT DEFAULT 'GET',
                endpoint_url TEXT NOT NULL,
                auth_header TEXT DEFAULT '',
                secret_value TEXT DEFAULT '',
                secret_hint TEXT DEFAULT '',
                description TEXT DEFAULT '',
                status TEXT NOT NULL DEFAULT 'connected',
                verified_at TEXT NOT NULL
            );
            """
        )
        return conn
    except (asyncpg.PostgresError, OSError, TimeoutError, ValueError) as exc:
        logger.debug("Using in-memory connector store (DB unavailable): %s", type(exc).__name__)
        return None


class ConnectRequest(BaseModel):
    auth_type: Literal["api_key", "bot_token", "public_api"] = "api_key"
    account_label: str = Field(default="", max_length=120)
    secret: str = Field(default="", max_length=1024)
    base_url: str = Field(default="", max_length=512)
    extra_id: str = Field(default="", max_length=128)


class CustomToolCreateRequest(BaseModel):
    kind: Literal["http_api", "mcp_server"]
    name: str = Field(..., min_length=2, max_length=100)
    method: Literal["GET", "POST"] = "GET"
    endpoint_url: str = Field(..., min_length=8, max_length=512)
    auth_header: str = Field(default="Authorization", max_length=80)
    secret: str = Field(default="", max_length=1024)
    description: str = Field(default="", max_length=300)


async def _verify_connector_live(
    connector_id: str, req: ConnectRequest
) -> tuple[bool, str, str]:
    """Perform a real, read-only connectivity check against the target service."""
    timeout = httpx.Timeout(8.0)

    try:
        async with httpx.AsyncClient(timeout=timeout, follow_redirects=True) as client:
            if connector_id == "conn-telegram":
                if not req.secret.strip():
                    return False, "", "Informe o Bot Token gerado pelo @BotFather."
                resp = await client.get(
                    f"https://api.telegram.org/bot{req.secret.strip()}/getMe"
                )
                data = resp.json()
                if resp.status_code == 200 and data.get("ok"):
                    bot_user = data.get("result", {}).get("username", "telegram_bot")
                    return True, f"@{bot_user}", "Bot Token verificado ao vivo na API do Telegram."
                return False, "", "Token rejeitado pela API do Telegram (verifique o token no @BotFather)."

            if connector_id == "conn-whatsapp":
                if not req.secret.strip() or not req.extra_id.strip():
                    return (
                        False,
                        "",
                        "Informe o Token da Cloud API da Meta e o Phone Number ID.",
                    )
                resp = await client.get(
                    f"https://graph.facebook.com/v21.0/{req.extra_id.strip()}",
                    headers={"Authorization": f"Bearer {req.secret.strip()}"},
                )
                if resp.status_code == 200:
                    payload = resp.json()
                    display = payload.get("display_phone_number") or req.extra_id.strip()
                    return True, display, "Conta WhatsApp Business verificada na Graph API."
                return False, "", f"Falha na validação Meta Graph API (HTTP {resp.status_code})."

            if connector_id == "conn-notion":
                if not req.secret.strip():
                    return False, "", "Informe o Internal Integration Token do Notion."
                resp = await client.get(
                    "https://api.notion.com/v1/users/me",
                    headers={
                        "Authorization": f"Bearer {req.secret.strip()}",
                        "Notion-Version": "2022-06-28",
                    },
                )
                if resp.status_code == 200:
                    bot_name = resp.json().get("name") or "Notion Workspace"
                    return True, bot_name, "Token validado na API oficial do Notion."
                return False, "", f"Token rejeitado pelo Notion (HTTP {resp.status_code})."

            if connector_id == "conn-airtable":
                if not req.secret.strip():
                    return False, "", "Informe o Personal Access Token do Airtable."
                resp = await client.get(
                    "https://api.airtable.com/v0/meta/whoami",
                    headers={"Authorization": f"Bearer {req.secret.strip()}"},
                )
                if resp.status_code == 200:
                    uid = resp.json().get("id") or "Airtable"
                    return True, f"Airtable ({uid})", "Token validado na API do Airtable."
                return False, "", f"Token rejeitado pelo Airtable (HTTP {resp.status_code})."

            if connector_id == "conn-github":
                if not req.secret.strip():
                    return False, "", "Informe o Personal Access Token (PAT) do GitHub."
                resp = await client.get(
                    "https://api.github.com/user",
                    headers={
                        "Authorization": f"Bearer {req.secret.strip()}",
                        "Accept": "application/vnd.github+json",
                    },
                )
                if resp.status_code == 200:
                    login = resp.json().get("login")
                    if isinstance(login, str) and login:
                        return True, login, "Token validado na API oficial do GitHub."
                    return False, "", "A API do GitHub não retornou o login da conta."
                return False, "", f"Token rejeitado pelo GitHub (HTTP {resp.status_code})."

            if connector_id == "conn-slack":
                if not req.secret.strip():
                    return False, "", "Informe o Bot User OAuth Token (xoxb-...)."
                resp = await client.post(
                    "https://slack.com/api/auth.test",
                    headers={"Authorization": f"Bearer {req.secret.strip()}"},
                )
                data = resp.json()
                if resp.status_code == 200 and data.get("ok"):
                    team = data.get("team") or "Slack Workspace"
                    return True, team, "Token verificado ao vivo na API do Slack."
                return False, "", f"Token rejeitado pelo Slack ({data.get('error', 'erro')})."

            if connector_id == "conn-pncp":
                resp = await client.get(
                    "https://pncp.gov.br/api/consulta/v1/orgaos",
                    params={"pagina": 1, "tamanhoPagina": 1},
                )
                if resp.status_code < 500:
                    return True, "PNCP · API Pública", f"Endpoint público PNCP acessível (HTTP {resp.status_code})."
                return False, "", f"PNCP indisponível no momento (HTTP {resp.status_code})."

            if connector_id == "conn-comprasgov":
                resp = await client.get(
                    "https://dadosabertos.compras.gov.br/modulo-pesquisa-preco/1_consultarMaterial",
                    params={"pagina": 1, "tamanhoPagina": 1},
                )
                if resp.status_code < 500:
                    return True, "Compras.gov.br · Dados Abertos", f"API Dados Abertos acessível (HTTP {resp.status_code})."
                return False, "", f"API Compras.gov.br indisponível (HTTP {resp.status_code})."

            # Cotegov, RepactuaGov, Diário Oficial, Tavily, Firecrawl, Supabase, etc.
            if req.base_url.strip():
                headers: dict[str, str] = {}
                if req.secret.strip():
                    headers["Authorization"] = f"Bearer {req.secret.strip()}"
                resp = await client.get(req.base_url.strip(), headers=headers)
                if resp.status_code < 500:
                    label = req.account_label.strip() or req.base_url.strip()
                    return True, label, f"Endpoint respondeu HTTP {resp.status_code}."
                return False, "", f"Endpoint retornou erro HTTP {resp.status_code}."

            if req.auth_type == "public_api":
                return True, req.account_label.strip() or "Acesso público (A0)", "Conector público ativado em modo leitura."

            if not req.secret.strip():
                return False, "", "Informe a chave de API / token ou a URL do serviço."

            return (
                True,
                req.account_label.strip() or f"Chave configurada ({_mask_secret(req.secret)})",
                "Credencial salva no servidor (modo leitura A0).",
            )
    except httpx.HTTPError as exc:
        return False, "", f"Não foi possível alcançar o serviço remoto ({type(exc).__name__})."


@router.get("")
async def list_connectors_state() -> dict[str, Any]:
    settings = get_settings()
    conn = await _get_db()
    accounts: list[dict[str, Any]] = []
    tools: list[dict[str, Any]] = []
    storage = "memory"

    if conn is not None:
        storage = "postgres"
        try:
            rows = await conn.fetch(
                """
                SELECT id, connector_id, auth_type, account_label, base_url,
                       secret_hint, extra_id, status, verification_note, verified_at
                FROM connector_accounts
                ORDER BY verified_at DESC
                """
            )
            accounts = [dict(r) for r in rows]

            tool_rows = await conn.fetch(
                """
                SELECT id, kind, name, method, endpoint_url, auth_header,
                       secret_hint, description, status, verified_at
                FROM custom_tools
                ORDER BY verified_at DESC
                """
            )
            tools = [dict(r) for r in tool_rows]
        finally:
            await conn.close()
    else:
        accounts = [
            {k: v for k, v in item.items() if k != "secret_value"}
            for item in _MEMORY_ACCOUNTS.values()
        ]
        tools = [
            {k: v for k, v in item.items() if k != "secret_value"}
            for item in _MEMORY_TOOLS.values()
        ]

    return {
        "storage": storage,
        "catalog": OFFICIAL_CONNECTORS,
        "secret_encryption": get_encryption_status(),
        "oauth_configured": {
            "google": bool(settings.google_client_id and settings.google_client_secret),
            "microsoft": bool(settings.microsoft_client_id and settings.microsoft_client_secret),
        },
        "oauth_callback_url": f"{settings.api_public_url}/api/v1/connectors/oauth/callback",
        "accounts": accounts,
        "custom_tools": tools,
    }


@router.get("/{connector_id}/oauth/start")
async def start_oauth_flow(connector_id: str) -> dict[str, Any]:
    settings = get_settings()
    callback_url = f"{settings.api_public_url}/api/v1/connectors/oauth/callback"

    if connector_id in GOOGLE_SCOPES:
        if not settings.google_client_id or not settings.google_client_secret:
            return {
                "needs_env_config": True,
                "provider": "google",
                "required_env": ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
                "callback_url": callback_url,
                "message": (
                    "Configure GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET no arquivo .env "
                    "da API e cadastre a URL de callback no Google Cloud Console para "
                    "habilitar o login OAuth 2.0 real."
                ),
            }
        state = secrets.token_urlsafe(24)
        _OAUTH_STATES[state] = {"connector_id": connector_id, "provider": "google"}
        params = urlencode(
            {
                "client_id": settings.google_client_id,
                "redirect_uri": callback_url,
                "response_type": "code",
                "scope": " ".join(GOOGLE_SCOPES[connector_id]),
                "access_type": "offline",
                "prompt": "consent",
                "state": state,
            }
        )
        return {
            "needs_env_config": False,
            "authorization_url": f"https://accounts.google.com/o/oauth2/v2/auth?{params}",
        }

    if connector_id in MICROSOFT_SCOPES:
        if not settings.microsoft_client_id or not settings.microsoft_client_secret:
            return {
                "needs_env_config": True,
                "provider": "microsoft",
                "required_env": ["MICROSOFT_CLIENT_ID", "MICROSOFT_CLIENT_SECRET"],
                "callback_url": callback_url,
                "message": (
                    "Configure MICROSOFT_CLIENT_ID e MICROSOFT_CLIENT_SECRET no arquivo .env "
                    "da API e cadastre a URL de callback no Microsoft Entra ID para "
                    "habilitar o login OAuth 2.0 real."
                ),
            }
        state = secrets.token_urlsafe(24)
        _OAUTH_STATES[state] = {"connector_id": connector_id, "provider": "microsoft"}
        params = urlencode(
            {
                "client_id": settings.microsoft_client_id,
                "redirect_uri": callback_url,
                "response_type": "code",
                "scope": " ".join(MICROSOFT_SCOPES[connector_id]),
                "state": state,
            }
        )
        return {
            "needs_env_config": False,
            "authorization_url": f"https://login.microsoftonline.com/common/oauth2/v2.0/authorize?{params}",
        }

    raise HTTPException(
        status_code=400,
        detail="Este conector não utiliza fluxo OAuth 2.0.",
    )


@router.get("/oauth/callback")
async def oauth_callback(
    code: str = Query(default=""),
    state: str = Query(default=""),
    error: str = Query(default=""),
) -> RedirectResponse:
    settings = get_settings()
    redirect_base = f"{settings.web_public_url}/bots?view=conectores"

    if error or not code or state not in _OAUTH_STATES:
        return RedirectResponse(url=f"{redirect_base}&oauth_error={error or 'invalid_state'}")

    meta = _OAUTH_STATES.pop(state)
    connector_id = meta["connector_id"]
    provider = meta["provider"]
    callback_url = f"{settings.api_public_url}/api/v1/connectors/oauth/callback"

    account_label = f"Conta {provider.title()}"
    access_token = ""

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            if provider == "google":
                token_resp = await client.post(
                    "https://oauth2.googleapis.com/token",
                    data={
                        "code": code,
                        "client_id": settings.google_client_id,
                        "client_secret": settings.google_client_secret,
                        "redirect_uri": callback_url,
                        "grant_type": "authorization_code",
                    },
                )
                token_data = token_resp.json()
                access_token = token_data.get("access_token", "")
                if access_token:
                    user_resp = await client.get(
                        "https://www.googleapis.com/oauth2/v2/userinfo",
                        headers={"Authorization": f"Bearer {access_token}"},
                    )
                    if user_resp.status_code == 200:
                        account_label = user_resp.json().get("email") or account_label
            elif provider == "microsoft":
                token_resp = await client.post(
                    "https://login.microsoftonline.com/common/oauth2/v2.0/token",
                    data={
                        "code": code,
                        "client_id": settings.microsoft_client_id,
                        "client_secret": settings.microsoft_client_secret,
                        "redirect_uri": callback_url,
                        "grant_type": "authorization_code",
                    },
                )
                token_data = token_resp.json()
                access_token = token_data.get("access_token", "")
                if access_token:
                    me_resp = await client.get(
                        "https://graph.microsoft.com/v1.0/me",
                        headers={"Authorization": f"Bearer {access_token}"},
                    )
                    if me_resp.status_code == 200:
                        me = me_resp.json()
                        account_label = (
                            me.get("mail")
                            or me.get("userPrincipalName")
                            or account_label
                        )
    except httpx.HTTPError:
        return RedirectResponse(url=f"{redirect_base}&oauth_error=token_exchange_failed")

    if not access_token:
        return RedirectResponse(url=f"{redirect_base}&oauth_error=no_access_token")

    account_id = f"acc-{secrets.token_hex(6)}"
    record = {
        "id": account_id,
        "connector_id": connector_id,
        "auth_type": "oauth2",
        "account_label": account_label,
        "base_url": "",
        "secret_value": encrypt_secret(access_token),
        "secret_hint": _mask_secret(access_token),
        "extra_id": "",
        "status": "connected",
        "verification_note": f"Autenticado via OAuth 2.0 ({provider.title()}) em modo somente leitura.",
        "verified_at": _now_iso(),
    }

    conn = await _get_db()
    if conn is not None:
        try:
            await conn.execute(
                """
                INSERT INTO connector_accounts
                (id, connector_id, auth_type, account_label, base_url, secret_value,
                 secret_hint, extra_id, status, verification_note, verified_at)
                VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
                """,
                record["id"],
                record["connector_id"],
                record["auth_type"],
                record["account_label"],
                record["base_url"],
                record["secret_value"],
                record["secret_hint"],
                record["extra_id"],
                record["status"],
                record["verification_note"],
                record["verified_at"],
            )
        finally:
            await conn.close()
    else:
        _MEMORY_ACCOUNTS[account_id] = record

    return RedirectResponse(url=f"{redirect_base}&connected={connector_id}")


@router.post("/{connector_id}/connect")
async def connect_with_credentials(
    connector_id: str, payload: ConnectRequest
) -> dict[str, Any]:
    ok, resolved_label, note = await _verify_connector_live(connector_id, payload)
    if not ok:
        raise HTTPException(status_code=400, detail=note)

    account_id = f"acc-{secrets.token_hex(6)}"
    record = {
        "id": account_id,
        "connector_id": connector_id,
        "auth_type": payload.auth_type,
        "account_label": payload.account_label.strip() or resolved_label,
        "base_url": payload.base_url.strip(),
        "secret_value": encrypt_secret(payload.secret.strip()),
        "secret_hint": _mask_secret(payload.secret),
        "extra_id": payload.extra_id.strip(),
        "status": "connected",
        "verification_note": note,
        "verified_at": _now_iso(),
    }

    conn = await _get_db()
    if conn is not None:
        try:
            await conn.execute(
                """
                INSERT INTO connector_accounts
                (id, connector_id, auth_type, account_label, base_url, secret_value,
                 secret_hint, extra_id, status, verification_note, verified_at)
                VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
                """,
                record["id"],
                record["connector_id"],
                record["auth_type"],
                record["account_label"],
                record["base_url"],
                record["secret_value"],
                record["secret_hint"],
                record["extra_id"],
                record["status"],
                record["verification_note"],
                record["verified_at"],
            )
        finally:
            await conn.close()
    else:
        _MEMORY_ACCOUNTS[account_id] = record

    return {k: v for k, v in record.items() if k != "secret_value"}


@router.delete("/accounts/{account_id}")
async def disconnect_account(account_id: str, request: Request) -> dict[str, str]:
    await require_permission(request, "manage_connectors")
    conn = await _get_db()
    if conn is not None:
        try:
            await conn.execute(
                "DELETE FROM connector_accounts WHERE id = $1", account_id
            )
        finally:
            await conn.close()
    else:
        _MEMORY_ACCOUNTS.pop(account_id, None)
    return {"status": "disconnected", "id": account_id}


@router.post("/custom-tools")
async def create_custom_tool(payload: CustomToolCreateRequest) -> dict[str, Any]:
    status = "connected"
    note = "Ferramenta registrada no servidor."
    try:
        async with httpx.AsyncClient(timeout=6.0, follow_redirects=True) as client:
            headers: dict[str, str] = {}
            if payload.secret.strip() and payload.auth_header.strip():
                headers[payload.auth_header.strip()] = payload.secret.strip()
            resp = await client.request(
                payload.method if payload.kind == "http_api" else "GET",
                payload.endpoint_url.strip(),
                headers=headers,
            )
            note = f"Teste de conectividade: HTTP {resp.status_code}."
            if resp.status_code >= 500:
                status = "warning"
    except httpx.HTTPError as exc:
        status = "warning"
        note = f"Salva localmente; endpoint inacessível no teste ({type(exc).__name__})."

    tool_id = f"tool-{secrets.token_hex(6)}"
    record = {
        "id": tool_id,
        "kind": payload.kind,
        "name": payload.name.strip(),
        "method": payload.method,
        "endpoint_url": payload.endpoint_url.strip(),
        "auth_header": payload.auth_header.strip(),
        "secret_value": encrypt_secret(payload.secret.strip()),
        "secret_hint": _mask_secret(payload.secret),
        "description": payload.description.strip() or note,
        "status": status,
        "verified_at": _now_iso(),
    }

    conn = await _get_db()
    if conn is not None:
        try:
            await conn.execute(
                """
                INSERT INTO custom_tools
                (id, kind, name, method, endpoint_url, auth_header, secret_value,
                 secret_hint, description, status, verified_at)
                VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
                """,
                record["id"],
                record["kind"],
                record["name"],
                record["method"],
                record["endpoint_url"],
                record["auth_header"],
                record["secret_value"],
                record["secret_hint"],
                record["description"],
                record["status"],
                record["verified_at"],
            )
        finally:
            await conn.close()
    else:
        _MEMORY_TOOLS[tool_id] = record

    return {k: v for k, v in record.items() if k != "secret_value"}


def _safe_custom_tool_preview(text: str, secret: str = "") -> str:
    safe_text = mask_cpf(text)
    if secret:
        safe_text = safe_text.replace(secret, "[SEGREDO OCULTO]")
    return re.sub(
        r'(?i)("?(?:authorization|proxy-authorization|api[_-]?key|access[_-]?token|refresh[_-]?token|token|secret|password)"?\s*[:=]\s*"?)[^"\s,}]+',
        r"\1[SEGREDO OCULTO]",
        safe_text,
    )[:1500]


async def _get_custom_tool_record(tool_id: str) -> dict[str, Any] | None:
    conn = await _get_db()
    if conn is None:
        record = _MEMORY_TOOLS.get(tool_id)
        return dict(record) if record else None
    try:
        row = await conn.fetchrow(
            """
            SELECT id, kind, name, method, endpoint_url, auth_header, secret_value
            FROM custom_tools WHERE id = $1
            """,
            tool_id,
        )
        return dict(row) if row else None
    finally:
        await conn.close()


@router.post("/custom-tools/{tool_id}/test")
async def test_custom_tool(tool_id: str, request: Request) -> dict[str, Any]:
    user = await require_permission(request, "manage_connectors")
    record = await _get_custom_tool_record(tool_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Ferramenta não encontrada.")

    kind = str(record.get("kind") or "http_api").strip().lower()
    method = str(record.get("method") or "GET").strip().upper()
    endpoint_url = str(record.get("endpoint_url") or "").strip()
    parsed_url = urlparse(endpoint_url)
    try:
        parsed_url.port
        valid_url = (
            parsed_url.scheme.lower() in {"http", "https"}
            and bool(parsed_url.hostname)
            and parsed_url.username is None
            and parsed_url.password is None
        )
    except ValueError:
        valid_url = False

    if not valid_url:
        return {
            "status": "warning",
            "message": "A URL da ferramenta precisa começar com http:// ou https:// e ter um endereço válido.",
        }
    if kind == "mcp_server":
        return {
            "status": "warning",
            "message": "Endereço MCP validado. O teste não iniciou uma ação externa.",
            "preview": "Nenhuma ação foi enviada.",
        }
    if method != "GET":
        return {
            "status": "warning",
            "message": f"Método {method} validado. O teste não enviou alterações ao serviço externo.",
            "preview": "Nenhuma ação foi enviada.",
        }

    secret = _read_decrypted_secret(record)
    from cotegov_api.secret_vault import resolve_secret_placeholders
    try:
        test_unit = str((user or {}).get("unit") or (user or {}).get("org_unit") or "GLOBAL")
        endpoint_url, url_secrets = await resolve_secret_placeholders(
            endpoint_url, test_unit, skip_bot_check=True
        )
        endpoint_url = re.sub(r"\{\{query\}\}", quote_plus("teste"), endpoint_url, flags=re.IGNORECASE)
        secret, header_secrets = await resolve_secret_placeholders(
            secret, test_unit, skip_bot_check=True
        )
    except (ValueError, PermissionError) as exc:
        raise HTTPException(status_code=400, detail=str(exc) or "A URL referencia um segredo indisponível.") from exc
    auth_header = str(record.get("auth_header") or "Authorization").strip()
    headers = {auth_header: secret} if secret and auth_header else {}
    started = time.perf_counter()
    try:
        async with httpx.AsyncClient(timeout=6.0, follow_redirects=False) as client:
            async with client.stream("GET", endpoint_url, headers=headers) as response:
                latency_ms = round((time.perf_counter() - started) * 1000)
                body = bytearray()
                async for chunk in response.aiter_bytes():
                    body.extend(chunk)
                    if len(body) >= 6000:
                        break
                encoding = response.encoding or "utf-8"
                preview_text = bytes(body[:6000]).decode(encoding, errors="replace")
                preview = _safe_custom_tool_preview(preview_text, secret)
                for resolved_secret in [*url_secrets, *header_secrets]:
                    preview = preview.replace(resolved_secret, "[SEGREDO OCULTO]")
                response_status = response.status_code
    except (httpx.HTTPError, UnicodeError, LookupError, ValueError) as exc:
        logger.info("Custom tool test failed for %s (%s)", tool_id, type(exc).__name__)
        raise HTTPException(
            status_code=502,
            detail="Não foi possível conectar à ferramenta. Confira o endereço e tente novamente.",
        ) from exc

    return {
        "status": "connected" if response_status < 400 else "warning",
        "response_time_ms": latency_ms,
        "preview": preview,
        "message": f"Serviço respondeu com código HTTP {response_status}.",
    }


@router.delete("/custom-tools/{tool_id}")
async def delete_custom_tool(tool_id: str, request: Request) -> dict[str, str]:
    await require_permission(request, "manage_connectors")
    conn = await _get_db()
    if conn is not None:
        try:
            await conn.execute("DELETE FROM custom_tools WHERE id = $1", tool_id)
        finally:
            await conn.close()
    else:
        _MEMORY_TOOLS.pop(tool_id, None)
    return {"status": "deleted", "id": tool_id}
