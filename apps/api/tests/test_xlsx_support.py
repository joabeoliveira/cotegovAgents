from __future__ import annotations

import base64
import io
import zipfile

from fastapi.testclient import TestClient

from cotegov_api.main import app
from cotegov_api.rag_vectors import extract_text_from_file

client = TestClient(app)

_SS_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"


def _build_minimal_pcfp_xlsx() -> bytes:
    shared_strings = [
        "Posto de Serviço",
        "Quantidade",
        "Valor Mensal (R$)",
        "Servente de Limpeza",
        "Encarregado Geral",
    ]
    si_xml = "".join(f"<si><t>{text}</t></si>" for text in shared_strings)
    shared_strings_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<sst xmlns="{_SS_NS}" count="{len(shared_strings)}" uniqueCount="{len(shared_strings)}">'
        f"{si_xml}</sst>"
    )

    sheet1_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<worksheet xmlns="{_SS_NS}"><sheetData>'
        '<row r="1">'
        '<c r="A1" t="s"><v>0</v></c>'
        '<c r="B1" t="s"><v>1</v></c>'
        '<c r="C1" t="s"><v>2</v></c>'
        "</row>"
        '<row r="2">'
        '<c r="A2" t="s"><v>3</v></c>'
        '<c r="B2"><v>4</v></c>'
        '<c r="C2"><v>3250.50</v></c>'
        "</row>"
        '<row r="3">'
        '<c r="A3" t="s"><v>4</v></c>'
        '<c r="B3"><v>1</v></c>'
        '<c r="C3"><v>4890.00</v></c>'
        "</row>"
        '<row r="4">'
        '<c r="A4" t="inlineStr"><is><t>Observação PCFP</t></is></c>'
        '<c r="B4" t="inlineStr"><is><t>Repactuação CCT 2026</t></is></c>'
        "</row>"
        "</sheetData></worksheet>"
    )

    sheet2_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<worksheet xmlns="{_SS_NS}"><sheetData>'
        '<row r="1">'
        '<c r="A1" t="inlineStr"><is><t>Resumo Encargos</t></is></c>'
        '<c r="B1"><v>72.45</v></c>'
        "</row>"
        "</sheetData></worksheet>"
    )

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("xl/sharedStrings.xml", shared_strings_xml.encode("utf-8"))
        # Write sheet2 before sheet1 to verify natural sheet sorting
        zf.writestr("xl/worksheets/sheet2.xml", sheet2_xml.encode("utf-8"))
        zf.writestr("xl/worksheets/sheet1.xml", sheet1_xml.encode("utf-8"))
    return buf.getvalue()


def test_extract_xlsx_text_table_rows_and_corrupt_handling():
    data = _build_minimal_pcfp_xlsx()
    extracted = extract_text_from_file("pcfp-contrato.xlsx", data)

    assert "Planilha 1:" in extracted
    assert "Posto de Serviço | Quantidade | Valor Mensal (R$)" in extracted
    assert "Servente de Limpeza | 4 | 3250.50" in extracted
    assert "Encarregado Geral | 1 | 4890.00" in extracted
    assert "Observação PCFP | Repactuação CCT 2026" in extracted
    assert "Planilha 2:" in extracted
    assert "Resumo Encargos | 72.45" in extracted
    assert extracted.index("Planilha 1:") < extracted.index("Planilha 2:")

    corrupt_msg = extract_text_from_file("corrompido.xlsx", b"not-a-valid-zip-archive")
    assert "XLSX" in corrupt_msg
    assert "inválido" in corrupt_msg.lower() or "corrompido" in corrupt_msg.lower()


def test_upload_xlsx_to_wiki_indexes_chunks():
    data = _build_minimal_pcfp_xlsx()
    payload = {
        "filename": "pcfp-contrato.xlsx",
        "content_base64": base64.b64encode(data).decode("ascii"),
        "folder": "Planilhas PCFP",
    }

    resp = client.post("/api/v1/workspace/wiki/upload", json=payload)
    assert resp.status_code == 200
    body = resp.json()
    assert body["chunksIndexed"] >= 1
    page = body["page"]
    page_id = page["id"]
    assert "Servente de Limpeza | 4 | 3250.50" in page["content"]

    try:
        list_resp = client.get("/api/v1/workspace/wiki")
        assert list_resp.status_code == 200
        assert any(p["id"] == page_id for p in list_resp.json()["pages"])
    finally:
        client.delete(f"/api/v1/workspace/wiki/{page_id}")


def test_analyze_document_xlsx_returns_persisted_draft():
    data = _build_minimal_pcfp_xlsx()
    payload = {
        "filename": "pcfp-contrato.xlsx",
        "content_base64": base64.b64encode(data).decode("ascii"),
        "bot_name": "Contratos",
        "bot_role": "CONTRATOS",
        "bot_tone": "teal",
        "instruction": "Conferir planilha de custos e formação de preços (PCFP).",
    }

    resp = client.post("/api/v1/bots/contratos/analyze-document", json=payload)
    assert resp.status_code == 200
    body = resp.json()
    assert body["filename"] == "pcfp-contrato.xlsx"
    assert body["extractedChars"] > 0
    draft = body["draft"]
    assert draft["id"].startswith("draft-")
    assert draft["botId"] == "contratos"
    assert draft["status"] == "pendente"
    assert "pcfp-contrato.xlsx" in draft["title"]

    state_resp = client.get("/api/v1/bots/state")
    assert state_resp.status_code == 200
    drafts = state_resp.json().get("drafts", [])
    assert any(d["id"] == draft["id"] for d in drafts)
