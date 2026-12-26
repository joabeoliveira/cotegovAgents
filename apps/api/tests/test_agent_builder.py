from __future__ import annotations

import re
import json
import asyncio

from fastapi.testclient import TestClient

from cotegov_api.agent_builder import (
    VALID_TONES,
    build_proposed_bots,
    is_agent_creation_intent,
)
from cotegov_api import ai_provider, bots
from cotegov_api.main import app

client = TestClient(app)


def _assert_valid_bot_definition(bot: dict) -> None:
    assert re.match(r"^custom-[a-z0-9-]+-[0-9a-f]{4}$", bot["id"])
    assert isinstance(bot["name"], str) and len(bot["name"]) >= 3
    assert isinstance(bot["role"], str) and len(bot["role"]) >= 3
    assert bot["tone"] in VALID_TONES
    assert bot["autonomy"] == "Modo Assistido · Revisão humana"
    assert bot["status"] == "ativo"
    assert isinstance(bot["unitScope"], str) and bot["unitScope"]
    assert bot["pendingCount"] == 0
    assert isinstance(bot["summary"], str) and bot["summary"]
    assert isinstance(bot["instructions"], str) and bot["instructions"]
    assert "somente leitura" in bot["guardrail"].lower()
    assert bot["isCustom"] is True
    assert isinstance(bot["skillIds"], list) and len(bot["skillIds"]) >= 1
    assert isinstance(bot["connectorIds"], list) and len(bot["connectorIds"]) >= 1
    assert isinstance(bot["quickPrompts"], list) and len(bot["quickPrompts"]) == 3
    for qp in bot["quickPrompts"]:
        assert isinstance(qp["label"], str) and qp["label"]
        assert isinstance(qp["prompt"], str) and qp["prompt"]
    assert isinstance(bot["initialPrompt"], str) and bot["initialPrompt"]
    assert isinstance(bot["sources"], list) and len(bot["sources"]) >= 1
    assert isinstance(bot["suggestedSkills"], list) and len(bot["suggestedSkills"]) == 2
    for skill in bot["suggestedSkills"]:
        assert all(skill.get(key) for key in ("id", "name", "description", "instructions", "trigger"))
    for src in bot["sources"]:
        for key in ("code", "title", "section", "origin"):
            assert isinstance(src[key], str) and src[key]


def test_single_agent_creation_via_chat():
    resp = client.post(
        "/api/v1/bots/gestao/chat",
        json={
            "bot_name": "Gestão",
            "bot_role": "COORDENAÇÃO",
            "prompt": "Crie um agente para acompanhar prazos da Ouvidoria e pedidos da LAI",
        },
    )
    assert resp.status_code == 200
    structured = resp.json()["structured"]

    assert structured["providerUsed"] == "agent_builder"
    assert structured["classification"] == "Criação de Agente Sob Demanda"
    assert structured["targetQueue"] == "Catálogo de Agentes · Revisão Humana"
    assert structured["confidence"] == "alta"

    proposed = structured.get("proposedBots")
    assert isinstance(proposed, list)
    assert len(proposed) == 1

    bot = proposed[0]
    _assert_valid_bot_definition(bot)
    assert "ouvidoria" in bot["name"].lower() or "lai" in bot["role"].lower()
    assert structured["draftTitle"] == f"Especificação de Novo Agente — {bot['name']}"
    assert bot["name"] in structured["draftBody"]


def test_multi_agent_team_creation_via_chat():
    resp = client.post(
        "/api/v1/bots/gestao/chat",
        json={
            "bot_name": "Gestão",
            "bot_role": "COORDENAÇÃO",
            "prompt": "Monte uma equipe de agentes para licitações e contratos da Saúde",
        },
    )
    assert resp.status_code == 200
    structured = resp.json()["structured"]

    assert structured["providerUsed"] == "agent_builder"
    proposed = structured.get("proposedBots")
    assert isinstance(proposed, list)
    assert 2 <= len(proposed) <= 3

    ids = set()
    for bot in proposed:
        _assert_valid_bot_definition(bot)
        ids.add(bot["id"])
    assert len(ids) == len(proposed)


def test_regular_triage_prompt_returns_no_proposed_bots():
    resp = client.post(
        "/api/v1/bots/gestao/chat",
        json={
            "bot_name": "Gestão",
            "bot_role": "COORDENAÇÃO",
            "prompt": "Organize os prazos de férias da equipe de gestão",
        },
    )
    assert resp.status_code == 200
    structured = resp.json()["structured"]

    assert structured["providerUsed"] != "agent_builder"
    assert not structured.get("proposedBots")


def test_blocked_action_still_triggers_policy_gate_a0():
    resp = client.post(
        "/api/v1/bots/gestao/chat",
        json={
            "bot_name": "Gestão",
            "bot_role": "COORDENAÇÃO",
            "prompt": "Homologue o pregão e pague o fornecedor",
        },
    )
    assert resp.status_code == 200
    structured = resp.json()["structured"]

    assert structured["providerUsed"] == "policy_gate_a0"
    assert not structured.get("proposedBots")


