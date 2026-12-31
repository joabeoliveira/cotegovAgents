from __future__ import annotations

import contextvars
import base64
import binascii
import json
import asyncio
import logging
import secrets
import zipfile
from datetime import datetime, timezone
from typing import Any, Literal

import asyncpg
from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from cotegov_api.ai_provider import (
    BLOCKED_ACTION_KEYWORDS,
    delete_vault_provider,
    get_ai_provider_config,
    generate_agent_proposal_with_llm,
    list_ai_provider_vault,
    run_governed_agent,
    save_ai_provider_config,
    save_vault_provider,
    sanitize_pii,
    test_ai_provider_connection,
)
from cotegov_api.auth import require_permission, resolve_session_user
from cotegov_api.config import get_settings
from cotegov_api.document_export import (
    build_draft_docx_bytes,
    build_draft_markdown,
)
from cotegov_api.eval_suite import run_governance_eval_suite
from cotegov_api.metrics import metrics_collector
from cotegov_api.public_tools import (
    filter_public_tools,
    mask_cpf,
    run_custom_read_only_tools,
    run_public_tool_lookups,
)
from cotegov_api.rag_vectors import extract_text_from_file
from cotegov_api.workspace import search_wiki_sources_for_prompt

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/bots", tags=["bots"])

_MEMORY_DRAFTS: dict[str, dict[str, Any]] = {}
_MEMORY_AUDIT: list[dict[str, Any]] = []
_MEMORY_CATALOG: dict[str, dict[str, Any]] = {}
_MEMORY_CONVERSATIONS: dict[tuple[str, str], list[dict[str, Any]]] = {}
_MEMORY_BOT_MEMORIES: dict[tuple[str, str], list[dict[str, Any]]] = {}
_MEMORY_ORG_GUIDELINES: dict[str, dict[str, str]] = {}
_MEMORY_KILL_SWITCH: dict[str, Any] = {
    "paused": False,
    "reason": "",
    "updatedAt": "",
    "updatedBy": "",
}
_KILL_SWITCH_CONTROL_KEY = "kill_switch_a0"

request_correlation_id: contextvars.ContextVar[str] = contextvars.ContextVar(
    "request_correlation_id", default=""
)


def _is_unit_scoped(session_user: dict[str, Any] | None) -> bool:
    return bool(
        session_user
        and "manage_settings" not in session_user.get("permissions", [])
    )


def _catalog_unit_key(session_user: dict[str, Any] | None) -> str:
    if _is_unit_scoped(session_user) and session_user is not None:
        return str(session_user["unit"])
    return "GLOBAL"


def _resolve_conversation_unit(session_user: dict[str, Any] | None) -> str:
    if _is_unit_scoped(session_user) and session_user is not None:
        return str(session_user["unit"])
    return "GLOBAL"


def _now_label() -> str:
    return datetime.now(timezone.utc).strftime("%d/%m/%Y %H:%M UTC")


async def _get_db() -> asyncpg.Connection | None:
    try:
        conn = await asyncpg.connect(get_settings().database_url, timeout=2)
        await conn.execute(
            """
            CREATE TABLE IF NOT EXISTS review_drafts (
                id TEXT PRIMARY KEY,
                bot_id TEXT NOT NULL,
                bot_name TEXT NOT NULL,
                bot_tone TEXT NOT NULL DEFAULT 'purple',
                title TEXT NOT NULL,
                target_queue TEXT NOT NULL,
                body TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'pendente',
                sources_json TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL,
                org_unit TEXT NOT NULL DEFAULT 'GLOBAL'
            );
            ALTER TABLE review_drafts ADD COLUMN IF NOT EXISTS org_unit TEXT NOT NULL DEFAULT 'GLOBAL';
            CREATE TABLE IF NOT EXISTS bot_catalog_store (
                org_unit TEXT PRIMARY KEY,
                bots_json TEXT NOT NULL DEFAULT '[]',
                skills_json TEXT NOT NULL DEFAULT '[]',
                routines_json TEXT NOT NULL DEFAULT '[]',
                trashed_bots_json TEXT NOT NULL DEFAULT '[]',
                updated_at TEXT NOT NULL
            );
            ALTER TABLE bot_catalog_store ADD COLUMN IF NOT EXISTS trashed_bots_json TEXT NOT NULL DEFAULT '[]';
            CREATE TABLE IF NOT EXISTS audit_events (
                id TEXT PRIMARY KEY,
                category TEXT NOT NULL,
                actor TEXT NOT NULL,
                summary TEXT NOT NULL,
                created_at TEXT NOT NULL,
                correlation_id TEXT NOT NULL DEFAULT ''
            );
            ALTER TABLE audit_events ADD COLUMN IF NOT EXISTS correlation_id TEXT NOT NULL DEFAULT '';
            CREATE TABLE IF NOT EXISTS governance_controls (
                key TEXT PRIMARY KEY,
                payload_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS bot_conversations (
                org_unit TEXT NOT NULL,
                bot_id TEXT NOT NULL,
                payload_json TEXT NOT NULL DEFAULT '[]',
                updated_at TEXT NOT NULL,
                PRIMARY KEY (org_unit, bot_id)
            );
            CREATE TABLE IF NOT EXISTS bot_memories (
                id TEXT PRIMARY KEY,
                org_unit TEXT NOT NULL,
                bot_id TEXT NOT NULL,
                content TEXT NOT NULL,
                created_by TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS org_guidelines (
                org_unit TEXT PRIMARY KEY,
                guidelines_text TEXT NOT NULL DEFAULT '',
                updated_by TEXT NOT NULL DEFAULT '',
                updated_at TEXT NOT NULL
            );
            """
        )
        return conn
    except (asyncpg.PostgresError, OSError, TimeoutError, ValueError) as exc:
        logger.debug("Using in-memory bots store (DB unavailable): %s", type(exc).__name__)
        return None


async def _record_audit(category: str, actor: str, summary: str) -> dict[str, Any]:
    correlation_id = request_correlation_id.get("")
    event = {
        "id": f"aud-{secrets.token_hex(5)}",
        "category": category,
        "actor": actor,
        "summary": summary,
        "created_at": _now_label(),
        "correlation_id": correlation_id,
    }
    conn = await _get_db()
    if conn is not None:
        try:
            await conn.execute(
                """
                INSERT INTO audit_events (id, category, actor, summary, created_at, correlation_id)
                VALUES ($1, $2, $3, $4, $5, $6)
                """,
                event["id"],
                event["category"],
                event["actor"],
                event["summary"],
                event["created_at"],
                event["correlation_id"],
            )
        finally:
            await conn.close()
    else:
        _MEMORY_AUDIT.insert(0, event)
    return event


class BotChatRequest(BaseModel):
    bot_name: str = Field(default="Gestão", max_length=80)
    bot_role: str = Field(default="COORDENAÇÃO", max_length=80)
    bot_tone: str = Field(default="green", max_length=20)
    prompt: str = Field(..., min_length=1, max_length=8000)
    sources: list[dict[str, str]] | None = None
    knowledge_scopes: list[str] | None = Field(default=None, max_length=50)
    allowed_connector_ids: list[str] | None = Field(default=None, max_length=50)
    provider_preset: str | None = Field(default=None, max_length=60)
    model_override: str | None = Field(default=None, max_length=200)
    bot_instructions: str | None = Field(default=None, max_length=6000)
    active_skills: list[dict[str, str]] | None = Field(default=None, max_length=25)
    conversation_history: list[dict[str, str]] | None = Field(default=None, max_length=20)


class ProposeAgentRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=8000)


class AnalyzeDocumentRequest(BaseModel):
    filename: str = Field(..., min_length=1, max_length=255)
    content_base64: str
    bot_name: str = Field(default="Pregoeiro", max_length=80)
    bot_role: str = Field(default="LICITAÇÕES", max_length=80)
    bot_tone: str = Field(default="purple", max_length=20)
    instruction: str = Field(default="", max_length=8000)


