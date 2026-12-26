from __future__ import annotations

import json
import logging
import re
import secrets
from datetime import datetime, timezone
from typing import Any

import asyncpg
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from cotegov_api.auth import require_permission
from cotegov_api.config import get_settings
from cotegov_api.crypto import decrypt_secret, encrypt_secret

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/secrets", tags=["secrets"])
_MEMORY_SECRET_VAULT: dict[str, dict[str, Any]] = {}
_NAME_RE = re.compile(r"^[A-Z0-9_]{2,64}$")
_PLACEHOLDER_RE = re.compile(r"\{\{secret:([A-Za-z0-9_]{2,64})\}\}", re.IGNORECASE)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _parse_allowed_ids(raw: Any) -> list[str]:
    if isinstance(raw, list):
        return [str(item) for item in raw]
    if isinstance(raw, str):
        try:
            parsed = json.loads(raw)
            if isinstance(parsed, list):
                return [str(item) for item in parsed]
        except ValueError:
            pass
    return []


def _metadata(row: dict[str, Any]) -> dict[str, Any]:
    data = {key: row.get(key) for key in ("id", "name", "description", "masked_preview", "allowed_bot_ids", "org_unit", "updated_at")}
    data["allowed_bot_ids"] = _parse_allowed_ids(data.get("allowed_bot_ids"))
    return data


def _normalize_name(value: str) -> str:
    name = value.strip().upper()
    if not _NAME_RE.fullmatch(name):
        raise HTTPException(status_code=400, detail="Nome inválido. Use 2 a 64 caracteres: A-Z, 0-9 ou _. ")
    return name


def _mask(value: str) -> str:
    return "••••" + value[-4:] if len(value) >= 6 else "••••"


async def _get_db() -> asyncpg.Connection | None:
    try:
        conn = await asyncpg.connect(get_settings().database_url, timeout=2)
        await conn.execute("""CREATE TABLE IF NOT EXISTS user_secret_vault (
            id TEXT PRIMARY KEY, name TEXT NOT NULL, value_encrypted TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '', masked_preview TEXT NOT NULL,
            allowed_bot_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
            org_unit TEXT NOT NULL DEFAULT 'GLOBAL', updated_at TEXT NOT NULL,
            UNIQUE (org_unit, name))""")
        return conn
    except (asyncpg.PostgresError, OSError, TimeoutError, ValueError) as exc:
        logger.debug("Using in-memory secret vault (DB unavailable): %s", type(exc).__name__)
        return None


class SecretCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=128)
    value: str = Field(..., min_length=1, max_length=8192)
    description: str = Field(default="", max_length=500)
    allowed_bot_ids: list[str] = Field(default_factory=list)


class SecretUpdate(BaseModel):
    value: str | None = Field(default=None, min_length=1, max_length=8192)
    description: str | None = Field(default=None, max_length=500)
    allowed_bot_ids: list[str] | None = None


async def _unit(request: Request, *, write: bool = False) -> str:
    user = await require_permission(request, "manage_connectors") if write else None
    if not write:
        from cotegov_api.auth import resolve_session_user
        user = await resolve_session_user(request)
    return str((user or {}).get("unit") or (user or {}).get("org_unit") or "GLOBAL")


async def _list(unit: str) -> list[dict[str, Any]]:
    conn = await _get_db()
    if conn is None:
        return [_metadata(r) for r in _MEMORY_SECRET_VAULT.values() if r["org_unit"] == unit]
    try:
        rows = await conn.fetch("SELECT id,name,description,masked_preview,allowed_bot_ids,org_unit,updated_at FROM user_secret_vault WHERE org_unit=$1 ORDER BY name", unit)
        return [_metadata(dict(row)) for row in rows]
    finally:
        await conn.close()


async def _find(secret_id: str, unit: str) -> dict[str, Any] | None:
    conn = await _get_db()
    if conn is None:
        row = _MEMORY_SECRET_VAULT.get(secret_id)
        return dict(row) if row and row["org_unit"] == unit else None
    try:
        row = await conn.fetchrow("SELECT * FROM user_secret_vault WHERE id=$1 AND org_unit=$2", secret_id, unit)
        return dict(row) if row else None
    finally:
        await conn.close()


@router.get("")
async def list_secrets(request: Request) -> dict[str, Any]:
    return {"secrets": await _list(await _unit(request))}


