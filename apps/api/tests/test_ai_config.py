import pytest
from fastapi.testclient import TestClient

from cotegov_api import ai_provider, auth as auth_module, bots as bots_module
from cotegov_api.crypto import decrypt_secret
from cotegov_api.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def isolate_memory_stores(monkeypatch):
    async def no_db():
        return None

    monkeypatch.setattr(ai_provider, "_get_db", no_db)
    monkeypatch.setattr(bots_module, "_get_db", no_db)
    monkeypatch.setattr(auth_module, "_get_db", no_db)
    monkeypatch.setattr(ai_provider, "_MEMORY_AI_CONFIG", None)
    bots_module._MEMORY_AUDIT.clear()
    auth_module._MEMORY_SESSIONS.clear()
    client.cookies.clear()
    yield
    client.cookies.clear()


def test_mask_api_key_helper():
    assert ai_provider.mask_api_key("") == ""
    assert ai_provider.mask_api_key("short") == "••••"
    assert ai_provider.mask_api_key("12345678") == "••••"
    assert ai_provider.mask_api_key("sk-or-v1-abcdef1234567890") == "sk-or-••••7890"


def test_get_ai_config_returns_safe_shape_without_raw_key():
    resp = client.get("/api/v1/bots/ai-config")
    assert resp.status_code == 200
    body = resp.json()
    assert body["mode"] in ("local_rules", "openai_compatible")
    assert body["preset"] in ("local", "openrouter", "openai", "gemini", "ollama", "custom")
    assert "baseUrl" in body
    assert "model" in body
    assert isinstance(body["hasApiKey"], bool)
    assert isinstance(body["apiKeyMask"], str)
    assert body["storage"] in ("postgres", "memory", "env")
    assert "apiKey" not in body
    assert "api_key" not in body
    assert "api_key_encrypted" not in body


def test_put_ai_config_encrypts_masks_preserves_and_clears_key():
    raw_key = "sk-or-v1-supersecretkey9876543210"
    resp = client.put(
        "/api/v1/bots/ai-config",
        json={
            "mode": "openai_compatible",
            "preset": "openrouter",
            "baseUrl": "https://openrouter.ai/api/v1",
            "model": "google/gemini-2.5-flash",
            "apiKey": raw_key,
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["mode"] == "openai_compatible"
    assert body["preset"] == "openrouter"
    assert body["hasApiKey"] is True
    assert body["apiKeyMask"] == "sk-or-••••3210"
    assert raw_key not in resp.text

    # Stored secret must be encrypted at rest and decrypt back to raw_key
    stored = ai_provider._MEMORY_AI_CONFIG
    assert stored is not None
    assert stored["api_key_encrypted"] != raw_key
    assert decrypt_secret(stored["api_key_encrypted"]) == raw_key

    # Subsequent update without apiKey must preserve the stored key
    resp2 = client.put(
        "/api/v1/bots/ai-config",
        json={
            "mode": "openai_compatible",
            "preset": "openrouter",
            "baseUrl": "https://openrouter.ai/api/v1",
            "model": "openai/gpt-4o-mini",
        },
    )
    assert resp2.status_code == 200
    body2 = resp2.json()
    assert body2["model"] == "openai/gpt-4o-mini"
    assert body2["hasApiKey"] is True
    assert body2["apiKeyMask"] == "sk-or-••••3210"
    assert raw_key not in resp2.text

    # Audit trail must record event without leaking raw key
    assert any(e["category"] == "Provedor de IA" for e in bots_module._MEMORY_AUDIT)
    for event in bots_module._MEMORY_AUDIT:
        assert raw_key not in event["summary"]

    # Explicit clearApiKey removes stored key
    resp3 = client.put(
        "/api/v1/bots/ai-config",
        json={
            "mode": "openai_compatible",
            "preset": "openrouter",
            "baseUrl": "https://openrouter.ai/api/v1",
            "model": "openai/gpt-4o-mini",
            "clearApiKey": True,
        },
    )
    assert resp3.status_code == 200
    assert resp3.json()["hasApiKey"] is False
    assert resp3.json()["apiKeyMask"] == ""


def test_rbac_blocks_non_admin_and_allows_admin():
    # Sign in as non-admin (Pregoeira -> OPERATIONAL_PERMISSIONS, no manage_settings)
    login_non_admin = client.post(
        "/api/v1/auth/login",
        json={"email": "ana.paula@cotegov.gov.br", "password": "cotegov123"},
    )
    assert login_non_admin.status_code == 200

    put_forbidden = client.put(
        "/api/v1/bots/ai-config",
        json={
            "mode": "local_rules",
            "preset": "local",
            "baseUrl": "",
            "model": "",
        },
    )
    assert put_forbidden.status_code == 403

    test_forbidden = client.post("/api/v1/bots/ai-config/test")
    assert test_forbidden.status_code == 403

    # Sign in as admin (Administrador -> ADMIN_PERMISSIONS, includes manage_settings)
    login_admin = client.post(
        "/api/v1/auth/login",
        json={"email": "joabe@cotegov.gov.br", "password": "cotegov123"},
    )
    assert login_admin.status_code == 200

    put_ok = client.put(
        "/api/v1/bots/ai-config",
        json={
            "mode": "local_rules",
            "preset": "local",
            "baseUrl": "",
            "model": "",
        },
    )
    assert put_ok.status_code == 200


def test_ai_config_connection_test_local_and_missing_key():
    # 1. local_rules -> ok: True
    client.put(
        "/api/v1/bots/ai-config",
        json={
            "mode": "local_rules",
            "preset": "local",
            "baseUrl": "",
            "model": "",
            "clearApiKey": True,
        },
    )
    local_res = client.post("/api/v1/bots/ai-config/test")
    assert local_res.status_code == 200
    local_body = local_res.json()
    assert local_body["ok"] is True
    assert local_body["latencyMs"] == 1
    assert "A0" in local_body["detail"]

    # 2. openai_compatible (openrouter) without key -> ok: False
    client.put(
        "/api/v1/bots/ai-config",
        json={
            "mode": "openai_compatible",
            "preset": "openrouter",
            "baseUrl": "https://openrouter.ai/api/v1",
            "model": "google/gemini-2.5-flash",
            "clearApiKey": True,
        },
    )
    missing_key_res = client.post("/api/v1/bots/ai-config/test")
    assert missing_key_res.status_code == 200
    missing_body = missing_key_res.json()
    assert missing_body["ok"] is False
    assert "chave" in missing_body["detail"].lower()