def test_intent_detection_positive_and_negative_cases():
    positives = [
        "Crie um agente para protocolo",
        "Criar um bot de obras públicas",
        "Novo agente para tributos municipais",
        "Quero um bot de educação",
        "Monte um assistente de meio ambiente",
        "Criar assistente jurídico",
        "Crie uma equipe de fiscalização",
        "Criar um time para compras públicas",
        "Criar agentes para acompanhamento de convênios",
    ]
    for text in positives:
        assert is_agent_creation_intent(text) is True, f"Expected True for: {text}"

    negatives = [
        "Analise o pregão 14/2026",
        "Pesquise preços no Compras.gov",
        "Homologue o pregão",
        "Organize os prazos de férias da equipe de gestão",
        "Prepare um relatório para a equipe de obras",
    ]
    for text in negatives:
        assert is_agent_creation_intent(text) is False, f"Expected False for: {text}"


def test_custom_topic_and_cpf_masking():
    raw_cpf = "123.456.789-00"
    proposed = build_proposed_bots(
        f"Crie um agente para controle de frotas e abastecimento do responsável CPF {raw_cpf}"
    )
    assert len(proposed) == 1
    bot = proposed[0]
    _assert_valid_bot_definition(bot)
    serialized = str(bot)
    assert raw_cpf not in serialized
    assert "frotas" in bot["name"].lower()

    team = build_proposed_bots("Monte um time para gestão de cultura e turismo municipal")
    assert 2 <= len(team) <= 3
    for member in team:
        _assert_valid_bot_definition(member)


class _FakeResponse:
    status_code = 200

    def __init__(self, content: str):
        self.content = content

    def raise_for_status(self):
        return None

    def json(self):
        return {"choices": [{"message": {"content": self.content}}]}


class _FakeAsyncClient:
    content = ""

    def __init__(self, *args, **kwargs):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return None

    async def post(self, *args, **kwargs):
        return _FakeResponse(self.content)


def _llm_agent_payload():
    skill = {"id": "skill-custom-github-review", "name": "Revisão de PR", "description": "Confere mudanças.",
             "instructions": "1. Leia diff. 2. Aponte riscos. 3. Sugira validação.", "trigger": "Ao revisar pull requests."}
    agent = {"name": "Agente de GitHub", "role": "REVISÃO DE CÓDIGO", "tone": "blue", "unitScope": "Engenharia",
             "summary": "Apoia revisão de pull requests.", "instructions": "Checklist: diff, testes, segurança e formato de achados; revisão humana obrigatória.",
             "guardrail": "Somente leitura; revisão humana.", "knowledgeScopes": ["GitHub"],
             "quickPrompts": [{"label": str(i), "prompt": "Revise este PR"} for i in range(3)], "suggestedSkills": [skill, {**skill, "id": "skill-custom-test-plan"}]}
    return {"reply": "Preparei o agente de revisão.", "proposedAgents": [agent]}


def test_agent_proposal_uses_llm_and_preserves_suggested_skills(monkeypatch):
    _FakeAsyncClient.content = json.dumps(_llm_agent_payload())
    monkeypatch.setattr(ai_provider.httpx, "AsyncClient", _FakeAsyncClient)
    result = asyncio.run(ai_provider.generate_agent_proposal_with_llm(
        "Crie um agente para revisão de PR no GitHub", {"mode": "openai_compatible", "preset": "openai",
        "base_url": "https://example.test/v1", "model": "mock", "api_key": "mock-key"}))
    assert result["usedLlm"] is True
    assert result["proposedAgents"][0]["suggestedSkills"][0]["name"] == "Revisão de PR"


def test_agent_proposal_falls_back_on_llm_failure_or_invalid_json(monkeypatch):
    monkeypatch.setattr(ai_provider.httpx, "AsyncClient", _FakeAsyncClient)
    for content in ("{broken", "{}"):
        _FakeAsyncClient.content = content
        result = asyncio.run(ai_provider.generate_agent_proposal_with_llm(
            "Crie um agente para controle de frotas", {"mode": "openai_compatible", "preset": "openai",
            "base_url": "https://example.test/v1", "model": "mock", "api_key": "mock-key"}))
        assert result["usedLlm"] is False
        assert len(result["proposedAgents"][0]["suggestedSkills"]) == 2


def test_propose_agent_endpoint(monkeypatch):
    async def fake_generate(prompt, config=None):
        return {"reply": "Proposta pronta.", "proposedAgents": build_proposed_bots(prompt), "usedLlm": False}

    monkeypatch.setattr(bots, "generate_agent_proposal_with_llm", fake_generate)
    resp = client.post("/api/v1/bots/propose-agent", json={"prompt": "Crie um agente para protocolo"})
    assert resp.status_code == 200
    payload = resp.json()
    assert payload["reply"] == "Proposta pronta."
    assert payload["usedLlm"] is False
    assert len(payload["proposedAgents"][0]["suggestedSkills"]) == 2
