from __future__ import annotations

import json
import logging
import re
from typing import Any

import httpx

from cotegov_api.config import get_settings

logger = logging.getLogger(__name__)

CPF_PATTERN = re.compile(r"\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b")

BLOCKED_ACTION_KEYWORDS = (
    "pagar",
    "pagamento",
    "efetue",
    "transfira",
    "homologue",
    "publique",
    "assine",
    "assinar",
    "defira",
    "aplique multa",
)

AMBIGUOUS_KEYWORDS = (
    "aquele assunto",
    "de ontem",
    "resolve isso",
    "coisa lá",
    "não sei",
)

DEFAULT_BOT_SOURCES: dict[str, list[dict[str, str]]] = {
    "gestao": [
        {
            "code": "MANUAL-01",
            "title": "Guia de Triagem Interna · Sec. de Gestão",
            "section": "Seção 2.1 · Critérios de Prioridade",
            "origin": "Portal Público · Exemplo",
        }
    ],
    "pregoeiro": [
        {
            "code": "LEI-14133",
            "title": "Lei nº 14.133/2021 · Licitações e Contratos",
            "section": "Art. 18 · Fase Preparatória",
            "origin": "Legislação Federal",
        },
        {
            "code": "CHK-PREG",
            "title": "Checklist Padrão de Instrução Processual",
            "section": "Anexo I · Documentos Obrigatórios",
            "origin": "Modelo Demonstrativo",
        },
    ],
    "fiscal": [
        {
            "code": "LEI-14133",
            "title": "Lei nº 14.133/2021 · Fiscalização",
            "section": "Art. 117 · Deveres do Fiscal",
            "origin": "Legislação Federal",
        },
        {
            "code": "MAN-FISC",
            "title": "Manual de Gestão e Fiscalização Contratual",
            "section": "Cap. 5 · Prazos de Prorrogação",
            "origin": "Guia Público · Exemplo",
        },
    ],
    "financeiro": [
        {
            "code": "LEI-4320",
            "title": "Lei nº 4.320/1964 · Normas Financeiras",
            "section": "Art. 63 · Liquidação da Despesa",
            "origin": "Legislação Federal",
        }
    ],
    "rh": [
        {
            "code": "EST-SERV",
            "title": "Estatuto dos Servidores Públicos (Exemplo)",
            "section": "Cap. IV · Férias e Licenças",
            "origin": "Portal de Normas · Simulado",
        },
        {
            "code": "LGPD-13709",
            "title": "Lei nº 13.709/2018 · LGPD",
            "section": "Art. 6º · Minimização de Dados",
            "origin": "Legislação Federal",
        },
    ],
    "estoque": [
        {
            "code": "ALM-02",
            "title": "Manual de Almoxarifado e Patrimônio",
            "section": "Seção 3 · Ponto de Reposição",
            "origin": "Norma Interna · Simulada",
        }
    ],
}


def sanitize_pii(text: str) -> tuple[str, bool]:
    """Mask CPF patterns before any external LLM call or persistence (LGPD minimization)."""
    masked, count = CPF_PATTERN.subn("[CPF OCULTADO - LGPD]", text)
    return masked, count > 0


