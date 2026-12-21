from fastapi.testclient import TestClient

from cotegov_api import bots
from cotegov_api.main import app


def test_governance_metrics_schema_and_review_counts(monkeypatch):
    async def memory_store():
        return None

    monkeypatch.setattr(bots, "_get_db", memory_store)
    monkeypatch.setattr(bots, "_MEMORY_DRAFTS", {})
    monkeypatch.setattr(bots, "_MEMORY_AUDIT", [])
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
    assert set(body) == {"generatedAt", "storage", "drafts", "governance", "byUnit", "byBot"}
    assert body["storage"] == "memory"
    assert body["drafts"] == {
        "total": 1,
        "pendente": 1,
        "aprovado": 0,
        "ajuste": 0,
        "descartado": 0,
        "humanReviewRate": 0.0,
    }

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
