from fastapi.testclient import TestClient

from cotegov_api import bots as bots_module
from cotegov_api.main import app


def _login_client(email: str, password: str = "cotegov123") -> TestClient:
    c = TestClient(app)
    resp = c.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
    )
    assert resp.status_code == 200
    return c


def test_request_correlation_id_header_and_audit_storage():
    client = TestClient(app)

    # Auto-generated X-Request-ID when header is omitted
    health_resp = client.get("/health")
    assert health_resp.status_code == 200
    generated_id = health_resp.headers.get("X-Request-ID", "")
    assert generated_id.startswith("req-")

    # Explicit X-Request-ID is echoed and recorded in audit_events.correlation_id
    custom_req_id = "req-trace-gov-001"
    chat_resp = client.post(
        "/api/v1/bots/pregoeiro/chat",
        headers={"X-Request-ID": custom_req_id},
        json={
            "bot_name": "Pregoeiro",
            "bot_role": "LICITAÇÕES",
            "prompt": "Organize checklist de conferência documental para pregão eletrônico 12/2026.",
        },
    )
    assert chat_resp.status_code == 200
    assert chat_resp.headers.get("X-Request-ID") == custom_req_id

    state_resp = client.get("/api/v1/bots/state")
    assert state_resp.status_code == 200
    audit_events = state_resp.json()["audit"]
    assert any(
        ev.get("correlation_id") == custom_req_id for ev in audit_events
    )


def test_kill_switch_rbac_enforcement_and_chat_routine_pause(monkeypatch):
    non_admin = _login_client("ana.paula@cotegov.gov.br")
    admin = _login_client("joabe@cotegov.gov.br")

    # Non-admin receives 403
    forbidden = non_admin.put(
        "/api/v1/bots/kill-switch",
        json={"paused": True, "reason": "Tentativa sem permissão"},
    )
    assert forbidden.status_code == 403

    try:
        # Admin activates kill-switch
        activate = admin.put(
            "/api/v1/bots/kill-switch",
            json={"paused": True, "reason": "Manutenção preventiva de governança"},
        )
        assert activate.status_code == 200
        state = activate.json()
        assert state["paused"] is True
        assert state["reason"] == "Manutenção preventiva de governança"
        assert state["updatedBy"]

        get_resp = admin.get("/api/v1/bots/kill-switch")
        assert get_resp.status_code == 200
        assert get_resp.json()["paused"] is True

        # Ensure neither run_governed_agent nor run_public_tool_lookups is called while paused
        agent_called = False
        tools_called = False

        async def fail_agent(*args, **kwargs):
            nonlocal agent_called
            agent_called = True
            raise AssertionError("run_governed_agent should not be called while kill-switch is active")

        async def fail_tools(*args, **kwargs):
            nonlocal tools_called
            tools_called = True
            raise AssertionError("run_public_tool_lookups should not be called while kill-switch is active")

        monkeypatch.setattr(bots_module, "run_governed_agent", fail_agent)
        monkeypatch.setattr(bots_module, "run_public_tool_lookups", fail_tools)

        paused_chat = admin.post(
            "/api/v1/bots/pregoeiro/chat",
            json={
                "bot_name": "Pregoeiro",
                "bot_role": "LICITAÇÕES",
                "prompt": "Consultar edital no PNCP para pregão 22/2026.",
            },
        )
        assert paused_chat.status_code == 200
        structured = paused_chat.json()["structured"]
        assert structured["providerUsed"] == "kill_switch_a0"
        assert structured["classification"] == "Execução pausada (Kill-Switch A0)"
        assert structured["confidence"] == "incerta"
        assert structured["toolCalls"] == []
        assert "Manutenção preventiva de governança" in structured["reply"]
        assert agent_called is False
        assert tools_called is False

        paused_routine = admin.post(
            "/api/v1/bots/routines/run",
            json={
                "routine_id": "rot-pncp-1",
                "routine_name": "Varredura PNCP",
                "bot_id": "pregoeiro",
                "bot_name": "Pregoeiro",
                "bot_role": "LICITAÇÕES",
                "description": "Consultar editais no PNCP.",
            },
        )
        assert paused_routine.status_code == 200
        r_structured = paused_routine.json()["structured"]
        assert r_structured["providerUsed"] == "kill_switch_a0"
        assert r_structured["classification"] == "Execução pausada (Kill-Switch A0)"
        assert r_structured["confidence"] == "incerta"
        assert r_structured["toolCalls"] == []
        assert agent_called is False
        assert tools_called is False
    finally:
        # Admin deactivates kill-switch so subsequent tests run normally
        deactivate = admin.put(
            "/api/v1/bots/kill-switch",
            json={"paused": False, "reason": "Operação normalizada"},
        )
        assert deactivate.status_code == 200
        assert deactivate.json()["paused"] is False

    # Restore real functions and verify normal chat works again
    monkeypatch.undo()
    resumed_chat = admin.post(
        "/api/v1/bots/pregoeiro/chat",
        json={
            "bot_name": "Pregoeiro",
            "bot_role": "LICITAÇÕES",
            "prompt": "Organize checklist de conferência para pregão eletrônico 30/2026.",
        },
    )
    assert resumed_chat.status_code == 200
    assert resumed_chat.json()["structured"]["providerUsed"] != "kill_switch_a0"


def test_lgpd_retention_purge_deletes_discarded_drafts_and_audits():
    non_admin = _login_client("ana.paula@cotegov.gov.br")
    admin = _login_client("joabe@cotegov.gov.br")

    # Non-admin receives 403
    forbidden = non_admin.post("/api/v1/bots/retention/purge")
    assert forbidden.status_code == 403

    # Create a draft and mark it as descartado
    chat_resp = admin.post(
        "/api/v1/bots/rh/chat",
        json={
            "bot_name": "Recursos Humanos",
            "bot_role": "PESSOAS",
            "prompt": "Preparar minuta de escala de férias para a equipe administrativa.",
        },
    )
    assert chat_resp.status_code == 200
    draft_id = chat_resp.json()["draft"]["id"]

    patch_resp = admin.patch(
        f"/api/v1/bots/drafts/{draft_id}",
        json={"status": "descartado"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["status"] == "descartado"

    # Purge discarded drafts
    purge_resp = admin.post("/api/v1/bots/retention/purge")
    assert purge_resp.status_code == 200
    purge_body = purge_resp.json()
    assert purge_body["deletedDrafts"] >= 1
    assert purge_body["purgedAt"]

    # Verify draft is removed and audit event "Retenção LGPD" is recorded
    state_resp = admin.get("/api/v1/bots/state")
    assert state_resp.status_code == 200
    state_body = state_resp.json()
    draft_ids = [d["id"] for d in state_body["drafts"]]
    assert draft_id not in draft_ids
    assert any(ev["category"] == "Retenção LGPD" for ev in state_body["audit"])
