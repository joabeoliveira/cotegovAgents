import json

import pytest
from fastapi.testclient import TestClient

from cotegov_api import ai_provider, auth as auth_module, bots as bots_module
from cotegov_api.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def isolate_memory_stores(monkeypatch):
    async def no_db():
        return None

    monkeypatch.setattr(ai_provider, "_get_db", no_db)
    monkeypatch.setattr(bots_module, "_get_db", no_db)
    monkeypatch.setattr(auth_module, "_get_db", no_db)
    monkeypatch.setattr(ai_provider, "_MEMORY_AI_CONFIG", None)
    ai_provider._MEMORY_AI_VAULT.clear()
    bots_module._MEMORY_AUDIT.clear()
    bots_module._MEMORY_DRAFTS.clear()
    bots_module._MEMORY_CONVERSATIONS.clear()
    bots_module._MEMORY_KILL_SWITCH.clear()
    bots_module._MEMORY_KILL_SWITCH.update(
        {"paused": False, "reason": "", "updatedAt": "", "updatedBy": ""}
    )
    auth_module._MEMORY_SESSIONS.clear()
    client.cookies.clear()
    yield
    bots_module._MEMORY_KILL_SWITCH.clear()
    bots_module._MEMORY_KILL_SWITCH.update(
        {"paused": False, "reason": "", "updatedAt": "", "updatedBy": ""}
    )
    bots_module._MEMORY_CONVERSATIONS.clear()
    ai_provider._MEMORY_AI_VAULT.clear()
    auth_module._MEMORY_SESSIONS.clear()
    client.cookies.clear()


def _parse_sse_events(raw_text: str) -> list[dict]:
    events: list[dict] = []
    for line in raw_text.splitlines():
        if line.startswith("data: "):
            events.append(json.loads(line[len("data: "):]))
    return events


def test_ai_vault_put_get_delete_and_rbac():
    raw_key = "sk-deepseek-vault-route-9876543210"

    # 1. Non-admin (Pregoeira) is blocked with 403 on PUT and DELETE
    login_non_admin = client.post(
        "/api/v1/auth/login",
        json={"email": "ana.paula@cotegov.gov.br", "password": "cotegov123"},
    )
    assert login_non_admin.status_code == 200

    put_forbidden = client.put(
        "/api/v1/bots/ai-vault/deepseek",
        json={
            "baseUrl": "https://api.deepseek.com/v1",
            "model": "deepseek-chat",
            "apiKey": raw_key,
            "setAsDefault": True,
        },
    )
    assert put_forbidden.status_code == 403

    del_forbidden = client.delete("/api/v1/bots/ai-vault/deepseek")
    assert del_forbidden.status_code == 403

    # 2. Admin can PUT, GET, and DELETE without exposing raw API keys
    login_admin = client.post(
        "/api/v1/auth/login",
        json={"email": "joabe@cotegov.gov.br", "password": "cotegov123"},
    )
    assert login_admin.status_code == 200

    put_resp = client.put(
        "/api/v1/bots/ai-vault/deepseek",
        json={
            "baseUrl": "https://api.deepseek.com/v1",
            "model": "deepseek-chat",
            "apiKey": raw_key,
            "setAsDefault": True,
        },
    )
    assert put_resp.status_code == 200
    assert raw_key not in put_resp.text
    put_body = put_resp.json()
    assert put_body["defaultPreset"] == "deepseek"
    assert len(put_body["providers"]) == 1
    assert put_body["providers"][0]["preset"] == "deepseek"
    assert put_body["providers"][0]["hasApiKey"] is True
    assert put_body["providers"][0]["apiKeyMask"] == "sk-dee••••3210"

    get_resp = client.get("/api/v1/bots/ai-vault")
    assert get_resp.status_code == 200
    assert raw_key not in get_resp.text
    assert get_resp.json()["providers"][0]["preset"] == "deepseek"

    # Audit trail records "Provedor de IA" without leaking raw secret
    assert any(e["category"] == "Provedor de IA" for e in bots_module._MEMORY_AUDIT)
    for event in bots_module._MEMORY_AUDIT:
        assert raw_key not in event["summary"]

    del_resp = client.delete("/api/v1/bots/ai-vault/deepseek")
    assert del_resp.status_code == 200
    assert del_resp.json()["providers"] == []
    assert any(
        e["category"] == "Provedor de IA" and "removido" in e["summary"].lower()
        for e in bots_module._MEMORY_AUDIT
    )


