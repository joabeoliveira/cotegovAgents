from __future__ import annotations

import hashlib
import io
import json
import logging
import math
import re
import unicodedata
import xml.etree.ElementTree as ET
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import asyncpg

from cotegov_api.config import get_settings

logger = logging.getLogger(__name__)

_MEMORY_CHUNKS: dict[str, list[dict[str, Any]]] = {}

_PDF_NO_TEXT_NOTE = (
    "PDF sem camada de texto selecionável (documento digitalizado); "
    "adicione resumo manual para indexação."
)

_XLSX_INVALID_NOTE = (
    "Arquivo XLSX inválido ou corrompido; não foi possível extrair o conteúdo da planilha."
)
_XLSX_EMPTY_NOTE = "Planilha XLSX sem conteúdo textual legível."
_XLSX_MAX_ROWS_PER_SHEET = 200

_TEXT_EXTENSIONS = {".md", ".txt", ".csv", ".json"}
_PDF_PAREN_RE = re.compile(rb"\(([^()\\]*(?:\\.[^()\\]*)*)\)")
_XLSX_SHEET_NUM_RE = re.compile(r"sheet(\d+)\.xml$", re.IGNORECASE)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _extract_docx_text(raw_bytes: bytes) -> str:
    try:
        with zipfile.ZipFile(io.BytesIO(raw_bytes)) as archive:
            if "word/document.xml" not in archive.namelist():
                raise ValueError("Arquivo DOCX não contém word/document.xml.")
            xml_bytes = archive.read("word/document.xml")
    except zipfile.BadZipFile as exc:
        raise ValueError("Arquivo DOCX inválido ou corrompido.") from exc

    try:
        root = ET.fromstring(xml_bytes)
    except ET.ParseError as exc:
        raise ValueError("XML interno do arquivo DOCX inválido.") from exc

    paragraphs: list[str] = []
    for elem in root.iter():
        if elem.tag.endswith("}p") or elem.tag == "p":
            runs: list[str] = []
            for child in elem.iter():
                if (child.tag.endswith("}t") or child.tag == "t") and child.text:
                    runs.append(child.text)
            line = "".join(runs).strip()
            if line:
                paragraphs.append(line)

    if not paragraphs:
        # Fallback if <w:t> elements exist outside <w:p>
        loose = [
            elem.text.strip()
            for elem in root.iter()
            if (elem.tag.endswith("}t") or elem.tag == "t")
            and elem.text
            and elem.text.strip()
        ]
        return "\n".join(loose)

    return "\n".join(paragraphs)


def _unescape_pdf_literal(raw_chunk: bytes) -> str:
    chunk = (
        raw_chunk.replace(rb"\(", b"(")
        .replace(rb"\)", b")")
        .replace(rb"\\", b"\\")
        .replace(rb"\n", b"\n")
        .replace(rb"\r", b"\r")
        .replace(rb"\t", b"\t")
    )
    text = chunk.decode("utf-8", errors="ignore")
    cleaned = "".join(ch for ch in text if ch.isprintable() or ch in "\n\t ")
    return cleaned.strip()


def _extract_pdf_text(raw_bytes: bytes) -> str:
    # 1. Prefer pypdf if installed
    try:
        import pypdf  # type: ignore[import-not-found]

        reader = pypdf.PdfReader(io.BytesIO(raw_bytes))
        pages_text = [(page.extract_text() or "").strip() for page in reader.pages]
        joined = "\n".join(p for p in pages_text if p).strip()
        if joined:
            return joined
    except Exception:
        pass

    # 2. Clean stdlib fallback: extract readable runs from PDF literal strings (...)
    runs: list[str] = []
    for match in _PDF_PAREN_RE.finditer(raw_bytes):
        candidate = _unescape_pdf_literal(match.group(1))
        if len(candidate) >= 2 and any(ch.isalpha() for ch in candidate):
            runs.append(candidate)

    extracted = " ".join(runs).strip()
    if not extracted:
        return _PDF_NO_TEXT_NOTE
    return extracted


