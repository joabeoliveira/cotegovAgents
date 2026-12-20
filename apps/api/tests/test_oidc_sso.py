from urllib.parse import parse_qs, urlparse

from fastapi.testclient import TestClient

from cotegov_api import auth
from cotegov_api.config import Settings
from cotegov_api.main import app


def _make_settings(**overrides) -> Settings:
    base = {
        "oidc_provider_name": "SSO Institucional (Gov.br / Keycloak)",
        "oidc_issuer_url": "",
        "oidc_client_id": "",
        "oidc_client_secret": "",
        "oidc_redirect_uri": "http://localhost:3000/api/auth/oidc/callback",
        "oidc_scopes": "openid profile email",
    }
    base.update(overrides)
    return Settings(_env_file=None, **base)


def test_oidc_config_unconfigured_and_configured(monkeypatch):
    client = TestClient(app)

    monkeypatch.setattr(auth, "get_settings", lambda: _make_settings())
    resp_off = client.get("/api/v1/auth/oidc/config")
    assert resp_off.status_code == 200
    body_off = resp_off.json()
    assert body_off["configured"] is False
    assert body_off["providerName"] == "SSO Institucional (Gov.br / Keycloak)"
    assert body_off["issuerUrl"] == ""
    assert body_off["startUrl"] == "/api/auth/oidc/start"
    assert "client_secret" not in body_off
    assert "oidc_client_secret" not in body_off

    monkeypatch.setattr(
        auth,
        "get_settings",
        lambda: _make_settings(
            oidc_provider_name="Keycloak Prefeitura",
            oidc_issuer_url="https://sso.prefeitura.gov.br/realms/cotegov",
            oidc_client_id="cotegov-web",
            oidc_client_secret="super-secret-value",
        ),
    )
    resp_on = client.get("/api/v1/auth/oidc/config")
    assert resp_on.status_code == 200
    body_on = resp_on.json()
    assert body_on["configured"] is True
    assert body_on["providerName"] == "Keycloak Prefeitura"
    assert body_on["issuerUrl"] == "https://sso.prefeitura.gov.br/realms/cotegov"
    assert body_on["startUrl"] == "/api/auth/oidc/start"
    assert "super-secret-value" not in resp_on.text


def test_oidc_start_unconfigured_returns_503_and_configured_redirects(monkeypatch):
    client = TestClient(app)

    monkeypatch.setattr(auth, "get_settings", lambda: _make_settings())
    resp_503 = client.get("/api/v1/auth/oidc/start", follow_redirects=False)
    assert resp_503.status_code == 503
    assert "OIDC_ISSUER_URL" in resp_503.json()["detail"]

    monkeypatch.setattr(
        auth,
        "get_settings",
        lambda: _make_settings(
            oidc_issuer_url="https://sso.prefeitura.gov.br/realms/cotegov",
            oidc_client_id="cotegov-web",
        ),
    )

    async def fake_discover(issuer_url: str) -> dict[str, str]:
        return {
            "authorization_endpoint": f"{issuer_url}/protocol/openid-connect/auth",
            "token_endpoint": f"{issuer_url}/protocol/openid-connect/token",
            "userinfo_endpoint": f"{issuer_url}/protocol/openid-connect/userinfo",
        }

    monkeypatch.setattr(auth, "_discover_oidc_endpoints", fake_discover)

    resp_302 = client.get("/api/v1/auth/oidc/start", follow_redirects=False)
    assert resp_302.status_code == 302
    location = resp_302.headers.get("location", "")
    assert location.startswith(
        "https://sso.prefeitura.gov.br/realms/cotegov/protocol/openid-connect/auth?"
    )
    assert "state=" in location
    parsed = parse_qs(urlparse(location).query)
    assert parsed["response_type"] == ["code"]
    assert parsed["client_id"] == ["cotegov-web"]
    assert parsed["state"][0] in auth._OIDC_STATES


def test_oidc_callback_rejects_invalid_state_and_creates_session_on_valid_flow(
    monkeypatch,
):
    client = TestClient(app)
    auth._OIDC_STATES.clear()

    # Invalid state -> 400
    bad_resp = client.get(
        "/api/v1/auth/oidc/callback?code=abc123&state=invalid-state",
        follow_redirects=False,
    )
    assert bad_resp.status_code == 400

    # Configure OIDC + start flow to obtain a valid state
    monkeypatch.setattr(
        auth,
        "get_settings",
        lambda: _make_settings(
            oidc_issuer_url="https://sso.prefeitura.gov.br/realms/cotegov",
            oidc_client_id="cotegov-web",
        ),
    )

    async def fake_discover(issuer_url: str) -> dict[str, str]:
        return {
            "authorization_endpoint": f"{issuer_url}/authorize",
            "token_endpoint": f"{issuer_url}/token",
            "userinfo_endpoint": f"{issuer_url}/userinfo",
        }

    async def fake_exchange(code: str) -> dict[str, str]:
        assert code == "valid-auth-code"
        return {"access_token": "mock-access-token"}

    async def fake_userinfo(access_token: str) -> dict[str, str]:
        assert access_token == "mock-access-token"
        return {
            "email": "servidora.sso@orgao.gov.br",
            "name": "Fernanda Ribeiro",
            "role": "Pregoeira",
            "unit": "Secretaria de Licitações",
        }

    monkeypatch.setattr(auth, "_discover_oidc_endpoints", fake_discover)
    monkeypatch.setattr(auth, "_exchange_oidc_code", fake_exchange)
    monkeypatch.setattr(auth, "_fetch_oidc_userinfo", fake_userinfo)

    start_resp = client.get("/api/v1/auth/oidc/start", follow_redirects=False)
    assert start_resp.status_code == 302
    state = parse_qs(urlparse(start_resp.headers["location"]).query)["state"][0]

    callback_resp = client.get(
        f"/api/v1/auth/oidc/callback?code=valid-auth-code&state={state}",
        follow_redirects=False,
    )
    assert callback_resp.status_code == 302
    assert callback_resp.headers["location"] == "/bots"
    set_cookie = callback_resp.headers.get("set-cookie", "")
    assert "cotegov_session=" in set_cookie
    assert "httponly" in set_cookie.lower()

    # Reusing the same state must fail (one-time use)
    replay_resp = client.get(
        f"/api/v1/auth/oidc/callback?code=valid-auth-code&state={state}",
        follow_redirects=False,
    )
    assert replay_resp.status_code == 400

    # Confirm /api/v1/auth/me recognizes the SSO session
    me_resp = client.get("/api/v1/auth/me")
    assert me_resp.status_code == 200
    me_body = me_resp.json()
    assert me_body["authenticated"] is True
    assert me_body["user"]["email"] == "servidora.sso@orgao.gov.br"
    assert me_body["user"]["name"] == "Fernanda Ribeiro"
    assert me_body["user"]["initials"] == "FR"
    assert me_body["user"]["role"] == "Pregoeira"
    assert me_body["user"]["unit"] == "Secretaria de Licitações"
    assert "manage_workspace" in me_body["user"]["permissions"]
