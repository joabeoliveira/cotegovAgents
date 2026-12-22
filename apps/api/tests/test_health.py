from fastapi.testclient import TestClient

import pytest
from httpx import ASGITransport, AsyncClient

from cotegov_api.main import app


@pytest.mark.anyio
async def test_health_reports_api_liveness() -> None:
    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        response = await client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "api", "version": "1.8.0"}


@pytest.mark.anyio
async def test_readiness_reports_database_availability(monkeypatch) -> None:
    async def database_is_available() -> None:
        return None

    monkeypatch.setattr(
        "cotegov_api.main.check_database_connection",
        database_is_available,
    )

    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        response = await client.get("/ready")

    assert response.status_code == 200
    assert response.json() == {"status": "ready", "database": "ok", "version": "1.8.0"}


@pytest.mark.anyio
async def test_readiness_hides_database_error_details(monkeypatch) -> None:
    async def database_is_unavailable() -> None:
        raise OSError("connection details must not be exposed")

    monkeypatch.setattr(
        "cotegov_api.main.check_database_connection",
        database_is_unavailable,
    )

    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        response = await client.get("/ready")

    assert response.status_code == 503
    assert response.json() == {
        "detail": {"status": "not_ready", "dependency": "database"}
    }
    assert "connection details" not in response.text
