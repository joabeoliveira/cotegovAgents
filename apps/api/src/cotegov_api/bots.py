from __future__ import annotations

import json
import logging
import secrets
from datetime import datetime, timezone
from typing import Any, Literal

import asyncpg
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from cotegov_api.ai_provider import run_governed_agent
from cotegov_api.auth import resolve_session_user
from cotegov_api.config import get_settings
from cotegov_api.eval_suite import run_governance_eval_suite
from cotegov_api.public_tools import run_public_tool_lookups
from cotegov_api.workspace import search_wiki_sources_for_prompt

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/bots", tags=["bots"])

_MEMORY_DRAFTS: dict[str, dict[str, Any]] = {}
_MEMORY_AUDIT: list[dict[str, Any]] = []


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
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS audit_events (
                id TEXT PRIMARY KEY,
                category TEXT NOT NULL,
                actor TEXT NOT NULL,
                summary TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            """
        )
        return conn
    except (asyncpg.PostgresError, OSError, TimeoutError, ValueError) as exc:
        logger.debug("Using in-memory bots store (DB unavailable): %s", type(exc).__name__)
        return None


async def _record_audit(category: str, actor: str, summary: str) -> None:
    event = {
        "id": f"aud-{secrets.token_hex(5)}",
        "category": category,
        "actor": actor,
        "summary": summary,
        "created_at": _now_label(),
    }
    conn = await _get_db()
    if conn is not None:
        try:
            await conn.execute(
                """
                INSERT INTO audit_events (id, category, actor, summary, created_at)
                VALUES ($1, $2, $3, $4, $5)
                """,
                event["id"],
                event["category"],
                event["actor"],
                event["summary"],
                event["created_at"],
            )
        finally:
            await conn.close()
    else:
        _MEMORY_AUDIT.insert(0, event)


class BotChatRequest(BaseModel):
    bot_name: str = Field(default="Gestão", max_length=80)
    bot_role: str = Field(default="COORDENAÇÃO", max_length=80)
    bot_tone: str = Field(default="green", max_length=20)
    prompt: str = Field(..., min_length=1, max_length=8000)
    sources: list[dict[str, str]] | None = None


class DraftPatchRequest(BaseModel):
    title: str | None = Field(default=None, max_length=200)
    target_queue: str | None = Field(default=None, max_length=200)
    body: str | None = Field(default=None, max_length=20000)
    status: Literal["pendente", "aprovado", "ajuste", "descartado"] | None = None


@router.get("/state")
async def get_bots_state() -> dict[str, Any]:
    settings = get_settings()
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
                       body, status, sources_json, created_at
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
                    }
                )

            aud_rows = await conn.fetch(
                """
                SELECT id, category, actor, summary, created_at
                FROM audit_events
                ORDER BY created_at DESC
                LIMIT 50
                """
            )
            audit = [dict(a) for a in aud_rows]
        finally:
            await conn.close()
    else:
        drafts = list(_MEMORY_DRAFTS.values())
        audit = list(_MEMORY_AUDIT[:50])

    return {
        "storage": storage,
        "ai_provider": {
            "mode": settings.ai_provider,
            "configured": bool(
                settings.ai_provider == "openai_compatible" and settings.ai_api_key.strip()
            ),
            "model": settings.ai_model,
        },
        "drafts": drafts,
        "audit": audit,
    }


@router.get("/eval-report")
async def get_governance_eval_report() -> dict[str, Any]:
    return await run_governance_eval_suite()


@router.post("/{bot_id}/chat")
async def chat_with_bot(bot_id: str, payload: BotChatRequest) -> dict[str, Any]:
    wiki_matches = await search_wiki_sources_for_prompt(payload.prompt)
    merged_sources: list[dict[str, str]] = []
    seen_codes: set[str] = set()
    for src in [*wiki_matches, *(payload.sources or [])]:
        code = src.get("code", "")
        if code and code in seen_codes:
            continue
        if code:
            seen_codes.add(code)
        merged_sources.append(src)

    structured = await run_governed_agent(
        bot_id=bot_id,
        bot_name=payload.bot_name,
        bot_role=payload.bot_role,
        prompt=payload.prompt,
        sources=merged_sources or None,
    )

    tool_calls: list[dict[str, Any]] = []
    if structured["providerUsed"] not in ("policy_gate_a0", "abstention_gate_a0"):
        tool_calls = await run_public_tool_lookups(payload.prompt)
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
    }

    conn = await _get_db()
    if conn is not None:
        try:
            await conn.execute(
                """
                INSERT INTO review_drafts
                (id, bot_id, bot_name, bot_tone, title, target_queue, body, status, sources_json, created_at)
                VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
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
            )
        finally:
            await conn.close()
    else:
        _MEMORY_DRAFTS[draft_id] = draft_record

    audit_category = (
        "Governança A0"
        if structured["providerUsed"] in ("policy_gate_a0", "abstention_gate_a0")
        else "Revisão Humana"
    )
    await _record_audit(
        audit_category,
        f"Bot {payload.bot_name}",
        f'Triagem "{structured["classification"]}" ({structured["providerUsed"]}) -> rascunho {draft_id}.',
    )

    return {
        "structured": structured,
        "draft": draft_record,
    }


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
