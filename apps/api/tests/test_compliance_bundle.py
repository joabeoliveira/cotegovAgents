import hashlib
import io
import re
import zipfile

from fastapi.testclient import TestClient

from cotegov_api import bots
from cotegov_api.main import app


def test_compliance_bundle_has_valid_files_and_sha256_manifest(monkeypatch):
    async def memory_store():
        return None

    monkeypatch.setattr(bots, "_get_db", memory_store)
    monkeypatch.setattr(
        bots,
        "_MEMORY_AUDIT",
        [
            {
                "id": "audit-test-1",
                "category": "Governança A0",
                "actor": "Teste",
                "summary": "Evento de teste",
                "created_at": "21/12/2026 12:00 UTC",
                "correlation_id": "corr-test-1",
            }
        ],
    )

    response = TestClient(app).get("/api/v1/metrics/compliance-bundle")

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("application/zip")
    assert response.headers["content-disposition"] == (
        'attachment; filename="cotegov-pacote-auditoria-a0.zip"'
    )
    with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
        expected = {
            "relatorio-avaliacao-a0.md",
            "auditoria.csv",
            "metricas-governanca.json",
            "manifesto-integridade-sha256.txt",
        }
        assert set(archive.namelist()) == expected
        manifest = archive.read("manifesto-integridade-sha256.txt").decode("utf-8")
        hashes = {
            filename: digest
            for digest, filename in re.findall(
                r"^([0-9a-f]{64})  (.+)$", manifest, flags=re.MULTILINE
            )
        }
        assert set(hashes) == expected - {"manifesto-integridade-sha256.txt"}
        for filename, expected_hash in hashes.items():
            assert hashlib.sha256(archive.read(filename)).hexdigest() == expected_hash

        audit = archive.read("auditoria.csv")
        assert audit.startswith(b"\xef\xbb\xbf")
        assert b"audit-test-1" in audit
        report = archive.read("relatorio-avaliacao-a0.md").decode("utf-8")
        assert report.count("| EVAL-") == 10
