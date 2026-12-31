from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from cotegov_api import bots
from cotegov_api.main import app
from cotegov_api.metrics import metrics_collector

client = TestClient(app)


def _reset_catalog_and_metrics() -> None:
    bots._MEMORY_CATALOG.clear()
    with metrics_collector._lock:
        metrics_collector._ai_usage.clear()


def test_catalog_persists_and_prunes_trashed_bots() -> None:
    _reset_catalog_and_metrics()
    recent_ts = (datetime.now(timezone.utc) - timedelta(days=2)).isoformat()
    expired_ts = (datetime.now(timezone.utc) - timedelta(days=35)).isoformat()

    put_resp = client.put(
        "/api/v1/bots/catalog",
        json={
            "bots": [{"id": "bot-ativo", "name": "Ativo", "role": "GESTÃO"}],
            "skills": [],
            "routines": [],
            "trashedBots": [
                {"bot": {"id": "bot-recente", "name": "Recente"}, "deletedAt": recent_ts},
                {"bot": {"id": "bot-expirado", "name": "Expirado"}, "deletedAt": expired_ts},
            ],
        },
    )
    assert put_resp.status_code == 200
    assert put_resp.json()["saved"] is True

    get_resp = client.get("/api/v1/bots/catalog")
    assert get_resp.status_code == 200
    data = get_resp.json()
    trashed_ids = [entry["bot"]["id"] for entry in data["trashedBots"]]
    assert trashed_ids == ["bot-recente"]


def test_visibility_scope_gestores_blocks_non_manager_and_allows_admin() -> None:
    _reset_catalog_and_metrics()
    # Save a manager-only bot in GLOBAL catalog
    client.put(
        "/api/v1/bots/catalog",
        json={
            "bots": [
                {
                    "id": "bot-gestor",
                    "name": "Assessor da Chefia",
                    "role": "GESTÃO",
                    "visibilityScope": "gestores",
                }
            ],
            "skills": [],
            "routines": [],
            "trashedBots": [],
        },
    )

    # Log in as non-manager (Revisor Humano)
    revisor_client = TestClient(app)
    login_rev = revisor_client.post(
        "/api/v1/auth/login",
        json={"email": "ana.paula@cotegov.gov.br", "password": "cotegov123"},
    )
    assert login_rev.status_code == 200

    blocked = revisor_client.post(
        "/api/v1/bots/bot-gestor/chat",
        json={"bot_name": "Assessor da Chefia", "prompt": "Resumo do dia"},
    )
    assert blocked.status_code == 403
    assert "gestores" in blocked.json()["detail"].lower()

    # Log in as Admin / Coordenação
    admin_client = TestClient(app)
    login_adm = admin_client.post(
        "/api/v1/auth/login",
        json={"email": "joabe@cotegov.gov.br", "password": "cotegov123"},
    )
    assert login_adm.status_code == 200

    allowed = admin_client.post(
        "/api/v1/bots/bot-gestor/chat",
        json={"bot_name": "Assessor da Chefia", "prompt": "Resumo do dia"},
    )
    assert allowed.status_code == 200


def test_monthly_usage_limit_blocks_when_quota_reached() -> None:
    _reset_catalog_and_metrics()
    client.put(
        "/api/v1/bots/catalog",
        json={
            "bots": [
                {
                    "id": "bot-cota",
                    "name": "Agente com Cota",
                    "role": "TRIAGEM",
                    "monthlyUsageLimitPct": 25,
                }
            ],
            "skills": [],
            "routines": [],
            "trashedBots": [],
        },
    )

    # Record 4 calls for bot-cota and 6 for another bot => 4/10 = 40% >= 25%
    for _ in range(4):
        metrics_collector.record_ai_usage("local", "regras", "bot-cota", 100, 200)
    for _ in range(6):
        metrics_collector.record_ai_usage("local", "regras", "bot-outro", 100, 200)

    resp = client.post(
        "/api/v1/bots/bot-cota/chat",
        json={"bot_name": "Agente com Cota", "prompt": "Olá"},
    )
    assert resp.status_code == 429
    assert "cota mensal" in resp.json()["detail"].lower()