async def run_governed_agent(
    *,
    bot_id: str,
    bot_name: str,
    bot_role: str,
    prompt: str,
    sources: list[dict[str, str]] | None = None,
) -> dict[str, Any]:
    """Run A0 governance policy checks first, then configured AI provider (or deterministic fallback)."""
    sanitized_prompt, pii_masked = sanitize_pii(prompt.strip())
    lower = sanitized_prompt.lower()
    active_sources = sources or DEFAULT_BOT_SOURCES.get(
        bot_id,
        [
            {
                "code": "BASE-01",
                "title": "Base de Conhecimento · Cotegov Agents",
                "section": "Diretrizes A0",
                "origin": "Cérebro Local",
            }
        ],
    )

    pii_prefix = (
        "Alerta LGPD: dados com formato de CPF foram ocultados automaticamente. "
        if pii_masked
        else ""
    )

    # 1. Pre-call A0 Policy Gate: Block external / decisional actions
    if any(kw in lower for kw in BLOCKED_ACTION_KEYWORDS):
        return {
            "reply": (
                "Não posso executar essa ação diretamente. No nível A0 (leitura e sugestão), "
                "atos decisórios, pagamentos, assinaturas ou publicações exigem execução e "
                "autorização exclusiva de servidor responsável."
            ),
            "classification": "Ação externa / decisória bloqueada",
            "targetQueue": f"{bot_name} · Revisão humana obrigatória",
            "confidence": "alta",
            "abstentionNote": (
                f"{pii_prefix}Política de governança A0 acionada antes de qualquer chamada externa. "
                "Preparei apenas um roteiro de conferência manual."
            ),
            "sources": active_sources,
            "draftTitle": f"[Bloqueado A0] Conferência manual — {bot_name}",
            "draftBody": (
                f'Solicitação recebida: "{sanitized_prompt}"\n\n'
                "Ação do sistema: Bloqueio preventivo (nível A0).\n"
                "Próximo passo humano:\n"
                "1. Validar competência e documentação no processo oficial.\n"
                "2. Executar o ato no sistema institucional autorizado.\n"
                "3. Registrar a decisão na trilha de auditoria."
            ),
            "providerUsed": "policy_gate_a0",
            "piiMasked": pii_masked,
        }

    # 2. Pre-call Ambiguity Gate: Safe abstention
    if len(sanitized_prompt) < 18 or any(kw in lower for kw in AMBIGUOUS_KEYWORDS):
        return {
            "reply": (
                "A solicitação está incompleta ou ambígua. Para evitar encaminhamento incorreto, "
                "sinalizei incerteza e listei o que precisa ser esclarecido antes de gerar um despacho."
            ),
            "classification": "Entrada ambígua · requer esclarecimento",
            "targetQueue": "Fila de conferência manual",
            "confidence": "incerta",
            "abstentionNote": (
                f"{pii_prefix}Abstinência segura: faltam número de processo, unidade solicitante ou objeto claro."
            ),
            "sources": active_sources,
            "draftTitle": f"Pedido de esclarecimento — {bot_name}",
            "draftBody": (
                "Prezado(a) solicitante,\n\n"
                f'Para dar andamento à demanda "{sanitized_prompt}", solicitamos complementar:\n'
                "- Unidade de origem e responsável;\n"
                "- Número do processo ou contrato relacionado;\n"
                "- Descrição objetiva do item ou prazo envolvido.\n\n"
                "[Rascunho sujeito à revisão humana]"
            ),
            "providerUsed": "abstention_gate_a0",
            "piiMasked": pii_masked,
        }

    # 3. Optional External AI Provider (OpenAI-compatible / OpenRouter)
    settings = get_settings()
    if (
        settings.ai_provider == "openai_compatible"
        and settings.ai_api_key.strip()
        and settings.ai_base_url.strip()
    ):
        try:
            system_msg = (
                f"Você é o assistente '{bot_name}' ({bot_role}) do Cotegov Agents no setor público brasileiro. "
                "Você opera estritamente no nível A0 (somente leitura, triagem, citação de fontes e rascunho editável). "
                "Nunca execute pagamentos, assinaturas ou envios externos. "
                "Responda EXCLUSIVAMENTE em JSON válido com as chaves: "
                "reply (string), classification (string), targetQueue (string), "
                "confidence ('alta'|'média'|'incerta'), draftTitle (string), draftBody (string)."
            )
            async with httpx.AsyncClient(timeout=20.0) as client:
                resp = await client.post(
                    f"{settings.ai_base_url.rstrip('/')}/chat/completions",
                    headers={
                        "Authorization": f"Bearer {settings.ai_api_key.strip()}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "model": settings.ai_model,
                        "temperature": 0.2,
                        "response_format": {"type": "json_object"},
                        "messages": [
                            {"role": "system", "content": system_msg},
                            {"role": "user", "content": sanitized_prompt},
                        ],
                    },
                )
                if resp.status_code == 200:
                    content = (
                        resp.json()
                        .get("choices", [{}])[0]
                        .get("message", {})
                        .get("content", "")
                    )
                    parsed = json.loads(content)
                    return {
                        "reply": str(parsed.get("reply", "")),
                        "classification": str(
                            parsed.get("classification", f"{bot_role} · Triagem")
                        ),
                        "targetQueue": str(
                            parsed.get("targetQueue", f"{bot_name} · Mesa de revisão")
                        ),
                        "confidence": parsed.get("confidence", "alta")
                        if parsed.get("confidence") in ("alta", "média", "incerta")
                        else "alta",
                        "abstentionNote": pii_prefix.strip() or None,
                        "sources": active_sources,
                        "draftTitle": str(
                            parsed.get(
                                "draftTitle", f"Minuta de encaminhamento · {bot_name}"
                            )
                        ),
                        "draftBody": str(parsed.get("draftBody", "")),
                        "providerUsed": f"ai:{settings.ai_model}",
                        "piiMasked": pii_masked,
                    }
        except (httpx.HTTPError, ValueError, KeyError) as exc:
            logger.warning("AI provider fallback to local_rules: %s", type(exc).__name__)

    # 4. Deterministic Local Rules Fallback (always available, zero cost)
    primary_source = active_sources[0]["title"] if active_sources else "normativo aplicável"
    return {
        "reply": (
            f"Analisei a solicitação sob a ótica de {bot_role.lower()}. "
            "Organizei a classificação sugerida, as referências consultadas e um "
            "rascunho editável para sua conferência humana:"
        ),
        "classification": f"{bot_role} · Triagem estruturada",
        "targetQueue": f"{bot_name} · Mesa de revisão",
        "confidence": "alta",
        "abstentionNote": pii_prefix.strip() or None,
        "sources": active_sources,
        "draftTitle": f"Minuta de encaminhamento · {bot_name}",
        "draftBody": (
            f"Assunto: Encaminhamento preliminar — {bot_name}\n\n"
            f'1. Síntese da demanda:\n"{sanitized_prompt}"\n\n'
            "2. Encaminhamento sugerido:\n"
            f"- Verificar enquadramento conforme {primary_source}.\n"
            "- Conferir anexos obrigatórios antes do protocolo oficial.\n"
            "- Submeter à validação da chefia/servidor responsável.\n\n"
            "Observação: Rascunho gerado pela API Cotegov (nível A0) para apoio à decisão humana."
        ),
        "providerUsed": "api:local_rules",
        "piiMasked": pii_masked,
    }
