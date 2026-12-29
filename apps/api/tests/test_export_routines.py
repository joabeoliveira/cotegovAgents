import io
import xml.etree.ElementTree as ET
import zipfile

from fastapi.testclient import TestClient

from cotegov_api import bots as bots_module
from cotegov_api.document_export import A0_GOVERNANCE_FOOTER
from cotegov_api.main import app

client = TestClient(app)


def test_export_draft_docx_and_markdown(monkeypatch):
    async def no_live_tools(prompt: str, allowed_connector_ids=None):
        return []

    monkeypatch.setattr(bots_module, "run_public_tool_lookups", no_live_tools)

    chat_resp = client.post(
        "/api/v1/bots/pregoeiro/chat",
        json={
            "bot_name": "Pregoeiro",
            "bot_role": "LICITAÇÕES",
            "bot_tone": "purple",
            "prompt": (
                "Elabore checklist de conferência documental para habilitação "
                "técnica no pregão de aquisição de equipamentos de informática."
            ),
            "sources": [
                {
                    "code": "LEI-14133",
                    "title": "Lei nº 14.133/2021",
                    "section": "Art. 62 a 70 — Habilitação",
                    "origin": "Legislação Federal",
                }
            ],
        },
    )
    assert chat_resp.status_code == 200
    draft = chat_resp.json()["draft"]
    draft_id = draft["id"]
    draft_title = draft["title"]

    docx_resp = client.get(f"/api/v1/bots/drafts/{draft_id}/export?format=docx")
    assert docx_resp.status_code == 200
    assert (
        docx_resp.headers["content-type"]
        == "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    )
    assert (
        f'filename="cotegov-{draft_id}.docx"'
        in docx_resp.headers["content-disposition"]
    )

    with zipfile.ZipFile(io.BytesIO(docx_resp.content), "r") as zf:
        names = set(zf.namelist())
        assert "[Content_Types].xml" in names
        assert "_rels/.rels" in names
        assert "word/document.xml" in names
        doc_xml_bytes = zf.read("word/document.xml")

    root = ET.fromstring(doc_xml_bytes)
    full_text = "".join(root.itertext())
    assert draft_title in full_text
    assert A0_GOVERNANCE_FOOTER in full_text

    md_resp = client.get(f"/api/v1/bots/drafts/{draft_id}/export?format=md")
    assert md_resp.status_code == 200
    assert "text/markdown" in md_resp.headers["content-type"]
    assert (
        f'filename="cotegov-{draft_id}.md"'
        in md_resp.headers["content-disposition"]
    )

    md_text = md_resp.text
    assert f"# {draft_title}" in md_text
    assert "## Fontes e Referências" in md_text
    assert "LEI-14133" in md_text or any(
        src.get("title", "") in md_text for src in draft.get("sources", [])
    )
    assert A0_GOVERNANCE_FOOTER in md_text


def test_export_nonexistent_draft_returns_404():
    resp = client.get("/api/v1/bots/drafts/nonexistent/export")
    assert resp.status_code == 404

    resp_md = client.get("/api/v1/bots/drafts/nonexistent/export?format=md")
    assert resp_md.status_code == 404


def test_run_routine_persists_draft_and_logs_audit(monkeypatch):
    async def no_live_tools(prompt: str):
        return []

    monkeypatch.setattr(bots_module, "run_public_tool_lookups", no_live_tools)

    resp = client.post(
        "/api/v1/bots/routines/run",
        json={
            "routine_id": "rot-vigencia-contratos",
            "routine_name": "Revisão Semanal de Vigência Contratual",
            "bot_id": "contratos",
            "bot_name": "Gestão de Contratos",
            "bot_role": "OPERACIONAL",
            "bot_tone": "blue",
            "description": (
                "Consolidar checklist semanal dos contratos com vencimento "
                "nos próximos 60 dias para revisão pela equipe gestora."
            ),
            "schedule": "Segundas-feiras às 08h",
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["executedAt"]
    assert "structured" in body
    draft = body["draft"]
    assert draft["title"] == "[Rotina] Revisão Semanal de Vigência Contratual"
    assert draft["status"] == "pendente"
    assert draft["botId"] == "contratos"
    assert draft["botName"] == "Gestão de Contratos"

    state_resp = client.get("/api/v1/bots/state")
    assert state_resp.status_code == 200
    state = state_resp.json()
    draft_ids = [d["id"] for d in state["drafts"]]
    assert draft["id"] in draft_ids

    audit_categories = [e["category"] for e in state["audit"]]
    assert "Rotina A0" in audit_categories
