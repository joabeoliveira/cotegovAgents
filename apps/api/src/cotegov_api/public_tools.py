from __future__ import annotations

import logging
import re
from datetime import datetime, timezone
from typing import Any
from urllib.parse import quote_plus, urlparse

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
COTEGOV_TRIGGERS = ("cotegov", "mapa comparativo", "cesta de preços", "cesta de precos")
REPACTUAGOV_TRIGGERS = (
    "repactuagov", "pcfp", "repactuação", "repactuacao", "reajuste contratual", "planilha de custos"
)
PUBLIC_TOOL_CONNECTOR_IDS = {
    "pncp": "conn-pncp",
    "comprasgov": "conn-comprasgov",
    "cotegov": "conn-cotegov",
    "repactuagov": "conn-repactuagov",
}

_CPF_RE = re.compile(r"\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b")
_SEARCH_PREFIX_RE = re.compile(
    r"^(?:\s*(?:por favor[,!:.]?\s*)?(?:"
    r"qual\s+(?:é\s+)?(?:o|a)\s+(?:código\s+catmat|codigo\s+catmat|preço|preco)\s+(?:de|do|da)\s+|"
    r"consulte(?:\s+o|\s+a)?\s+|busque(?:\s+o|\s+a)?\s+|pesquise(?:\s+o|\s+a)?\s+|"
    r"procure(?:\s+o|\s+a)?\s+|me\s+traga\s+|quero\s+saber\s+(?:o|a)?\s*))",
    re.IGNORECASE,
)


def _extract_search_query(prompt: str) -> str:
    query = str(prompt or "").strip()
    query = _SEARCH_PREFIX_RE.sub("", query, count=1).strip()
    query = re.sub(
        r"^(?:código\s+catmat|codigo\s+catmat|preço|preco)\s+(?:de|do|da)\s+",
        "", query, count=1, flags=re.IGNORECASE,
    ).strip()
    query = re.sub(r"^[\s,.;:!?\-–—]+|[\s,.;:!?\-–—]+$", "", query).strip()
    return (query or str(prompt or "").strip())[:120]


def mask_cpf(text: str) -> str:
    return _CPF_RE.sub("[CPF OCULTADO - LGPD]", text)


async def run_custom_read_only_tools(
    prompt: str, allowed_connector_ids: list[str] | None = None, *,
    bot_id: str | None = None, org_unit: str = "GLOBAL"
) -> list[dict[str, Any]]:
    """Run active custom HTTP API tools that are explicitly allowed for this bot."""
    from cotegov_api import connectors
    from cotegov_api.crypto import decrypt_secret
    from cotegov_api.secret_vault import resolve_secret_placeholders

    allowed = None if allowed_connector_ids is None else {str(x).strip() for x in allowed_connector_ids}
    db = await connectors._get_db()
    if db is None:
        records = list(connectors._MEMORY_TOOLS.values())
    else:
        try:
            records = [dict(row) for row in await db.fetch(
                "SELECT id, kind, name, method, endpoint_url, auth_header, secret_value, description, status "
                "FROM custom_tools WHERE status = 'connected' AND method = 'GET'"
            )]
        finally:
            await db.close()

    selected = []
    for record in records:
        if str(record.get("status", "connected")).lower() != "connected":
            continue
        if str(record.get("kind", "http_api")).lower() != "http_api":
            continue
        if str(record.get("method", "")).upper() != "GET":
            continue
        tool_id = str(record.get("id", ""))
        if not tool_id or (allowed is not None and tool_id not in allowed):
            continue
        endpoint = str(record.get("endpoint_url", "")).strip()
        parsed = urlparse(endpoint)
        if parsed.scheme not in ("http", "https") or not parsed.netloc or parsed.username or parsed.password:
            continue
        selected.append(record)
    if not selected:
        return []

    checked_at = datetime.now(timezone.utc).strftime("%d/%m/%Y %H:%M UTC")
    results: list[dict[str, Any]] = []
    async with httpx.AsyncClient(timeout=httpx.Timeout(6.0), follow_redirects=False) as client:
        for record in selected:
            label = str(record.get("name") or "Ferramenta customizada")[:100]
            secret_value = str(record.get("secret_value") or "")
            try:
                secret = decrypt_secret(secret_value) if secret_value else ""
                endpoint, url_secrets = await resolve_secret_placeholders(
                    str(record["endpoint_url"]).strip(), org_unit, bot_id
                )
                secret, header_secrets = await resolve_secret_placeholders(secret, org_unit, bot_id)
                endpoint = re.sub(
                    r"\{\{query\}\}", quote_plus(_extract_search_query(prompt)), endpoint, flags=re.IGNORECASE
                )
            except (ValueError, PermissionError):
                # Invalid or unauthorized references must prevent the external request.
                results.append({"tool": label, "status": "unavailable", "checkedAt": checked_at,
                    "summary": "A ferramenta referencia um segredo indisponível ou não autorizado.", "items": []})
                continue
            headers = {}
            auth_header = str(record.get("auth_header") or "Authorization").strip()
            if secret and auth_header:
                headers[auth_header] = secret
            try:
                response = await client.get(endpoint, headers=headers)
                if response.status_code == 200:
                    raw = response.text[:1500]
                    safe_text = mask_cpf(raw)
                    if secret:
                        safe_text = safe_text.replace(secret, "[segredo ocultado]")
                    for resolved_secret in [*url_secrets, *header_secrets]:
                        safe_text = safe_text.replace(resolved_secret, "[SEGREDO OCULTADO]")
                    results.append({"tool": label, "status": "ok", "checkedAt": checked_at,
                        "summary": "Consulta somente leitura concluída.", "items": [safe_text] if safe_text else []})
                else:
                    logger.debug("Custom tool lookup returned HTTP %s", response.status_code)
                    results.append({"tool": label, "status": "unavailable", "checkedAt": checked_at,
                        "summary": f"A ferramenta respondeu HTTP {response.status_code}; nenhum dado foi fabricado.", "items": []})
            except (httpx.HTTPError, ValueError) as exc:
                logger.debug("Custom tool lookup failed: %s", type(exc).__name__)
                results.append({"tool": label, "status": "unavailable", "checkedAt": checked_at,
                    "summary": "Não foi possível consultar a ferramenta; nenhum dado foi fabricado.", "items": []})
    return results


