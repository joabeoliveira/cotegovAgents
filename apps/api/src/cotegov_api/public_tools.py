from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any

import httpx

logger = logging.getLogger(__name__)

PNCP_TRIGGERS = ("pncp", "edital", "editais", "pregão", "pregao", "licitação", "licitacao")
COMPRASGOV_TRIGGERS = (
    "compras.gov",
    "catmat",
    "pesquisa de preço",
    "pesquisa de preco",
    "cotação",
    "cotacao",
    "preço público",
    "preco publico",
)


def detect_public_tools(prompt: str) -> list[str]:
    lower = prompt.lower()
    tools: list[str] = []
    if any(kw in lower for kw in PNCP_TRIGGERS):
        tools.append("pncp")
    if any(kw in lower for kw in COMPRASGOV_TRIGGERS):
        tools.append("comprasgov")
    return tools


async def run_public_tool_lookups(prompt: str) -> list[dict[str, Any]]:
    """Execute read-only (A0) live lookups against public Brazilian procurement APIs."""
    requested = detect_public_tools(prompt)
    if not requested:
        return []

    checked_at = datetime.now(timezone.utc).strftime("%d/%m/%Y %H:%M UTC")
    results: list[dict[str, Any]] = []
    timeout = httpx.Timeout(5.0)

    async with httpx.AsyncClient(timeout=timeout, follow_redirects=True) as client:
        if "pncp" in requested:
            url = "https://pncp.gov.br/api/consulta/v1/orgaos"
            try:
                resp = await client.get(url, params={"pagina": 1, "tamanhoPagina": 3})
                if resp.status_code == 200:
                    raw = resp.json()
                    entries = raw.get("data", []) if isinstance(raw, dict) else []
                    items = [
                        f"{e.get('razaoSocial', 'Órgão público')} (CNPJ {e.get('cnpj', 'N/I')})"
                        for e in entries[:3]
                        if isinstance(e, dict)
                    ]
                    results.append(
                        {
                            "tool": "PNCP · API Pública",
                            "status": "ok",
                            "checkedAt": checked_at,
                            "url": "https://pncp.gov.br/app/editais",
                            "summary": (
                                f"Consulta ao vivo concluída no PNCP ({len(items)} registro(s) de referência). "
                                "Confirmar sempre no edital oficial antes de decisões administrativas."
                            ),
                            "items": items,
                        }
                    )
                else:
                    results.append(
                        {
                            "tool": "PNCP · API Pública",
                            "status": "unavailable",
                            "checkedAt": checked_at,
                            "url": "https://pncp.gov.br/app/editais",
                            "summary": f"API do PNCP respondeu HTTP {resp.status_code}; nenhum dado fabricado.",
                            "items": [],
                        }
                    )
            except (httpx.HTTPError, ValueError) as exc:
                logger.debug("PNCP lookup failed: %s", type(exc).__name__)
                results.append(
                    {
                        "tool": "PNCP · API Pública",
                        "status": "unavailable",
                        "checkedAt": checked_at,
                        "url": "https://pncp.gov.br/app/editais",
                        "summary": "Portal PNCP indisponível no momento da consulta; prosseguindo apenas com fontes locais.",
                        "items": [],
                    }
                )

        if "comprasgov" in requested:
            url = "https://dadosabertos.compras.gov.br/modulo-pesquisa-preco/1_consultarMaterial"
            try:
                resp = await client.get(url, params={"pagina": 1, "tamanhoPagina": 3})
                if resp.status_code == 200:
                    raw = resp.json()
                    entries = raw.get("resultado", []) if isinstance(raw, dict) else []
                    items = [
                        f"{e.get('descricaoItem', 'Item CATMAT')} — R$ {e.get('precoUnitario', 'N/I')}"
                        for e in entries[:3]
                        if isinstance(e, dict)
                    ]
                    results.append(
                        {
                            "tool": "Compras.gov.br · Dados Abertos",
                            "status": "ok",
                            "checkedAt": checked_at,
                            "url": "https://dadosabertos.compras.gov.br/swagger-ui/index.html",
                            "summary": (
                                f"API de Pesquisa de Preços consultada ao vivo ({len(items)} referência(s)). "
                                "Validar cesta de preços conforme IN SEGES/ME nº 65/2021."
                            ),
                            "items": items,
                        }
                    )
                else:
                    results.append(
                        {
                            "tool": "Compras.gov.br · Dados Abertos",
                            "status": "unavailable",
                            "checkedAt": checked_at,
                            "url": "https://dadosabertos.compras.gov.br/swagger-ui/index.html",
                            "summary": f"API Compras.gov.br respondeu HTTP {resp.status_code}; nenhum valor fabricado.",
                            "items": [],
                        }
                    )
            except (httpx.HTTPError, ValueError) as exc:
                logger.debug("Compras.gov.br lookup failed: %s", type(exc).__name__)
                results.append(
                    {
                        "tool": "Compras.gov.br · Dados Abertos",
                        "status": "unavailable",
                        "checkedAt": checked_at,
                        "url": "https://dadosabertos.compras.gov.br/swagger-ui/index.html",
                        "summary": "API Compras.gov.br indisponível no momento; mantida apenas a orientação normativa local.",
                        "items": [],
                    }
                )

    return results
