from fastapi.testclient import TestClient

from cotegov_api.rate_limit import SlidingWindowRateLimiter


def test_sliding_window_allows_limit_then_blocks_and_expires():
    limiter = SlidingWindowRateLimiter(limit=2, window_seconds=60)
    assert limiter.check("client", now=0) == (True, 1, 0)
    assert limiter.check("client", now=1) == (True, 0, 0)
    allowed, remaining, retry_after = limiter.check("client", now=2)
    assert (allowed, remaining) == (False, 0)
    assert retry_after == 58
    assert limiter.check("client", now=60) == (True, 0, 0)


def test_ai_endpoint_returns_429_and_health_has_version(monkeypatch):
    import cotegov_api.main as main

    monkeypatch.setenv("PYTEST_CURRENT_TEST", "test_rate_limit")
    monkeypatch.setenv("AI_RATE_LIMIT_FORCE_IN_TESTS", "1")
    main.rate_limiter = SlidingWindowRateLimiter(limit=2)
    with TestClient(main.app) as client:
        response = None
        for _ in range(3):
            response = client.post("/api/v1/bots/test/chat", json={})
        assert response is not None
        assert response.status_code == 429
        assert int(response.headers["Retry-After"]) >= 1
        assert response.json() == {
            "detail": "Muitas solicitações em sequência. Aguarde alguns segundos antes de tentar novamente."
        }
        assert client.get("/health").json()["version"] == "1.8.0"
