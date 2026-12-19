from fastapi.testclient import TestClient

from cotegov_api.main import app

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
