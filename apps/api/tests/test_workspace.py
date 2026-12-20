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


def test_bot_chat_retrieves_and_cites_cerebro_wiki_page():
    page_id = "test-rag-page-999"
    client.put(
        f"/api/v1/workspace/wiki/{page_id}",
        json={
            "data": {
                "code": "PORT-999",
                "title": "Portaria de Repactuação Extraordinária de Frota",
                "summary": "Critérios para revisão de planilhas PCFP de frota municipal.",
                "version": "v1.2",
                "revision": 3,
                "origin": "Diário Oficial · Teste",
                "sections": [],
            }
        },
    )

    chat_resp = client.post(
        "/api/v1/bots/fiscal/chat",
        json={
            "bot_name": "Fiscal de contratos",
            "bot_role": "ACOMPANHAMENTO",
            "prompt": "Quais critérios se aplicam à repactuação extraordinária de frota municipal?",
        },
    )
    assert chat_resp.status_code == 200
    sources = chat_resp.json()["structured"]["sources"]
    codes = [s["code"] for s in sources]
    assert "PORT-999" in codes

    client.delete(f"/api/v1/workspace/wiki/{page_id}")


def test_workspace_settings_round_trip():
    put_resp = client.put(
        "/api/v1/workspace/settings",
        json={"data": {"orgName": "Prefeitura de Pitanga", "retentionDays": "180"}},
    )
    assert put_resp.status_code == 200

    get_resp = client.get("/api/v1/workspace/settings")
    assert get_resp.status_code == 200
    assert get_resp.json()["settings"]["orgName"] == "Prefeitura de Pitanga"


def test_team_rooms_and_dms_round_trip():
    room_resp = client.put(
        "/api/v1/workspace/rooms/room-test-1",
        json={"data": {"name": "sala-teste", "messages": []}},
    )
    assert room_resp.status_code == 200
    rooms_list = client.get("/api/v1/workspace/rooms").json()["rooms"]
    assert any(r["id"] == "room-test-1" for r in rooms_list)

    dm_resp = client.put(
        "/api/v1/workspace/dms/m-ana",
        json={"data": {"unread": 0, "messages": [{"id": "d1", "text": "ok"}]}},
    )
    assert dm_resp.status_code == 200
    dms_list = client.get("/api/v1/workspace/dms").json()["threads"]
    assert any(t["memberId"] == "m-ana" for t in dms_list)
