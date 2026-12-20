from fastapi.testclient import TestClient

from cotegov_api.main import app


def test_auth_login_me_and_accounts_return_permissions():
    client = TestClient(app)

    accounts_resp = client.get("/api/v1/auth/accounts")
    assert accounts_resp.status_code == 200
    accounts = accounts_resp.json()["accounts"]
    assert len(accounts) >= 2
    assert all("permissions" in account for account in accounts)
    assert any("manage_settings" in account["permissions"] for account in accounts)
    assert any("manage_settings" not in account["permissions"] for account in accounts)

    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "joabe@cotegov.gov.br", "password": "cotegov123"},
    )
    assert login_resp.status_code == 200
    login_user = login_resp.json()["user"]
    assert "manage_settings" in login_user["permissions"]
    assert "manage_connectors" in login_user["permissions"]
    assert "view_metrics" in login_user["permissions"]

    me_resp = client.get("/api/v1/auth/me")
    assert me_resp.status_code == 200
    me_body = me_resp.json()
    assert me_body["authenticated"] is True
    assert me_body["user"]["permissions"] == login_user["permissions"]


def test_rbac_blocks_non_admin_and_allows_admin():
    # Non-admin user (Pregoeira)
    non_admin_client = TestClient(app)
    login_non_admin = non_admin_client.post(
        "/api/v1/auth/login",
        json={"email": "ana.paula@cotegov.gov.br", "password": "cotegov123"},
    )
    assert login_non_admin.status_code == 200
    assert "manage_settings" not in login_non_admin.json()["user"]["permissions"]
    assert "manage_connectors" not in login_non_admin.json()["user"]["permissions"]

    forbidden_settings = non_admin_client.put(
        "/api/v1/workspace/settings",
        json={"data": {"governanceLevel": "A0"}},
    )
    assert forbidden_settings.status_code == 403
    assert "manage_settings" in forbidden_settings.json()["detail"]

    forbidden_connector = non_admin_client.delete(
        "/api/v1/connectors/accounts/acc-nonexistent"
    )
    assert forbidden_connector.status_code == 403
    assert "manage_connectors" in forbidden_connector.json()["detail"]

    forbidden_tool = non_admin_client.delete(
        "/api/v1/connectors/custom-tools/tool-nonexistent"
    )
    assert forbidden_tool.status_code == 403
    assert "manage_connectors" in forbidden_tool.json()["detail"]

    # Admin user (Administrador / Coordenação)
    admin_client = TestClient(app)
    login_admin = admin_client.post(
        "/api/v1/auth/login",
        json={"email": "joabe@cotegov.gov.br", "password": "cotegov123"},
    )
    assert login_admin.status_code == 200

    allowed_settings = admin_client.put(
        "/api/v1/workspace/settings",
        json={"data": {"governanceLevel": "A0"}},
    )
    assert allowed_settings.status_code == 200

    allowed_connector = admin_client.delete(
        "/api/v1/connectors/accounts/acc-nonexistent"
    )
    assert allowed_connector.status_code == 200

    allowed_tool = admin_client.delete(
        "/api/v1/connectors/custom-tools/tool-nonexistent"
    )
    assert allowed_tool.status_code == 200

    # Anonymous local prototype mode remains functional
    anon_client = TestClient(app)
    anon_settings = anon_client.put(
        "/api/v1/workspace/settings",
        json={"data": {"governanceLevel": "A0"}},
    )
    assert anon_settings.status_code == 200


def test_metrics_json_and_prometheus_endpoints():
    client = TestClient(app)

    # Trigger some HTTP traffic
    health_resp = client.get("/health")
    assert health_resp.status_code == 200
    not_found_resp = client.get("/api/v1/does-not-exist-metrics-check")
    assert not_found_resp.status_code == 404

    metrics_resp = client.get("/api/v1/metrics")
    assert metrics_resp.status_code == 200
    body = metrics_resp.json()

    assert isinstance(body["started_at"], str) and body["started_at"].endswith("UTC")
    assert isinstance(body["uptimeSeconds"], int) and body["uptimeSeconds"] >= 0
    assert body["totalRequests"] >= 2
    assert set(body["statusCounts"].keys()) == {"2xx", "4xx", "5xx"}
    assert body["statusCounts"]["2xx"] >= 1
    assert body["statusCounts"]["4xx"] >= 1
    assert set(body["latencyMs"].keys()) == {"avg", "p95", "max"}
    assert body["latencyMs"]["max"] >= body["latencyMs"]["p95"] >= 0.0
    assert isinstance(body["topRoutes"], list) and len(body["topRoutes"]) >= 1
    assert all(
        {"route", "count", "avgMs", "errors"} <= set(r.keys()) and r["count"] >= 1
        for r in body["topRoutes"]
    )
    assert body["prometheusEndpoint"] == "/api/v1/metrics/prometheus"

    prom_resp = client.get("/api/v1/metrics/prometheus")
    assert prom_resp.status_code == 200
    assert prom_resp.headers["content-type"].startswith("text/plain")
    prom_text = prom_resp.text
    assert "cotegov_http_requests_total" in prom_text
    assert "cotegov_http_request_duration_ms_avg" in prom_text
    assert "cotegov_http_request_duration_ms_p95" in prom_text
    assert "cotegov_uptime_seconds" in prom_text
