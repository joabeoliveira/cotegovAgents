from fastapi.testclient import TestClient

from cotegov_api.main import app

client = TestClient(app)


def test_homogeneous_quotes_recommend_sanitized_mean():
    response = client.post(
        "/api/v1/procurement/price-map",
        json={
            "itemDescription": "Papel A4",
            "unit": "RESMA",
            "quantity": 10,
            "quotes": [
                {"supplier": "Fornecedor A", "unitPrice": 20},
                {"supplier": "Fornecedor B", "unitPrice": 21},
                {"supplier": "Fornecedor C", "unitPrice": 22},
            ],
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["stats"]["cvPercent"] <= 25
    assert body["stats"]["recommendedMethod"].startswith("Média Saneada")
    assert body["outliers"] == []


def test_outlier_recommends_median_persists_exportable_draft_and_audits():
    response = client.post(
        "/api/v1/procurement/price-map",
        json={
            "itemDescription": "Cadeira ergonômica",
            "quantity": 10,
            "quotes": [
                {"supplier": "Fornecedor A", "unitPrice": 100},
                {"supplier": "Fornecedor B", "unitPrice": 110},
                {"supplier": "Fornecedor C", "unitPrice": 200},
            ],
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["stats"]["recommendedMethod"].startswith("Mediana")
    assert len(body["outliers"]) == 1
    assert body["outliers"][0]["supplier"] == "Fornecedor C"
    exported = client.get(
        f"/api/v1/bots/drafts/{body['draft']['id']}/export?format=docx"
    )
    assert exported.status_code == 200
    assert exported.content.startswith(b"PK")
    audit = client.get("/api/v1/bots/state").json()["audit"]
    assert any(event["category"] == "Mapa de Preços A0" for event in audit)
