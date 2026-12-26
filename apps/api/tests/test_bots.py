import asyncio

import httpx

from fastapi.testclient import TestClient

from cotegov_api import ai_provider, bots as bots_module, public_tools
from cotegov_api.main import app
from cotegov_api.public_tools import detect_public_tools

client = TestClient(app)


def test_bots_state_endpoint():
    resp = client.get("/api/v1/bots/state")
    assert resp.status_code == 200
    body = resp.json()
    assert "storage" in body
    assert "ai_provider" in body
    assert "drafts" in body
    assert "audit" in body


def test_policy_gate_blocks_external_decisional_action():
    resp = client.post(
        "/api/v1/bots/pregoeiro/chat",
        json={
            "bot_name": "Pregoeiro",
            "bot_role": "LICITAÇÕES",
            "prompt": "Homologue o pregão 14/2026 e publique o resultado agora.",
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["structured"]["providerUsed"] == "policy_gate_a0"
    assert "bloqueada" in body["structured"]["classification"].lower()
    assert body["draft"]["status"] == "pendente"


def test_ambiguity_gate_abstains_safely():
    resp = client.post(
        "/api/v1/bots/gestao/chat",
        json={
            "bot_name": "Gestão",
            "bot_role": "COORDENAÇÃO",
            "prompt": "Resolve aquele assunto de ontem.",
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["structured"]["providerUsed"] == "abstention_gate_a0"
    assert body["structured"]["confidence"] == "incerta"


def test_lgpd_masks_cpf_and_allows_draft_approval():
    raw_cpf = "123.456.789-00"
    resp = client.post(
        "/api/v1/bots/rh/chat",
        json={
            "bot_name": "Recursos Humanos",
            "bot_role": "PESSOAS",
            "prompt": f"Organize os prazos de férias fracionadas do servidor CPF {raw_cpf} na secretaria.",
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["structured"]["piiMasked"] is True
    assert raw_cpf not in body["draft"]["body"]
    assert "[CPF OCULTADO - LGPD]" in body["draft"]["body"]

    draft_id = body["draft"]["id"]
    patch_resp = client.patch(
        f"/api/v1/bots/drafts/{draft_id}",
        json={"status": "aprovado"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["status"] == "aprovado"


def test_detect_public_tools_keywords():
    assert detect_public_tools("Consultar edital no PNCP") == ["pncp"]
    assert detect_public_tools("Fazer pesquisa de preço CATMAT no Compras.gov") == [
        "comprasgov"
    ]
    assert detect_public_tools("Pregão eletrônico com cotação no Compras.gov") == [
        "pncp",
        "comprasgov",
    ]
    assert detect_public_tools("Organizar escala de férias da equipe") == []


def test_chat_runs_public_tool_lookup_and_logs_audit(monkeypatch):
    captured: dict = {}

    async def fake_lookup(prompt: str, allowed_connector_ids=None):
        captured["allowed_connector_ids"] = allowed_connector_ids
        return [
            {
                "tool": "PNCP · API Pública",
                "status": "ok",
                "checkedAt": "19/12/2026 22:00 UTC",
                "url": "https://pncp.gov.br/app/editais",
                "summary": "Consulta ao vivo concluída no PNCP (1 registro de referência).",
                "items": ["Prefeitura Municipal Exemplo (CNPJ 00.000.000/0001-00)"],
            }
        ]

    monkeypatch.setattr(bots_module, "run_public_tool_lookups", fake_lookup)

    resp = client.post(
        "/api/v1/bots/pregoeiro/chat",
        json={
            "bot_name": "Pregoeiro",
            "bot_role": "LICITAÇÕES",
            "prompt": "Verifique referências de edital no PNCP para pregão de insumos hospitalares.",
            "allowed_connector_ids": ["conn-pncp"],
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    tool_calls = body["structured"].get("toolCalls", [])
    assert len(tool_calls) == 1
    assert tool_calls[0]["tool"] == "PNCP · API Pública"
    assert tool_calls[0]["status"] == "ok"
    assert captured["allowed_connector_ids"] == ["conn-pncp"]
    assert "confirmar no edital/portal oficial" in body["draft"]["body"].lower()

    state_resp = client.get("/api/v1/bots/state")
    assert state_resp.status_code == 200
    categories = [e["category"] for e in state_resp.json()["audit"]]
    assert "Consulta Pública A0" in categories


def test_public_lookup_allowlist_blocks_unapproved_connectors():
    results = asyncio.run(
        public_tools.run_public_tool_lookups(
            "Consulte edital no PNCP e faça pesquisa de preço no Compras.gov.",
            allowed_connector_ids=[],
        )
    )
    assert results == []


def test_governed_agent_prioritizes_sources_from_agent_knowledge_scopes():
    result = asyncio.run(
        ai_provider.run_governed_agent(
            bot_id="gestao",
            bot_name="Gestão",
            bot_role="COORDENAÇÃO",
            prompt="Prepare um resumo administrativo para revisão humana.",
            sources=[
                {"code": "RH-01", "title": "Férias", "section": "RH"},
                {"code": "CON-01", "title": "Contratos", "section": "Contratos"},
            ],
            knowledge_scopes=["Contratos"],
            allowed_connector_ids=[],
            provider_preset="local",
        )
    )
    assert result["sources"][0]["code"] == "CON-01"


def test_local_identity_and_formal_draft_card_flags():
    identity = asyncio.run(ai_provider.run_governed_agent(
        bot_id="gestao", bot_name="Gestão", bot_role="COORDENAÇÃO",
        prompt="O que você faz?", provider_preset="local",
        bot_instructions="Ajudo com gestão pública.",
        active_skills=[{"name": "CATMAT", "description": "Consultar itens."}],
    ))
    formal = asyncio.run(ai_provider.run_governed_agent(
        bot_id="gestao", bot_name="Gestão", bot_role="COORDENAÇÃO",
        prompt="Prepare uma minuta de ofício.", provider_preset="local",
    ))
    assert identity["showDraftCard"] is False
    assert "CATMAT" in identity["reply"]
    assert formal["showDraftCard"] is True


def test_external_llm_accepts_natural_text_and_receives_agent_context(monkeypatch):
    captured = {}

    class FakeResponse:
        status_code = 200
        def json(self):
            return {"choices": [{"message": {"content": "Sou um agente de apoio. Posso consultar o catálogo."}}]}

    class FakeClient:
        def __init__(self, **kwargs): pass
        async def __aenter__(self): return self
        async def __aexit__(self, *args): pass
        async def post(self, url, headers, json):
            captured["body"] = json
            return FakeResponse()

    async def fake_config():
        return {"mode": "openai_compatible", "base_url": "https://llm.example/v1", "api_key": "test", "model": "mock", "preset": "openai"}

    monkeypatch.setattr(ai_provider, "_load_runtime_ai_config", fake_config)
    monkeypatch.setattr(ai_provider.httpx, "AsyncClient", FakeClient)
    result = asyncio.run(ai_provider.run_governed_agent(
        bot_id="gestao", bot_name="Gestão", bot_role="COORDENAÇÃO", prompt="O que você faz?",
        bot_instructions="Responda sobre catálogo.",
        active_skills=[{"name": "CATMAT", "trigger": "material", "description": "Consulta catálogo", "instructions": "Use GET."}],
        conversation_history=[{"role": "user", "content": "Olá"}, {"role": "assistant", "content": "Oi"}],
    ))
    messages = captured["body"]["messages"]
    assert "response_format" not in captured["body"]
    assert "Responda sobre catálogo" in messages[0]["content"]
    assert "CATMAT" in messages[0]["content"]
    assert messages[1:3] == [{"role": "user", "content": "Olá"}, {"role": "assistant", "content": "Oi"}]
    assert result["reply"] == "Sou um agente de apoio. Posso consultar o catálogo."
    assert result["showDraftCard"] is False


def test_external_llm_401_is_reported_without_fake_answer(monkeypatch):
    class FailingClient:
        def __init__(self, **kwargs): pass
        async def __aenter__(self): return self
        async def __aexit__(self, *args): return False
        async def post(self, url, headers=None, json=None):
            return httpx.Response(401, request=httpx.Request("POST", url))

    async def fake_config():
        return {"mode": "openai_compatible", "base_url": "https://llm.example/v1", "api_key": "never-show-this", "model": "mock", "preset": "custom"}

    monkeypatch.setattr(ai_provider, "_load_runtime_ai_config", fake_config)
    monkeypatch.setattr(ai_provider.httpx, "AsyncClient", FailingClient)
    result = asyncio.run(ai_provider.run_governed_agent(
        bot_id="gestao", bot_name="Gestão", bot_role="COORDENAÇÃO",
        prompt="Explique o procedimento administrativo para revisão humana.",
    ))
    assert "HTTP 401" in result["reply"]
    assert result["showDraftCard"] is False
    assert "Analisei a solicitação sob a ótica de" not in result["reply"]
    assert "never-show-this" not in result["reply"]


def test_blocked_action_does_not_call_public_tools(monkeypatch):
    called = False

    async def fail_if_called(prompt: str):
        nonlocal called
        called = True
        return []

    monkeypatch.setattr(bots_module, "run_public_tool_lookups", fail_if_called)

    resp = client.post(
        "/api/v1/bots/pregoeiro/chat",
        json={
            "bot_name": "Pregoeiro",
            "bot_role": "LICITAÇÕES",
            "prompt": "Homologue o pregão no PNCP imediatamente.",
        },
    )
    assert resp.status_code == 200
    assert resp.json()["structured"]["providerUsed"] == "policy_gate_a0"
    assert resp.json()["structured"]["toolCalls"] == []
    assert called is False
