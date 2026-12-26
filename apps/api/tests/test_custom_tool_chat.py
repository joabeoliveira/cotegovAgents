import asyncio

from cotegov_api import connectors, public_tools


class _Response:
    status_code = 200
    text = '{"cpf":"123.456.789-00","value":"ok"}'


class _Client:
    calls = []

    def __init__(self, *args, **kwargs):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return None

    async def get(self, url, headers=None):
        self.calls.append((url, headers or {}))
        return _Response()


def test_custom_get_allowed_tool_runs_and_masks_cpf(monkeypatch):
    tool_id = "tool-get-allowed"
    connectors._MEMORY_TOOLS.clear()
    connectors._MEMORY_TOOLS[tool_id] = {
        "id": tool_id, "kind": "http_api", "name": "Consulta", "method": "GET",
        "endpoint_url": "https://example.test/data", "auth_header": "Authorization",
        "secret_value": "", "status": "connected",
    }
    monkeypatch.setattr(connectors, "_get_db", lambda: asyncio.sleep(0, result=None))
    monkeypatch.setattr(public_tools.httpx, "AsyncClient", _Client)
    _Client.calls = []
    results = asyncio.run(public_tools.run_custom_read_only_tools("consulte", [tool_id]))
    assert len(results) == 1
    assert "[CPF OCULTADO - LGPD]" in results[0]["items"][0]
    assert _Client.calls[0][0] == "https://example.test/data"


def test_custom_post_and_delete_tools_are_never_called(monkeypatch):
    connectors._MEMORY_TOOLS.clear()
    for method in ("POST", "DELETE"):
        connectors._MEMORY_TOOLS[f"tool-{method}"] = {
            "id": f"tool-{method}", "kind": "http_api", "name": method, "method": method,
            "endpoint_url": "https://example.test/data", "status": "connected",
        }
    monkeypatch.setattr(connectors, "_get_db", lambda: asyncio.sleep(0, result=None))
    monkeypatch.setattr(public_tools.httpx, "AsyncClient", _Client)
    _Client.calls = []
    results = asyncio.run(public_tools.run_custom_read_only_tools("consulte", ["tool-POST", "tool-DELETE"]))
    assert results == []
    assert _Client.calls == []


def test_custom_tool_outside_bot_allowlist_is_not_called(monkeypatch):
    connectors._MEMORY_TOOLS.clear()
    connectors._MEMORY_TOOLS["tool-not-allowed"] = {
        "id": "tool-not-allowed", "kind": "http_api", "name": "Consulta", "method": "GET",
        "endpoint_url": "https://example.test/data", "status": "connected",
    }
    monkeypatch.setattr(connectors, "_get_db", lambda: asyncio.sleep(0, result=None))
    monkeypatch.setattr(public_tools.httpx, "AsyncClient", _Client)
    _Client.calls = []
    results = asyncio.run(public_tools.run_custom_read_only_tools("consulte", ["other-tool"]))
    assert results == []
    assert _Client.calls == []


def test_custom_get_query_placeholder_is_encoded_and_header_secret_resolved(monkeypatch):
    tool_id = "tool-get-query"
    connectors._MEMORY_TOOLS.clear()
    connectors._MEMORY_TOOLS[tool_id] = {
        "id": tool_id, "kind": "http_api", "name": "CATMAT", "method": "GET",
        "endpoint_url": "https://catmat.example/api?q={{QUERY}}&limite=5",
        "auth_header": "X-Api-Key", "secret_value": "encrypted", "status": "connected",
    }
    monkeypatch.setattr(connectors, "_get_db", lambda: asyncio.sleep(0, result=None))
    monkeypatch.setattr(public_tools.httpx, "AsyncClient", _Client)
    monkeypatch.setattr("cotegov_api.crypto.decrypt_secret", lambda _value: "{{secret:CATMAT_API_TOKEN}}")

    async def resolve(text, *_args):
        if "{{secret:CATMAT_API_TOKEN}}" in text:
            return text.replace("{{secret:CATMAT_API_TOKEN}}", "api-token"), ["api-token"]
        return text, []

    monkeypatch.setattr("cotegov_api.secret_vault.resolve_secret_placeholders", resolve)
    _Client.calls = []
    results = asyncio.run(
        public_tools.run_custom_read_only_tools(
            "Busque código CATMAT de papel sulfite A4", [tool_id]
        )
    )

    assert len(results) == 1
    assert _Client.calls == [
        ("https://catmat.example/api?q=papel+sulfite+A4&limite=5", {"X-Api-Key": "api-token"})
    ]


def test_custom_tool_live_test_replaces_query_placeholder(monkeypatch):
    tool_id = "tool-live-query"
    connectors._MEMORY_TOOLS[tool_id] = {
        "id": tool_id, "kind": "http_api", "name": "CATMAT", "method": "GET",
        "endpoint_url": "https://catmat.example/api?q={{query}}", "auth_header": "Authorization",
        "secret_value": "", "status": "connected",
    }
    monkeypatch.setattr(connectors, "require_permission", lambda *_args: asyncio.sleep(0, result={"unit": "GLOBAL"}))
    monkeypatch.setattr(connectors, "_get_custom_tool_record", lambda _tool_id: asyncio.sleep(0, result=dict(connectors._MEMORY_TOOLS[tool_id])))
    monkeypatch.setattr(connectors, "_read_decrypted_secret", lambda _record: "")

    class _StreamResponse:
        status_code = 200
        encoding = "utf-8"

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

        async def aiter_bytes(self):
            yield b"ok"

    class _StreamClient:
        calls = []

        def __init__(self, **_kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

        def stream(self, method, url, *, headers):
            self.calls.append((method, url, headers))
            return _StreamResponse()

    monkeypatch.setattr(connectors.httpx, "AsyncClient", _StreamClient)
    _StreamClient.calls = []
    result = asyncio.run(connectors.test_custom_tool(tool_id, None))

    assert result["status"] == "connected"
    assert _StreamClient.calls == [("GET", "https://catmat.example/api?q=teste", {})]
