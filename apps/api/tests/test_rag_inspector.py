from __future__ import annotations

import base64

from fastapi.testclient import TestClient

from cotegov_api.main import app

client = TestClient(app)


def test_semantic_search_blank_query_returns_empty_results():
    response = client.get("/api/v1/workspace/wiki/semantic-search", params={"q": "  "})

    assert response.status_code == 200
    assert response.json() == {"query": "", "results": []}


def test_uploaded_wiki_document_is_available_in_semantic_search():
    excerpt = (
        "Para fiscalizar contratos de limpeza urbana, confira mensalmente as folhas "
        "de pagamento, os comprovantes de FGTS e a regularidade trabalhista."
    )
    upload = client.post(
        "/api/v1/workspace/wiki/upload",
        json={
            "filename": "fiscalizacao_limpeza_urbana.txt",
            "content_base64": base64.b64encode(excerpt.encode("utf-8")).decode("ascii"),
            "folder": "Manuais Operacionais",
        },
    )
    assert upload.status_code == 200
    page = upload.json()["page"]

    try:
        response = client.get(
            "/api/v1/workspace/wiki/semantic-search",
            params={"q": "Como conferir FGTS e folha em contrato de limpeza urbana?"},
        )

        assert response.status_code == 200
        body = response.json()
        assert body["query"] == "Como conferir FGTS e folha em contrato de limpeza urbana?"
        assert body["results"]
        match = body["results"][0]
        assert match["code"] == page["code"]
        assert match["score"] > 0
        assert "comprovantes de FGTS" in match["excerpt"]
    finally:
        client.delete(f"/api/v1/workspace/wiki/{page['id']}")
