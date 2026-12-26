import pytest
from fastapi.testclient import TestClient

from cotegov_api import connectors
from cotegov_api.crypto import encrypt_secret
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
    github = next(item for item in body["catalog"] if item["id"] == "conn-github")
    assert github["name"] == "GitHub"
    assert github["mode"] == "Somente leitura (A0)"


def test_github_pat_is_validated_and_saved_without_exposing_token(
    monkeypatch: pytest.MonkeyPatch,
):
    class MockResponse:
        status_code = 200

        @staticmethod
        def json():
            return {"login": "octocat"}

    class MockHttpClient:
        call: tuple[str, dict[str, str]] | None = None

        def __init__(self, **_kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

        async def get(self, url: str, *, headers: dict[str, str]):
            self.call = (url, headers)
            MockHttpClient.call = self.call
            return MockResponse()

    async def no_db():
        return None

    monkeypatch.setattr(connectors.httpx, "AsyncClient", MockHttpClient)
    monkeypatch.setattr(connectors, "_get_db", no_db)
    token = "github-pat-test-secret"
    response = client.post(
        "/api/v1/connectors/conn-github/connect",
        json={"auth_type": "api_key", "secret": token},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["account_label"] == "octocat"
    assert token not in response.text
    assert MockHttpClient.call == (
        "https://api.github.com/user",
        {
            "Authorization": f"Bearer {token}",
            "Accept": "application/vnd.github+json",
        },
    )
    assert connectors._read_decrypted_secret(connectors._MEMORY_ACCOUNTS[body["id"]]) == token
    connectors._MEMORY_ACCOUNTS.pop(body["id"], None)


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


def _login_client(email: str) -> TestClient:
    session = TestClient(app)
    response = session.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "cotegov123"},
    )
    assert response.status_code == 200
    return session


def _tool_record(
    tool_id: str, *, kind: str = "http_api", method: str = "GET", url: str = "https://example.gov.br/consulta"
) -> dict[str, str]:
    return {
        "id": tool_id,
        "kind": kind,
        "name": "Consulta de teste",
        "method": method,
        "endpoint_url": url,
        "auth_header": "Authorization",
        "secret_value": encrypt_secret("token-de-teste-123"),
    }


class _MockStreamResponse:
    status_code = 200
    encoding = "utf-8"

    def __init__(self, body: bytes):
        self.body = body

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_args):
        return None

    async def aiter_bytes(self):
        yield self.body


class _MockHttpClient:
    def __init__(self, body: bytes):
        self.body = body
        self.calls: list[tuple[str, str, dict[str, str]]] = []

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_args):
        return None

    def stream(self, method: str, url: str, *, headers: dict[str, str]):
        self.calls.append((method, url, headers))
        return _MockStreamResponse(self.body)


@pytest.mark.parametrize(
    "kind,method",
    [
        ("http_api", "POST"),
        ("http_api", "PUT"),
        ("http_api", "DELETE"),
        ("mcp_server", "GET"),
    ],
)
def test_custom_tool_test_does_not_execute_write_or_mcp(
    monkeypatch: pytest.MonkeyPatch, kind: str, method: str
):
    tool_id = f"tool-safe-{kind}-{method}"
    connectors._MEMORY_TOOLS[tool_id] = _tool_record(tool_id, kind=kind, method=method)
    async def no_db():
        return None
    monkeypatch.setattr(connectors, "_get_db", no_db)

    def reject_http_client(*_args, **_kwargs):
        raise AssertionError("A ferramenta não deveria fazer uma chamada externa.")
    monkeypatch.setattr(connectors.httpx, "AsyncClient", reject_http_client)

    response = _login_client("joabe@cotegov.gov.br").post(
        f"/api/v1/connectors/custom-tools/{tool_id}/test"
    )
    assert response.status_code == 200
    assert response.json()["status"] == "warning"
    assert "não" in response.json()["message"].lower()


def test_custom_tool_get_test_masks_cpf_and_secret_without_returning_headers(
    monkeypatch: pytest.MonkeyPatch,
):
    tool_id = "tool-safe-get"
    connectors._MEMORY_TOOLS[tool_id] = _tool_record(tool_id)
    async def no_db():
        return None
    monkeypatch.setattr(connectors, "_get_db", no_db)
    mock_client = _MockHttpClient(
        b'{"cpf":"123.456.789-00","message":"token-de-teste-123","padding":"'
        + (b"x" * 2000)
        + b'"}'
    )
    monkeypatch.setattr(connectors.httpx, "AsyncClient", lambda **_kwargs: mock_client)

    response = _login_client("joabe@cotegov.gov.br").post(
        f"/api/v1/connectors/custom-tools/{tool_id}/test"
    )

    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "connected"
    assert isinstance(data["response_time_ms"], int)
    assert "[CPF OCULTADO - LGPD]" in data["preview"]
    assert "token-de-teste-123" not in data["preview"]
    assert "headers" not in data
    assert "secret_value" not in data
    assert mock_client.calls == [
        ("GET", "https://example.gov.br/consulta", {"Authorization": "token-de-teste-123"})
    ]
    assert len(data["preview"]) <= 1500


def test_custom_tool_test_requires_connector_management_permission():
    response = _login_client("ana.paula@cotegov.gov.br").post(
        "/api/v1/connectors/custom-tools/not-used/test"
    )
    assert response.status_code == 403
