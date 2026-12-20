from __future__ import annotations

import json
import logging
from datetime import datetime, timezone
from typing import Any

import asyncpg
from fastapi import APIRouter, Query, Request
from pydantic import BaseModel, Field

from cotegov_api.auth import require_permission, resolve_session_user
from cotegov_api.config import get_settings

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/workspace", tags=["workspace"])

_MEMORY_WIKI: dict[str, dict[str, Any]] = {}
_MEMORY_TICKETS: dict[str, dict[str, Any]] = {}
_MEMORY_SETTINGS: dict[str, Any] = {}
_MEMORY_ROOMS: dict[str, dict[str, Any]] = {}
_MEMORY_DMS: dict[str, dict[str, Any]] = {}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _is_unit_scoped(session_user: dict[str, Any] | None) -> bool:
    return bool(
        session_user
        and "manage_settings" not in session_user.get("permissions", [])
    )


def _ticket_visible_for_unit(ticket: dict[str, Any], allowed_unit: str) -> bool:
    ticket_unit = str(ticket.get("unit") or "").strip().lower()
    return ticket_unit in (allowed_unit.strip().lower(), "geral", "global")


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
            CREATE TABLE IF NOT EXISTS workspace_settings (
                key TEXT PRIMARY KEY,
                payload_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS team_rooms (
                id TEXT PRIMARY KEY,
                payload_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS team_dms (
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


@router.get("/state")
async def get_workspace_state(request: Request) -> dict[str, Any]:
    session_user = await resolve_session_user(request)
    conn = await _get_db()
    if conn is not None:
        storage = "postgres"
        try:
            wiki_rows = await conn.fetch(
                "SELECT payload_json FROM wiki_pages ORDER BY updated_at DESC"
            )
            ticket_rows = await conn.fetch(
                "SELECT payload_json FROM queue_tickets ORDER BY updated_at DESC"
            )
            settings_row = await conn.fetchrow(
                "SELECT payload_json FROM workspace_settings WHERE key = 'main'"
            )
            room_rows = await conn.fetch(
                "SELECT payload_json FROM team_rooms ORDER BY updated_at DESC"
            )
            dm_rows = await conn.fetch(
                "SELECT payload_json FROM team_dms ORDER BY updated_at DESC"
            )
            pages = [json.loads(r["payload_json"]) for r in wiki_rows]
            tickets = [json.loads(r["payload_json"]) for r in ticket_rows]
            settings_data = (
                json.loads(settings_row["payload_json"]) if settings_row else {}
            )
            rooms = [json.loads(r["payload_json"]) for r in room_rows]
            threads = [json.loads(r["payload_json"]) for r in dm_rows]
        finally:
            await conn.close()
    else:
        storage = "memory"
        pages = list(_MEMORY_WIKI.values())
        tickets = list(_MEMORY_TICKETS.values())
        settings_data = dict(_MEMORY_SETTINGS)
        rooms = list(_MEMORY_ROOMS.values())
        threads = list(_MEMORY_DMS.values())

    if _is_unit_scoped(session_user) and session_user is not None:
        allowed_unit = str(session_user["unit"])
        tickets = [t for t in tickets if _ticket_visible_for_unit(t, allowed_unit)]
        scoped_unit = allowed_unit
    else:
        scoped_unit = "Todas as unidades"

    return {
        "storage": storage,
        "scopedUnit": scoped_unit,
        "pages": pages,
        "tickets": tickets,
        "settings": settings_data,
        "rooms": rooms,
        "threads": threads,
    }


@router.get("/tickets")
async def list_queue_tickets(request: Request) -> dict[str, Any]:
    session_user = await resolve_session_user(request)
    conn = await _get_db()
    if conn is not None:
        storage = "postgres"
        try:
            rows = await conn.fetch(
                "SELECT payload_json FROM queue_tickets ORDER BY updated_at DESC"
            )
            tickets = [json.loads(r["payload_json"]) for r in rows]
        finally:
            await conn.close()
    else:
        storage = "memory"
        tickets = list(_MEMORY_TICKETS.values())

    if _is_unit_scoped(session_user) and session_user is not None:
        allowed_unit = str(session_user["unit"])
        tickets = [t for t in tickets if _ticket_visible_for_unit(t, allowed_unit)]
        scoped_unit = allowed_unit
    else:
        scoped_unit = "Todas as unidades"

    return {"storage": storage, "scopedUnit": scoped_unit, "tickets": tickets}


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


async def search_wiki_sources_for_prompt(prompt: str, limit: int = 3) -> list[dict[str, str]]:
    """Find non-deleted Cérebro wiki pages matching keywords from a user prompt."""
    tokens = [
        word
        for word in prompt.lower().replace(",", " ").replace(".", " ").split()
        if len(word) >= 4
    ]
    if not tokens:
        return []

    pages_resp = await list_wiki_pages()
    pages: list[dict[str, Any]] = pages_resp.get("pages", [])
    scored: list[tuple[int, dict[str, Any]]] = []

    for page in pages:
        if page.get("deletedAt"):
            continue
        haystack = " ".join(
            [
                str(page.get("code", "")),
                str(page.get("title", "")),
                str(page.get("summary", "")),
                json.dumps(page.get("sections", []), ensure_ascii=False),
            ]
        ).lower()
        score = sum(1 for tok in set(tokens) if tok in haystack)
        if score > 0:
            scored.append((score, page))

    scored.sort(key=lambda item: item[0], reverse=True)
    results: list[dict[str, str]] = []
    for _, page in scored[:limit]:
        results.append(
            {
                "code": str(page.get("code") or "CEREBRO"),
                "title": str(page.get("title") or "Página do Cérebro"),
                "section": f"Cérebro · {page.get('version', 'v1.0')} (Rev. {page.get('revision', 1)})",
                "origin": str(page.get("origin") or "Base de Conhecimento"),
            }
        )
    return results


@router.get("/settings")
async def get_workspace_settings() -> dict[str, Any]:
    conn = await _get_db()
    if conn is not None:
        try:
            row = await conn.fetchrow(
                "SELECT payload_json FROM workspace_settings WHERE key = 'main'"
            )
            data = json.loads(row["payload_json"]) if row else {}
            return {"storage": "postgres", "settings": data}
        finally:
            await conn.close()
    return {"storage": "memory", "settings": dict(_MEMORY_SETTINGS)}


@router.put("/settings")
async def put_workspace_settings(
    payload: UpsertPayload, request: Request
) -> dict[str, Any]:
    await require_permission(request, "manage_settings")
    now = _now_iso()
    conn = await _get_db()
    if conn is not None:
        try:
            await conn.execute(
                """
                INSERT INTO workspace_settings (key, payload_json, updated_at)
                VALUES ('main', $1, $2)
                ON CONFLICT (key)
                DO UPDATE SET payload_json = EXCLUDED.payload_json,
                              updated_at = EXCLUDED.updated_at
                """,
                json.dumps(payload.data),
                now,
            )
            return {"storage": "postgres", "settings": payload.data}
        finally:
            await conn.close()
    _MEMORY_SETTINGS.clear()
    _MEMORY_SETTINGS.update(payload.data)
    return {"storage": "memory", "settings": payload.data}


@router.get("/rooms")
async def list_team_rooms() -> dict[str, Any]:
    conn = await _get_db()
    if conn is not None:
        try:
            rows = await conn.fetch(
                "SELECT payload_json FROM team_rooms ORDER BY updated_at DESC"
            )
            return {
                "storage": "postgres",
                "rooms": [json.loads(r["payload_json"]) for r in rows],
            }
        finally:
            await conn.close()
    return {"storage": "memory", "rooms": list(_MEMORY_ROOMS.values())}


@router.put("/rooms/{room_id}")
async def upsert_team_room(room_id: str, payload: UpsertPayload) -> dict[str, Any]:
    record = {**payload.data, "id": room_id}
    now = _now_iso()
    conn = await _get_db()
    if conn is not None:
        try:
            await conn.execute(
                """
                INSERT INTO team_rooms (id, payload_json, updated_at)
                VALUES ($1, $2, $3)
                ON CONFLICT (id)
                DO UPDATE SET payload_json = EXCLUDED.payload_json,
                              updated_at = EXCLUDED.updated_at
                """,
                room_id,
                json.dumps(record),
                now,
            )
            return {"storage": "postgres", "room": record}
        finally:
            await conn.close()
    _MEMORY_ROOMS[room_id] = record
    return {"storage": "memory", "room": record}


@router.get("/dms")
async def list_team_dms() -> dict[str, Any]:
    conn = await _get_db()
    if conn is not None:
        try:
            rows = await conn.fetch(
                "SELECT payload_json FROM team_dms ORDER BY updated_at DESC"
            )
            return {
                "storage": "postgres",
                "threads": [json.loads(r["payload_json"]) for r in rows],
            }
        finally:
            await conn.close()
    return {"storage": "memory", "threads": list(_MEMORY_DMS.values())}


@router.put("/dms/{member_id}")
async def upsert_team_dm(member_id: str, payload: UpsertPayload) -> dict[str, Any]:
    record = {**payload.data, "memberId": member_id}
    now = _now_iso()
    conn = await _get_db()
    if conn is not None:
        try:
            await conn.execute(
                """
                INSERT INTO team_dms (id, payload_json, updated_at)
                VALUES ($1, $2, $3)
                ON CONFLICT (id)
                DO UPDATE SET payload_json = EXCLUDED.payload_json,
                              updated_at = EXCLUDED.updated_at
                """,
                member_id,
                json.dumps(record),
                now,
            )
            return {"storage": "postgres", "thread": record}
        finally:
            await conn.close()
    _MEMORY_DMS[member_id] = record
    return {"storage": "memory", "thread": record}


@router.get("/search")
async def search_workspace(
    request: Request,
    q: str = Query(default="", max_length=120),
) -> dict[str, Any]:
    term = q.strip()
    if not term:
        return {"query": "", "results": []}

    session_user = await resolve_session_user(request)
    needle = term.lower()

    conn = await _get_db()
    if conn is not None:
        try:
            wiki_rows = await conn.fetch(
                "SELECT payload_json FROM wiki_pages ORDER BY updated_at DESC"
            )
            ticket_rows = await conn.fetch(
                "SELECT payload_json FROM queue_tickets ORDER BY updated_at DESC"
            )
            room_rows = await conn.fetch(
                "SELECT payload_json FROM team_rooms ORDER BY updated_at DESC"
            )
            pages = [json.loads(r["payload_json"]) for r in wiki_rows]
            tickets = [json.loads(r["payload_json"]) for r in ticket_rows]
            rooms = [json.loads(r["payload_json"]) for r in room_rows]
        finally:
            await conn.close()
    else:
        pages = list(_MEMORY_WIKI.values())
        tickets = list(_MEMORY_TICKETS.values())
        rooms = list(_MEMORY_ROOMS.values())

    if _is_unit_scoped(session_user) and session_user is not None:
        allowed_unit = str(session_user["unit"])
        tickets = [t for t in tickets if _ticket_visible_for_unit(t, allowed_unit)]

    results: list[dict[str, str]] = []

    for page in pages:
        if len(results) >= 12:
            break
        if page.get("deletedAt"):
            continue
        haystack = " ".join(
            [
                str(page.get("title") or ""),
                str(page.get("content") or ""),
                str(page.get("folder") or ""),
                str(page.get("summary") or ""),
                str(page.get("code") or ""),
            ]
        ).lower()
        if needle in haystack:
            subtitle = str(
                page.get("folder")
                or page.get("code")
                or page.get("origin")
                or page.get("summary")
                or "Base de Conhecimento"
            )[:120]
            results.append(
                {
                    "id": str(page.get("id") or ""),
                    "kind": "wiki",
                    "title": str(
                        page.get("title") or page.get("code") or "Página do Cérebro"
                    ),
                    "subtitle": subtitle,
                    "href": "/cerebro",
                }
            )

    for ticket in tickets:
        if len(results) >= 12:
            break
        haystack = " ".join(
            [
                str(ticket.get("title") or ""),
                str(ticket.get("summary") or ""),
                str(ticket.get("unit") or ""),
                str(ticket.get("protocol") or ""),
            ]
        ).lower()
        if needle in haystack:
            unit = str(ticket.get("unit") or "").strip()
            protocol = str(ticket.get("protocol") or "").strip()
            if unit and protocol:
                subtitle = f"{unit} · {protocol}"
            else:
                subtitle = str(
                    unit
                    or protocol
                    or ticket.get("summary")
                    or ticket.get("status")
                    or "Fila de Revisão"
                )
            results.append(
                {
                    "id": str(ticket.get("id") or ""),
                    "kind": "queue",
                    "title": str(
                        ticket.get("title") or ticket.get("protocol") or "Demanda"
                    ),
                    "subtitle": subtitle[:120],
                    "href": "/filas",
                }
            )

    for room in rooms:
        if len(results) >= 12:
            break
        haystack = " ".join(
            [
                str(room.get("name") or ""),
                str(room.get("description") or ""),
            ]
        ).lower()
        if needle in haystack:
            subtitle = str(room.get("description") or "Sala da Equipe")[:120]
            results.append(
                {
                    "id": str(room.get("id") or ""),
                    "kind": "room",
                    "title": str(room.get("name") or room.get("id") or "Sala"),
                    "subtitle": subtitle,
                    "href": "/time",
                }
            )

    return {"query": term, "results": results[:12]}
