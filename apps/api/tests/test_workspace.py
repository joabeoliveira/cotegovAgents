from fastapi.testclient import TestClient

from cotegov_api.main import app

client = TestClient(app)


def test_wiki_page_upsert_list_and_delete():
    page_id = "test-page-001"
    put_resp = client.put(
        f"/api/v1/workspace/wiki/{page_id}",
        json={"data": {"title": "Norma de Teste", "code": "TST-01", "revision": 1}},
    )
    assert put_resp.status_code == 200
    assert put_resp.json()["page"]["id"] == page_id

    list_resp = client.get("/api/v1/workspace/wiki")
    assert list_resp.status_code == 200
    ids = [p["id"] for p in list_resp.json()["pages"]]
    assert page_id in ids

    del_resp = client.delete(f"/api/v1/workspace/wiki/{page_id}")
    assert del_resp.status_code == 200
    assert del_resp.json()["status"] == "deleted"


def test_queue_ticket_upsert_list_and_delete():
    ticket_id = "test-tkt-001"
    put_resp = client.put(
        f"/api/v1/workspace/tickets/{ticket_id}",
        json={
            "data": {
                "protocol": "PROT-2026-999",
                "title": "Demanda sintética de teste",
                "status": "aguardando",
            }
        },
    )
    assert put_resp.status_code == 200
    assert put_resp.json()["ticket"]["id"] == ticket_id

    list_resp = client.get("/api/v1/workspace/tickets")
    assert list_resp.status_code == 200
    ids = [t["id"] for t in list_resp.json()["tickets"]]
    assert ticket_id in ids

    del_resp = client.delete(f"/api/v1/workspace/tickets/{ticket_id}")
    assert del_resp.status_code == 200
    assert del_resp.json()["status"] == "deleted"
