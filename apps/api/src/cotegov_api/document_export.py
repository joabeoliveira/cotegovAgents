from __future__ import annotations

import io
import re
import zipfile
from typing import Any
from xml.sax.saxutils import escape

A0_GOVERNANCE_FOOTER = (
    "Documento preparatório gerado com apoio de IA nível A0 (Cotegov Agents). "
    "Revisão humana obrigatória antes de uso oficial."
)

_INVALID_XML_CHARS = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")

_CONTENT_TYPES_XML = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>
"""

_ROOT_RELS_XML = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>
"""


def _clean_text(value: Any, fallback: str = "") -> str:
    text = str(value) if value is not None else fallback
    return _INVALID_XML_CHARS.sub("", text).strip()


def _format_source_line(src: dict[str, Any]) -> str:
    parts: list[str] = []
    code = _clean_text(src.get("code"))
    title = _clean_text(src.get("title"))
    section = _clean_text(src.get("section"))
    origin = _clean_text(src.get("origin"))

    if code:
        parts.append(f"[{code}]")
    if title:
        parts.append(title)
    if section:
        parts.append(f"— {section}")
    if origin:
        parts.append(f"({origin})")
    return " ".join(parts) or "Fonte institucional"


def _extract_fields(draft: dict[str, Any]) -> dict[str, Any]:
    title = _clean_text(draft.get("title"), "Rascunho Institucional") or "Rascunho Institucional"
    org_unit = _clean_text(draft.get("orgUnit"), "GLOBAL") or "GLOBAL"
    target_queue = _clean_text(draft.get("targetQueue"), "Revisão Humana") or "Revisão Humana"
    bot_name = _clean_text(draft.get("botName"), "Cotegov Agents") or "Cotegov Agents"
    status = _clean_text(draft.get("status"), "pendente") or "pendente"
    created_at = _clean_text(draft.get("createdAt"), "-") or "-"
    body_raw = str(draft.get("body") or "")
    body = _INVALID_XML_CHARS.sub("", body_raw).strip()
    raw_sources = draft.get("sources")
    sources: list[dict[str, Any]] = (
        [s for s in raw_sources if isinstance(s, dict)]
        if isinstance(raw_sources, list)
        else []
    )
    return {
        "title": title,
        "orgUnit": org_unit,
        "targetQueue": target_queue,
        "botName": bot_name,
        "status": status,
        "createdAt": created_at,
        "body": body,
        "sources": sources,
    }


def build_draft_markdown(draft: dict[str, Any]) -> str:
    """Build a clean institutional Portuguese Markdown document from a review draft."""
    data = _extract_fields(draft)

    lines: list[str] = [
        f"# {data['title']}",
        "",
        "| Campo | Informação |",
        "| --- | --- |",
        f"| **Órgão/Unidade** | {data['orgUnit']} |",
        f"| **Fila de destino** | {data['targetQueue']} |",
        f"| **Bot responsável** | {data['botName']} |",
        f"| **Status da revisão** | {data['status']} |",
        f"| **Data** | {data['createdAt']} |",
        "",
        "## Conteúdo do Rascunho",
        "",
        data["body"] or "(Sem conteúdo registrado.)",
        "",
        "## Fontes e Referências",
        "",
    ]

    if data["sources"]:
        for src in data["sources"]:
            lines.append(f"- {_format_source_line(src)}")
    else:
        lines.append("- Nenhuma fonte institucional adicional vinculada.")

    lines.extend(["", "---", "", A0_GOVERNANCE_FOOTER, ""])
    return "\n".join(lines)


def _xml_paragraph(
    text: str, *, bold: bool = False, size_half_pt: int | None = None
) -> str:
    safe_text = escape(_INVALID_XML_CHARS.sub("", text))
    rpr_parts: list[str] = []
    if bold:
        rpr_parts.append("<w:b/>")
    if size_half_pt is not None:
        rpr_parts.append(f'<w:sz w:val="{size_half_pt}"/>')
    rpr = f"<w:rPr>{''.join(rpr_parts)}</w:rPr>" if rpr_parts else ""
    return f'<w:p><w:r>{rpr}<w:t xml:space="preserve">{safe_text}</w:t></w:r></w:p>'


def build_draft_docx_bytes(draft: dict[str, Any]) -> bytes:
    """Build a valid OOXML .docx archive using only the Python standard library."""
    data = _extract_fields(draft)

    paragraphs: list[str] = [
        _xml_paragraph(data["title"], bold=True, size_half_pt=32),
        "<w:p/>",
        _xml_paragraph("Metadados Institucionais", bold=True, size_half_pt=24),
        _xml_paragraph(f"Órgão/Unidade: {data['orgUnit']}"),
        _xml_paragraph(f"Fila de destino: {data['targetQueue']}"),
        _xml_paragraph(f"Bot responsável: {data['botName']}"),
        _xml_paragraph(f"Status da revisão: {data['status']}"),
        _xml_paragraph(f"Data: {data['createdAt']}"),
        "<w:p/>",
        _xml_paragraph("Conteúdo do Rascunho", bold=True, size_half_pt=24),
    ]

    body_lines = data["body"].splitlines() if data["body"] else ["(Sem conteúdo registrado.)"]
    for line in body_lines:
        if line.strip():
            paragraphs.append(_xml_paragraph(line))
        else:
            paragraphs.append("<w:p/>")

    paragraphs.append("<w:p/>")
    paragraphs.append(_xml_paragraph("Fontes e Referências", bold=True, size_half_pt=24))
    if data["sources"]:
        for src in data["sources"]:
            paragraphs.append(_xml_paragraph(f"• {_format_source_line(src)}"))
    else:
        paragraphs.append(_xml_paragraph("• Nenhuma fonte institucional adicional vinculada."))

    paragraphs.append("<w:p/>")
    paragraphs.append(_xml_paragraph(A0_GOVERNANCE_FOOTER, bold=True, size_half_pt=18))

    document_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        "<w:body>"
        f"{''.join(paragraphs)}"
        "</w:body>"
        "</w:document>"
    )

    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", _CONTENT_TYPES_XML.encode("utf-8"))
        zf.writestr("_rels/.rels", _ROOT_RELS_XML.encode("utf-8"))
        zf.writestr("word/document.xml", document_xml.encode("utf-8"))
    return buffer.getvalue()
