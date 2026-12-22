from fastapi.testclient import TestClient

from cotegov_api.main import app


EXPECTED_SECURITY_HEADERS = {
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "strict-origin-when-cross-origin",
    "permissions-policy": "camera=(), geolocation=(), microphone=()",
}


def test_health_includes_security_headers() -> None:
    response = TestClient(app).get("/health")

    assert response.status_code == 200
    assert response.json()["version"] == "1.8.0"
    for name, value in EXPECTED_SECURITY_HEADERS.items():
        assert response.headers[name] == value


def test_api_route_includes_security_headers() -> None:
    response = TestClient(app).get("/api/v1/bots/state")

    for name, value in EXPECTED_SECURITY_HEADERS.items():
        assert response.headers[name] == value
