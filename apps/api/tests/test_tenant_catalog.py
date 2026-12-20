from fastapi.testclient import TestClient

from cotegov_api.main import app


def _login_client(email: str, password: str = "cotegov123") -> TestClient:
    c = TestClient(app)
    resp = c.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
    )
    assert resp.status_code == 200
    assert resp.json()["authenticated"] is True
    return c


def test_bot_catalog_put_and_get_persists_custom_entries():
    admin_client = _login_client("joabe@cotegov.gov.br")
    unit_client = _login_client("ana.paula@cotegov.gov.br")

    global_payload = {
        "bots": [
            {
                "id": "bot-custom-global",
                "name": "Auditor de Edital",
                "role": "CONTROLE INTERNO",
            }
        ],
        "skills": [
            {
                "id": "skill-custom-global",
                "title": "Checklist Lei 14.133",
                "scope": "Licitações",
            }
        ],
        "routines": [
            {
                "id": "routine-custom-global",
                "title": "Revisão semanal de prazos",
                "cadence": "Semanal",
            }
        ],
    }

    put_global = admin_client.put("/api/v1/bots/catalog", json=global_payload)
    assert put_global.status_code == 200
    assert put_global.json()["saved"] is True
    assert put_global.json()["orgUnit"] == "GLOBAL"

    get_global = admin_client.get("/api/v1/bots/catalog")
    assert get_global.status_code == 200
    body = get_global.json()
    assert body["orgUnit"] == "GLOBAL"
    assert body["bots"] == global_payload["bots"]
    assert body["skills"] == global_payload["skills"]
    assert body["routines"] == global_payload["routines"]

    unit_payload = {
        "bots": [{"id": "bot-unit-lic", "name": "Apoio Pregão", "role": "LICITAÇÕES"}],
        "skills": [{"id": "skill-unit-lic", "title": "Conferência de ETP"}],
        "routines": [{"id": "routine-unit-lic", "title": "Triagem diária"}],
    }
    put_unit = unit_client.put("/api/v1/bots/catalog", json=unit_payload)
    assert put_unit.status_code == 200
    assert put_unit.json()["saved"] is True
    assert put_unit.json()["orgUnit"] == "Coordenação de Licitações"

    get_unit = unit_client.get("/api/v1/bots/catalog")
    assert get_unit.status_code == 200
    unit_body = get_unit.json()
    assert unit_body["orgUnit"] == "Coordenação de Licitações"
    assert unit_body["bots"] == unit_payload["bots"]
    assert unit_body["skills"] == unit_payload["skills"]
    assert unit_body["routines"] == unit_payload["routines"]


