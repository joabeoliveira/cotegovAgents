from fastapi.testclient import TestClient

from cotegov_api.main import app


def test_login_rejects_invalid_password():
    client = TestClient(app)
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": "joabe@cotegov.gov.br", "password": "wrong-password"},
    )
    assert resp.status_code == 401


def test_login_me_audited_draft_and_logout():
    client = TestClient(app)

    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "ana.paula@cotegov.gov.br", "password": "cotegov123"},
    )
    assert login_resp.status_code == 200
    assert login_resp.json()["user"]["initials"] == "AP"

    me_resp = client.get("/api/v1/auth/me")
    assert me_resp.status_code == 200
    assert me_resp.json()["authenticated"] is True
    assert me_resp.json()["user"]["name"] == "Ana Paula Mendes"

    # Create a draft and approve it as Ana Paula
    chat_resp = client.post(
        "/api/v1/bots/pregoeiro/chat",
        json={
            "bot_name": "Pregoeiro",
            "bot_role": "LICITAÇÕES",
            "prompt": "Confira o checklist de documentos mínimos do pregão de notebooks.",
        },
    )
    draft_id = chat_resp.json()["draft"]["id"]
    patch_resp = client.patch(
        f"/api/v1/bots/drafts/{draft_id}",
        json={"status": "aprovado"},
    )
    assert patch_resp.status_code == 200

    # Verify audit event recorded Ana Paula's identity
    state_resp = client.get("/api/v1/bots/state")
    audit = state_resp.json()["audit"]
    assert any(
        "Ana Paula Mendes" in entry["actor"] and draft_id in entry["summary"]
        for entry in audit
    )

    logout_resp = client.post("/api/v1/auth/logout")
    assert logout_resp.status_code == 200
    assert logout_resp.json()["authenticated"] is False

    me_after = client.get("/api/v1/auth/me")
    assert me_after.json()["authenticated"] is False
