from __future__ import annotations

import base64
import binascii
import json
import logging
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import asyncpg
from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel, Field

from cotegov_api.auth import require_permission, resolve_session_user
from cotegov_api.config import get_settings
from cotegov_api.rag_vectors import (
    delete_wiki_chunks,
    extract_text_from_file,
    index_wiki_document,
    semantic_search_chunks,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/workspace", tags=["workspace"])

_MEMORY_WIKI: dict[str, dict[str, Any]] = {}
_MEMORY_WIKI_VERSIONS: dict[str, list[dict[str, Any]]] = {}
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
            CREATE TABLE IF NOT EXISTS wiki_page_versions (
                id TEXT PRIMARY KEY,
                page_id TEXT NOT NULL,
                version_number INTEGER NOT NULL,
                title TEXT NOT NULL,
                content TEXT NOT NULL,
                author TEXT NOT NULL,
                created_at TEXT NOT NULL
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


MAX_WIKI_UPLOAD_BYTES = 5 * 1024 * 1024


class UpsertPayload(BaseModel):
    data: dict[str, Any] = Field(...)


class WikiUploadRequest(BaseModel):
    filename: str = Field(..., min_length=1, max_length=255)
    content_base64: str = Field(..., min_length=1)
    folder: str = Field(default="Documentos Importados", max_length=120)


def _wiki_section_label(record: dict[str, Any]) -> str:
    return f"Cérebro · {record.get('version', 'v1.0')} (Rev. {record.get('revision', 1)})"


def _extract_wiki_indexable_text(record: dict[str, Any]) -> str:
    parts: list[str] = []
    for key in ("summary", "content"):
        val = record.get(key)
        if isinstance(val, str) and val.strip():
            parts.append(val.strip())
    sections = record.get("sections")
    if isinstance(sections, list):
        for item in sections:
            if isinstance(item, str) and item.strip():
                parts.append(item.strip())
            elif isinstance(item, dict):
                for skey in ("title", "heading", "content", "body", "text"):
                    sval = item.get(skey)
                    if isinstance(sval, str) and sval.strip():
                        parts.append(sval.strip())
    return "\n".join(parts).strip()


async def _resolve_wiki_author(request: Request) -> str:
    session_user = await resolve_session_user(request)
    if session_user:
        name = str(session_user.get("name") or session_user.get("email") or "").strip()
        if name:
            return name
    return "Servidor(a) local"


def _extract_wiki_version_content(record: dict[str, Any]) -> str:
    if isinstance(record.get("content"), str):
        return record["content"]
    parts: list[str] = []
    sections = record.get("sections")
    if isinstance(sections, list):
        for item in sections:
            if isinstance(item, str) and item.strip():
                parts.append(item.strip())
            elif isinstance(item, dict):
                heading = str(item.get("heading") or item.get("title") or "").strip()
                block_lines: list[str] = []
                if heading:
                    block_lines.append(f"## {heading}")
                paragraphs = item.get("paragraphs")
                if isinstance(paragraphs, list):
                    for para in paragraphs:
                        text = str(para).strip()
                        if text:
                            block_lines.append(text)
                bullets = item.get("bullets")
                if isinstance(bullets, list):
                    for bullet in bullets:
                        text = str(bullet).strip()
                        if text:
                            block_lines.append(f"- {text}")
                for skey in ("content", "body", "text"):
                    sval = item.get(skey)
                    if isinstance(sval, str) and sval.strip():
                        block_lines.append(sval.strip())
                if block_lines:
                    parts.append("\n".join(block_lines))
    if parts:
        return "\n\n".join(parts)
    summary = record.get("summary")
    return summary.strip() if isinstance(summary, str) else ""


def _parse_content_to_sections(content: str) -> list[dict[str, Any]]:
    text = (content or "").strip()
    if not text:
        return []
    raw_blocks = [b.strip() for b in text.split("\n## ") if b.strip()]
    parsed: list[dict[str, Any]] = []
    for idx, block in enumerate(raw_blocks):
        normalized = block if idx == 0 else f"## {block}"
        lines = [line.strip() for line in normalized.splitlines() if line.strip()]
        if not lines:
            continue
        if lines[0].startswith("##"):
            heading = lines[0].lstrip("#").strip() or f"Seção {idx + 1}"
            body_lines = lines[1:]
        else:
            heading = f"Conteúdo restaurado" if idx == 0 else f"Seção {idx + 1}"
            body_lines = lines
        bullets = [line[2:].strip() for line in body_lines if line.startswith("- ")]
        paragraphs = [line for line in body_lines if not line.startswith("- ")]
        sec: dict[str, Any] = {"id": f"sec-{idx + 1}", "heading": heading}
        if paragraphs:
            sec["paragraphs"] = paragraphs
        if bullets:
            sec["bullets"] = bullets
        parsed.append(sec)
    return parsed


async def _get_wiki_record(page_id: str) -> dict[str, Any] | None:
    conn = await _get_db()
    if conn is not None:
        try:
            row = await conn.fetchrow(
                "SELECT payload_json FROM wiki_pages WHERE id = $1", page_id
            )
            return json.loads(row["payload_json"]) if row else None
        finally:
            await conn.close()
    existing = _MEMORY_WIKI.get(page_id)
    return dict(existing) if existing is not None else None


async def _record_wiki_version(
    page_id: str,
    title: str,
    content: str,
    author: str,
    created_at: str,
) -> dict[str, Any]:
    version_id = f"ver-{uuid.uuid4().hex[:12]}"
    conn = await _get_db()
    if conn is not None:
        try:
            row = await conn.fetchrow(
                "SELECT COALESCE(MAX(version_number), 0) AS max_ver FROM wiki_page_versions WHERE page_id = $1",
                page_id,
            )
            next_ver = int(row["max_ver"]) + 1 if row else 1
            await conn.execute(
                """
                INSERT INTO wiki_page_versions
                    (id, page_id, version_number, title, content, author, created_at)
                VALUES ($1, $2, $3, $4, $5, $6, $7)
                """,
                version_id,
                page_id,
                next_ver,
                title,
                content,
                author,
                created_at,
            )
            return {
                "id": version_id,
                "versionNumber": next_ver,
                "title": title,
                "content": content,
                "author": author,
                "createdAt": created_at,
            }
        finally:
            await conn.close()

    existing = _MEMORY_WIKI_VERSIONS.setdefault(page_id, [])
    next_ver = max((int(v["versionNumber"]) for v in existing), default=0) + 1
    entry = {
        "id": version_id,
        "versionNumber": next_ver,
        "title": title,
        "content": content,
        "author": author,
        "createdAt": created_at,
    }
    existing.append(entry)
    return entry


async def _list_wiki_versions(page_id: str) -> list[dict[str, Any]]:
    conn = await _get_db()
    if conn is not None:
        try:
            rows = await conn.fetch(
                """
                SELECT id, version_number, title, content, author, created_at
                FROM wiki_page_versions
                WHERE page_id = $1
                ORDER BY version_number DESC
                """,
                page_id,
            )
            return [
                {
                    "id": r["id"],
                    "versionNumber": int(r["version_number"]),
                    "title": r["title"],
                    "content": r["content"],
                    "author": r["author"],
                    "createdAt": r["created_at"],
                }
                for r in rows
            ]
        finally:
            await conn.close()

    versions = list(_MEMORY_WIKI_VERSIONS.get(page_id, []))
    versions.sort(key=lambda item: int(item["versionNumber"]), reverse=True)
    return versions


async def _get_wiki_version(page_id: str, version_id: str) -> dict[str, Any] | None:
    conn = await _get_db()
    if conn is not None:
        try:
            row = await conn.fetchrow(
                """
                SELECT id, version_number, title, content, author, created_at
                FROM wiki_page_versions
                WHERE page_id = $1 AND id = $2
                """,
                page_id,
                version_id,
            )
            if not row:
                return None
            return {
                "id": row["id"],
                "versionNumber": int(row["version_number"]),
                "title": row["title"],
                "content": row["content"],
                "author": row["author"],
                "createdAt": row["created_at"],
            }
        finally:
            await conn.close()

    for item in _MEMORY_WIKI_VERSIONS.get(page_id, []):
        if item["id"] == version_id:
            return dict(item)
    return None


async def _persist_wiki_record(page_id: str, record: dict[str, Any], now: str) -> str:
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
            return "postgres"
        finally:
            await conn.close()
    _MEMORY_WIKI[page_id] = record
    return "memory"


@router.post("/wiki/upload")
async def upload_wiki_document(
    payload: WikiUploadRequest, request: Request
) -> dict[str, Any]:
    raw_b64 = payload.content_base64.strip()
    if raw_b64.startswith("data:") and "," in raw_b64:
        raw_b64 = raw_b64.split(",", 1)[1].strip()

    try:
        raw_bytes = base64.b64decode(raw_b64, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise HTTPException(
            status_code=400, detail="Conteúdo base64 inválido."
        ) from exc

    if len(raw_bytes) > MAX_WIKI_UPLOAD_BYTES:
        raise HTTPException(
            status_code=413, detail="Arquivo excede o limite de 5 MB."
        )

    try:
        extracted_text = extract_text_from_file(payload.filename, raw_bytes)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    now = _now_iso()
    author = await _resolve_wiki_author(request)
    page_id = f"doc-{uuid.uuid4().hex[:10]}"
    code = f"DOC-{uuid.uuid4().hex[:4].upper()}"
    stem = Path(payload.filename).stem.replace("_", " ").replace("-", " ").strip()
    title = stem or payload.filename
    origin = f"Upload · {payload.filename}"

    page_dict: dict[str, Any] = {
        "id": page_id,
        "code": code,
        "title": title,
        "folder": payload.folder.strip() or "Documentos Importados",
        "filename": payload.filename,
        "summary": extracted_text[:280],
        "content": extracted_text,
        "version": "v1.0",
        "revision": 1,
        "origin": origin,
        "sections": [{"title": "Conteúdo Extraído", "content": extracted_text}],
        "updatedAt": now,
    }

    await _persist_wiki_record(page_id, page_dict, now)
    await _record_wiki_version(
        page_id=page_id,
        title=title,
        content=extracted_text,
        author=author,
        created_at=now,
    )
    chunks_count, vector_mode = await index_wiki_document(
        page_id=page_id,
        code=code,
        title=title,
        section=_wiki_section_label(page_dict),
        content=extracted_text,
        origin=origin,
    )

    return {
        "page": page_dict,
        "chunksIndexed": chunks_count,
        "vectorMode": vector_mode,
    }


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


@router.get("/wiki/semantic-search")
async def semantic_search_wiki(
    q: str = Query(default="", max_length=300),
    top_k: int = Query(default=5, ge=1, le=10),
) -> dict[str, Any]:
    query = q.strip()
    if not query:
        return {"query": "", "results": []}

    matches = await semantic_search_chunks(q, top_k=top_k)
    results = []
    for match in matches:
        result = {
            "code": match.get("code", ""),
            "title": match.get("title", ""),
            "section": match.get("section", ""),
            "origin": match.get("origin", ""),
            "score": round(float(match.get("score", 0.0)), 3),
            "excerpt": match.get("excerpt", ""),
        }
        page_id = match.get("page_id")
        if page_id is not None:
            result["pageId"] = page_id
        results.append(result)
    return {"query": query, "results": results}


@router.put("/wiki/{page_id}")
async def upsert_wiki_page(
    page_id: str, payload: UpsertPayload, request: Request
) -> dict[str, Any]:
    record = {**payload.data, "id": page_id}
    now = _now_iso()
    storage = await _persist_wiki_record(page_id, record, now)

    if record.get("deletedAt"):
        await delete_wiki_chunks(page_id)
    else:
        author = await _resolve_wiki_author(request)
        await _record_wiki_version(
            page_id=page_id,
            title=str(record.get("title") or "Página do Cérebro"),
            content=_extract_wiki_version_content(record),
            author=author,
            created_at=now,
        )
        await index_wiki_document(
            page_id=page_id,
            code=str(record.get("code") or "CEREBRO"),
            title=str(record.get("title") or "Página do Cérebro"),
            section=_wiki_section_label(record),
            content=_extract_wiki_indexable_text(record),
            origin=str(record.get("origin") or "Base de Conhecimento"),
        )

    return {"storage": storage, "page": record}


@router.get("/wiki/{page_id}/versions")
async def get_wiki_page_versions(page_id: str) -> dict[str, Any]:
    versions = await _list_wiki_versions(page_id)
    return {"pageId": page_id, "versions": versions}


@router.post("/wiki/{page_id}/versions/{version_id}/restore")
async def restore_wiki_page_version(
    page_id: str, version_id: str, request: Request
) -> dict[str, Any]:
    target = await _get_wiki_version(page_id, version_id)
    if target is None:
        raise HTTPException(status_code=404, detail="Versão não encontrada.")

    existing = await _get_wiki_record(page_id) or {"id": page_id}
    now = _now_iso()
    version_number = int(target["versionNumber"])

    updated_page = {
        **existing,
        "id": page_id,
        "title": target["title"],
        "content": target["content"],
        "updatedAt": now,
    }
    if isinstance(existing.get("revision"), int):
        updated_page["revision"] = existing["revision"] + 1
    if isinstance(existing.get("sections"), list):
        parsed_sections = _parse_content_to_sections(target["content"])
        if parsed_sections:
            updated_page["sections"] = parsed_sections

    await _persist_wiki_record(page_id, updated_page, now)
    await index_wiki_document(
        page_id=page_id,
        code=str(updated_page.get("code") or "CEREBRO"),
        title=str(updated_page.get("title") or "Página do Cérebro"),
        section=_wiki_section_label(updated_page),
        content=_extract_wiki_indexable_text(updated_page),
        origin=str(updated_page.get("origin") or "Base de Conhecimento"),
    )

    author = await _resolve_wiki_author(request)
    await _record_wiki_version(
        page_id=page_id,
        title=target["title"],
        content=target["content"],
        author=f"{author} · Restaurada de v{version_number}",
        created_at=now,
    )

    return {
        "page": updated_page,
        "restoredFromVersion": version_number,
    }


@router.delete("/wiki/{page_id}")
async def delete_wiki_page(page_id: str) -> dict[str, str]:
    conn = await _get_db()
    if conn is not None:
        try:
            await conn.execute("DELETE FROM wiki_pages WHERE id = $1", page_id)
            await conn.execute(
                "DELETE FROM wiki_page_versions WHERE page_id = $1", page_id
            )
        finally:
            await conn.close()
    else:
        _MEMORY_WIKI.pop(page_id, None)
        _MEMORY_WIKI_VERSIONS.pop(page_id, None)
    await delete_wiki_chunks(page_id)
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
    """Find non-deleted Cérebro wiki pages via lexical + semantic vector search."""
    if not (prompt or "").strip():
        return []

    tokens = [
        word
        for word in prompt.lower().replace(",", " ").replace(".", " ").split()
        if len(word) >= 4
    ]

    results: list[dict[str, str]] = []
    seen_codes: set[str] = set()

    if tokens:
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
                    str(page.get("content", "")),
                    json.dumps(page.get("sections", []), ensure_ascii=False),
                ]
            ).lower()
            score = sum(1 for tok in set(tokens) if tok in haystack)
            if score > 0:
                scored.append((score, page))

        scored.sort(key=lambda item: item[0], reverse=True)
        for _, page in scored[:limit]:
            code = str(page.get("code") or "CEREBRO")
            if code in seen_codes:
                continue
            seen_codes.add(code)
            results.append(
                {
                    "code": code,
                    "title": str(page.get("title") or "Página do Cérebro"),
                    "section": _wiki_section_label(page),
                    "origin": str(page.get("origin") or "Base de Conhecimento"),
                }
            )

    semantic_matches = await semantic_search_chunks(prompt, top_k=3)
    for match in semantic_matches:
        code = str(match.get("code") or "CEREBRO")
        if code in seen_codes:
            continue
        seen_codes.add(code)
        results.append(
            {
                "code": code,
                "title": str(match.get("title") or "Página do Cérebro"),
                "section": str(match.get("section") or "Cérebro · v1.0 (Rev. 1)"),
                "origin": str(match.get("origin") or "Base de Conhecimento"),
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