def test_bot_conversations_put_and_get_persists_threads():
    sample_threads = [
        {
            "id": "conv-1",
            "title": "Triagem inicial de ofícios",
            "updatedAt": "22/12/2026 20:00",
            "messages": [
                {"id": "m1", "role": "user", "content": "Organize os ofícios pendentes."},
                {"id": "m2", "role": "assistant", "content": "Rascunho preparado para revisão."},
            ],
        }
    ]

    put_resp = client.put(
        "/api/v1/bots/conversations/gestao",
        json={"conversations": sample_threads},
    )
    assert put_resp.status_code == 200
    put_body = put_resp.json()
    assert put_body["saved"] is True
    assert put_body["storage"] == "memory"
    assert put_body["orgUnit"] == "GLOBAL"
    assert put_body["botId"] == "gestao"
    assert put_body["count"] == 1

    get_resp = client.get("/api/v1/bots/conversations")
    assert get_resp.status_code == 200
    get_body = get_resp.json()
    assert get_body["storage"] == "memory"
    assert get_body["orgUnit"] == "GLOBAL"
    assert get_body["conversationsByBot"]["gestao"] == sample_threads


def test_chat_stream_emits_stages_and_final_done_event():
    resp = client.post(
        "/api/v1/bots/gestao/chat/stream",
        json={
            "bot_name": "Gestão",
            "bot_role": "COORDENAÇÃO",
            "prompt": "Organize a pauta semanal da secretaria de gestão para revisão.",
            "provider_preset": "local",
        },
    )
    assert resp.status_code == 200
    assert "text/event-stream" in resp.headers.get("content-type", "")

    events = _parse_sse_events(resp.text)
    stage_events = [e for e in events if e.get("type") == "stage"]
    delta_events = [e for e in events if e.get("type") == "delta"]
    done_events = [e for e in events if e.get("type") == "done"]

    assert len(stage_events) >= 1
    assert delta_events
    assert "".join(e["text"] for e in delta_events) == next(e for e in events if e.get("type") == "done")["structured"]["reply"]
    assert len(done_events) == 1
    final = done_events[0]
    assert "structured" in final
    assert "draft" in final
    assert final["draft"]["status"] == "pendente"
    assert final["draft"]["id"] in bots_module._MEMORY_DRAFTS


def test_chat_stream_forwards_per_bot_llm_override_and_respects_kill_switch(monkeypatch):
    captured: dict = {}

    async def fake_run_agent(**kwargs):
        captured.update(kwargs)
        return {
            "reply": "Resposta simulada com override.",
            "classification": "Triagem · Teste",
            "targetQueue": "Gestão · Revisão",
            "confidence": "alta",
            "sources": [],
            "draftTitle": "Rascunho teste",
            "draftBody": "Corpo do rascunho teste.",
            "providerUsed": "ai:deepseek-reasoner",
            "piiMasked": False,
        }

    monkeypatch.setattr(bots_module, "run_governed_agent", fake_run_agent)

    resp = client.post(
        "/api/v1/bots/gestao/chat/stream",
        json={
            "bot_name": "Gestão",
            "bot_role": "COORDENAÇÃO",
            "prompt": "Prepare checklist para reunião administrativa.",
            "provider_preset": "deepseek",
            "model_override": "deepseek-reasoner",
            "knowledge_scopes": ["Contratos"],
            "allowed_connector_ids": ["conn-pncp"],
        },
    )
    assert resp.status_code == 200
    assert captured["provider_preset"] == "deepseek"
    assert captured["model_override"] == "deepseek-reasoner"
    assert captured["knowledge_scopes"] == ["Contratos"]
    assert captured["allowed_connector_ids"] == ["conn-pncp"]

    # Now activate Kill-Switch A0 and verify stream pauses and persists paused draft
    bots_module._MEMORY_KILL_SWITCH.update(
        {"paused": True, "reason": "Manutenção preventiva", "updatedAt": "agora", "updatedBy": "Admin"}
    )
    paused_resp = client.post(
        "/api/v1/bots/gestao/chat/stream",
        json={
            "bot_name": "Gestão",
            "bot_role": "COORDENAÇÃO",
            "prompt": "Prepare outro checklist.",
        },
    )
    assert paused_resp.status_code == 200
    events = _parse_sse_events(paused_resp.text)
    done_events = [e for e in events if e.get("type") == "done"]
    assert len(done_events) == 1
    assert done_events[0]["structured"]["providerUsed"] == "kill_switch_a0"
    assert done_events[0]["draft"]["id"] in bots_module._MEMORY_DRAFTS
