from fastapi.testclient import TestClient

from cotegov_api import bots as bots_module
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
    async def fake_lookup(prompt: str):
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
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    tool_calls = body["structured"].get("toolCalls", [])
    assert len(tool_calls) == 1
    assert tool_calls[0]["tool"] == "PNCP · API Pública"
    assert tool_calls[0]["status"] == "ok"
    assert "confirmar no edital/portal oficial" in body["draft"]["body"].lower()

    state_resp = client.get("/api/v1/bots/state")
    assert state_resp.status_code == 200
    categories = [e["category"] for e in state_resp.json()["audit"]]
    assert "Consulta Pública A0" in categories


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