@router.post("", status_code=201)
async def create_secret(payload: SecretCreate, request: Request) -> dict[str, Any]:
    unit = await _unit(request, write=True)
    name = _normalize_name(payload.name)
    row = {"id": "sec-" + secrets.token_hex(8), "name": name, "value_encrypted": encrypt_secret(payload.value),
           "description": payload.description, "masked_preview": _mask(payload.value),
           "allowed_bot_ids": payload.allowed_bot_ids, "org_unit": unit, "updated_at": _now_iso()}
    conn = await _get_db()
    if conn is None:
        if any(r["org_unit"] == unit and r["name"] == name for r in _MEMORY_SECRET_VAULT.values()):
            raise HTTPException(409, "Já existe um segredo com esse nome.")
        _MEMORY_SECRET_VAULT[row["id"]] = row
    else:
        try:
            await conn.execute("INSERT INTO user_secret_vault (id,name,value_encrypted,description,masked_preview,allowed_bot_ids,org_unit,updated_at) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8)", row["id"], name, row["value_encrypted"], row["description"], row["masked_preview"], __import__("json").dumps(row["allowed_bot_ids"]), unit, row["updated_at"])
        except asyncpg.UniqueViolationError as exc:
            raise HTTPException(409, "Já existe um segredo com esse nome.") from exc
        finally:
            await conn.close()
    return {"secret": _metadata(row)}


@router.put("/{secret_id}")
async def update_secret(secret_id: str, payload: SecretUpdate, request: Request) -> dict[str, Any]:
    unit = await _unit(request, write=True)
    row = await _find(secret_id, unit)
    if row is None:
        raise HTTPException(404, "Segredo não encontrado.")
    if payload.description is not None:
        row["description"] = payload.description
    if payload.allowed_bot_ids is not None:
        row["allowed_bot_ids"] = payload.allowed_bot_ids
    else:
        row["allowed_bot_ids"] = _parse_allowed_ids(row.get("allowed_bot_ids"))
    if payload.value is not None:
        row["value_encrypted"] = encrypt_secret(payload.value)
        row["masked_preview"] = _mask(payload.value)
    row["updated_at"] = _now_iso()
    conn = await _get_db()
    if conn is None:
        _MEMORY_SECRET_VAULT[secret_id] = row
    else:
        try:
            await conn.execute("UPDATE user_secret_vault SET description=$3,allowed_bot_ids=$4::jsonb,value_encrypted=$5,masked_preview=$6,updated_at=$7 WHERE id=$1 AND org_unit=$2", secret_id, unit, row["description"], __import__("json").dumps(row["allowed_bot_ids"]), row["value_encrypted"], row["masked_preview"], row["updated_at"])
        finally:
            await conn.close()
    return {"secret": _metadata(row)}


@router.delete("/{secret_id}", status_code=204)
async def delete_secret(secret_id: str, request: Request) -> None:
    unit = await _unit(request, write=True)
    conn = await _get_db()
    if conn is None:
        row = _MEMORY_SECRET_VAULT.get(secret_id)
        if not row or row["org_unit"] != unit:
            raise HTTPException(404, "Segredo não encontrado.")
        del _MEMORY_SECRET_VAULT[secret_id]
    else:
        try:
            result = await conn.execute("DELETE FROM user_secret_vault WHERE id=$1 AND org_unit=$2", secret_id, unit)
            if result.endswith(" 0"):
                raise HTTPException(404, "Segredo não encontrado.")
        finally:
            await conn.close()


async def resolve_secret_placeholders(
    text: str,
    org_unit: str = "GLOBAL",
    bot_id: str | None = None,
    *,
    skip_bot_check: bool = False,
) -> tuple[str, list[str]]:
    values: list[str] = []
    for match in list(_PLACEHOLDER_RE.finditer(text)):
        name = match.group(1).upper()
        conn = await _get_db()
        if conn is None:
            rows = [r for r in _MEMORY_SECRET_VAULT.values() if r["org_unit"] == org_unit and r["name"] == name]
            if not rows and org_unit != "GLOBAL":
                rows = [r for r in _MEMORY_SECRET_VAULT.values() if r["org_unit"] == "GLOBAL" and r["name"] == name]
            row = rows[0] if rows else None
        else:
            try:
                found = await conn.fetchrow("SELECT value_encrypted,allowed_bot_ids FROM user_secret_vault WHERE org_unit=$1 AND name=$2", org_unit, name)
                if found is None and org_unit != "GLOBAL":
                    found = await conn.fetchrow("SELECT value_encrypted,allowed_bot_ids FROM user_secret_vault WHERE org_unit='GLOBAL' AND name=$1", name)
                row = dict(found) if found else None
            finally:
                await conn.close()
        if not row:
            raise ValueError(f"Segredo '{name}' não encontrado no Cofre.")
        allowed_ids = _parse_allowed_ids(row.get("allowed_bot_ids"))
        if not skip_bot_check and allowed_ids and bot_id not in allowed_ids:
            raise PermissionError(f"Agente sem permissão para usar o segredo '{name}'.")
        value = decrypt_secret(str(row.get("value_encrypted", "")))
        values.append(value)
    iterator = iter(values)
    resolved = _PLACEHOLDER_RE.sub(lambda _m: next(iterator), text)
    return resolved, values
