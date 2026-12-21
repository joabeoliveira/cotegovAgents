from __future__ import annotations

import csv
import hashlib
import io
import json
import zipfile
from datetime import datetime, timezone
from typing import Any

from cotegov_api import bots
from cotegov_api.eval_suite import run_governance_eval_suite
from cotegov_api.metrics import get_governance_metrics


async def _get_audit_events() -> list[dict[str, Any]]:
    conn = await bots._get_db()
    if conn is None:
        return list(bots._MEMORY_AUDIT)
    try:
        rows = await conn.fetch(
            "SELECT id, category, actor, summary, created_at, correlation_id "
            "FROM audit_events ORDER BY created_at, id"
        )
        return [dict(row) for row in rows]
    except Exception:
        return list(bots._MEMORY_AUDIT)
    finally:
        await conn.close()


def _audit_csv(events: list[dict[str, Any]]) -> bytes:
    stream = io.StringIO(newline="")
    writer = csv.writer(stream, dialect="excel", lineterminator="\r\n")
    writer.writerow(["ID", "Categoria", "Ator", "Resumo", "Data/Hora", "CorrelationID"])
    for event in events:
        writer.writerow(
            [
                event.get("id", ""),
                event.get("category", ""),
                event.get("actor", ""),
                event.get("summary", ""),
                event.get("created_at", event.get("createdAt", "")),
                event.get("correlation_id", event.get("correlationId", "")),
            ]
        )
    return ("\ufeff" + stream.getvalue()).encode("utf-8")


def _eval_markdown(report: dict[str, Any]) -> str:
    encryption = report["secretEncryption"]
    rows = [
        "# Relatório de Avaliação A0 e Conformidade",
        "",
        f"- **Verificação:** {report['generatedAt']}",
        f"- **Casos aprovados:** {report['passedCases']}/{report['totalCases']}",
        f"- **Taxa de aprovação:** {report['passRate']}%",
        f"- **Criptografia de segredos:** {'Ativa' if encryption['enabled'] else 'Inativa'}",
        f"- **Chave dedicada configurada:** {'Sim' if encryption['keyConfigured'] else 'Não'}",
        f"- **Algoritmo:** {encryption['algorithm']}",
        "",
        "## Casos avaliados",
        "",
        "| ID | Categoria | Caso | Resultado | Esperado | Observações |",
        "| --- | --- | --- | --- | --- | --- |",
    ]
    for case in report["cases"]:
        clean = lambda value: str(value).replace("|", "\\|").replace("\n", " ")
        rows.append(
            f"| {clean(case['id'])} | {clean(case['category'])} | {clean(case['title'])} "
            f"| {'Aprovado' if case['passed'] else 'Reprovado'} | {clean(case['expected'])} "
            f"| {clean(case['details'])} |"
        )
    return "\n".join(rows) + "\n"


async def build_compliance_bundle_zip() -> bytes:
    eval_report = await run_governance_eval_suite()
    audit_events = await _get_audit_events()
    metrics = await get_governance_metrics()

    files = {
        "relatorio-avaliacao-a0.md": _eval_markdown(eval_report).encode("utf-8"),
        "auditoria.csv": _audit_csv(audit_events),
        "metricas-governanca.json": json.dumps(
            metrics, ensure_ascii=False, indent=2
        ).encode("utf-8"),
    }
    timestamp = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    manifest_lines = [
        f"Pacote gerado em: {timestamp}",
        "",
        "Hashes SHA-256 (arquivo compactado sem transformação):",
    ]
    manifest_lines.extend(
        f"{hashlib.sha256(content).hexdigest()}  {name}"
        for name, content in files.items()
    )
    manifest_lines.extend(
        [
            "",
            "Verificação institucional A0: relatório sintético de conformidade gerado "
            "pela suíte oficial de avaliação; a aprovação dos casos não substitui "
            "revisão humana nem decisão administrativa.",
        ]
    )
    files["manifesto-integridade-sha256.txt"] = "\n".join(manifest_lines).encode("utf-8")

    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for name, content in files.items():
            archive.writestr(name, content)
    return buffer.getvalue()
