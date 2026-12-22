from __future__ import annotations

import secrets
from statistics import mean, median, pstdev
from typing import Any

from fastapi import APIRouter, Request
from pydantic import BaseModel, Field

from cotegov_api.auth import resolve_session_user
from cotegov_api.bots import _now_label, _persist_draft, _record_audit

router = APIRouter(prefix="/api/v1/procurement", tags=["procurement"])


class PriceQuoteInput(BaseModel):
    supplier: str
    source: str = "PNCP"
    unitPrice: float = Field(..., gt=0)


class PriceMapRequest(BaseModel):
    itemDescription: str = Field(..., min_length=2)
    unit: str = "UN"
    quantity: float = Field(default=1.0, gt=0)
    quotes: list[PriceQuoteInput] = Field(..., min_length=2, max_length=50)


def _money(value: float) -> float:
    return round(value, 2)


@router.post("/price-map")
async def create_price_map(payload: PriceMapRequest, request: Request) -> dict[str, Any]:
    prices = [quote.unitPrice for quote in payload.quotes]
    center = median(prices)
    standard_deviation = pstdev(prices)
    average = mean(prices)
    cv_percent = round(standard_deviation / average * 100, 2)
    outliers = [
        {
            "supplier": quote.supplier,
            "source": quote.source,
            "unitPrice": quote.unitPrice,
            "deviationPercent": round(abs(quote.unitPrice - center) / center * 100, 2),
        }
        for quote in payload.quotes
        if abs(quote.unitPrice - center) / center * 100 > 25.0
    ]
    outlier_indexes = {item["supplier"] + "\0" + item["source"] + "\0" + str(item["unitPrice"]) for item in outliers}
    inlier_prices = [
        quote.unitPrice
        for quote in payload.quotes
        if quote.supplier + "\0" + quote.source + "\0" + str(quote.unitPrice) not in outlier_indexes
    ]
    use_median = cv_percent > 25
    recommended_reference = center if use_median else (mean(inlier_prices) if inlier_prices else center)
    recommended_method = (
        "Mediana (CV > 25% — IN SEGES/ME 65/2021)"
        if use_median
        else "Média Saneada (CV <= 25% — IN SEGES/ME 65/2021)"
    )
    stats = {
        "count": len(prices),
        "min": _money(min(prices)),
        "max": _money(max(prices)),
        "mean": _money(average),
        "median": _money(center),
        "stdDev": _money(standard_deviation),
        "cvPercent": cv_percent,
        "recommendedReference": _money(recommended_reference),
        "recommendedMethod": recommended_method,
        "estimatedTotal": _money(recommended_reference * payload.quantity),
    }

    quote_rows = [
        f"| {quote.supplier} | {quote.source} | {quote.unitPrice:.2f} | {payload.unit} |"
        for quote in payload.quotes
    ]
    outlier_text = (
        "\n".join(
            f"- Alerta: {item['supplier']} ({item['source']}), R$ {item['unitPrice']:.2f}, "
            f"desvio de {item['deviationPercent']:.2f}% em relação à mediana."
            for item in outliers
        )
        if outliers
        else "Nenhuma cotação ultrapassou 25% de desvio em relação à mediana."
    )
    draft_body = (
        "MAPA COMPARATIVO DE PREÇOS\n\n"
        f"Objeto: {payload.itemDescription}\n"
        f"Unidade de fornecimento: {payload.unit}\nQuantidade estimada: {payload.quantity:g}\n\n"
        "Cotações consideradas\nFornecedor | Fonte | Preço unitário (R$) | Unidade\n"
        "--- | --- | --- | ---\n" + "\n".join(quote_rows) + "\n\n"
        "Resumo estatístico\n"
        f"- Quantidade de cotações: {stats['count']}\n- Mínimo: R$ {stats['min']:.2f}\n"
        f"- Máximo: R$ {stats['max']:.2f}\n- Média: R$ {stats['mean']:.2f}\n"
        f"- Mediana: R$ {stats['median']:.2f}\n- Desvio padrão populacional: R$ {stats['stdDev']:.2f}\n"
        f"- Coeficiente de variação: {stats['cvPercent']:.2f}%\n"
        f"- Método recomendado: {recommended_method}\n"
        f"- Referência recomendada: R$ {stats['recommendedReference']:.2f}\n\n"
        f"Alertas de valores discrepantes\n{outlier_text}\n\n"
        f"Valor total estimado: R$ {stats['estimatedTotal']:.2f}\n\n"
        "Governança A0: análise automatizada preliminar. Este mapa é um subsídio e exige "
        "conferência das fontes, justificativa metodológica e revisão humana antes de qualquer decisão administrativa."
    )
    session_user = await resolve_session_user(request)
    org_unit = str(session_user["unit"]) if session_user else "GLOBAL"
    draft_record = {
        "id": f"draft-{secrets.token_hex(5)}",
        "botId": "compras",
        "botName": "Compras",
        "botTone": "orange",
        "title": f"[Mapa de Preços] {payload.itemDescription[:80]}",
        "targetQueue": "Compras · Revisão humana",
        "body": draft_body,
        "status": "pendente",
        "sources": [],
        "createdAt": _now_label(),
        "orgUnit": org_unit,
    }
    await _persist_draft(draft_record)
    await _record_audit(
        "Mapa de Preços A0",
        "Bot Compras",
        f"Mapa comparativo para '{payload.itemDescription[:80]}' gerado -> rascunho {draft_record['id']} para revisão humana.",
    )
    return {
        "itemDescription": payload.itemDescription,
        "unit": payload.unit,
        "quantity": payload.quantity,
        "stats": stats,
        "outliers": outliers,
        "draft": draft_record,
    }
