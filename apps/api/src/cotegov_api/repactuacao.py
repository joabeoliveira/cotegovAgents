from __future__ import annotations

from typing import Any

from cotegov_api.ai_provider import sanitize_pii


def compute_repactuacao(
    contract_number: str,
    supplier: str,
    current_monthly_value: float,
    remaining_months: int,
    index_name: str,
    adjustment_percent: float,
    base_date: str,
    notes: str = "",
) -> dict[str, Any]:
    safe_supplier, _ = sanitize_pii(supplier)
    safe_notes, _ = sanitize_pii(notes)
    new_value = round(current_monthly_value * (1 + adjustment_percent / 100.0), 2)
    delta = round(new_value - current_monthly_value, 2)
    annual = round(delta * 12, 2)
    term = round(delta * remaining_months, 2)
    title = f"[Repactuação] Contrato {contract_number} — {safe_supplier}"
    body = f"""MINUTA PREPARATÓRIA — Repactuação / reajuste contratual

Contrato: {contract_number}
Fornecedor: {safe_supplier}
Índice informado: {index_name}
Data-base informada: {base_date or 'Não informada'}

Memória de cálculo (valores monetários arredondados para centavos):
- Valor mensal vigente: R$ {current_monthly_value:.2f}
- Percentual aplicado: {adjustment_percent:.4f}%
- Fórmula: {current_monthly_value:.2f} × (1 + {adjustment_percent:.4f} / 100)
- Novo valor mensal: R$ {new_value:.2f}
- Acréscimo mensal: R$ {delta:.2f}
- Impacto anual estimado (12 meses): R$ {annual:.2f}
- Prazo remanescente: {remaining_months} meses
- Impacto estimado no prazo remanescente: R$ {term:.2f}

Fundamentação e conferências:
A análise deve observar a Lei nº 14.133/2021, especialmente o Art. 135, e as
condições, matriz de custos, instrumento e data-base previstos no contrato.
Antes de formalizar, conferir dotação orçamentária, regularidade fiscal e
vigência contratual. Se cabível, preparar apostilamento conforme Art. 136,
com registro do fundamento, índice, período, memória de cálculo e valores.

Notas para análise: {safe_notes or 'Nenhuma nota informada.'}

REVISÃO HUMANA OBRIGATÓRIA — NÍVEL A0
Esta minuta e seus cálculos são apoio preparatório. Não constituem decisão,
parecer jurídico nem autorização para alterar valores. A equipe responsável
deve validar dados, contrato, enquadramento legal e cálculos antes de qualquer ato.
"""
    return {
        "contractNumber": contract_number,
        "supplier": safe_supplier,
        "indexName": index_name,
        "baseDate": base_date,
        "adjustmentPercent": adjustment_percent,
        "currentMonthlyValue": current_monthly_value,
        "newMonthlyValue": new_value,
        "monthlyDelta": delta,
        "annualImpact": annual,
        "remainingTermImpact": term,
        "draftTitle": title,
        "draftBody": body,
    }
