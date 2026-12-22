import json

import pytest
from fastapi.testclient import TestClient

from cotegov_api import ai_provider, auth, bots, metrics
from cotegov_api.main import app


@pytest.fixture(autouse=True)
def isolate_api_state(monkeypatch):
    async def no_db():
        return None

    async def active_state():
        return {"paused": False}

    monkeypatch.setattr(ai_provider, "_get_db", no_db)
    monkeypatch.setattr(bots, "_get_db", no_db)
    monkeypatch.setattr(auth, "_get_db", no_db)
    monkeypatch.setattr(ai_provider, "_MEMORY_AI_CONFIG", None)
    monkeypatch.setattr(bots, "_get_kill_switch_state", active_state)
    monkeypatch.setattr(metrics.metrics_collector, "_ai_usage", {})
    monkeypatch.setattr(metrics.metrics_collector, "_today_ai_calls", {})
    ai_provider._MEMORY_AI_VAULT.clear()
    bots._MEMORY_CONVERSATIONS.clear()
    bots._MEMORY_BOT_MEMORIES.clear()
    bots._MEMORY_AUDIT.clear()
    bots._MEMORY_DRAFTS.clear()
    auth._MEMORY_SESSIONS.clear()
    with TestClient(app) as client:
        client.cookies.clear()
        yield client
    ai_provider._MEMORY_AI_VAULT.clear()
    bots._MEMORY_CONVERSATIONS.clear()
    bots._MEMORY_BOT_MEMORIES.clear()
    bots._MEMORY_AUDIT.clear()
    auth._MEMORY_SESSIONS.clear()


def _events(raw_text: str) -> list[dict]:
    return [
        json.loads(line.removeprefix("data: "))
        for line in raw_text.splitlines()
        if line.startswith("data: ")
    ]


def test_ai_vault_put_get_delete_never_returns_plaintext_secret(isolate_api_state):
    client = isolate_api_state
    raw_key = "sk-regression-secret-1234567890"
    assert client.post(
        "/api/v1/auth/login",
        json={"email": "joabe@cotegov.gov.br", "password": "cotegov123"},
    ).status_code == 200

    saved = client.put(
        "/api/v1/bots/ai-vault/deepseek",
        json={"baseUrl": "https://api.deepseek.com/v1", "model": "deepseek-chat", "apiKey": raw_key, "setAsDefault": True},
    )
    assert saved.status_code == 200
    assert raw_key not in saved.text
    assert saved.json()["providers"][0]["apiKeyMask"] == "sk-reg••••7890"

    loaded = client.get("/api/v1/bots/ai-vault")
    assert loaded.status_code == 200
    assert raw_key not in loaded.text
    assert loaded.json()["providers"][0]["hasApiKey"] is True

    deleted = client.delete("/api/v1/bots/ai-vault/deepseek")
    assert deleted.status_code == 200
    assert deleted.json()["providers"] == []


def test_agent_memory_masks_cpf_and_supports_post_get_delete(isolate_api_state):
    client = isolate_api_state
    created = client.post(
        "/api/v1/bots/regression-agent/memories",
        json={"content": "Preferir tom formal para CPF 123.456.789-00"},
    )
    assert created.status_code == 200
    memory = created.json()["memory"]
    assert "123.456.789-00" not in memory["content"]
    assert "[CPF OCULTADO - LGPD]" in memory["content"]

    listed = client.get("/api/v1/bots/regression-agent/memories")
    assert listed.status_code == 200
    assert memory["id"] in [item["id"] for item in listed.json()["memories"]]

    deleted = client.delete(f"/api/v1/bots/regression-agent/memories/{memory['id']}")
    assert deleted.status_code == 200
    assert client.get("/api/v1/bots/regression-agent/memories").json()["memories"] == []


def test_conversation_threads_persist_per_bot(isolate_api_state):
    client = isolate_api_state
    threads = [{"id": "conv-v15", "title": "Triagem", "messages": [{"id": "m1", "role": "user", "content": "Organize os ofícios."}]}]
    saved = client.put("/api/v1/bots/conversations/regression-agent", json={"conversations": threads})
    assert saved.status_code == 200
    assert saved.json()["saved"] is True
    assert saved.json()["count"] == 1

    loaded = client.get("/api/v1/bots/conversations")
    assert loaded.status_code == 200
    assert loaded.json()["conversationsByBot"]["regression-agent"] == threads


def test_chat_stream_emits_stage_delta_and_done(isolate_api_state):
    response = isolate_api_state.post(
        "/api/v1/bots/regression-agent/chat/stream",
        json={"bot_name": "Agente de regressão", "bot_role": "Apoio administrativo", "prompt": "Prepare um checklist para revisão humana.", "provider_preset": "local"},
    )
    assert response.status_code == 200
    assert "text/event-stream" in response.headers["content-type"]
    events = _events(response.text)
    assert any(event.get("type") == "stage" for event in events)
    deltas = [event["text"] for event in events if event.get("type") == "delta"]
    done = [event for event in events if event.get("type") == "done"]
    assert deltas
    assert len(done) == 1
    assert "".join(deltas) == done[0]["structured"]["reply"]


def test_governance_metrics_report_environment_and_ai_usage(isolate_api_state):
    metrics.metrics_collector.record_ai_usage("OpenAI", "gpt-4o-mini", "regression-agent", 5, 9)
    response = isolate_api_state.get("/api/v1/metrics/governance")
    assert response.status_code == 200
    body = response.json()
    health = body["environment_health"]
    assert {"database_connected", "encryption_configured", "ai_vault_count", "ai_paused", "today_ai_calls"} <= health.keys()
    usage = body["ai_usage"]
    assert usage["totals"]["calls"] == 1
    assert usage["totals"]["tokensEstimated"] > 0
    assert usage["byProvider"][0]["provider"] == "OpenAI"
    assert usage["byAgent"][0]["botId"] == "regression-agent"
