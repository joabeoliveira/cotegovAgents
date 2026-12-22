from fastapi.testclient import TestClient

from cotegov_api import bots, metrics
from cotegov_api.main import app


def test_governance_metrics_schema_and_review_counts(monkeypatch):
    async def memory_store():
        return None

    monkeypatch.setattr(bots, "_get_db", memory_store)
    monkeypatch.setattr(bots, "_MEMORY_DRAFTS", {})
    monkeypatch.setattr(bots, "_MEMORY_AUDIT", [])
    monkeypatch.setattr(metrics.metrics_collector, "_ai_usage", {})
    bots._MEMORY_DRAFTS["metrics-test-draft"] = {
        "id": "metrics-test-draft",
        "botName": "Pregoeiro",
        "orgUnit": "Compras",
        "status": "pendente",
    }
    client = TestClient(app)
    initial = client.get("/api/v1/metrics/governance")
    assert initial.status_code == 200
    body = initial.json()
    assert set(body) == {"generatedAt", "storage", "drafts", "governance", "byUnit", "byBot", "ai_usage"}
    assert body["storage"] == "memory"
    assert body["drafts"] == {
        "total": 1,
        "pendente": 1,
        "aprovado": 0,
        "ajuste": 0,
        "descartado": 0,
        "humanReviewRate": 0.0,
    }
    assert body["ai_usage"]["totals"] == {
        "calls": 1, "promptChars": 0, "responseChars": 0,
        "promptTokensEstimated": 0, "responseTokensEstimated": 0, "tokensEstimated": 0,
    }
    assert body["ai_usage"]["byAgent"][0]["botId"] == "Pregoeiro"

    approved = client.patch(
        "/api/v1/bots/drafts/metrics-test-draft", json={"status": "aprovado"}
    )
    assert approved.status_code == 200
    body = client.get("/api/v1/metrics/governance").json()
    assert body["drafts"]["total"] == 1
    assert body["drafts"]["aprovado"] == 1
    assert body["drafts"]["pendente"] == 0
    assert body["drafts"]["humanReviewRate"] == 100.0
    assert body["byUnit"] == [{"unit": "Compras", "drafts": 1, "approved": 1, "pending": 0}]
    assert body["byBot"] == [{"botName": "Pregoeiro", "drafts": 1, "approved": 1}]


def test_ai_usage_records_provider_agent_and_estimated_tokens(monkeypatch):
    monkeypatch.setattr(metrics.metrics_collector, "_ai_usage", {})
    metrics.metrics_collector.record_ai_usage("OpenAI", "gpt-4o-mini", "pregoeiro", 5, 9)
    body = TestClient(app).get("/api/v1/metrics/governance").json()["ai_usage"]
    assert body["totals"] == {
        "calls": 1, "promptChars": 5, "responseChars": 9,
        "promptTokensEstimated": 2, "responseTokensEstimated": 3, "tokensEstimated": 4,
    }
    assert body["byProvider"][0]["provider"] == "OpenAI"
    assert body["byAgent"][0]["botId"] == "pregoeiro"
