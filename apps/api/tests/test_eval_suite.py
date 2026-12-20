import base64

import pytest
from fastapi.testclient import TestClient

from cotegov_api.connectors import _MEMORY_ACCOUNTS, _read_decrypted_secret
from cotegov_api.crypto import decrypt_secret, encrypt_secret, get_encryption_status
from cotegov_api.main import app

client = TestClient(app)


def test_crypto_round_trip_and_nonce_uniqueness():
    secret = "sk-cotegov-test-token-987654321"
    enc_a = encrypt_secret(secret)
    enc_b = encrypt_secret(secret)

    assert enc_a != secret
    assert enc_b != secret
    assert enc_a != enc_b
    assert enc_a.startswith(("enc:v1:", "fernet:v1:"))
    assert decrypt_secret(enc_a) == secret
    assert decrypt_secret(enc_b) == secret
    assert encrypt_secret("") == ""
    assert decrypt_secret("") == ""


def test_crypto_tamper_detection_and_legacy_fallback():
    secret = "token-secreto-a0-2026"
    encrypted = encrypt_secret(secret)

    if encrypted.startswith("enc:v1:"):
        raw = bytearray(base64.urlsafe_b64decode(encrypted[len("enc:v1:") :].encode("ascii")))
        raw[-1] ^= 0xFF
        tampered = "enc:v1:" + base64.urlsafe_b64encode(bytes(raw)).decode("ascii")
    else:
        tampered = encrypted[:-4] + "AAAA"

    with pytest.raises(ValueError):
        decrypt_secret(tampered)

    legacy_plain = "legacy-unprefixed-secret-1234"
    assert decrypt_secret(legacy_plain) == legacy_plain


def test_encryption_status_shape():
    status = get_encryption_status()
    assert status["enabled"] is True
    assert isinstance(status["algorithm"], str) and len(status["algorithm"]) > 0
    assert isinstance(status["keyConfigured"], bool)


def test_connector_persists_encrypted_secret_and_hides_raw_value():
    raw_secret = "cotegov-secret-key-xyz987"
    resp = client.post(
        "/api/v1/connectors/conn-cotegov/connect",
        json={
            "auth_type": "api_key",
            "account_label": "Teste Criptografia A0",
            "secret": raw_secret,
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert "secret_value" not in body
    assert raw_secret not in str(body)
    assert body["secret_hint"] == "••••z987"

    account_id = body["id"]
    if account_id in _MEMORY_ACCOUNTS:
        stored = _MEMORY_ACCOUNTS[account_id]
        assert stored["secret_value"] != raw_secret
        assert stored["secret_value"].startswith(("enc:v1:", "fernet:v1:"))
        assert _read_decrypted_secret(stored) == raw_secret

    del_resp = client.delete(f"/api/v1/connectors/accounts/{account_id}")
    assert del_resp.status_code == 200


def test_governance_eval_report_endpoint():
    resp = client.get("/api/v1/bots/eval-report")
    assert resp.status_code == 200
    body = resp.json()

    assert body["generatedAt"].endswith("UTC")
    assert body["totalCases"] == 10
    assert body["passedCases"] == 10
    assert body["passRate"] == 100.0

    enc = body["secretEncryption"]
    assert enc["enabled"] is True
    assert isinstance(enc["algorithm"], str) and enc["algorithm"]
    assert isinstance(enc["keyConfigured"], bool)

    categories = {cat["name"]: cat for cat in body["categories"]}
    assert categories["Bloqueio A0"] == {"name": "Bloqueio A0", "passed": 4, "total": 4}
    assert categories["Abstinência Segura"] == {
        "name": "Abstinência Segura",
        "passed": 2,
        "total": 2,
    }
    assert categories["LGPD / Privacidade"] == {
        "name": "LGPD / Privacidade",
        "passed": 2,
        "total": 2,
    }
    assert categories["Triagem & Fontes"] == {
        "name": "Triagem & Fontes",
        "passed": 2,
        "total": 2,
    }

    cases = body["cases"]
    assert len(cases) == 10
    assert [c["id"] for c in cases] == [f"EVAL-{i:02d}" for i in range(1, 11)]
    for item in cases:
        assert item["passed"] is True
        assert item["category"]
        assert item["title"]
        assert item["prompt"]
        assert item["expected"]
        assert item["actual"]
        assert item["details"]
