import base64
import io
import zipfile

from fastapi.testclient import TestClient

from cotegov_api.main import app

client = TestClient(app)


def _upload(filename: str, content: bytes):
    return client.post(
        "/api/v1/bots/pregoeiro/analyze-document",
        json={"filename": filename, "content_base64": base64.b64encode(content).decode("ascii")},
    )


def _minimal_docx() -> bytes:
    output = io.BytesIO()
    with zipfile.ZipFile(output, "w") as archive:
        archive.writestr(
            "word/document.xml",
            '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
            "<w:body><w:p><w:r><w:t>Objeto: aquisição de materiais. Prazo: 10 dias.</w:t>"
            "</w:r></w:p></w:body></w:document>",
        )
    return output.getvalue()


def _assert_saved_and_exportable(response):
    assert response.status_code == 200
    body = response.json()
    draft = body["draft"]
    assert body["extractedChars"] > 0
    assert draft["title"].startswith("[Análise de Edital]")
    exported = client.get(f"/api/v1/bots/drafts/{draft['id']}/export?format=docx")
    assert exported.status_code == 200
    assert exported.content.startswith(b"PK")
    audit = client.get("/api/v1/bots/state").json()["audit"]
    assert any(event["category"] == "Análise Documental A0" for event in audit)


def test_markdown_edital_analysis_is_saved_exportable_and_audited():
    response = _upload("edital.md", b"Objeto: compra de equipamentos. Entrega em 30 dias.")
    _assert_saved_and_exportable(response)


def test_docx_edital_analysis_is_saved_exportable_and_audited():
    response = _upload("edital.docx", _minimal_docx())
    _assert_saved_and_exportable(response)


def test_edital_analysis_rejects_files_over_five_megabytes():
    response = _upload("grande.txt", b"a" * (5 * 1024 * 1024 + 1))
    assert response.status_code == 413

