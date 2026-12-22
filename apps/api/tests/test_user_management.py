from fastapi.testclient import TestClient

from cotegov_api.auth import _MANAGED_USERS
from cotegov_api.main import app


def _admin_client() -> TestClient:
    client = TestClient(app)
    response = client.post(
        "/api/v1/auth/login",
        json={"email": "joabe@cotegov.gov.br", "password": "cotegov123"},
    )
    assert response.status_code == 200
    return client


def test_admin_lists_users_without_password_hash():
    client = _admin_client()
    response = client.get("/api/v1/auth/users")
    assert response.status_code == 200
    assert response.json()["users"]
    assert all("password_hash" not in user for user in response.json()["users"])


def test_admin_creates_and_updates_user():
    _MANAGED_USERS.pop("nova.servidora@cotegov.gov.br", None)
    client = _admin_client()
    created = client.post(
        "/api/v1/auth/users",
        json={
            "name": "Nova Servidora",
            "email": "nova.servidora@cotegov.gov.br",
            "org_unit": "Secretaria de Gestão Pública",
            "role": "servidor",
            "password": "senha-temporaria-123",
        },
    )
    assert created.status_code == 201
    user = created.json()["user"]
    assert user["role"] == "servidor"
    assert "password_hash" not in user

    updated = client.patch(
        f"/api/v1/auth/users/{user['id']}",
        json={"role": "gestor", "org_unit": "Finanças", "active": False},
    )
    assert updated.status_code == 200
    assert updated.json()["user"] == {
        "id": user["id"],
        "name": "Nova Servidora",
        "email": "nova.servidora@cotegov.gov.br",
        "role": "gestor",
        "org_unit": "Finanças",
        "active": False,
    }


def test_non_admin_cannot_manage_users():
    client = TestClient(app)
    login = client.post(
        "/api/v1/auth/login",
        json={"email": "ana.paula@cotegov.gov.br", "password": "cotegov123"},
    )
    assert login.status_code == 200
    assert client.get("/api/v1/auth/users").status_code == 403
    assert client.post(
        "/api/v1/auth/users",
        json={
            "name": "Bloqueado", "email": "bloqueado@example.gov.br",
            "org_unit": "Unidade", "role": "servidor", "password": "senha-longa-123",
        },
    ).status_code == 403
    assert client.patch("/api/v1/auth/users/qualquer", json={"active": False}).status_code == 403