def _local_xml_tag(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _natural_xlsx_sheet_key(name: str) -> tuple[int, str]:
    match = _XLSX_SHEET_NUM_RE.search(name)
    return (int(match.group(1)) if match else 10**9, name.lower())


def _extract_xlsx_text(raw_bytes: bytes) -> str:
    """Extract tabular text from an OOXML .xlsx workbook using only stdlib."""
    try:
        with zipfile.ZipFile(io.BytesIO(raw_bytes)) as archive:
            names = archive.namelist()
            shared_strings: list[str] = []

            shared_path = next(
                (n for n in names if n.lower() == "xl/sharedstrings.xml"), None
            )
            if shared_path is not None:
                try:
                    ss_root = ET.fromstring(archive.read(shared_path))
                    for elem in ss_root.iter():
                        if _local_xml_tag(elem.tag) == "si":
                            parts = [
                                child.text
                                for child in elem.iter()
                                if _local_xml_tag(child.tag) == "t" and child.text
                            ]
                            shared_strings.append("".join(parts))
                except (ET.ParseError, KeyError, zipfile.BadZipFile):
                    shared_strings = []

            sheet_paths = sorted(
                (
                    n
                    for n in names
                    if n.lower().startswith("xl/worksheets/sheet")
                    and n.lower().endswith(".xml")
                ),
                key=_natural_xlsx_sheet_key,
            )
            if not sheet_paths:
                return _XLSX_EMPTY_NOTE

            sections: list[str] = []
            for sheet_idx, sheet_path in enumerate(sheet_paths, start=1):
                try:
                    sheet_root = ET.fromstring(archive.read(sheet_path))
                except (ET.ParseError, KeyError, zipfile.BadZipFile):
                    continue

                row_lines: list[str] = []
                for row_elem in sheet_root.iter():
                    if _local_xml_tag(row_elem.tag) != "row":
                        continue
                    if len(row_lines) >= _XLSX_MAX_ROWS_PER_SHEET:
                        break

                    cells: list[str] = []
                    for cell_elem in row_elem:
                        if _local_xml_tag(cell_elem.tag) != "c":
                            continue
                        cell_type = cell_elem.attrib.get("t", "")
                        value = ""
                        if cell_type == "s":
                            v_text = next(
                                (
                                    child.text
                                    for child in cell_elem
                                    if _local_xml_tag(child.tag) == "v" and child.text
                                ),
                                "",
                            ).strip()
                            if v_text.isdigit():
                                ss_idx = int(v_text)
                                if 0 <= ss_idx < len(shared_strings):
                                    value = shared_strings[ss_idx]
                        elif cell_type == "inlineStr":
                            is_parts = [
                                child.text
                                for child in cell_elem.iter()
                                if _local_xml_tag(child.tag) == "t" and child.text
                            ]
                            value = "".join(is_parts)
                        else:
                            v_text = next(
                                (
                                    child.text
                                    for child in cell_elem
                                    if _local_xml_tag(child.tag) == "v" and child.text
                                ),
                                "",
                            )
                            value = v_text

                        cleaned = " ".join(value.split()).strip()
                        if cleaned:
                            cells.append(cleaned)

                    if cells:
                        row_lines.append(" | ".join(cells))

                if row_lines:
                    sections.append(f"Planilha {sheet_idx}:\n" + "\n".join(row_lines))

            if not sections:
                return _XLSX_EMPTY_NOTE
            return "\n\n".join(sections)
    except (zipfile.BadZipFile, OSError, ValueError):
        return _XLSX_INVALID_NOTE


def extract_text_from_file(filename: str, raw_bytes: bytes) -> str:
    """Extract plain text from MD, TXT, CSV, JSON, DOCX, XLSX, or PDF bytes."""
    ext = Path(filename).suffix.lower()
    if ext in _TEXT_EXTENSIONS:
        return raw_bytes.decode("utf-8", errors="replace").strip()
    if ext == ".docx":
        return _extract_docx_text(raw_bytes)
    if ext == ".xlsx":
        return _extract_xlsx_text(raw_bytes)
    if ext == ".pdf":
        return _extract_pdf_text(raw_bytes)
    return raw_bytes.decode("utf-8", errors="replace").strip()


def chunk_text(text: str, chunk_size: int = 500, overlap: int = 80) -> list[str]:
    """Split non-empty text into overlapping character chunks."""
    normalized = re.sub(r"\s+", " ", text or "").strip()
    if not normalized:
        return []

    size = max(1, chunk_size)
    ov = max(0, min(overlap, size - 1))
    step = max(1, size - ov)

    chunks: list[str] = []
    start = 0
    total = len(normalized)
    while start < total:
        end = min(total, start + size)
        piece = normalized[start:end].strip()
        if piece:
            chunks.append(piece)
        if end >= total:
            break
        start += step
    return chunks


def _normalize_for_embedding(text: str) -> str:
    lowered = text.lower()
    decomposed = unicodedata.normalize("NFKD", lowered)
    return "".join(ch for ch in decomposed if not unicodedata.combining(ch))


def embed_text(text: str, dims: int = 64) -> list[float]:
    """Deterministic offline 64-dim normalized vector via token + trigram hashing."""
    if dims <= 0:
        return []

    vec = [0.0] * dims
    normalized = _normalize_for_embedding(text or "")
    tokens = [tok for tok in re.findall(r"[a-z0-9]+", normalized) if len(tok) >= 2]
    if not tokens:
        return vec

    def _add_feature(feature: str, weight: float) -> None:
        digest = hashlib.sha256(feature.encode("utf-8")).digest()
        bucket = int.from_bytes(digest[:4], "big") % dims
        sign = 1.0 if (digest[4] & 1) == 0 else -1.0
        vec[bucket] += sign * weight

    for tok in tokens:
        _add_feature(f"tok:{tok}", 2.0)
        padded = f"_{tok}_"
        for idx in range(len(padded) - 2):
            trigram = padded[idx : idx + 3]
            _add_feature(f"tri:{trigram}", 1.0)

    norm = math.sqrt(sum(v * v for v in vec))
    if norm > 0.0:
        vec = [v / norm for v in vec]
    return vec


def cosine_similarity(a: list[float], b: list[float]) -> float:
    """Compute cosine similarity between two equal-length float vectors."""
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    norm_a = math.sqrt(sum(x * x for x in a))
    norm_b = math.sqrt(sum(y * y for y in b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


def _format_pgvector(vec: list[float]) -> str:
    return "[" + ",".join(f"{v:.6f}" for v in vec) + "]"


async def _connect_vector_db() -> tuple[asyncpg.Connection | None, str]:
    try:
        conn = await asyncpg.connect(get_settings().database_url, timeout=2)
    except (asyncpg.PostgresError, OSError, TimeoutError, ValueError) as exc:
        logger.debug(
            "Using in-memory vector store (DB unavailable): %s",
            type(exc).__name__,
        )
        return None, "memory"

    has_pgvector = False
    try:
        await conn.execute("CREATE EXTENSION IF NOT EXISTS vector;")
        has_pgvector = True
    except asyncpg.PostgresError:
        has_pgvector = False

    try:
        await conn.execute(
            """
            CREATE TABLE IF NOT EXISTS wiki_chunks (
                id TEXT PRIMARY KEY,
                page_id TEXT NOT NULL,
                chunk_index INTEGER NOT NULL,
                code TEXT NOT NULL,
                title TEXT NOT NULL,
                section TEXT NOT NULL,
                origin TEXT NOT NULL,
                content TEXT NOT NULL,
                embedding_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_wiki_chunks_page_id
                ON wiki_chunks (page_id);
            """
        )
        if has_pgvector:
            await conn.execute(
                "ALTER TABLE wiki_chunks ADD COLUMN IF NOT EXISTS embedding vector(64);"
            )
            return conn, "pgvector"
        return conn, "postgres"
    except (asyncpg.PostgresError, OSError, TimeoutError) as exc:
        logger.debug("Vector schema init failed, falling back to memory: %s", exc)
        await conn.close()
        return None, "memory"


async def index_wiki_document(
    page_id: str,
    code: str,
    title: str,
    section: str,
    content: str,
    origin: str = "Base de Conhecimento",
) -> tuple[int, str]:
    """Chunk, embed, and store a wiki document in pgvector/postgres or memory."""
    source_text = (content or "").strip() or (title or "").strip()
    chunks = chunk_text(source_text)
    now = _now_iso()

    records: list[dict[str, Any]] = []
    for idx, chunk in enumerate(chunks):
        embedding = embed_text(f"{title} {chunk}".strip())
        records.append(
            {
                "id": f"{page_id}::chunk-{idx}",
                "page_id": page_id,
                "chunk_index": idx,
                "code": code or "CEREBRO",
                "title": title or "Página do Cérebro",
                "section": section or "Cérebro · v1.0 (Rev. 1)",
                "origin": origin or "Base de Conhecimento",
                "content": chunk,
                "embedding": embedding,
                "updated_at": now,
            }
        )

    conn, mode = await _connect_vector_db()
    if conn is not None:
        try:
            await conn.execute("DELETE FROM wiki_chunks WHERE page_id = $1", page_id)
            for rec in records:
                if mode == "pgvector":
                    await conn.execute(
                        """
                        INSERT INTO wiki_chunks (
                            id, page_id, chunk_index, code, title, section,
                            origin, content, embedding_json, embedding, updated_at
                        )
                        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::vector, $11)
                        """,
                        rec["id"],
                        rec["page_id"],
                        rec["chunk_index"],
                        rec["code"],
                        rec["title"],
                        rec["section"],
                        rec["origin"],
                        rec["content"],
                        json.dumps(rec["embedding"]),
                        _format_pgvector(rec["embedding"]),
                        rec["updated_at"],
                    )
                else:
                    await conn.execute(
                        """
                        INSERT INTO wiki_chunks (
                            id, page_id, chunk_index, code, title, section,
                            origin, content, embedding_json, updated_at
                        )
                        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
                        """,
                        rec["id"],
                        rec["page_id"],
                        rec["chunk_index"],
                        rec["code"],
                        rec["title"],
                        rec["section"],
                        rec["origin"],
                        rec["content"],
                        json.dumps(rec["embedding"]),
                        rec["updated_at"],
                    )
            return len(records), mode
        finally:
            await conn.close()

    if records:
        _MEMORY_CHUNKS[page_id] = records
    else:
        _MEMORY_CHUNKS.pop(page_id, None)
    return len(records), "memory"


async def delete_wiki_chunks(page_id: str) -> None:
    """Remove indexed chunks for a deleted wiki page."""
    _MEMORY_CHUNKS.pop(page_id, None)
    conn, _ = await _connect_vector_db()
    if conn is not None:
        try:
            await conn.execute("DELETE FROM wiki_chunks WHERE page_id = $1", page_id)
        finally:
            await conn.close()


async def semantic_search_chunks(query: str, top_k: int = 4) -> list[dict[str, Any]]:
    """Return top-k semantically similar wiki chunks for a query."""
    cleaned_query = (query or "").strip()
    if not cleaned_query or top_k <= 0:
        return []

    query_vec = embed_text(cleaned_query)
    if not any(query_vec):
        return []

    candidates: list[dict[str, Any]] = []
    conn, mode = await _connect_vector_db()
    if conn is not None:
        try:
            if mode == "pgvector":
                rows = await conn.fetch(
                    """
                    SELECT page_id, code, title, section, origin, content,
                           1 - (embedding <=> $1::vector) AS score
                    FROM wiki_chunks
                    WHERE embedding IS NOT NULL
                    ORDER BY embedding <=> $1::vector
                    LIMIT $2
                    """,
                    _format_pgvector(query_vec),
                    max(top_k * 3, 12),
                )
                for row in rows:
                    score = float(row["score"] or 0.0)
                    candidates.append(
                        {
                            "page_id": row["page_id"],
                            "code": row["code"],
                            "title": row["title"],
                            "section": row["section"],
                            "origin": row["origin"],
                            "score": score,
                            "excerpt": str(row["content"])[:280],
                        }
                    )
            else:
                rows = await conn.fetch(
                    """
                    SELECT page_id, code, title, section, origin, content, embedding_json
                    FROM wiki_chunks
                    """
                )
                for row in rows:
                    vec = json.loads(row["embedding_json"])
                    score = cosine_similarity(query_vec, vec)
                    candidates.append(
                        {
                            "page_id": row["page_id"],
                            "code": row["code"],
                            "title": row["title"],
                            "section": row["section"],
                            "origin": row["origin"],
                            "score": score,
                            "excerpt": str(row["content"])[:280],
                        }
                    )
        finally:
            await conn.close()
    else:
        for chunk_list in _MEMORY_CHUNKS.values():
            for rec in chunk_list:
                score = cosine_similarity(query_vec, rec["embedding"])
                candidates.append(
                    {
                        "page_id": rec["page_id"],
                        "code": rec["code"],
                        "title": rec["title"],
                        "section": rec["section"],
                        "origin": rec["origin"],
                        "score": score,
                        "excerpt": str(rec["content"])[:280],
                    }
                )

    candidates = [c for c in candidates if c["score"] > 0.08]
    candidates.sort(key=lambda item: item["score"], reverse=True)

    # Deduplicate by page_id keeping highest-scoring chunk per document
    results: list[dict[str, Any]] = []
    seen_pages: set[str] = set()
    for item in candidates:
        pid = str(item["page_id"])
        if pid in seen_pages:
            continue
        seen_pages.add(pid)
        results.append(
            {
                "code": str(item["code"]),
                "title": str(item["title"]),
                "section": str(item["section"]),
                "origin": str(item["origin"]),
                "score": round(float(item["score"]), 4),
                "excerpt": str(item["excerpt"]),
            }
        )
        if len(results) >= top_k:
            break

    return results
