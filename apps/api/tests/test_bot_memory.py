from fastapi.testclient import TestClient

from cotegov_api import bots
from cotegov_api.main import app

client = TestClient(app)


def test_bot_memory_create_list_delete_masks_cpf(monkeypatch):
    monkeypatch.setattr(bots, "_get_db", lambda: _none())

    created = client.post(
        "/api/v1/bots/mem-test/memories",
        json={"content": "Use tom formal para CPF 123.456.789-00"},
    )
    assert created.status_code == 200
    memory = created.json()["memory"]
    assert "123.456.789-00" not in memory["content"]
    assert "[CPF OCULTADO - LGPD]" in memory["content"]

    listed = client.get("/api/v1/bots/mem-test/memories")
    assert listed.status_code == 200
    assert memory["id"] in [item["id"] for item in listed.json()["memories"]]

    deleted = client.delete(f"/api/v1/bots/mem-test/memories/{memory['id']}")
    assert deleted.status_code == 200
    assert memory["id"] not in [item["id"] for item in client.get("/api/v1/bots/mem-test/memories").json()["memories"]]


async def _none():
    return None


def test_chat_receives_bot_memories(monkeypatch):
    async def no_db():
        return None

    async def fake_wiki(_prompt):
        return []

    captured = {}

    async def fake_agent(**kwargs):
        captured.update(kwargs)
        return {
            "reply": "Resposta", "classification": "Orientação", "targetQueue": "Revisão",
            "confidence": "alta", "abstentionNote": None, "sources": [],
            "draftTitle": "Título", "draftBody": "Texto", "providerUsed": "local_rules",
        }

    monkeypatch.setattr(bots, "_get_db", no_db)
    monkeypatch.setattr(bots, "search_wiki_sources_for_prompt", fake_wiki)
    monkeypatch.setattr(bots, "run_governed_agent", fake_agent)
    bots._MEMORY_BOT_MEMORIES[("GLOBAL", "mem-chat")] = [
        {"id": "m1", "org_unit": "GLOBAL", "bot_id": "mem-chat", "content": "Prefira frases curtas", "created_by": "tester", "created_at": "22/12/2026 00:00 UTC"}
    ]

    response = client.post("/api/v1/bots/mem-chat/chat", json={"prompt": "Explique a rotina de compras"})
    assert response.status_code == 200
    assert captured["memories"] == ["Prefira frases curtas"]
