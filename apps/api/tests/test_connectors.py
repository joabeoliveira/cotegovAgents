from fastapi.testclient import TestClient

from cotegov_api.main import app

client = TestClient(app)


def test_list_connectors_returns_expected_shape():
    resp = client.get("/api/v1/connectors")
    assert resp.status_code == 200
    body = resp.json()
    assert "accounts" in body
    assert "custom_tools" in body
    assert "oauth_configured" in body
    assert "oauth_callback_url" in body


def test_google_oauth_start_reports_missing_env_gracefully():
    resp = client.get("/api/v1/connectors/conn-gmail/oauth/start")
    assert resp.status_code == 200
    body = resp.json()
    assert "needs_env_config" in body
    if body["needs_env_config"]:
        assert "GOOGLE_CLIENT_ID" in body["required_env"]
        assert "/api/v1/connectors/oauth/callback" in body["callback_url"]


def test_telegram_rejects_empty_token():
    resp = client.post(
        "/api/v1/connectors/conn-telegram/connect",
        json={"auth_type": "bot_token", "secret": ""},
    )
    assert resp.status_code == 400
