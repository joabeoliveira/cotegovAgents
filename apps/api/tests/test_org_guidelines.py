import asyncio

from fastapi.testclient import TestClient

from cotegov_api import ai_provider, bots
from cotegov_api.main import app

client = TestClient(app)


def _login(email: str) -> TestClient:
    session = TestClient(app)
    response = session.post("/api/v1/auth/login", json={"email": email, "password": "cotegov123"})
    assert response.status_code == 200
    return session


def test_org_guidelines_get_put_masks_cpf_and_audits():
    admin = _login("joabe@cotegov.gov.br")
    raw_cpf = "123.456.789-00"
    saved = admin.put("/api/v1/bots/org-guidelines", json={
        "guidelines_text": f"Use assinatura institucional. CPF {raw_cpf}"
    })
    assert saved.status_code == 200
    data = saved.json()
    assert data["org_unit"] == "Secretaria de Gestão Pública"
    assert raw_cpf not in data["guidelines_text"]
    assert "[CPF OCULTADO - LGPD]" in data["guidelines_text"]
    assert data["updated_by"] == "Joabe Oliveira"
    assert admin.get("/api/v1/bots/org-guidelines").json() == data

    reader = _login("ana.paula@cotegov.gov.br")
    assert reader.put("/api/v1/bots/org-guidelines", json={"guidelines_text": "Sem permissão"}).status_code == 403


def test_org_guidelines_rejects_over_limit():
    admin = _login("joabe@cotegov.gov.br")
    response = admin.put("/api/v1/bots/org-guidelines", json={"guidelines_text": "x" * 3001})
    assert response.status_code == 422


def test_guidelines_are_injected_into_ai_system_context(monkeypatch):
    captured = {}

    async def fake_config():
        return {"mode": "openai_compatible", "preset": "custom", "base_url": "https://example.test/v1", "model": "test", "api_key": "test-key"}

    class FakeResponse:
        status_code = 200

        def json(self):
            return {"choices": [{"message": {"content": '{"reply":"Ok","classification":"Informação","targetQueue":"Revisão","confidence":"alta","draftTitle":"Resumo","draftBody":"Texto"}'}}]}

    class FakeClient:
        def __init__(self, **kwargs): pass
        async def __aenter__(self): return self
        async def __aexit__(self, *args): return None
        async def post(self, url, *, headers, json):
            captured["system"] = json["messages"][0]["content"]
            return FakeResponse()

    monkeypatch.setattr(ai_provider, "_load_runtime_ai_config", fake_config)
    monkeypatch.setattr(ai_provider.httpx, "AsyncClient", FakeClient)
    asyncio.run(ai_provider.run_governed_agent(
        bot_id="gestao", bot_name="Gestão", bot_role="COORDENAÇÃO",
        prompt="Prepare um resumo objetivo para revisão humana.",
        org_guidelines="Use linguagem simples e assinatura institucional.",
    ))
    assert "Diretrizes oficiais da unidade (válidas para todos os agentes)" in captured["system"]
    assert "Use linguagem simples e assinatura institucional." in captured["system"]
