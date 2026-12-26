import asyncio

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from cotegov_api import secret_vault
from cotegov_api.crypto import decrypt_secret
from cotegov_api.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def memory_vault(monkeypatch):
    secret_vault._MEMORY_SECRET_VAULT.clear()
    async def no_db():
        return None
    monkeypatch.setattr(secret_vault, "_get_db", no_db)
    yield
    secret_vault._MEMORY_SECRET_VAULT.clear()


def test_crud_persists_encrypted_secret_and_get_never_returns_plaintext():
    value = "real-token-value-123"
    response = client.post("/api/v1/secrets", json={"name": "my_system_token", "value": value,
        "description": "API token", "allowed_bot_ids": ["bot-a"]})
    assert response.status_code == 201
    body = response.json()["secret"]
    assert body["name"] == "MY_SYSTEM_TOKEN"
    assert "value" not in body
    record = secret_vault._MEMORY_SECRET_VAULT[body["id"]]
    assert record["value_encrypted"] != value
    assert decrypt_secret(record["value_encrypted"]) == value
    listed = client.get("/api/v1/secrets")
    assert listed.status_code == 200
    assert value not in listed.text
    updated = client.put(f"/api/v1/secrets/{body['id']}", json={"description": "Rotacionado", "value": "new-token-value"})
    assert updated.status_code == 200
    assert updated.json()["secret"]["description"] == "Rotacionado"
    assert client.delete(f"/api/v1/secrets/{body['id']}").status_code == 204


def test_secret_placeholder_resolves_and_enforces_bot_allowlist():
    response = client.post("/api/v1/secrets", json={"name": "SERVICE_TOKEN", "value": "sensitive-abcdef",
        "allowed_bot_ids": ["bot-allowed"]})
    assert response.status_code == 201
    resolved, values = asyncio.run(secret_vault.resolve_secret_placeholders(
        "https://example.test/?token={{secret:SERVICE_TOKEN}}", "GLOBAL", "bot-allowed"))
    assert "sensitive-abcdef" in resolved
    assert values == ["sensitive-abcdef"]
    with pytest.raises(PermissionError):
        asyncio.run(secret_vault.resolve_secret_placeholders("{{secret:SERVICE_TOKEN}}", "GLOBAL", "bot-denied"))


def test_invalid_name_and_permission_denial(monkeypatch):
    assert client.post("/api/v1/secrets", json={"name": "bad-name", "value": "x"}).status_code == 400
    async def denied(*_args, **_kwargs):
        raise HTTPException(403, "forbidden")
    monkeypatch.setattr(secret_vault, "require_permission", denied)
    assert client.post("/api/v1/secrets", json={"name": "VALID_NAME", "value": "x"}).status_code == 403


def test_custom_tool_preview_redacts_resolved_secret():
    from cotegov_api.connectors import _safe_custom_tool_preview
    assert "sensitive" not in _safe_custom_tool_preview('{"value":"sensitive-token"}', "sensitive-token")


def test_custom_tool_request_resolves_and_redacts_secret(monkeypatch):
    from cotegov_api import connectors, public_tools
    class Response:
        status_code = 200
        text = '{"token":"sensitive-abcdef"}'
    class Client:
        called_url = ""
        def __init__(self, *args, **kwargs): pass
        async def __aenter__(self): return self
        async def __aexit__(self, *args): return None
        async def get(self, url, headers=None):
            Client.called_url = url
            return Response()
    tool_id = "tool-secret-ref"
    connectors._MEMORY_TOOLS[tool_id] = {"id": tool_id, "kind": "http_api", "name": "Consulta",
        "method": "GET", "endpoint_url": "https://example.test/?token={{secret:SERVICE_TOKEN}}",
        "auth_header": "Authorization", "secret_value": "", "status": "connected"}
    client.post("/api/v1/secrets", json={"name": "SERVICE_TOKEN", "value": "sensitive-abcdef"})
    async def no_db(): return None
    monkeypatch.setattr(connectors, "_get_db", no_db)
    monkeypatch.setattr(public_tools.httpx, "AsyncClient", Client)
    results = asyncio.run(public_tools.run_custom_read_only_tools("consulta", [tool_id]))
    assert "sensitive-abcdef" in Client.called_url
    assert "sensitive-abcdef" not in results[0]["items"][0]
    connectors._MEMORY_TOOLS.pop(tool_id, None)

