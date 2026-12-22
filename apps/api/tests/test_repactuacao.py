from cotegov_api import bots as bots_module
from cotegov_api.main import app
from cotegov_api.repactuacao import compute_repactuacao
from fastapi.testclient import TestClient


client = TestClient(app)


def test_compute_repactuacao_exact_math():
    result = compute_repactuacao(
        "14/2026", "Fornecedor Exemplo", 25000.0, 12,
        "IPCA (IBGE)", 4.85, "01/2026",
    )
    assert result["newMonthlyValue"] == 26212.5
    assert result["monthlyDelta"] == 1212.5
    assert result["annualImpact"] == 14550.0
    assert result["remainingTermImpact"] == 14550.0


def test_repactuacao_masks_cpf_and_persists_auditable_draft(monkeypatch):
    async def no_db():
        return None

    monkeypatch.setattr(bots_module, "_get_db", no_db)
    cpf = "123.456.789-00"
    response = client.post(
        "/api/v1/bots/repactuacao/calculate",
        json={
            "contractNumber": "14/2026",
            "supplier": "Fornecedor Exemplo",
            "currentMonthlyValue": 25000.0,
            "remainingMonths": 12,
            "indexName": "IPCA (IBGE)",
            "adjustmentPercent": 4.85,
            "baseDate": "01/2026",
            "notes": f"Contato cadastrado sob CPF {cpf}",
        },
    )
    assert response.status_code == 200
    result = response.json()
    assert result["newMonthlyValue"] == 26212.5
    draft = result["draft"]
    assert cpf not in draft["body"]
    assert "[CPF OCULTADO - LGPD]" in draft["body"]
    assert "Art. 135" in draft["body"]
    assert "Art. 136" in draft["body"]
    assert draft["botId"] == "contratos"
    assert draft["botName"] == "Fiscal de contratos"
    assert draft["botTone"] == "blue"
    assert draft["status"] == "pendente"

    state = client.get("/api/v1/bots/state").json()
    assert any(item["id"] == draft["id"] for item in state["drafts"])
    assert any(item["category"] == "Repactuação A0" for item in state["audit"])

    exported = client.get(
        f"/api/v1/bots/drafts/{draft['id']}/export?format=docx"
    )
    assert exported.status_code == 200
    assert exported.content[:2] == b"PK"