class RoutineRunRequest(BaseModel):
    routine_id: str = Field(..., min_length=1, max_length=100)
    routine_name: str = Field(..., min_length=1, max_length=160)
    bot_id: str = Field(..., min_length=1, max_length=80)
    bot_name: str = Field(..., min_length=1, max_length=80)
    bot_role: str = Field(default="OPERACIONAL", max_length=80)
    bot_tone: str = Field(default="purple", max_length=20)
    description: str = Field(..., min_length=1, max_length=8000)
    schedule: str = Field(default="", max_length=120)


class DraftPatchRequest(BaseModel):
    title: str | None = Field(default=None, max_length=200)
    target_queue: str | None = Field(default=None, max_length=200)
    body: str | None = Field(default=None, max_length=20000)
    status: Literal["pendente", "aprovado", "ajuste", "descartado"] | None = None


class BotCatalogPayload(BaseModel):
    bots: list[dict[str, Any]] = Field(default_factory=list)
    skills: list[dict[str, Any]] = Field(default_factory=list)
    routines: list[dict[str, Any]] = Field(default_factory=list)
    trashedBots: list[dict[str, Any]] = Field(default_factory=list)


class BotConversationsPayload(BaseModel):
    conversations: list[dict[str, Any]] = Field(default_factory=list)


class AiProviderConfigRequest(BaseModel):
    mode: Literal["local_rules", "openai_compatible"]
    preset: Literal[
        "local", "openrouter", "openai", "gemini", "deepseek", "ollama", "custom"
    ]
    baseUrl: str = Field(default="", max_length=500)
    model: str = Field(default="", max_length=200)
    apiKey: str | None = Field(default=None, max_length=500)
    clearApiKey: bool = Field(default=False)


class AiVaultProviderRequest(BaseModel):
    baseUrl: str = Field(default="", max_length=500)
    model: str = Field(default="", max_length=200)
    apiKey: str | None = Field(default=None, max_length=500)
    clearApiKey: bool = Field(default=False)
    setAsDefault: bool = Field(default=False)


class KillSwitchUpdateRequest(BaseModel):
    paused: bool
    reason: str = Field(default="", max_length=500)


class BotMemoryRequest(BaseModel):
    content: str = Field(..., min_length=1, max_length=4000)


class OrgGuidelinesRequest(BaseModel):
    guidelines_text: str = Field(default='', max_length=3000)


async def _get_org_guidelines(org_unit: str) -> dict[str, str]:
    conn = await _get_db()
    if conn is not None:
        try:
            row = await conn.fetchrow(
                "SELECT org_unit, guidelines_text, updated_by, updated_at FROM org_guidelines WHERE org_unit=$1",
                org_unit,
            )
            if row:
                return dict(row)
        finally:
            await conn.close()
    return _MEMORY_ORG_GUIDELINES.get(org_unit, {
        "org_unit": org_unit, "guidelines_text": "", "updated_by": "", "updated_at": ""
    })


@router.post("/propose-agent")
async def propose_agent(payload: ProposeAgentRequest) -> dict[str, Any]:
    prompt = payload.prompt.strip()
    if not prompt:
        raise HTTPException(status_code=422, detail="O prompt não pode estar vazio.")
    proposal = await generate_agent_proposal_with_llm(prompt)
    return {
        "reply": proposal["reply"],
        "proposedAgents": proposal["proposedAgents"],
        "usedLlm": bool(proposal.get("usedLlm")),
    }


@router.get("/org-guidelines")
async def get_org_guidelines(request: Request) -> dict[str, str]:
    user = await resolve_session_user(request)
    unit = str((user or {}).get("unit") or "GLOBAL")
    return await _get_org_guidelines(unit)