def test_multi_unit_tenant_isolation_for_drafts_and_workspace():
    # Non-admin user in "Coordenação de Licitações"
    ana_client = _login_client("ana.paula@cotegov.gov.br")
    # Non-admin user in "Gestão e Fiscalização Contratual"
    carlos_client = _login_client("carlos.silva@cotegov.gov.br")
    # Admin user with "manage_settings"
    admin_client = _login_client("joabe@cotegov.gov.br")

    unit_ticket_id = "tkt-iso-lic-001"
    shared_ticket_id = "tkt-iso-geral-001"
    search_token = "IsolamentoTenant9821"

    try:
        # 1. Ana creates a draft in her unit
        chat_resp = ana_client.post(
            "/api/v1/bots/pregoeiro/chat",
            json={
                "bot_name": "Pregoeiro",
                "bot_role": "LICITAÇÕES",
                "prompt": f"Estruturar checklist de conferência documental para o processo {search_token}.",
            },
        )
        assert chat_resp.status_code == 200
        draft = chat_resp.json()["draft"]
        ana_draft_id = draft["id"]
        assert draft["orgUnit"] == "Coordenação de Licitações"

        # 2. Ana creates a unit-scoped ticket and a shared "Geral" ticket
        put_unit_tkt = ana_client.put(
            f"/api/v1/workspace/tickets/{unit_ticket_id}",
            json={
                "data": {
                    "protocol": "PROT-LIC-9821",
                    "title": f"Demanda Exclusiva {search_token}",
                    "summary": "Revisão de edital restrita à unidade de licitações",
                    "unit": "Coordenação de Licitações",
                    "status": "aguardando",
                }
            },
        )
        assert put_unit_tkt.status_code == 200

        put_shared_tkt = ana_client.put(
            f"/api/v1/workspace/tickets/{shared_ticket_id}",
            json={
                "data": {
                    "protocol": "PROT-GERAL-9821",
                    "title": f"Comunicado Geral {search_token}",
                    "summary": "Aviso transversal para todas as unidades",
                    "unit": "Geral",
                    "status": "aguardando",
                }
            },
        )
        assert put_shared_tkt.status_code == 200

        # 3. Ana sees her own draft and both tickets
        ana_bots_state = ana_client.get("/api/v1/bots/state").json()
        assert ana_bots_state["scopedUnit"] == "Coordenação de Licitações"
        assert any(d["id"] == ana_draft_id for d in ana_bots_state["drafts"])

        ana_ws_state = ana_client.get("/api/v1/workspace/state").json()
        assert ana_ws_state["scopedUnit"] == "Coordenação de Licitações"
        ana_ticket_ids = {t["id"] for t in ana_ws_state["tickets"]}
        assert unit_ticket_id in ana_ticket_ids
        assert shared_ticket_id in ana_ticket_ids

        ana_search = ana_client.get(
            "/api/v1/workspace/search", params={"q": search_token}
        ).json()
        ana_search_ids = {
            r["id"] for r in ana_search["results"] if r["kind"] == "queue"
        }
        assert unit_ticket_id in ana_search_ids
        assert shared_ticket_id in ana_search_ids

        # 4. Carlos (different unit) must NOT see Ana's draft or Ana's unit ticket
        carlos_bots_state = carlos_client.get("/api/v1/bots/state").json()
        assert carlos_bots_state["scopedUnit"] == "Gestão e Fiscalização Contratual"
        assert all(d["id"] != ana_draft_id for d in carlos_bots_state["drafts"])

        carlos_ws_state = carlos_client.get("/api/v1/workspace/state").json()
        assert carlos_ws_state["scopedUnit"] == "Gestão e Fiscalização Contratual"
        carlos_ticket_ids = {t["id"] for t in carlos_ws_state["tickets"]}
        assert unit_ticket_id not in carlos_ticket_ids
        assert shared_ticket_id in carlos_ticket_ids

        carlos_search = carlos_client.get(
            "/api/v1/workspace/search", params={"q": search_token}
        ).json()
        carlos_search_ids = {
            r["id"] for r in carlos_search["results"] if r["kind"] == "queue"
        }
        assert unit_ticket_id not in carlos_search_ids
        assert shared_ticket_id in carlos_search_ids

        # 5. Admin sees drafts and tickets from all units
        admin_bots_state = admin_client.get("/api/v1/bots/state").json()
        assert admin_bots_state["scopedUnit"] == "Todas as unidades"
        assert any(d["id"] == ana_draft_id for d in admin_bots_state["drafts"])

        admin_ws_state = admin_client.get("/api/v1/workspace/state").json()
        assert admin_ws_state["scopedUnit"] == "Todas as unidades"
        admin_ticket_ids = {t["id"] for t in admin_ws_state["tickets"]}
        assert unit_ticket_id in admin_ticket_ids
        assert shared_ticket_id in admin_ticket_ids

        admin_search = admin_client.get(
            "/api/v1/workspace/search", params={"q": search_token}
        ).json()
        admin_search_ids = {
            r["id"] for r in admin_search["results"] if r["kind"] == "queue"
        }
        assert unit_ticket_id in admin_search_ids
        assert shared_ticket_id in admin_search_ids
    finally:
        admin_client.delete(f"/api/v1/workspace/tickets/{unit_ticket_id}")
        admin_client.delete(f"/api/v1/workspace/tickets/{shared_ticket_id}")
