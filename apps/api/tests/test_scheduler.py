from fastapi.testclient import TestClient

from cotegov_api import bots
from cotegov_api.main import app


def _client(email: str = "joabe@cotegov.gov.br") -> TestClient:
    client = TestClient(app)
    response = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "cotegov123"},
    )
    assert response.status_code == 200
    return client


def test_scheduler_status_has_expected_schema():
    response = _client().get("/api/v1/bots/scheduler/status")
    assert response.status_code == 200
    body = response.json()
    assert isinstance(body["running"], bool)
    assert isinstance(body["intervalSeconds"], int)
    assert isinstance(body["lastTickAt"], str)
    assert isinstance(body["nextTickAt"], str)
    assert isinstance(body["totalRuns"], int)
    assert isinstance(body["skippedByKillSwitch"], int)
    assert isinstance(body["lastSummary"], str)


def test_tick_executes_active_routine_and_creates_pending_draft():
    client = _client()
    saved = client.put(
        "/api/v1/bots/catalog",
        json={
            "bots": [],
            "skills": [],
            "routines": [{
                "id": "routine-scheduler-test",
                "name": "Checklist de compras",
                "botId": "gestao",
                "botName": "Gestão",
                "botRole": "OPERACIONAL",
                "description": "Preparar checklist administrativo para revisão humana.",
                "active": True,
            }],
        },
    )
    assert saved.status_code == 200
    response = client.post("/api/v1/bots/scheduler/tick")
    assert response.status_code == 200
    body = response.json()
    assert body["executed"] >= 1
    assert body["results"][0]["draft"]["status"] == "pendente"
    assert client.get("/api/v1/bots/scheduler/status").json()["totalRuns"] >= 1


def test_tick_skips_when_kill_switch_is_active():
    client = _client()
    paused = client.put(
        "/api/v1/bots/kill-switch",
        json={"paused": True, "reason": "Teste do scheduler"},
    )
    assert paused.status_code == 200
    try:
        before = client.get("/api/v1/bots/scheduler/status").json()["skippedByKillSwitch"]
        response = client.post("/api/v1/bots/scheduler/tick")
        assert response.status_code == 200
        assert response.json()["skipped"] is True
        assert client.get("/api/v1/bots/scheduler/status").json()["skippedByKillSwitch"] == before + 1
    finally:
        client.put("/api/v1/bots/kill-switch", json={"paused": False, "reason": ""})


def test_tick_requires_manage_settings():
    response = _client("ana.paula@cotegov.gov.br").post("/api/v1/bots/scheduler/tick")
    assert response.status_code == 403
