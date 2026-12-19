from __future__ import annotations

import json
import logging
from datetime import datetime, timezone
from typing import Any

import asyncpg
from fastapi import APIRouter
from pydantic import BaseModel, Field

from cotegov_api.config import get_settings

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/workspace", tags=["workspace"])

_MEMORY_WIKI: dict[str, dict[str, Any]] = {}
_MEMORY_TICKETS: dict[str, dict[str, Any]] = {}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


async def _get_db() -> asyncpg.Connection | None:
    try:
        conn = await asyncpg.connect(get_settings().database_url, timeout=2)
        await conn.execute(
            """
            CREATE TABLE IF NOT EXISTS wiki_pages (
                id TEXT PRIMARY KEY,
                payload_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS queue_tickets (
                id TEXT PRIMARY KEY,
                payload_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            """
        )
        return conn
    except (asyncpg.PostgresError, OSError, TimeoutError, ValueError) as exc:
        logger.debug(
            "Using in-memory workspace store (DB unavailable): %s",
            type(exc).__name__,
        )
        return None


class UpsertPayload(BaseModel):
    data: dict[str, Any] = Field(...)


@router.get("/wiki")
async def list_wiki_pages() -> dict[str, Any]:
    conn = await _get_db()
    if conn is not None:
        try:
            rows = await conn.fetch(
                "SELECT payload_json FROM wiki_pages ORDER BY updated_at DESC"
            )
            return {
                "storage": "postgres",
                "pages": [json.loads(r["payload_json"]) for r in rows],
            }
        finally:
            await conn.close()
    return {"storage": "memory", "pages": list(_MEMORY_WIKI.values())}


@router.put("/wiki/{page_id}")
async def upsert_wiki_page(page_id: str, payload: UpsertPayload) -> dict[str, Any]:
    record = {**payload.data, "id": page_id}
    now = _now_iso()
    conn = await _get_db()
    if conn is not None:
        try:
            await conn.execute(
                """
                INSERT INTO wiki_pages (id, payload_json, updated_at)
                VALUES ($1, $2, $3)
                ON CONFLICT (id)
                DO UPDATE SET payload_json = EXCLUDED.payload_json,
                              updated_at = EXCLUDED.updated_at
                """,
                page_id,
                json.dumps(record),
                now,
            )
            return {"storage": "postgres", "page": record}
        finally:
            await conn.close()
    _MEMORY_WIKI[page_id] = record
    return {"storage": "memory", "page": record}


@router.delete("/wiki/{page_id}")
async def delete_wiki_page(page_id: str) -> dict[str, str]:
    conn = await _get_db()
    if conn is not None:
        try:
            await conn.execute("DELETE FROM wiki_pages WHERE id = $1", page_id)
        finally:
            await conn.close()
    else:
        _MEMORY_WIKI.pop(page_id, None)
    return {"status": "deleted", "id": page_id}


@router.get("/tickets")
async def list_queue_tickets() -> dict[str, Any]:
    conn = await _get_db()
    if conn is not None:
        try:
            rows = await conn.fetch(
                "SELECT payload_json FROM queue_tickets ORDER BY updated_at DESC"
            )
            return {
                "storage": "postgres",
                "tickets": [json.loads(r["payload_json"]) for r in rows],
            }
        finally:
            await conn.close()
    return {"storage": "memory", "tickets": list(_MEMORY_TICKETS.values())}


@router.put("/tickets/{ticket_id}")
async def upsert_queue_ticket(
    ticket_id: str, payload: UpsertPayload
) -> dict[str, Any]:
    record = {**payload.data, "id": ticket_id}
    now = _now_iso()
    conn = await _get_db()
    if conn is not None:
        try:
            await conn.execute(
                """
                INSERT INTO queue_tickets (id, payload_json, updated_at)
                VALUES ($1, $2, $3)
                ON CONFLICT (id)
                DO UPDATE SET payload_json = EXCLUDED.payload_json,
                              updated_at = EXCLUDED.updated_at
                """,
                ticket_id,
                json.dumps(record),
                now,
            )
            return {"storage": "postgres", "ticket": record}
        finally:
            await conn.close()
    _MEMORY_TICKETS[ticket_id] = record
    return {"storage": "memory", "ticket": record}


@router.delete("/tickets/{ticket_id}")
async def delete_queue_ticket(ticket_id: str) -> dict[str, str]:
    conn = await _get_db()
    if conn is not None:
        try:
            await conn.execute("DELETE FROM queue_tickets WHERE id = $1", ticket_id)
        finally:
            await conn.close()
    else:
        _MEMORY_TICKETS.pop(ticket_id, None)
    return {"status": "deleted", "id": ticket_id}
