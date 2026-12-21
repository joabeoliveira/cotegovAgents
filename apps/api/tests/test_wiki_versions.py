import base64

from fastapi.testclient import TestClient

from cotegov_api.main import app

client = TestClient(app)


def test_wiki_document_versioning_and_restore():
    page_id = "doc-ver-1"
    # Clean slate in case a previous run left records in Postgres
    client.delete(f"/api/v1/workspace/wiki/{page_id}")

    try:
        # 1. Create initial page (v1)
        r1 = client.put(
            f"/api/v1/workspace/wiki/{page_id}",
            json={
                "data": {
                    "code": "VER-01",
                    "title": "Norma de Compras v1",
                    "content": "Texto original da primeira versão.",
                    "revision": 1,
                }
            },
        )
        assert r1.status_code == 200

        # 2. First update (v2)
        r2 = client.put(
            f"/api/v1/workspace/wiki/{page_id}",
            json={
                "data": {
                    "code": "VER-01",
                    "title": "Norma de Compras v2",
                    "content": "Texto revisado na segunda versão.",
                    "revision": 2,
                }
            },
        )
        assert r2.status_code == 200

        # 3. Second update (v3)
        r3 = client.put(
            f"/api/v1/workspace/wiki/{page_id}",
            json={
                "data": {
                    "code": "VER-01",
                    "title": "Norma de Compras v3",
                    "content": "Texto consolidado na terceira versão.",
                    "revision": 3,
                }
            },
        )
        assert r3.status_code == 200

        # 4. List versions -> expect 3 in descending order (v3, v2, v1)
        versions_resp = client.get(f"/api/v1/workspace/wiki/{page_id}/versions")
        assert versions_resp.status_code == 200
        body = versions_resp.json()
        assert body["pageId"] == page_id
        versions = body["versions"]
        assert len(versions) == 3
        assert [v["versionNumber"] for v in versions] == [3, 2, 1]
        assert versions[0]["title"] == "Norma de Compras v3"
        assert versions[2]["title"] == "Norma de Compras v1"
        assert versions[2]["content"] == "Texto original da primeira versão."
        assert versions[2]["author"] == "Servidor(a) local"
        assert versions[2]["createdAt"]

        v1_id = versions[2]["id"]

        # 5. Restore v1 -> expect page reverted to v1 and total versions == 4
        restore_resp = client.post(
            f"/api/v1/workspace/wiki/{page_id}/versions/{v1_id}/restore"
        )
        assert restore_resp.status_code == 200
        restore_body = restore_resp.json()
        assert restore_body["restoredFromVersion"] == 1
        assert restore_body["page"]["title"] == "Norma de Compras v1"
        assert restore_body["page"]["content"] == "Texto original da primeira versão."

        versions_after = client.get(f"/api/v1/workspace/wiki/{page_id}/versions")
        assert versions_after.status_code == 200
        after_list = versions_after.json()["versions"]
        assert len(after_list) == 4
        assert [v["versionNumber"] for v in after_list] == [4, 3, 2, 1]
        assert after_list[0]["content"] == "Texto original da primeira versão."
        assert "Restaurada de v1" in after_list[0]["author"]

        # 6. Restoring unknown version returns 404
        missing_resp = client.post(
            f"/api/v1/workspace/wiki/{page_id}/versions/ver-nao-existe/restore"
        )
        assert missing_resp.status_code == 404
    finally:
        client.delete(f"/api/v1/workspace/wiki/{page_id}")


def test_wiki_upload_records_initial_version():
    raw_b64 = base64.b64encode(
        "Manual de Fiscalização de Contratos Públicos.".encode("utf-8")
    ).decode("ascii")
    upload_resp = client.post(
        "/api/v1/workspace/wiki/upload",
        json={
            "filename": "manual_fiscalizacao.txt",
            "content_base64": raw_b64,
            "folder": "Contratos",
        },
    )
    assert upload_resp.status_code == 200
    page_id = upload_resp.json()["page"]["id"]

    try:
        versions_resp = client.get(f"/api/v1/workspace/wiki/{page_id}/versions")
        assert versions_resp.status_code == 200
        versions = versions_resp.json()["versions"]
        assert len(versions) == 1
        assert versions[0]["versionNumber"] == 1
        assert "Manual de Fiscalização" in versions[0]["content"]
    finally:
        client.delete(f"/api/v1/workspace/wiki/{page_id}")