def detect_public_tools(prompt: str) -> list[str]:
    lower = prompt.lower()
    tools: list[str] = []
    if any(kw in lower for kw in PNCP_TRIGGERS):
        tools.append("pncp")
    if any(kw in lower for kw in COMPRASGOV_TRIGGERS):
        tools.append("comprasgov")
    if any(kw in lower for kw in COTEGOV_TRIGGERS):
        tools.append("cotegov")
    if any(kw in lower for kw in REPACTUAGOV_TRIGGERS):
        tools.append("repactuagov")
    return tools


def filter_public_tools(
    prompt: str, allowed_connector_ids: list[str] | None = None
) -> list[str]:
    requested = detect_public_tools(prompt)
    if allowed_connector_ids is None:
        return requested
    allowed = {connector_id.strip() for connector_id in allowed_connector_ids}
    return [
        tool
        for tool in requested
        if PUBLIC_TOOL_CONNECTOR_IDS.get(tool) in allowed
    ]


async def _ecosystem_account(connector_id: str) -> dict[str, Any] | None:
    """Load a connected ecosystem account without exposing its stored secret."""
    from cotegov_api import connectors
    from cotegov_api.crypto import decrypt_secret

    db = await connectors._get_db()
    if db is None:
        rows = [a for a in connectors._MEMORY_ACCOUNTS.values()
                if a.get("connector_id") == connector_id and a.get("status") == "connected"]
        record = rows[-1] if rows else None
    else:
        try:
            record = await db.fetchrow(
                "SELECT base_url, secret_value FROM connector_accounts "
                "WHERE connector_id = $1 AND status = 'connected' ORDER BY verified_at DESC LIMIT 1",
                connector_id,
            )
        finally:
            await db.close()
    if not record:
        return None
    account = dict(record)
    account["secret"] = decrypt_secret(str(account.pop("secret_value", "")))
    return account


def _concise_items(raw: Any, secret: str = "") -> list[str]:
    def clean(value: Any) -> str:
        result = str(value)[:240]
        return result.replace(secret, "[segredo ocultado]") if secret else result

    entries = raw if isinstance(raw, list) else None
    if isinstance(raw, dict):
        entries = next((v for v in raw.values() if isinstance(v, list)), None)
    if entries is None:
        return [clean(raw)] if isinstance(raw, (str, int, float)) else []
    items: list[str] = []
    for entry in entries[:3]:
        if isinstance(entry, dict):
            parts = [clean(v) for v in entry.values() if isinstance(v, (str, int, float))]
            items.append(" · ".join(parts[:3])[:240] or "Registro consultado")
        elif isinstance(entry, (str, int, float)):
            items.append(clean(entry))
    return items


async def run_public_tool_lookups(
    prompt: str, allowed_connector_ids: list[str] | None = None
) -> list[dict[str, Any]]:
    """Execute read-only (A0) live lookups against public Brazilian procurement APIs."""
    requested = filter_public_tools(prompt, allowed_connector_ids)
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

        ecosystem = {
            "cotegov": ("conn-cotegov", "Cotegov · Pesquisa de Preços"),
            "repactuagov": ("conn-repactuagov", "RepactuaGov · PCFP e Contratos"),
        }
        for key in ("cotegov", "repactuagov"):
            if key not in requested:
                continue
            connector_id, label = ecosystem[key]
            app_url = "/bots"
            try:
                account = await _ecosystem_account(connector_id)
            except Exception as exc:
                logger.debug("%s connector lookup failed: %s", key, type(exc).__name__)
                account = None
            if not account or not str(account.get("base_url", "")).strip():
                results.append({
                    "tool": label, "status": "unavailable", "checkedAt": checked_at,
                    "url": app_url,
                    "summary": f"Conector {label.split(' · ')[0]} ainda não configurado em /bots -> Conectores; nenhum dado foi consultado ou fabricado.",
                    "items": [],
                })
                continue
            base_url = str(account["base_url"]).strip()
            headers = {"Authorization": f"Bearer {account['secret']}"} if account.get("secret") else {}
            try:
                resp = await client.get(base_url, headers=headers)
                if resp.status_code == 200:
                    items = _concise_items(resp.json(), str(account.get("secret", "")))
                    results.append({
                        "tool": label, "status": "ok", "checkedAt": checked_at,
                        "url": base_url,
                        "summary": f"Consulta somente leitura concluída no {label.split(' · ')[0]} ({len(items)} item(ns) retornado(s)).",
                        "items": items,
                    })
                else:
                    results.append({
                        "tool": label, "status": "unavailable", "checkedAt": checked_at,
                        "url": base_url,
                        "summary": f"O conector respondeu HTTP {resp.status_code}; nenhum dado foi fabricado.",
                        "items": [],
                    })
            except (httpx.HTTPError, ValueError) as exc:
                logger.debug("%s live lookup failed: %s", key, type(exc).__name__)
                results.append({
                    "tool": label, "status": "unavailable", "checkedAt": checked_at,
                    "url": base_url,
                    "summary": "Não foi possível consultar o conector; nenhum dado foi fabricado.",
                    "items": [],
                })

    return results