@router.put("/org-guidelines")
async def put_org_guidelines(payload: OrgGuidelinesRequest, request: Request) -> dict[str, str]:
    user = await require_permission(request, "manage_settings")
    if user is None:
        raise HTTPException(status_code=403, detail="Permissão insuficiente (manage_settings).")
    unit = str((user or {}).get("unit") or "GLOBAL")
    text = mask_cpf(payload.guidelines_text.strip())
    record = {
        "org_unit": unit,
        "guidelines_text": text,
        "updated_by": str((user or {}).get("name") or (user or {}).get("email") or "Sistema"),
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    conn = await _get_db()
    if conn is not None:
        try:
            await conn.execute(
                """INSERT INTO org_guidelines (org_unit, guidelines_text, updated_by, updated_at)
                VALUES ($1,$2,$3,$4) ON CONFLICT (org_unit) DO UPDATE SET
                guidelines_text=EXCLUDED.guidelines_text, updated_by=EXCLUDED.updated_by, updated_at=EXCLUDED.updated_at""",
                unit, text, record["updated_by"], record["updated_at"],
            )
        finally:
            await conn.close()
    else:
        _MEMORY_ORG_GUIDELINES[unit] = record
    await _record_audit("Diretrizes Globais", record["updated_by"], f"Diretrizes globais atualizadas para a unidade {unit}.")
    return record


async def _list_bot_memories(bot_id: str, org_unit: str, limit: int | None = None) -> list[dict[str, Any]]:
    conn = await _get_db()
    if conn is not None:
        try:
            rows = await conn.fetch(
                "SELECT id, org_unit, bot_id, content, created_by, created_at FROM bot_memories WHERE bot_id=$1 AND org_unit=$2 ORDER BY created_at DESC, id DESC" + (" LIMIT $3" if limit else ""),
                *( (bot_id, org_unit, limit) if limit else (bot_id, org_unit) ),
            )
            return [dict(row) for row in rows]
        finally:
            await conn.close()
    rows = list(_MEMORY_BOT_MEMORIES.get((org_unit, bot_id), []))
    rows.sort(key=lambda item: (item["created_at"], item["id"]), reverse=True)
    return rows[:limit] if limit else rows


@router.get("/{bot_id}/memories")
async def get_bot_memories(bot_id: str, request: Request) -> dict[str, Any]:
    user = await resolve_session_user(request)
    unit = _resolve_conversation_unit(user)
    return {"memories": await _list_bot_memories(bot_id, unit)}


@router.post("/{bot_id}/memories")
async def create_bot_memory(bot_id: str, payload: BotMemoryRequest, request: Request) -> dict[str, Any]:
    user = await resolve_session_user(request)
    unit = _resolve_conversation_unit(user)
    content, _ = sanitize_pii(payload.content.strip())
    memory = {"id": f"mem-{secrets.token_hex(6)}", "org_unit": unit, "bot_id": bot_id,
              "content": content, "created_by": str((user or {}).get("name") or (user or {}).get("email") or "Sistema"), "created_at": _now_label()}
    conn = await _get_db()
    if conn is not None:
        try:
            await conn.execute("INSERT INTO bot_memories (id, org_unit, bot_id, content, created_by, created_at) VALUES ($1,$2,$3,$4,$5,$6)", memory["id"], unit, bot_id, content, memory["created_by"], memory["created_at"])
        finally:
            await conn.close()
    else:
        _MEMORY_BOT_MEMORIES.setdefault((unit, bot_id), []).append(memory)
    await _record_audit("Memória do Agente", memory["created_by"], f'Memória adicionada ao agente {bot_id} na unidade {unit}.')
    return {"memory": memory}


@router.delete("/{bot_id}/memories/{memory_id}")
async def delete_bot_memory(bot_id: str, memory_id: str, request: Request) -> dict[str, bool]:
    user = await resolve_session_user(request)
    unit = _resolve_conversation_unit(user)
    conn = await _get_db()
    if conn is not None:
        try:
            result = await conn.execute("DELETE FROM bot_memories WHERE id=$1 AND bot_id=$2 AND org_unit=$3", memory_id, bot_id, unit)
            deleted = result.endswith("1")
        finally:
            await conn.close()
    else:
        rows = _MEMORY_BOT_MEMORIES.get((unit, bot_id), [])
        before = len(rows)
        _MEMORY_BOT_MEMORIES[(unit, bot_id)] = [item for item in rows if item["id"] != memory_id]
        deleted = len(_MEMORY_BOT_MEMORIES[(unit, bot_id)]) < before
    if not deleted:
        raise HTTPException(status_code=404, detail="Memória não encontrada")
    return {"deleted": True}


async def _get_kill_switch_state() -> dict[str, Any]:
    conn = await _get_db()
    if conn is not None:
        try:
            row = await conn.fetchrow(
                """
                SELECT payload_json
                FROM governance_controls
                WHERE key = $1
                """,
                _KILL_SWITCH_CONTROL_KEY,
            )
            if row is not None:
                parsed = json.loads(row["payload_json"] or "{}")
                return {
                    "paused": bool(parsed.get("paused", False)),
                    "reason": str(parsed.get("reason", "")),
                    "updatedAt": str(parsed.get("updatedAt", "")),
                    "updatedBy": str(parsed.get("updatedBy", "")),
                }
            return {
                "paused": False,
                "reason": "",
                "updatedAt": "",
                "updatedBy": "",
            }
        finally:
            await conn.close()
    return {
        "paused": bool(_MEMORY_KILL_SWITCH.get("paused", False)),
        "reason": str(_MEMORY_KILL_SWITCH.get("reason", "")),
        "updatedAt": str(_MEMORY_KILL_SWITCH.get("updatedAt", "")),
        "updatedBy": str(_MEMORY_KILL_SWITCH.get("updatedBy", "")),
    }


async def _get_kill_switch() -> dict[str, Any]:
    """Compatibility entry point used by governed background work."""
    return await _get_kill_switch_state()


async def _save_kill_switch_state(state: dict[str, Any]) -> None:
    conn = await _get_db()
    if conn is not None:
        try:
            await conn.execute(
                """
                INSERT INTO governance_controls (key, payload_json, updated_at)
                VALUES ($1, $2, $3)
                ON CONFLICT (key)
                DO UPDATE SET payload_json = EXCLUDED.payload_json,
                              updated_at = EXCLUDED.updated_at
                """,
                _KILL_SWITCH_CONTROL_KEY,
                json.dumps(state, ensure_ascii=False),
                state["updatedAt"],
            )
            return
        finally:
            await conn.close()
    _MEMORY_KILL_SWITCH.clear()
    _MEMORY_KILL_SWITCH.update(state)


def _build_kill_switch_payload(
    *,
    bot_id: str,
    bot_name: str,
    bot_tone: str,
    org_unit: str,
    kill_switch: dict[str, Any],
    title_override: str | None = None,
) -> tuple[dict[str, Any], dict[str, Any], str]:
    reason = str(kill_switch.get("reason") or "").strip()
    reason_suffix = f" Motivo informado: {reason}." if reason else ""
    reply = (
        "A execução assistida por IA está temporariamente pausada pela administração "
        f"(Kill-Switch A0 ativo) para operação manual segura.{reason_suffix} "
        "Nenhuma chamada a provedores externos ou portais públicos foi realizada."
    )
    created_at = _now_label()
    draft_title = title_override or f"Operação manual (Kill-Switch A0) — {bot_name}"
    draft_body = (
        "Aviso de Governança A0 — Kill-Switch ativo\n\n"
        f"{reply}\n\n"
        "Encaminhamento: prossiga com a tramitação manual pela unidade responsável "
        "até a reativação pela administração."
    )
    structured: dict[str, Any] = {
        "reply": reply,
        "classification": "Execução pausada (Kill-Switch A0)",
        "targetQueue": "Operação manual · Administração",
        "confidence": "incerta",
        "abstentionNote": (
            f"Kill-Switch A0 ativo{f': {reason}' if reason else ''}."
        ),
        "sources": [],
        "draftTitle": draft_title,
        "draftBody": draft_body,
        "providerUsed": "kill_switch_a0",
        "piiMasked": False,
        "toolCalls": [],
    }
    draft_record: dict[str, Any] = {
        "id": f"draft-{secrets.token_hex(5)}",
        "botId": bot_id,
        "botName": bot_name,
        "botTone": bot_tone,
        "title": draft_title,
        "targetQueue": structured["targetQueue"],
        "body": draft_body,
        "status": "pendente",
        "sources": [],
        "createdAt": created_at,
        "orgUnit": org_unit,
    }
    return structured, draft_record, created_at


@router.get("/state")
async def get_bots_state(request: Request) -> dict[str, Any]:
    ai_cfg = await get_ai_provider_config()
    session_user = await resolve_session_user(request)
    conn = await _get_db()
    storage = "memory"
    drafts: list[dict[str, Any]] = []
    audit: list[dict[str, Any]] = []

    if conn is not None:
        storage = "postgres"
        try:
            rows = await conn.fetch(
                """
                SELECT id, bot_id, bot_name, bot_tone, title, target_queue,
                       body, status, sources_json, created_at, org_unit
                FROM review_drafts
                ORDER BY created_at DESC
                LIMIT 50
                """
            )
            for r in rows:
                drafts.append(
                    {
                        "id": r["id"],
                        "botId": r["bot_id"],
                        "botName": r["bot_name"],
                        "botTone": r["bot_tone"],
                        "title": r["title"],
                        "targetQueue": r["target_queue"],
                        "body": r["body"],
                        "status": r["status"],
                        "sources": json.loads(r["sources_json"] or "[]"),
                        "createdAt": r["created_at"],
                        "orgUnit": r["org_unit"] or "GLOBAL",
                    }
                )

            aud_rows = await conn.fetch(
                """
                SELECT id, category, actor, summary, created_at, correlation_id
                FROM audit_events
                ORDER BY created_at DESC
                LIMIT 50
                """
            )
            audit = [dict(a) for a in aud_rows]
        finally:
            await conn.close()
    else:
        drafts = [
            {**d, "orgUnit": d.get("orgUnit") or "GLOBAL"}
            for d in _MEMORY_DRAFTS.values()
        ]
        audit = list(_MEMORY_AUDIT[:50])

    if _is_unit_scoped(session_user) and session_user is not None:
        allowed_unit = str(session_user["unit"])
        drafts = [
            d
            for d in drafts
            if d.get("orgUnit", "GLOBAL") in (allowed_unit, "GLOBAL")
        ]
        scoped_unit = allowed_unit
    else:
        scoped_unit = "Todas as unidades"

    return {
        "storage": storage,
        "scopedUnit": scoped_unit,
        "ai_provider": {
            "mode": ai_cfg["mode"],
            "preset": ai_cfg["preset"],
            "configured": bool(
                ai_cfg["mode"] == "openai_compatible"
                and (ai_cfg["hasApiKey"] or ai_cfg["preset"] == "ollama")
            ),
            "model": ai_cfg["model"],
        },
        "drafts": drafts,
        "audit": audit,
    }


@router.get("/eval-report")
async def get_governance_eval_report() -> dict[str, Any]:
    return await run_governance_eval_suite()


_TRASH_RETENTION_SECONDS = 30 * 24 * 60 * 60


def _prune_trashed_bots(entries: Any) -> list[dict[str, Any]]:
    if not isinstance(entries, list):
        return []
    now = datetime.now(timezone.utc)
    valid: list[dict[str, Any]] = []
    for entry in entries:
        if not isinstance(entry, dict):
            continue
        bot = entry.get("bot")
        deleted_at = entry.get("deletedAt")
        if not isinstance(bot, dict) or not isinstance(bot.get("id"), str) or not isinstance(deleted_at, str):
            continue
        try:
            parsed = datetime.fromisoformat(deleted_at.replace("Z", "+00:00"))
            if parsed.tzinfo is None:
                parsed = parsed.replace(tzinfo=timezone.utc)
            if (now - parsed).total_seconds() < _TRASH_RETENTION_SECONDS:
                valid.append({"bot": bot, "deletedAt": deleted_at})
        except ValueError:
            continue
    return valid


async def _find_catalog_bot(unit_key: str, bot_id: str) -> dict[str, Any] | None:
    conn = await _get_db()
    if conn is not None:
        try:
            for candidate_unit in (unit_key, "GLOBAL"):
                row = await conn.fetchrow(
                    "SELECT bots_json FROM bot_catalog_store WHERE org_unit = $1",
                    candidate_unit,
                )
                if row is None:
                    continue
                for bot in json.loads(row["bots_json"] or "[]"):
                    if isinstance(bot, dict) and bot.get("id") == bot_id:
                        return bot
        finally:
            await conn.close()
        return None

    for candidate_unit in (unit_key, "GLOBAL"):
        entry = _MEMORY_CATALOG.get(candidate_unit) or {}
        for bot in entry.get("bots", []):
            if isinstance(bot, dict) and bot.get("id") == bot_id:
                return bot
    return None


def _is_manager_user(session_user: dict[str, Any]) -> bool:
    permissions = session_user.get("permissions") or []
    if isinstance(permissions, list) and "settings:write" in permissions:
        return True
    role_text = f"{session_user.get('access_level', '')} {session_user.get('role', '')}".lower()
    return any(token in role_text for token in ("admin", "gestor", "coordena"))


async def _enforce_bot_governance(
    bot_id: str,
    bot_name: str,
    session_user: dict[str, Any] | None,
) -> None:
    unit_key = _catalog_unit_key(session_user)
    catalog_bot = await _find_catalog_bot(unit_key, bot_id)
    if not catalog_bot:
        return

    visibility = str(catalog_bot.get("visibilityScope") or "todos_unidade").strip().lower()
    if session_user is not None:
        if visibility == "gestores" and not _is_manager_user(session_user):
            actor = str(session_user.get("name") or session_user.get("email") or "Servidor")
            await _record_audit(
                "Acesso Restrito",
                actor,
                f'Tentativa de uso do agente "{bot_name}" bloqueada (restrito a gestores).',
            )
            raise HTTPException(
                status_code=403,
                detail="Este agente está configurado para uso exclusivo de gestores da unidade.",
            )
        if visibility == "privado":
            created_by = str(catalog_bot.get("createdBy") or "").strip().lower()
            user_email = str(session_user.get("email") or "").strip().lower()
            if created_by and user_email and created_by != user_email and not _is_manager_user(session_user):
                actor = str(session_user.get("name") or session_user.get("email") or "Servidor")
                await _record_audit(
                    "Acesso Restrito",
                    actor,
                    f'Tentativa de uso do agente privado "{bot_name}" bloqueada.',
                )
                raise HTTPException(
                    status_code=403,
                    detail="Este agente está configurado como privado (somente criador).",
                )

    raw_limit = catalog_bot.get("monthlyUsageLimitPct")
    try:
        limit_pct = float(raw_limit) if raw_limit is not None else 0.0
    except (TypeError, ValueError):
        limit_pct = 0.0

    if 5.0 <= limit_pct <= 100.0:
        snapshot = metrics_collector.snapshot()
        ai_usage = snapshot.get("ai_usage") or {}
        totals = ai_usage.get("totals") or {}
        total_calls = int(totals.get("calls") or 0)
        by_agent = ai_usage.get("byAgent") or []
        bot_calls = 0
        for row in by_agent:
            if row.get("botId") in (bot_id, bot_name):
                bot_calls += int(row.get("calls") or 0)
        if total_calls >= 5 and bot_calls > 0:
            share_pct = (bot_calls / total_calls) * 100.0
            if share_pct >= limit_pct:
                actor = (
                    str(session_user.get("name") or session_user.get("email"))
                    if session_user
                    else "Sistema"
                )
                await _record_audit(
                    "Cota Mensal",
                    actor,
                    f'Agente "{bot_name}" atingiu a cota configurada ({share_pct:.0f}% >= {limit_pct:.0f}%).',
                )
                raise HTTPException(
                    status_code=429,
                    detail=(
                        f'Cota mensal do agente "{bot_name}" atingida '
                        f"({share_pct:.0f}% de {limit_pct:.0f}% configurados). "
                        "Ajuste o limite na Ficha do Agente em Minha Equipe."
                    ),
                )


@router.get("/catalog")
async def get_bot_catalog(request: Request) -> dict[str, Any]:
    session_user = await resolve_session_user(request)
    unit_key = _catalog_unit_key(session_user)
    conn = await _get_db()
    if conn is not None:
        try:
            row = await conn.fetchrow(
                """
                SELECT bots_json, skills_json, routines_json, trashed_bots_json
                FROM bot_catalog_store
                WHERE org_unit = $1
                """,
                unit_key,
            )
            if row is not None:
                return {
                    "storage": "postgres",
                    "orgUnit": unit_key,
                    "bots": json.loads(row["bots_json"] or "[]"),
                    "skills": json.loads(row["skills_json"] or "[]"),
                    "routines": json.loads(row["routines_json"] or "[]"),
                    "trashedBots": _prune_trashed_bots(
                        json.loads(row["trashed_bots_json"] or "[]")
                    ),
                }
            return {
                "storage": "postgres",
                "orgUnit": unit_key,
                "bots": [],
                "skills": [],
                "routines": [],
                "trashedBots": [],
            }
        finally:
            await conn.close()

    entry = _MEMORY_CATALOG.get(unit_key) or {}
    return {
        "storage": "memory",
        "orgUnit": unit_key,
        "bots": list(entry.get("bots", [])),
        "skills": list(entry.get("skills", [])),
        "routines": list(entry.get("routines", [])),
        "trashedBots": _prune_trashed_bots(entry.get("trashedBots", [])),
    }


@router.put("/catalog")
async def put_bot_catalog(
    payload: BotCatalogPayload, request: Request
) -> dict[str, Any]:
    session_user = await resolve_session_user(request)
    unit_key = _catalog_unit_key(session_user)
    updated_at = _now_label()
    pruned_trashed = _prune_trashed_bots(payload.trashedBots)
    conn = await _get_db()
    if conn is not None:
        try:
            await conn.execute(
                """
                INSERT INTO bot_catalog_store
                    (org_unit, bots_json, skills_json, routines_json, trashed_bots_json, updated_at)
                VALUES ($1, $2, $3, $4, $5, $6)
                ON CONFLICT (org_unit)
                DO UPDATE SET bots_json = EXCLUDED.bots_json,
                              skills_json = EXCLUDED.skills_json,
                              routines_json = EXCLUDED.routines_json,
                              trashed_bots_json = EXCLUDED.trashed_bots_json,
                              updated_at = EXCLUDED.updated_at
                """,
                unit_key,
                json.dumps(payload.bots),
                json.dumps(payload.skills),
                json.dumps(payload.routines),
                json.dumps(pruned_trashed),
                updated_at,
            )
            return {"saved": True, "storage": "postgres", "orgUnit": unit_key}
        finally:
            await conn.close()

    _MEMORY_CATALOG[unit_key] = {
        "bots": list(payload.bots),
        "skills": list(payload.skills),
        "routines": list(payload.routines),
        "trashedBots": pruned_trashed,
        "updated_at": updated_at,
    }
    return {"saved": True, "storage": "memory", "orgUnit": unit_key}


@router.get("/conversations")
async def get_bot_conversations(request: Request) -> dict[str, Any]:
    session_user = await resolve_session_user(request)
    unit_key = _resolve_conversation_unit(session_user)
    conn = await _get_db()
    if conn is not None:
        try:
            rows = await conn.fetch(
                """
                SELECT bot_id, payload_json
                FROM bot_conversations
                WHERE org_unit = $1
                """,
                unit_key,
            )
            conversations_by_bot: dict[str, list[dict[str, Any]]] = {}
            for row in rows:
                conversations_by_bot[str(row["bot_id"])] = json.loads(
                    row["payload_json"] or "[]"
                )
            return {
                "storage": "postgres",
                "orgUnit": unit_key,
                "conversationsByBot": conversations_by_bot,
            }
        finally:
            await conn.close()

    conversations_by_bot = {
        bot_id: list(threads)
        for (u_key, bot_id), threads in _MEMORY_CONVERSATIONS.items()
        if u_key == unit_key
    }
    return {
        "storage": "memory",
        "orgUnit": unit_key,
        "conversationsByBot": conversations_by_bot,
    }


@router.put("/conversations/{bot_id}")
async def put_bot_conversations(
    bot_id: str, payload: BotConversationsPayload, request: Request
) -> dict[str, Any]:
    session_user = await resolve_session_user(request)
    unit_key = _resolve_conversation_unit(session_user)
    updated_at = _now_label()
    conn = await _get_db()
    if conn is not None:
        try:
            await conn.execute(
                """
                INSERT INTO bot_conversations
                    (org_unit, bot_id, payload_json, updated_at)
                VALUES ($1, $2, $3, $4)
                ON CONFLICT (org_unit, bot_id)
                DO UPDATE SET payload_json = EXCLUDED.payload_json,
                              updated_at = EXCLUDED.updated_at
                """,
                unit_key,
                bot_id,
                json.dumps(payload.conversations, ensure_ascii=False),
                updated_at,
            )
            return {
                "saved": True,
                "storage": "postgres",
                "orgUnit": unit_key,
                "botId": bot_id,
                "count": len(payload.conversations),
            }
        finally:
            await conn.close()

    _MEMORY_CONVERSATIONS[(unit_key, bot_id)] = list(payload.conversations)
    return {
        "saved": True,
        "storage": "memory",
        "orgUnit": unit_key,
        "botId": bot_id,
        "count": len(payload.conversations),
    }


@router.get("/ai-config")
async def get_ai_config() -> dict[str, Any]:
    return await get_ai_provider_config()


@router.put("/ai-config")
async def put_ai_config(
    payload: AiProviderConfigRequest, request: Request
) -> dict[str, Any]:
    actor = await require_permission(request, "manage_settings")
    try:
        saved = await save_ai_provider_config(
            mode=payload.mode,
            preset=payload.preset,
            base_url=payload.baseUrl,
            model=payload.model,
            api_key=payload.apiKey,
            clear_api_key=payload.clearApiKey,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    actor_label = (
        f"{actor['name']} ({actor['initials']} · {actor['unit']})"
        if actor
        else "Administrador · Sessão local"
    )
    key_note = (
        "chave removida"
        if payload.clearApiKey
        else ("chave atualizada (criptografada)" if payload.apiKey and payload.apiKey.strip() else "chave preservada")
    )
    await _record_audit(
        "Provedor de IA",
        actor_label,
        f"Configuração salva: modo={saved['mode']}, preset={saved['preset']}, "
        f"modelo={saved['model'] or 'local'} ({key_note}).",
    )
    return saved


@router.post("/ai-config/test")
async def post_ai_config_test(request: Request) -> dict[str, Any]:
    await require_permission(request, "manage_settings")
    return await test_ai_provider_connection()


@router.get("/ai-vault")
async def get_ai_vault() -> dict[str, Any]:
    return await list_ai_provider_vault()


@router.put("/ai-vault/{preset}")
async def put_ai_vault_provider(
    preset: str, payload: AiVaultProviderRequest, request: Request
) -> dict[str, Any]:
    actor = await require_permission(request, "manage_settings")
    try:
        vault = await save_vault_provider(
            preset=preset,
            base_url=payload.baseUrl,
            model=payload.model,
            api_key=payload.apiKey,
            clear_api_key=payload.clearApiKey,
            set_as_default=payload.setAsDefault,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    actor_label = (
        f"{actor['name']} ({actor['initials']} · {actor['unit']})"
        if actor
        else "Administrador · Sessão local"
    )
    key_note = (
        "chave removida"
        if payload.clearApiKey
        else (
            "chave atualizada (criptografada)"
            if payload.apiKey and payload.apiKey.strip()
            else "chave preservada"
        )
    )
    default_note = ", definido como padrão" if payload.setAsDefault else ""
    await _record_audit(
        "Provedor de IA",
        actor_label,
        f"Cofre de provedores atualizado: preset={preset}, "
        f"modelo={payload.model.strip() or 'padrão'} ({key_note}{default_note}).",
    )
    return vault


@router.delete("/ai-vault/{preset}")
async def remove_ai_vault_provider(
    preset: str, request: Request
) -> dict[str, Any]:
    actor = await require_permission(request, "manage_settings")
    vault = await delete_vault_provider(preset)
    actor_label = (
        f"{actor['name']} ({actor['initials']} · {actor['unit']})"
        if actor
        else "Administrador · Sessão local"
    )
    await _record_audit(
        "Provedor de IA",
        actor_label,
        f"Provedor removido do cofre: preset={preset}.",
    )
    return vault


@router.get("/kill-switch")
async def get_kill_switch() -> dict[str, Any]:
    return await _get_kill_switch_state()


@router.put("/kill-switch")
async def put_kill_switch(
    payload: KillSwitchUpdateRequest, request: Request
) -> dict[str, Any]:
    actor = await require_permission(request, "manage_settings")
    actor_label = (
        f"{actor['name']} ({actor['initials']} · {actor['unit']})"
        if actor
        else "Administrador · Sessão local"
    )
    updated_at = _now_label()
    reason = payload.reason.strip()
    state = {
        "paused": bool(payload.paused),
        "reason": reason,
        "updatedAt": updated_at,
        "updatedBy": actor_label,
    }
    await _save_kill_switch_state(state)
    action_label = "ativado" if state["paused"] else "desativado"
    reason_note = f" — motivo: {reason}" if reason else ""
    await _record_audit(
        "Kill-Switch A0",
        actor_label,
        f"Kill-Switch A0 {action_label}{reason_note}.",
    )
    return state


@router.post("/retention/purge")
async def purge_discarded_drafts(request: Request) -> dict[str, Any]:
    actor = await require_permission(request, "manage_settings")
    deleted_count = 0
    conn = await _get_db()
    if conn is not None:
        try:
            rows = await conn.fetch(
                "DELETE FROM review_drafts WHERE status = 'descartado' RETURNING id"
            )
            deleted_count = len(rows)
        finally:
            await conn.close()
    else:
        to_delete = [
            draft_id
            for draft_id, draft in _MEMORY_DRAFTS.items()
            if draft.get("status") == "descartado"
        ]
        for draft_id in to_delete:
            _MEMORY_DRAFTS.pop(draft_id, None)
        deleted_count = len(to_delete)

    purged_at = _now_label()
    actor_label = (
        f"{actor['name']} ({actor['initials']} · {actor['unit']})"
        if actor
        else "Administrador · Sessão local"
    )
    await _record_audit(
        "Retenção LGPD",
        actor_label,
        f"Expurgo de retenção LGPD executado: {deleted_count} rascunho(s) descartado(s) removido(s).",
    )
    return {"deletedDrafts": deleted_count, "purgedAt": purged_at}


async def _persist_draft(draft_record: dict[str, Any]) -> None:
    conn = await _get_db()
    if conn is not None:
        try:
            await conn.execute(
                """
                INSERT INTO review_drafts
                (id, bot_id, bot_name, bot_tone, title, target_queue, body, status, sources_json, created_at, org_unit)
                VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
                """,
                draft_record["id"],
                draft_record["botId"],
                draft_record["botName"],
                draft_record["botTone"],
                draft_record["title"],
                draft_record["targetQueue"],
                draft_record["body"],
                draft_record["status"],
                json.dumps(draft_record["sources"]),
                draft_record["createdAt"],
                draft_record["orgUnit"],
            )
        finally:
            await conn.close()
    else:
        _MEMORY_DRAFTS[draft_record["id"]] = draft_record


async def _get_draft_by_id(draft_id: str) -> dict[str, Any] | None:
    conn = await _get_db()
    if conn is not None:
        try:
            row = await conn.fetchrow(
                """
                SELECT id, bot_id, bot_name, bot_tone, title, target_queue,
                       body, status, sources_json, created_at, org_unit
                FROM review_drafts
                WHERE id = $1
                """,
                draft_id,
            )
            if row is None:
                return None
            return {
                "id": row["id"],
                "botId": row["bot_id"],
                "botName": row["bot_name"],
                "botTone": row["bot_tone"],
                "title": row["title"],
                "targetQueue": row["target_queue"],
                "body": row["body"],
                "status": row["status"],
                "sources": json.loads(row["sources_json"] or "[]"),
                "createdAt": row["created_at"],
                "orgUnit": row["org_unit"] or "GLOBAL",
            }
        finally:
            await conn.close()
    draft = _MEMORY_DRAFTS.get(draft_id)
    if draft is None:
        return None
    return {**draft, "orgUnit": draft.get("orgUnit") or "GLOBAL"}


@router.post("/routines/run")
async def run_routine(
    payload: RoutineRunRequest, request: Request
) -> dict[str, Any]:
    session_user = await resolve_session_user(request)
    org_unit = str(session_user["unit"]) if session_user else "GLOBAL"

    return await _execute_routine(payload, org_unit=org_unit)


async def _execute_routine(
    payload: RoutineRunRequest, *, org_unit: str = "GLOBAL"
) -> dict[str, Any]:

    kill_switch = await _get_kill_switch()
    if kill_switch["paused"]:
        structured, draft_record, created_at = _build_kill_switch_payload(
            bot_id=payload.bot_id,
            bot_name=payload.bot_name,
            bot_tone=payload.bot_tone,
            org_unit=org_unit,
            kill_switch=kill_switch,
            title_override=f"[Rotina pausada] {payload.routine_name}",
        )
        await _record_audit(
            "Kill-Switch A0",
            f"Bot {payload.bot_name}",
            f'Rotina "{payload.routine_name}" interrompida (Kill-Switch A0 ativo).',
        )
        return {
            "executedAt": created_at,
            "structured": structured,
            "draft": draft_record,
        }

    wiki_matches = await search_wiki_sources_for_prompt(payload.description)

    structured = await run_governed_agent(
        bot_id=payload.bot_id,
        bot_name=payload.bot_name,
        bot_role=payload.bot_role,
        prompt=payload.description,
        sources=wiki_matches or None,
    )

    tool_calls: list[dict[str, Any]] = []
    if structured["providerUsed"] not in ("policy_gate_a0", "abstention_gate_a0"):
        tool_calls = await run_public_tool_lookups(payload.description)
        if tool_calls:
            lines = ["", "---", "Consultas públicas ao vivo (A0 — somente leitura):"]
            for tc in tool_calls:
                status_label = "OK" if tc.get("status") == "ok" else "Indisponível"
                lines.append(
                    f"- {tc.get('tool', 'Portal público')} [{status_label} · {tc.get('checkedAt', '')}]: {tc.get('summary', '')}"
                )
                for item in tc.get("items", [])[:3]:
                    lines.append(f"  • {item}")
            lines.append(
                "Aviso de governança A0: confirmar no edital/portal oficial antes de qualquer decisão administrativa."
            )
            structured["draftBody"] = f"{structured['draftBody']}\n" + "\n".join(lines)
            await _record_audit(
                "Consulta Pública A0",
                f"Bot {payload.bot_name}",
                "Ferramentas consultadas: "
                + ", ".join(
                    f"{tc.get('tool', 'Portal')} ({tc.get('status', 'unknown')})"
                    for tc in tool_calls
                )
                + ".",
            )
    structured["toolCalls"] = tool_calls

    draft_id = f"draft-{secrets.token_hex(5)}"
    created_at = _now_label()
    draft_record = {
        "id": draft_id,
        "botId": payload.bot_id,
        "botName": payload.bot_name,
        "botTone": payload.bot_tone,
        "title": f"[Rotina] {payload.routine_name}",
        "targetQueue": structured["targetQueue"],
        "body": structured["draftBody"],
        "status": "pendente",
        "sources": structured["sources"],
        "createdAt": created_at,
        "orgUnit": org_unit,
    }
    await _persist_draft(draft_record)

    schedule_note = f" ({payload.schedule})" if payload.schedule.strip() else ""
    await _record_audit(
        "Rotina A0",
        f"Bot {payload.bot_name}",
        f'Rotina "{payload.routine_name}"{schedule_note} executada ({structured["providerUsed"]}) -> rascunho {draft_id}.',
    )

    return {
        "executedAt": created_at,
        "structured": structured,
        "draft": draft_record,
    }


from cotegov_api.scheduler import get_scheduler_status, run_scheduler_tick


@router.get("/scheduler/status")
async def scheduler_status() -> dict[str, Any]:
    return get_scheduler_status()


@router.post("/scheduler/tick")
async def scheduler_tick(request: Request) -> dict[str, Any]:
    await require_permission(request, "manage_settings")
    return await run_scheduler_tick()


@router.post("/{bot_id}/analyze-document")
async def analyze_document(
    bot_id: str, payload: AnalyzeDocumentRequest, request: Request
) -> dict[str, Any]:
    kill_switch = await _get_kill_switch_state()
    session_user = await resolve_session_user(request)
    org_unit = str(session_user["unit"]) if session_user else "GLOBAL"
    if kill_switch["paused"]:
        structured, draft_record, _ = _build_kill_switch_payload(
            bot_id=bot_id,
            bot_name=payload.bot_name,
            bot_tone=payload.bot_tone,
            org_unit=org_unit,
            kill_switch=kill_switch,
            title_override=f"[Análise de Edital] {payload.filename}",
        )
        await _record_audit(
            "Kill-Switch A0",
            f"Bot {payload.bot_name}",
            f'Análise de documento interrompida para "{payload.filename}".',
        )
        return {"filename": payload.filename, "extractedChars": 0, "structured": structured, "draft": draft_record}

    try:
        raw_bytes = base64.b64decode(payload.content_base64, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise HTTPException(status_code=400, detail="Conteúdo base64 inválido.") from exc
    if len(raw_bytes) > 5 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Arquivo excede o limite de 5 MB.")
    try:
        extracted = extract_text_from_file(payload.filename, raw_bytes)
    except (ValueError, OSError, zipfile.BadZipFile) as exc:
        raise HTTPException(status_code=400, detail=f"Não foi possível ler o documento: {exc}") from exc
    excerpt = extracted[:3500]
    prompt = (
        "Prepare uma análise preliminar estruturada de edital/documento para revisão humana, "
        "sem decidir, aprovar, habilitar ou desclassificar licitantes. Organize o texto em: "
        "Objeto; Prazos/Datas identificadas; Exigências de Habilitação; Pontos de Atenção "
        "(Lei 14.133/2021). Separe fatos expressos de itens ausentes ou incertos, não invente "
        "informações e sinalize a necessidade de conferência com o documento oficial. "
        "Aplique minimização LGPD e oculte CPFs.\n\n"
        f"Instrução adicional: {payload.instruction.strip() or 'Nenhuma.'}\n\n"
        f"Trecho extraído ({len(excerpt)} caracteres no máximo):\n{excerpt}"
    )
    structured = await run_governed_agent(
        bot_id=bot_id,
        bot_name=payload.bot_name,
        bot_role=payload.bot_role,
        prompt=prompt,
    )
    draft_id = f"draft-{secrets.token_hex(5)}"
    draft_record = {
        "id": draft_id,
        "botId": bot_id,
        "botName": payload.bot_name,
        "botTone": payload.bot_tone,
        "title": f"[Análise de Edital] {payload.filename}",
        "targetQueue": structured["targetQueue"],
        "body": structured["draftBody"],
        "status": "pendente",
        "sources": structured["sources"],
        "createdAt": _now_label(),
        "orgUnit": org_unit,
    }
    await _persist_draft(draft_record)
    await _record_audit(
        "Análise Documental A0",
        f"Bot {payload.bot_name}",
        f'Análise preliminar de "{payload.filename}" ({structured["providerUsed"]}) -> rascunho {draft_id} para revisão humana.',
    )
    return {"filename": payload.filename, "extractedChars": len(extracted), "structured": structured, "draft": draft_record}


@router.post("/{bot_id}/chat")
async def chat_with_bot(
    bot_id: str, payload: BotChatRequest, request: Request
) -> dict[str, Any]:
    session_user = await resolve_session_user(request)
    org_unit = str(session_user["unit"]) if session_user else "GLOBAL"
    await _enforce_bot_governance(bot_id, payload.bot_name, session_user)

    kill_switch = await _get_kill_switch_state()
    if kill_switch["paused"]:
        structured, draft_record, _ = _build_kill_switch_payload(
            bot_id=bot_id,
            bot_name=payload.bot_name,
            bot_tone=payload.bot_tone,
            org_unit=org_unit,
            kill_switch=kill_switch,
        )
        await _record_audit(
            "Kill-Switch A0",
            f"Bot {payload.bot_name}",
            f'Interação pausada para "{payload.bot_name}" (Kill-Switch A0 ativo).',
        )
        return {
            "structured": structured,
            "draft": draft_record,
        }

    wiki_matches = await search_wiki_sources_for_prompt(payload.prompt)
    guidelines = await _get_org_guidelines(org_unit)
    memories = await _list_bot_memories(bot_id, _resolve_conversation_unit(session_user), limit=10)
    merged_sources: list[dict[str, str]] = []
    seen_codes: set[str] = set()
    for src in [*wiki_matches, *(payload.sources or [])]:
        code = src.get("code", "")
        if code and code in seen_codes:
            continue
        if code:
            seen_codes.add(code)
        merged_sources.append(src)

    blocked_action = any(keyword in payload.prompt.lower() for keyword in BLOCKED_ACTION_KEYWORDS)
    custom_tool_calls = [] if blocked_action else await run_custom_read_only_tools(
        payload.prompt,
        allowed_connector_ids=payload.allowed_connector_ids,
        bot_id=bot_id,
        org_unit=_resolve_conversation_unit(session_user),
    )
    public_tool_calls = [] if blocked_action else await run_public_tool_lookups(
        payload.prompt, allowed_connector_ids=payload.allowed_connector_ids
    )
    structured = await run_governed_agent(
        bot_id=bot_id,
        bot_name=payload.bot_name,
        bot_role=payload.bot_role,
        prompt=payload.prompt,
        org_guidelines=guidelines["guidelines_text"],
        memories=[item["content"] for item in memories],
        sources=merged_sources or None,
        knowledge_scopes=payload.knowledge_scopes,
        allowed_connector_ids=payload.allowed_connector_ids,
        custom_tool_results=[*custom_tool_calls, *public_tool_calls],
        provider_preset=payload.provider_preset,
        model_override=payload.model_override,
        bot_instructions=payload.bot_instructions,
        active_skills=payload.active_skills,
        conversation_history=payload.conversation_history,
    )

    tool_calls: list[dict[str, Any]] = [*custom_tool_calls, *public_tool_calls]
    if custom_tool_calls:
        await _record_audit(
            "Ferramenta Customizada",
            f"Bot {payload.bot_name}",
            "Ferramentas GET autorizadas consultadas: "
            + ", ".join(f"{tc.get('tool')} ({tc.get('status')})" for tc in custom_tool_calls)
            + ".",
        )
    if structured["providerUsed"] not in ("policy_gate_a0", "abstention_gate_a0"):
        if tool_calls:
            lines = ["", "---", "Consultas públicas ao vivo (A0 — somente leitura):"]
            for tc in tool_calls:
                status_label = "OK" if tc.get("status") == "ok" else "Indisponível"
                lines.append(f"- {tc.get('tool', 'Portal público')} [{status_label} · {tc.get('checkedAt', '')}]: {tc.get('summary', '')}")
                for item in tc.get("items", [])[:3]:
                    lines.append(f"  • {item}")
            lines.append(
                "Aviso de governança A0: confirmar no edital/portal oficial antes de qualquer decisão administrativa."
            )
            structured["draftBody"] = f"{structured['draftBody']}\n" + "\n".join(lines)
            await _record_audit(
                "Consulta Pública A0",
                f"Bot {payload.bot_name}",
                "Ferramentas consultadas: "
                + ", ".join(
                    f"{tc.get('tool', 'Portal')} ({tc.get('status', 'unknown')})"
                    for tc in tool_calls
                )
                + ".",
            )
    structured["toolCalls"] = tool_calls
    _record_chat_ai_usage(bot_id, payload, structured)

    draft_id = f"draft-{secrets.token_hex(5)}"
    created_at = _now_label()
    draft_record = {
        "id": draft_id,
        "botId": bot_id,
        "botName": payload.bot_name,
        "botTone": payload.bot_tone,
        "title": structured["draftTitle"],
        "targetQueue": structured["targetQueue"],
        "body": structured["draftBody"],
        "status": "pendente",
        "sources": structured["sources"],
        "createdAt": created_at,
        "orgUnit": org_unit,
    }
    show_draft = bool(structured.get("showDraftCard")) or structured.get("providerUsed") == "policy_gate_a0"
    await _persist_draft(draft_record)

    audit_category = (
        "Governança A0"
        if structured["providerUsed"] in ("policy_gate_a0", "abstention_gate_a0")
        else "Revisão Humana"
    )
    await _record_audit(
        audit_category,
        f"Bot {payload.bot_name}",
        f'Triagem "{structured["classification"]}" ({structured["providerUsed"]})' + (f" -> rascunho {draft_id}." if show_draft else "."),
    )

    return {
        "structured": structured,
        "draft": draft_record,
    }


def _sse_event(data: dict[str, Any]) -> str:
    return f"data: {json.dumps(data, ensure_ascii=False)}\n\n"


def _record_chat_ai_usage(
    bot_id: str, payload: BotChatRequest, structured: dict[str, Any]
) -> None:
    provider_used = str(structured.get("providerUsed") or "Modo local")
    if provider_used.startswith("ai:"):
        provider = (
            payload.provider_preset
            if payload.provider_preset and payload.provider_preset != "default"
            else "Provedor configurado"
        )
        model = provider_used.removeprefix("ai:")
    elif provider_used.startswith("api:"):
        provider = "Modo local"
        model = provider_used.removeprefix("api:")
    else:
        provider = provider_used
        model = payload.model_override or provider_used

    response_text = "\n".join(
        str(structured.get(field) or "")
        for field in ("reply", "draftTitle", "draftBody")
    )
    metrics_collector.record_ai_usage(
        provider=provider,
        model=model,
        bot_id=bot_id,
        prompt_chars=len(payload.prompt),
        response_chars=len(response_text),
    )


@router.post("/{bot_id}/chat/stream")
async def chat_with_bot_stream(
    bot_id: str, payload: BotChatRequest, request: Request
) -> StreamingResponse:
    session_user = await resolve_session_user(request)
    org_unit = str(session_user["unit"]) if session_user else "GLOBAL"
    await _enforce_bot_governance(bot_id, payload.bot_name, session_user)

    async def event_generator():
        yield _sse_event(
            {
                "type": "stage",
                "label": "Verificando governança e privacidade...",
            }
        )

        kill_switch = await _get_kill_switch_state()
        if kill_switch["paused"]:
            structured, draft_record, _ = _build_kill_switch_payload(
                bot_id=bot_id,
                bot_name=payload.bot_name,
                bot_tone=payload.bot_tone,
                org_unit=org_unit,
                kill_switch=kill_switch,
            )
            await _persist_draft(draft_record)
            await _record_audit(
                "Kill-Switch A0",
                f"Bot {payload.bot_name}",
                f'Interação pausada para "{payload.bot_name}" (Kill-Switch A0 ativo).',
            )
            yield _sse_event(
                {
                    "type": "done",
                    "structured": structured,
                    "draft": draft_record,
                }
            )
            return

        yield _sse_event(
            {
                "type": "stage",
                "label": "Consultando base de conhecimento do Cérebro...",
            }
        )
        wiki_matches = await search_wiki_sources_for_prompt(payload.prompt)
        guidelines = await _get_org_guidelines(org_unit)
        memories = await _list_bot_memories(bot_id, _resolve_conversation_unit(session_user), limit=10)
        merged_sources: list[dict[str, str]] = []
        seen_codes: set[str] = set()
        for src in [*wiki_matches, *(payload.sources or [])]:
            code = src.get("code", "")
            if code and code in seen_codes:
                continue
            if code:
                seen_codes.add(code)
            merged_sources.append(src)

        yield _sse_event(
            {
                "type": "stage",
                "label": "Elaborando resposta com o assistente...",
            }
        )
        delta_queue: asyncio.Queue[str] = asyncio.Queue()
        async def emit_delta(text: str) -> None:
            if text:
                await delta_queue.put(text)

        blocked_action = any(keyword in payload.prompt.lower() for keyword in BLOCKED_ACTION_KEYWORDS)
        custom_tool_calls = [] if blocked_action else await run_custom_read_only_tools(
            payload.prompt,
            allowed_connector_ids=payload.allowed_connector_ids,
            bot_id=bot_id,
            org_unit=_resolve_conversation_unit(session_user),
        )
        if custom_tool_calls:
            await _record_audit(
                "Ferramenta Customizada",
                f"Bot {payload.bot_name}",
                "Ferramentas GET autorizadas consultadas: "
                + ", ".join(f"{tc.get('tool')} ({tc.get('status')})" for tc in custom_tool_calls)
                + ".",
            )
        public_tool_calls = [] if blocked_action else await run_public_tool_lookups(
            payload.prompt, allowed_connector_ids=payload.allowed_connector_ids
        )
        agent_task = asyncio.create_task(run_governed_agent(
            bot_id=bot_id,
            bot_name=payload.bot_name,
            bot_role=payload.bot_role,
            prompt=payload.prompt,
            org_guidelines=guidelines["guidelines_text"],
            memories=[item["content"] for item in memories],
            sources=merged_sources or None,
            knowledge_scopes=payload.knowledge_scopes,
            allowed_connector_ids=payload.allowed_connector_ids,
            custom_tool_results=[*custom_tool_calls, *public_tool_calls],
            provider_preset=payload.provider_preset,
            model_override=payload.model_override,
            bot_instructions=payload.bot_instructions,
            active_skills=payload.active_skills,
            conversation_history=payload.conversation_history,
            on_delta=emit_delta,
        ))
        had_deltas = False
        while not agent_task.done() or not delta_queue.empty():
            try:
                delta_text = await asyncio.wait_for(delta_queue.get(), timeout=0.05)
                had_deltas = True
                yield _sse_event({"type": "delta", "text": delta_text})
            except asyncio.TimeoutError:
                continue
        structured = await agent_task
        if not had_deltas:
            reply = structured.get("reply", "")
            for offset in range(0, len(reply), 12):
                yield _sse_event({"type": "delta", "text": reply[offset:offset + 12]})

        tool_calls: list[dict[str, Any]] = [*custom_tool_calls, *public_tool_calls]
        if (
            structured["providerUsed"] not in ("policy_gate_a0", "abstention_gate_a0")
            and tool_calls
        ):
            yield _sse_event(
                {
                    "type": "stage",
                    "label": "Consultando portais públicos (somente leitura)...",
                }
            )
            if tool_calls:
                lines = ["", "---", "Consultas públicas ao vivo (A0 — somente leitura):"]
                for tc in tool_calls:
                    status_label = "OK" if tc.get("status") == "ok" else "Indisponível"
                    lines.append(
                        f"- {tc.get('tool', 'Portal público')} [{status_label} · {tc.get('checkedAt', '')}]: {tc.get('summary', '')}"
                    )
                    for item in tc.get("items", [])[:3]:
                        lines.append(f"  • {item}")
                lines.append(
                    "Aviso de governança A0: confirmar no edital/portal oficial antes de qualquer decisão administrativa."
                )
                structured["draftBody"] = f"{structured['draftBody']}\n" + "\n".join(lines)
                await _record_audit(
                    "Consulta Pública A0",
                    f"Bot {payload.bot_name}",
                    "Ferramentas consultadas: "
                    + ", ".join(
                        f"{tc.get('tool', 'Portal')} ({tc.get('status', 'unknown')})"
                        for tc in tool_calls
                    )
                    + ".",
                )
        structured["toolCalls"] = tool_calls
        _record_chat_ai_usage(bot_id, payload, structured)

        draft_id = f"draft-{secrets.token_hex(5)}"
        created_at = _now_label()
        draft_record = {
            "id": draft_id,
            "botId": bot_id,
            "botName": payload.bot_name,
            "botTone": payload.bot_tone,
            "title": structured["draftTitle"],
            "targetQueue": structured["targetQueue"],
            "body": structured["draftBody"],
            "status": "pendente",
            "sources": structured["sources"],
            "createdAt": created_at,
            "orgUnit": org_unit,
        }
        show_draft = bool(structured.get("showDraftCard")) or structured.get("providerUsed") == "policy_gate_a0"
        await _persist_draft(draft_record)

        audit_category = (
            "Governança A0"
            if structured["providerUsed"] in ("policy_gate_a0", "abstention_gate_a0")
            else "Revisão Humana"
        )
        await _record_audit(
            audit_category,
            f"Bot {payload.bot_name}",
            f'Triagem "{structured["classification"]}" ({structured["providerUsed"]})' + (f" -> rascunho {draft_id}." if show_draft else "."),
        )

        yield _sse_event(
            {
                "type": "done",
                "structured": structured,
                "draft": draft_record,
            }
        )

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/drafts/{draft_id}/export")
async def export_review_draft(
    draft_id: str,
    format: Literal["docx", "md"] = "docx",
) -> Response:
    draft = await _get_draft_by_id(draft_id)
    if draft is None:
        raise HTTPException(status_code=404, detail="Rascunho não encontrado.")

    if format == "md":
        return Response(
            content=build_draft_markdown(draft).encode("utf-8"),
            media_type="text/markdown; charset=utf-8",
            headers={
                "Content-Disposition": f'attachment; filename="cotegov-{draft_id}.md"'
            },
        )

    return Response(
        content=build_draft_docx_bytes(draft),
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={
            "Content-Disposition": f'attachment; filename="cotegov-{draft_id}.docx"'
        },
    )


@router.patch("/drafts/{draft_id}")
async def update_review_draft(
    draft_id: str, payload: DraftPatchRequest, request: Request
) -> dict[str, Any]:
    conn = await _get_db()
    if conn is not None:
        try:
            existing = await conn.fetchrow(
                "SELECT * FROM review_drafts WHERE id = $1", draft_id
            )
            if existing is None:
                raise HTTPException(status_code=404, detail="Rascunho não encontrado.")

            new_title = payload.title if payload.title is not None else existing["title"]
            new_queue = (
                payload.target_queue
                if payload.target_queue is not None
                else existing["target_queue"]
            )
            new_body = payload.body if payload.body is not None else existing["body"]
            new_status = (
                payload.status if payload.status is not None else existing["status"]
            )

            await conn.execute(
                """
                UPDATE review_drafts
                SET title = $2, target_queue = $3, body = $4, status = $5
                WHERE id = $1
                """,
                draft_id,
                new_title,
                new_queue,
                new_body,
                new_status,
            )
        finally:
            await conn.close()
    else:
        existing_mem = _MEMORY_DRAFTS.get(draft_id)
        if not existing_mem:
            raise HTTPException(status_code=404, detail="Rascunho não encontrado.")
        if payload.title is not None:
            existing_mem["title"] = payload.title
        if payload.target_queue is not None:
            existing_mem["targetQueue"] = payload.target_queue
        if payload.body is not None:
            existing_mem["body"] = payload.body
        if payload.status is not None:
            existing_mem["status"] = payload.status
        new_status = existing_mem["status"]

    if payload.status is not None:
        session_user = await resolve_session_user(request)
        actor_label = (
            f"{session_user['name']} ({session_user['initials']} · {session_user['unit']})"
            if session_user
            else "Servidor(a) · Sessão local"
        )
        await _record_audit(
            "Revisão Humana",
            actor_label,
            f"Decisão humana registrada no rascunho {draft_id}: {payload.status}.",
        )

    return {"id": draft_id, "status": new_status}
