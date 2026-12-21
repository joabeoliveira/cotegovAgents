import asyncio

import httpx

from cotegov_api import connectors
from cotegov_api.crypto import encrypt_secret
from cotegov_api import public_tools


def test_ecosystem_trigger_detection():
    assert public_tools.detect_public_tools("Gerar mapa comparativo no Cotegov") == ["cotegov"]
    assert public_tools.detect_public_tools("Analisar PCFP e repactuação") == ["repactuagov"]
    assert public_tools.detect_public_tools("planilha de custos e reajuste contratual") == ["repactuagov"]


def test_ecosystem_unavailable_when_unconfigured(monkeypatch):
    async def no_db():
        return None

    monkeypatch.setattr(connectors, "_get_db", no_db)
    monkeypatch.setattr(connectors, "_MEMORY_ACCOUNTS", {})
    results = asyncio.run(public_tools.run_public_tool_lookups("cotegov e repactuagov"))
    assert [r["status"] for r in results] == ["unavailable", "unavailable"]
    assert all("/bots -> Conectores" in r["summary"] and r["url"] == "/bots" for r in results)


def test_connected_ecosystem_lookups_are_read_only_and_hide_secrets(monkeypatch):
    secret = "never-return-this-token"
    accounts = {
        "cotegov": {"id": "a", "connector_id": "conn-cotegov", "status": "connected",
                    "base_url": "https://cotegov.example/read", "secret_value": encrypt_secret(secret)},
        "repactuagov": {"id": "b", "connector_id": "conn-repactuagov", "status": "connected",
                         "base_url": "https://repactua.example/read", "secret_value": encrypt_secret(secret)},
    }

    async def no_db():
        return None

    class FakeClient:
        def __init__(self, **kwargs):
            assert kwargs["timeout"].read == 5.0
            self.calls = []

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return None

        async def get(self, url, headers=None, **kwargs):
            self.calls.append((url, headers, kwargs))
            return httpx.Response(200, json={"items": [{"name": "Referência real"}]})

    clients = []
    def fake_client(**kwargs):
        client = FakeClient(**kwargs)
        clients.append(client)
        return client

    monkeypatch.setattr(connectors, "_get_db", no_db)
    monkeypatch.setattr(connectors, "_MEMORY_ACCOUNTS", accounts)
    monkeypatch.setattr(public_tools.httpx, "AsyncClient", fake_client)
    results = asyncio.run(public_tools.run_public_tool_lookups("cotegov e repactuagov"))
    assert len(results) == 2 and all(r["status"] == "ok" for r in results)
    assert len(clients[0].calls) == 2
    assert all(call[2] == {} for call in clients[0].calls)
    assert all(call[1] == {"Authorization": f"Bearer {secret}"} for call in clients[0].calls)
    assert secret not in repr(results)
