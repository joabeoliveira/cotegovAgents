from __future__ import annotations

import re
import secrets
import unicodedata
from typing import Any

CPF_PATTERN = re.compile(r"\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b")

GUARDRAIL_TEXT = (
    "Opera em modo assistido (somente leitura): prepara análises e minutas com "
    "fontes visíveis; nunca executa atos externos nem substitui assinatura humana."
)
AUTONOMY_TEXT = "Modo Assistido · Revisão humana"
VALID_TONES = ("green", "purple", "blue", "orange", "coral", "teal")


def mask_pii(text: str) -> str:
    """Mask CPF patterns before embedding user text in agent definitions."""
    return CPF_PATTERN.sub("[CPF OCULTADO - LGPD]", text or "")


def _normalize(text: str) -> str:
    decomposed = unicodedata.normalize("NFKD", text or "")
    stripped = "".join(ch for ch in decomposed if not unicodedata.combining(ch))
    return re.sub(r"\s+", " ", stripped.lower()).strip()


def _slugify(text: str, max_len: int = 28) -> str:
    norm = _normalize(text)
    slug = re.sub(r"[^a-z0-9]+", "-", norm).strip("-")
    if not slug:
        return "agente"
    return slug[:max_len].rstrip("-") or "agente"


# Verbs and phrases that express intent to create/assemble an agent or team
_CREATION_VERB_PATTERN = re.compile(
    r"\b(?:crie|criar|cria|monte|montar|monta|configure|configurar|gere|gerar|"
    r"construa|construir|quero|preciso\s+de|gostaria\s+de|adicione|adicionar)\s+"
    r"(?:(?:ter|criar|montar|um|uma|uns|umas|o|a|os|as|nov[oa]s?|de)\s+){0,3}"
    r"(?:agentes?|bots?|assistentes?|equipes?|times?)\b"
)

_EXPLICIT_NEW_PATTERN = re.compile(
    r"\bnov[oa]s?\s+(?:agentes?|bots?|assistentes?|"
    r"(?:equipes?|times?)\s+de\s+(?:agentes?|bots?|assistentes?))\b"
)

_TEAM_PATTERN = re.compile(
    r"\b(?:equipes?|times?|agentes|bots|assistentes|multi[-\s]?agentes?|"
    r"conjunto\s+de\s+(?:agentes?|bots?|assistentes?))\b"
)


def is_agent_creation_intent(prompt: str) -> bool:
    """Detect natural Portuguese requests to create a custom AI agent or multi-agent team."""
    norm = _normalize(prompt)
    if not norm:
        return False
    return bool(
        _CREATION_VERB_PATTERN.search(norm) or _EXPLICIT_NEW_PATTERN.search(norm)
    )


def _is_team_request(prompt: str) -> bool:
    norm = _normalize(prompt)
    return bool(_TEAM_PATTERN.search(norm))


def _make_bot(
    *,
    slug_hint: str,
    name: str,
    role: str,
    tone: str,
    unit_scope: str,
    summary: str,
    instructions: str,
    skill_ids: list[str],
    connector_ids: list[str],
    quick_prompts: list[dict[str, str]],
    initial_prompt: str,
    sources: list[dict[str, str]],
) -> dict[str, Any]:
    safe_tone = tone if tone in VALID_TONES else "teal"
    topic = name.replace("Assistente de ", "").replace("Agente de ", "")
    suggested_skills = [
        {
            "id": f"skill-custom-{_slugify(slug_hint)}-triagem",
            "name": f"Triagem de {topic}",
            "description": f"Classifica demandas e identifica encaminhamentos para {topic}.",
            "instructions": f"1. Identifique o objeto e a unidade responsável.\n2. Separe fatos informados de lacunas.\n3. Sugira prioridade e encaminhamento preliminar.\n4. Registre a justificativa e solicite revisão humana antes do envio.",
            "trigger": f"Quando receber uma demanda, documento ou manifestação relacionada a {topic}.",
        },
        {
            "id": f"skill-custom-{_slugify(slug_hint)}-revisao",
            "name": f"Checklist e revisão de {topic}",
            "description": f"Prepara checklist documental e minuta revisável para {topic}.",
            "instructions": f"1. Liste requisitos e documentos pertinentes a {topic}.\n2. Marque cada item como confirmado, pendente ou não aplicável.\n3. Indique fontes e incertezas sem inventar dados.\n4. Formate conclusão, pendências e próximos passos.\n5. Encaminhe para validação humana; não pratique atos externos.",
            "trigger": f"Quando for solicitada análise, conferência documental ou minuta sobre {topic}.",
        },
    ]
    return {
        "id": f"custom-{_slugify(slug_hint)}-{secrets.token_hex(2)}",
        "name": name,
        "role": role,
        "tone": safe_tone,
        "autonomy": AUTONOMY_TEXT,
        "status": "ativo",
        "unitScope": unit_scope,
        "knowledgeScopes": [unit_scope],
        "pendingCount": 0,
        "summary": summary,
        "instructions": instructions,
        "guardrail": GUARDRAIL_TEXT,
        "isCustom": True,
        "skillIds": list(skill_ids),
        "connectorIds": list(connector_ids),
        "quickPrompts": [
            {"label": qp["label"], "prompt": qp["prompt"]} for qp in quick_prompts[:3]
        ],
        "initialPrompt": initial_prompt,
        "sources": [
            {
                "code": s["code"],
                "title": s["title"],
                "section": s["section"],
                "origin": s["origin"],
            }
            for s in sources
        ],
        "suggestedSkills": suggested_skills,
    }


_DOMAIN_SPECS: list[dict[str, Any]] = [
    {
        "key": "ouvidoria",
        "keywords": (
            "ouvidoria",
            "lai",
            "acesso a informacao",
            "transparencia",
            "manifestacao",
            "e-sic",
            "esic",
            "fala.br",
            "denuncia",
            "reclamacao",
            "elogio",
        ),
        "primary": {
            "slug_hint": "ouvidoria-lai",
            "name": "Agente de Ouvidoria & LAI",
            "role": "OUVIDORIA · LAI",
            "tone": "teal",
            "unit_scope": "Ouvidoria Geral · Acesso à Informação",
            "summary": (
                "Acompanha prazos da Lei de Acesso à Informação (LAI), classifica "
                "manifestações da Ouvidoria e prepara minutas de resposta com fontes visíveis."
            ),
            "instructions": (
                "1. Classificar manifestações (solicitação, reclamação, denúncia, elogio ou pedido LAI).\n"
                "2. Controlar prazos legais de 20 dias (+10 prorrogáveis na LAI) e 30 dias na Ouvidoria.\n"
                "3. Ocultar dados pessoais (LGPD) e submeter toda minuta à revisão humana antes do envio."
            ),
            "skill_ids": ["sk-triagem", "sk-lgpd"],
            "connector_ids": ["conn-gmail", "conn-google-docs"],
            "quick_prompts": [
                {
                    "label": "Prazos LAI a vencer",
                    "prompt": "Liste os pedidos da LAI com prazo de 20 dias próximo do vencimento e sugira minuta de resposta.",
                },
                {
                    "label": "Triar manifestação",
                    "prompt": "Classifique esta manifestação da Ouvidoria, identifique a secretaria competente e oculte CPFs.",
                },
                {
                    "label": "Pedido de prorrogação",
                    "prompt": "Elabore minuta fundamentada de prorrogação de prazo por 10 dias conforme a Lei 12.527/2011.",
                },
            ],
            "initial_prompt": (
                "Organize os pedidos da LAI e manifestações da Ouvidoria com prazo "
                "próximo do vencimento e prepare minutas de encaminhamento para revisão humana."
            ),
            "sources": [
                {
                    "code": "LEI-12527",
                    "title": "Lei nº 12.527/2011 · Lei de Acesso à Informação (LAI)",
                    "section": "Art. 11 · Prazos de Resposta e Prorrogação",
                    "origin": "Legislação Federal",
                },
                {
                    "code": "LEI-13460",
                    "title": "Lei nº 13.460/2017 · Código de Defesa do Usuário de Serviços Públicos",
                    "section": "Cap. III · Manifestações na Ouvidoria",
                    "origin": "Legislação Federal",
                },
            ],
        },
        "complementary": [
            {
                "slug_hint": "triador-manifestacoes",
                "name": "Triador de Manifestações",
                "role": "OUVIDORIA · TRIAGEM",
                "tone": "green",
                "unit_scope": "Ouvidoria Geral · Recepção e Encaminhamento",
                "summary": (
                    "Recebe relatos de cidadãos, identifica a unidade competente e "
                    "sinaliza prioridades de Saúde, Educação e serviços essenciais."
                ),
                "instructions": (
                    "1. Identificar o assunto e a secretaria responsável pela manifestação.\n"
                    "2. Priorizar demandas com impacto direto ao atendimento do cidadão.\n"
                    "3. Nunca enviar respostas externas sem validação humana."
                ),
                "skill_ids": ["sk-triagem", "sk-lgpd"],
                "connector_ids": ["conn-gmail", "conn-google-sheets"],
                "quick_prompts": [
                    {
                        "label": "Encaminhar à secretaria",
                        "prompt": "Sugira o encaminhamento interno adequado para a manifestação recebida hoje.",
                    },
                    {
                        "label": "Resumo semanal",
                        "prompt": "Consolide os temas mais recorrentes da Ouvidoria nesta semana para relatório gerencial.",
                    },
                    {
                        "label": "Checar sigilo LGPD",
                        "prompt": "Verifique se a minuta de resposta contém dados pessoais sensíveis que precisem ser ocultados.",
                    },
                ],
                "initial_prompt": "Triar manifestações pendentes da Ouvidoria por secretaria e prioridade.",
                "sources": [
                    {
                        "code": "LGPD-13709",
                        "title": "Lei nº 13.709/2018 · LGPD",
                        "section": "Art. 6º · Minimização e Proteção de Dados",
                        "origin": "Legislação Federal",
                    }
                ],
            },
            {
                "slug_hint": "monitor-prazos-lai",
                "name": "Monitor de Prazos LAI & LGPD",
                "role": "TRANSPARÊNCIA · PRAZOS",
                "tone": "blue",
                "unit_scope": "Controladoria · Transparência Ativa e Passiva",
                "summary": (
                    "Monitora prazos de resposta da LAI, alertas de recurso e "
                    "conformidade com a LGPD antes da publicação."
                ),
                "instructions": (
                    "1. Alertar sobre pedidos próximos de 15 e 20 dias corridos.\n"
                    "2. Conferir fundamentação legal em casos de informação restrita.\n"
                    "3. Registrar trilha de revisão humana obrigatória."
                ),
                "skill_ids": ["sk-lgpd"],
                "connector_ids": ["conn-google-calendar", "conn-google-sheets"],
                "quick_prompts": [
                    {
                        "label": "Painel de prazos",
                        "prompt": "Monte um checklist de pedidos LAI em alerta de vencimento nos próximos 5 dias.",
                    },
                    {
                        "label": "Revisão de tarjamento",
                        "prompt": "Indique quais campos devem ser tarjados por LGPD antes de liberar o documento solicitado.",
                    },
                    {
                        "label": "Transparência ativa",
                        "prompt": "Sugira itens frequentes do e-SIC que podem ser publicados em transparência ativa.",
                    },
                ],
                "initial_prompt": "Revisar prazos críticos da LAI e checklist de conformidade LGPD.",
                "sources": [
                    {
                        "code": "LEI-12527",
                        "title": "Lei nº 12.527/2011 · Lei de Acesso à Informação (LAI)",
                        "section": "Art. 31 · Tratamento de Informações Pessoais",
                        "origin": "Legislação Federal",
                    }
                ],
            },
        ],
    },
    {
        "key": "licitacoes",
        "keywords": (
            "licitac",
            "pregao",
            "edital",
            "etp",
            "dfd",
            "termo de referencia",
            "pncp",
            "compras",
            "cotacao",
            "dispensa",
            "inexigibilidade",
            "14.133",
            "14133",
        ),
        "primary": {
            "slug_hint": "licitacoes-14133",
            "name": "Especialista em Licitações & Pregão",
            "role": "LICITAÇÕES · LEI 14.133",
            "tone": "purple",
            "unit_scope": "Comissão de Contratação · Licitações",
            "summary": (
                "Apoia a fase preparatória da Lei nº 14.133/2021 conferindo DFD, "
                "ETP, Termo de Referência e pesquisa de preços em modo somente leitura."
            ),
            "instructions": (
                "1. Conferir checklist da fase preparatória (DFD, ETP, TR, mapa de riscos e pesquisa de preços).\n"
                "2. Apontar lacunas documentais e referenciar artigos da Lei nº 14.133/2021.\n"
                "3. Nunca homologar, adjudicar, habilitar licitantes ou publicar editais."
            ),
            "skill_ids": ["sk-14133", "sk-triagem"],
            "connector_ids": ["conn-cotegov", "conn-pncp", "conn-comprasgov"],
            "quick_prompts": [
                {
                    "label": "Checklist fase preparatória",
                    "prompt": "Revise os itens obrigatórios da fase preparatória (Art. 18 da Lei 14.133/2021) para o processo.",
                },
                {
                    "label": "Conferir pesquisa de preços",
                    "prompt": "Verifique se a cesta de preços atende aos critérios de pesquisa pública e aponte pendências.",
                },
                {
                    "label": "Pontos de atenção do edital",
                    "prompt": "Liste os principais pontos de atenção em habilitação e prazos para conferência do pregoeiro.",
                },
            ],
            "initial_prompt": (
                "Prepare o checklist da fase preparatória conforme a Lei nº 14.133/2021 "
                "e destaque documentos pendentes para revisão da equipe de contratação."
            ),
            "sources": [
                {
                    "code": "LEI-14133",
                    "title": "Lei nº 14.133/2021 · Nova Lei de Licitações e Contratos",
                    "section": "Art. 18 · Instrução da Fase Preparatória",
                    "origin": "Legislação Federal",
                },
                {
                    "code": "IN-SEGES-65",
                    "title": "IN SEGES/ME nº 65/2021 · Pesquisa de Preços",
                    "section": "Art. 5º · Parâmetros de Pesquisa",
                    "origin": "Normativo Federal",
                },
            ],
        },
        "complementary": [
            {
                "slug_hint": "pesquisa-precos-pncp",
                "name": "Analista de Pesquisa de Preços",
                "role": "COTAÇÕES · PNCP",
                "tone": "blue",
                "unit_scope": "Núcleo de Cotações e Pesquisa de Mercado",
                "summary": (
                    "Organiza referências de preços públicos no PNCP e Compras.gov.br "
                    "e sinaliza discrepâncias para validação técnica."
                ),
                "instructions": (
                    "1. Estruturar comparativo de preços por item CATMAT/CATSER.\n"
                    "2. Destacar outliers e fontes faltantes antes do fechamento do mapa.\n"
                    "3. Confirmar todas as cotações nos portais oficiais com revisão humana."
                ),
                "skill_ids": ["sk-14133"],
                "connector_ids": ["conn-cotegov", "conn-comprasgov", "conn-pncp"],
                "quick_prompts": [
                    {
                        "label": "Estruturar cesta de preços",
                        "prompt": "Organize um roteiro de pesquisa de preços com no mínimo 3 fontes públicas válidas.",
                    },
                    {
                        "label": "Sinalizar sobrepreço",
                        "prompt": "Aponte critérios para identificar valores inexequíveis ou acima da mediana de mercado.",
                    },
                    {
                        "label": "Nota técnica de cotação",
                        "prompt": "Redija minuta de justificativa metodológica da pesquisa de preços para revisão humana.",
                    },
                ],
                "initial_prompt": "Estruturar pesquisa de preços públicos com fontes rastreáveis para revisão.",
                "sources": [
                    {
                        "code": "IN-SEGES-65",
                        "title": "IN SEGES/ME nº 65/2021 · Pesquisa de Preços",
                        "section": "Art. 6º · Metodologia de Cálculo",
                        "origin": "Normativo Federal",
                    }
                ],
            }
        ],
    },
    {
        "key": "contratos",
        "keywords": (
            "contrato",
            "repactuac",
            "reajuste",
            "aditivo",
            "vigencia",
            "fiscalizacao",
            "pcfp",
            "ata de registro",
            "fornecedor",
        ),
        "primary": {
            "slug_hint": "gestor-contratos",
            "name": "Gestor de Contratos & Repactuação",
            "role": "CONTRATOS · FISCALIZAÇÃO",
            "tone": "blue",
            "unit_scope": "Gestão e Fiscalização Contratual",
            "summary": (
                "Acompanha vigências contratuais (60/30 dias), checklists de "
                "fiscalização e memórias preliminares de reajuste e repactuação."
            ),
            "instructions": (
                "1. Monitorar prazos de vigência e gerar alertas preventivos de renovação.\n"
                "2. Conferir documentação de pedidos de repactuação e reajuste (PCFP e índices).\n"
                "3. Nunca atestar notas, aplicar sanções ou assinar aditivos automaticamente."
            ),
            "skill_ids": ["sk-vigencia", "sk-14133"],
            "connector_ids": ["conn-repactuagov", "conn-pncp", "conn-google-sheets"],
            "quick_prompts": [
                {
                    "label": "Contratos a vencer (60d)",
                    "prompt": "Liste os pontos críticos para avaliar prorrogação de contratos com vencimento em 60 dias.",
                },
                {
                    "label": "Checklist de repactuação",
                    "prompt": "Monte um checklist documental para conferir pedido de repactuação com base em CCT.",
                },
                {
                    "label": "Minuta de notificação",
                    "prompt": "Prepare minuta de ofício preventivo ao fornecedor solicitando regularidade fiscal para revisão humana.",
                },
            ],
            "initial_prompt": (
                "Verifique prazos de vigência contratual e prepare um roteiro de "
                "conferência para o fiscal responsável."
            ),
            "sources": [
                {
                    "code": "LEI-14133",
                    "title": "Lei nº 14.133/2021 · Gestão e Fiscalização Contratual",
                    "section": "Art. 117 e Art. 135 · Fiscalização e Repactuação",
                    "origin": "Legislação Federal",
                }
            ],
        },
        "complementary": [
            {
                "slug_hint": "auditor-vigencia-aditivos",
                "name": "Auditor de Prazos & Aditivos",
                "role": "VIGÊNCIA · ADITIVOS",
                "tone": "orange",
                "unit_scope": "Controle de Aditivos e Vigências",
                "summary": (
                    "Verifica limites legais de acréscimos/supressões (25%/50%) e "
                    "cronogramas de prorrogação contratual."
                ),
                "instructions": (
                    "1. Conferir histórico de aditivos para respeitar limites da Lei nº 14.133/2021.\n"
                    "2. Sinalizar necessidade de pesquisa de vantajosidade antes da prorrogação.\n"
                    "3. Submeter toda nota técnica à assinatura do gestor."
                ),
                "skill_ids": ["sk-vigencia"],
                "connector_ids": ["conn-repactuagov", "conn-google-calendar"],
                "quick_prompts": [
                    {
                        "label": "Limite de acréscimo",
                        "prompt": "Verifique os requisitos legais para termo aditivo quantitativo dentro do limite de 25%.",
                    },
                    {
                        "label": "Vantajosidade",
                        "prompt": "Liste os documentos necessários para comprovar vantajosidade na prorrogação contratual.",
                    },
                    {
                        "label": "Agenda de vencimentos",
                        "prompt": "Organize um calendário preventivo de avisos de 90, 60 e 30 dias para os fiscais.",
                    },
                ],
                "initial_prompt": "Conferir prazos de aditivos e requisitos de vantajosidade contratual.",
                "sources": [
                    {
                        "code": "LEI-14133",
                        "title": "Lei nº 14.133/2021 · Alteração dos Contratos",
                        "section": "Art. 124 e Art. 125 · Limites de Aditivos",
                        "origin": "Legislação Federal",
                    }
                ],
            }
        ],
    },
    {
        "key": "saude",
        "keywords": (
            "saude",
            "hospital",
            "ubs",
            "sus",
            "medicamento",
            "insumo hospitalar",
            "farmacia",
            "vigilancia sanitaria",
            "upa",
            "atencao basica",
        ),
        "primary": {
            "slug_hint": "gestao-saude",
            "name": "Assistente de Gestão em Saúde",
            "role": "SAÚDE · GESTÃO",
            "tone": "teal",
            "unit_scope": "Secretaria Municipal de Saúde",
            "summary": (
                "Prioriza demandas de unidades de saúde (UBS/UPA), acompanha insumos "
                "essenciais e organiza minutas com proteção rigorosa de dados (LGPD)."
            ),
            "instructions": (
                "1. Priorizar demandas com impacto assistencial direto na rede de saúde.\n"
                "2. Garantir minimização estrita de dados de pacientes (LGPD).\n"
                "3. Preparar análises e minutas somente leitura para validação da equipe técnica."
            ),
            "skill_ids": ["sk-triagem", "sk-lgpd"],
            "connector_ids": ["conn-google-sheets", "conn-google-docs"],
            "quick_prompts": [
                {
                    "label": "Priorizar demandas UBS",
                    "prompt": "Classifique as solicitações das unidades de saúde por criticidade assistencial.",
                },
                {
                    "label": "Alerta de insumos",
                    "prompt": "Prepare resumo preventivo de itens hospitalares próximos do estoque mínimo.",
                },
                {
                    "label": "Minuta de encaminhamento",
                    "prompt": "Redija minuta de despacho para compras emergenciais de insumos com revisão humana.",
                },
            ],
            "initial_prompt": (
                "Organize as prioridades administrativas da Secretaria de Saúde e "
                "sinalize riscos de desabastecimento para revisão humana."
            ),
            "sources": [
                {
                    "code": "LEI-8080",
                    "title": "Lei nº 8.080/1990 · Lei Orgânica da Saúde (SUS)",
                    "section": "Cap. II · Princípios e Diretrizes de Gestão",
                    "origin": "Legislação Federal",
                },
                {
                    "code": "LGPD-13709",
                    "title": "Lei nº 13.709/2018 · LGPD",
                    "section": "Art. 11 · Proteção de Dados Sensíveis de Saúde",
                    "origin": "Legislação Federal",
                },
            ],
        },
        "complementary": [
            {
                "slug_hint": "insumos-farmacia-saude",
                "name": "Monitor de Insumos & Farmácia",
                "role": "SAÚDE · INSUMOS",
                "tone": "coral",
                "unit_scope": "Assistência Farmacêutica · Almoxarifado Saúde",
                "summary": (
                    "Acompanha ponto de reposição, validade de lotes e solicitações "
                    "de abastecimento da rede de saúde."
                ),
                "instructions": (
                    "1. Sinalizar medicamentos e insumos abaixo do estoque mínimo.\n"
                    "2. Preparar memorando de reposição para a coordenação de compras.\n"
                    "3. Nunca emitir ordens de fornecimento automaticamente."
                ),
                "skill_ids": ["sk-triagem"],
                "connector_ids": ["conn-google-sheets", "conn-cotegov"],
                "quick_prompts": [
                    {
                        "label": "Itens em ponto crítico",
                        "prompt": "Monte um checklist de conferência para medicamentos com menos de 30 dias de cobertura.",
                    },
                    {
                        "label": "Validade de lotes",
                        "prompt": "Estruture alerta preventivo de lotes com vencimento nos próximos 90 dias.",
                    },
                    {
                        "label": "Solicitação de reposição",
                        "prompt": "Redija minuta de DFD simplificado para reposição de insumos essenciais.",
                    },
                ],
                "initial_prompt": "Revisar alertas de estoque mínimo e validade de insumos da Saúde.",
                "sources": [
                    {
                        "code": "ALM-02",
                        "title": "Manual de Almoxarifado e Assistência Farmacêutica",
                        "section": "Seção 3 · Ponto de Reposição e Validade",
                        "origin": "Guia Público",
                    }
                ],
            }
        ],
    },
    {
        "key": "educacao",
        "keywords": (
            "educacao",
            "escola",
            "creche",
            "merenda",
            "transporte escolar",
            "fundeb",
            "docente",
            "professor",
            "matricula",
            "ensino",
        ),
        "primary": {
            "slug_hint": "gestao-educacao",
            "name": "Assistente de Gestão Escolar & Educação",
            "role": "EDUCAÇÃO · GESTÃO",
            "tone": "green",
            "unit_scope": "Secretaria de Educação",
            "summary": (
                "Organiza demandas de escolas e creches, acompanha calendário letivo, "
                "merenda e transporte escolar sob supervisão humana."
            ),
            "instructions": (
                "1. Priorizar demandas que afetam diretamente o funcionamento de escolas e creches.\n"
                "2. Proteger dados de alunos e famílias conforme a LGPD.\n"
                "3. Preparar minutas de ofícios e checklists para aprovação da gestão."
            ),
            "skill_ids": ["sk-triagem", "sk-lgpd"],
            "connector_ids": ["conn-google-sheets", "conn-google-calendar"],
            "quick_prompts": [
                {
                    "label": "Demandas das escolas",
                    "prompt": "Priorize as solicitações de manutenção e suprimentos das escolas municipais.",
                },
                {
                    "label": "Merenda e transporte",
                    "prompt": "Revise o checklist de acompanhamento de contratos de merenda e transporte escolar.",
                },
                {
                    "label": "Circular às unidades",
                    "prompt": "Elabore minuta de circular interna sobre prazos do calendário letivo para revisão humana.",
                },
            ],
            "initial_prompt": (
                "Organize as demandas prioritárias das escolas e creches e prepare "
                "encaminhamentos para revisão da Secretaria de Educação."
            ),
            "sources": [
                {
                    "code": "LDB-9394",
                    "title": "Lei nº 9.394/1996 · Diretrizes e Bases da Educação (LDB)",
                    "section": "Título IV · Organização da Educação Nacional",
                    "origin": "Legislação Federal",
                }
            ],
        },
        "complementary": [
            {
                "slug_hint": "logistica-escolar",
                "name": "Monitor de Merenda & Transporte Escolar",
                "role": "EDUCAÇÃO · LOGÍSTICA",
                "tone": "orange",
                "unit_scope": "Coordenação de Alimentação e Transporte Escolar",
                "summary": (
                    "Acompanha rotas, entregas de merenda e vigência de contratos "
                    "de apoio escolar."
                ),
                "instructions": (
                    "1. Conferir relatórios de entregas e rotas escolares.\n"
                    "2. Sinalizar pendências de contratos antes do início do bimestre.\n"
                    "3. Manter toda decisão condicionada à validação do fiscal."
                ),
                "skill_ids": ["sk-vigencia", "sk-triagem"],
                "connector_ids": ["conn-google-sheets", "conn-repactuagov"],
                "quick_prompts": [
                    {
                        "label": "Checklist PNAE",
                        "prompt": "Prepare checklist documental para conferência de entregas da alimentação escolar.",
                    },
                    {
                        "label": "Vistorias de frota",
                        "prompt": "Organize um lembrete preventivo de vistorias do transporte escolar.",
                    },
                    {
                        "label": "Relatório mensal",
                        "prompt": "Estruture minuta de relatório mensal de acompanhamento logístico escolar.",
                    },
                ],
                "initial_prompt": "Conferir pendências de merenda e transporte escolar para revisão.",
                "sources": [
                    {
                        "code": "LEI-11947",
                        "title": "Lei nº 11.947/2009 · Programa Nacional de Alimentação Escolar (PNAE)",
                        "section": "Art. 14 · Diretrizes e Acompanhamento",
                        "origin": "Legislação Federal",
                    }
                ],
            }
        ],
    },
    {
        "key": "tributos",
        "keywords": (
            "tributo",
            "fazenda",
            "iptu",
            "iss",
            "itbi",
            "divida ativa",
            "arrecadac",
            "alvara",
            "orcamento",
            "empenho",
            "nota fiscal",
            "financeiro",
            "contabilidade",
        ),
        "primary": {
            "slug_hint": "fazenda-tributos",
            "name": "Assistente Fazendário & Tributário",
            "role": "FAZENDA · TRIBUTOS",
            "tone": "orange",
            "unit_scope": "Secretaria da Fazenda · Arrecadação e Finanças",
            "summary": (
                "Apoia triagem de processos tributários, conferência documental de "
                "liquidação e organização de calendário fiscal em modo somente leitura."
            ),
            "instructions": (
                "1. Conferir requisitos documentais de requerimentos fiscais e liquidação da despesa.\n"
                "2. Ocultar CPFs e dados fiscais sensíveis (LGPD e sigilo fiscal).\n"
                "3. Nunca efetuar pagamentos, lançamentos ou baixa de tributos automaticamente."
            ),
            "skill_ids": ["sk-triagem", "sk-lgpd"],
            "connector_ids": ["conn-google-sheets", "conn-google-docs"],
            "quick_prompts": [
                {
                    "label": "Checklist de liquidação",
                    "prompt": "Confira os documentos obrigatórios para liquidação da despesa conforme Art. 63 da Lei 4.320/1964.",
                },
                {
                    "label": "Triagem tributária",
                    "prompt": "Classifique o requerimento tributário recebido e indique a documentação complementar necessária.",
                },
                {
                    "label": "Calendário fiscal",
                    "prompt": "Organize lembretes de obrigações acessórias e relatórios da LRF para a equipe.",
                },
            ],
            "initial_prompt": (
                "Organize a conferência documental de processos fazendários e "
                "prepare minutas de despacho para revisão da equipe."
            ),
            "sources": [
                {
                    "code": "LEI-4320",
                    "title": "Lei nº 4.320/1964 · Normas Gerais de Direito Financeiro",
                    "section": "Art. 63 · Liquidação da Despesa",
                    "origin": "Legislação Federal",
                },
                {
                    "code": "LC-101",
                    "title": "LC nº 101/2000 · Lei de Responsabilidade Fiscal (LRF)",
                    "section": "Cap. IX · Transparência e Controle",
                    "origin": "Legislação Federal",
                },
            ],
        },
        "complementary": [
            {
                "slug_hint": "execucao-orcamentaria",
                "name": "Analista de Execução Orçamentária",
                "role": "ORÇAMENTO · LRF",
                "tone": "blue",
                "unit_scope": "Planejamento e Controle Orçamentário",
                "summary": (
                    "Monitora saldos de dotações, prazos de empenho e relatórios "
                    "bimestrais da LRF."
                ),
                "instructions": (
                    "1. Sinalizar dotações com baixa disponibilidade para análise do ordenador.\n"
                    "2. Preparar resumos de execução para revisão humana.\n"
                    "3. Nunca autorizar empenhos ou transferências."
                ),
                "skill_ids": ["sk-vigencia"],
                "connector_ids": ["conn-google-sheets", "conn-onedrive"],
                "quick_prompts": [
                    {
                        "label": "Revisão de dotações",
                        "prompt": "Estruture um quadro-resumo para acompanhar saldos orçamentários por secretaria.",
                    },
                    {
                        "label": "Roteiro RREO/RGF",
                        "prompt": "Liste o checklist de fechamento dos relatórios fiscais da LRF.",
                    },
                    {
                        "label": "Restos a pagar",
                        "prompt": "Prepare roteiro de conferência de restos a pagar não processados.",
                    },
                ],
                "initial_prompt": "Preparar painel de conferência orçamentária e prazos da LRF.",
                "sources": [
                    {
                        "code": "LC-101",
                        "title": "LC nº 101/2000 · Lei de Responsabilidade Fiscal (LRF)",
                        "section": "Art. 52 e Art. 54 · RREO e RGF",
                        "origin": "Legislação Federal",
                    }
                ],
            }
        ],
    },
    {
        "key": "obras",
        "keywords": (
            "obra",
            "engenharia",
            "infraestrutura",
            "pavimentac",
            "medicao",
            "bdi",
            "sinapi",
            "cronograma fisico",
            "urbanismo",
            "manutencao predial",
        ),
        "primary": {
            "slug_hint": "obras-engenharia",
            "name": "Assistente de Obras & Engenharia Pública",
            "role": "OBRAS · ENGENHARIA",
            "tone": "coral",
            "unit_scope": "Secretaria de Obras e Infraestrutura",
            "summary": (
                "Apoia conferência de boletins de medição, cronogramas físico-financeiros "
                "e checklists técnicos de obras públicas sob revisão do engenheiro fiscal."
            ),
            "instructions": (
                "1. Conferir consistência documental de medições, ART/RRT e diário de obras.\n"
                "2. Sinalizar desvios no cronograma físico-financeiro para o fiscal técnico.\n"
                "3. Nunca atestar medições ou autorizar liberações financeiras."
            ),
            "skill_ids": ["sk-vigencia", "sk-14133"],
            "connector_ids": ["conn-google-sheets", "conn-google-drive"],
            "quick_prompts": [
                {
                    "label": "Checklist de medição",
                    "prompt": "Liste os documentos obrigatórios para conferência de boletim de medição de obra pública.",
                },
                {
                    "label": "Atraso de cronograma",
                    "prompt": "Elabore minuta de notificação preventiva por desvio no cronograma físico-financeiro.",
                },
                {
                    "label": "Conferência SINAPI/BDI",
                    "prompt": "Aponte os itens essenciais para verificar planilhas orçamentárias com referência SINAPI.",
                },
            ],
            "initial_prompt": (
                "Prepare o checklist técnico de acompanhamento de obras e medições "
                "para validação do engenheiro fiscal."
            ),
            "sources": [
                {
                    "code": "LEI-14133",
                    "title": "Lei nº 14.133/2021 · Obras e Serviços de Engenharia",
                    "section": "Art. 23 §2º · Referência SINAPI/SICRO e Fiscalização",
                    "origin": "Legislação Federal",
                }
            ],
        },
        "complementary": [
            {
                "slug_hint": "conferente-medicoes",
                "name": "Conferente de Medições & Cronogramas",
                "role": "MEDIÇÕES · BDI",
                "tone": "orange",
                "unit_scope": "Fiscalização de Obras · Medições",
                "summary": (
                    "Organiza planilhas de medição, prazos de execução e pendências "
                    "de recebimento provisório e definitivo."
                ),
                "instructions": (
                    "1. Verificar datas de vencimento do prazo de execução e garantia.\n"
                    "2. Consolidar pendências fotográficas e de diário de obra.\n"
                    "3. Submeter o relatório à assinatura do responsável técnico."
                ),
                "skill_ids": ["sk-vigencia"],
                "connector_ids": ["conn-google-sheets", "conn-google-calendar"],
                "quick_prompts": [
                    {
                        "label": "Recebimento provisório",
                        "prompt": "Prepare checklist para termo de recebimento provisório de obra pública.",
                    },
                    {
                        "label": "Controle de garantias",
                        "prompt": "Organize alertas de vencimento de garantias contratuais de obras em andamento.",
                    },
                    {
                        "label": "Resumo executivo",
                        "prompt": "Monte resumo semanal de avanço físico das obras prioritárias.",
                    },
                ],
                "initial_prompt": "Conferir pendências de medições e prazos de execução de obras.",
                "sources": [
                    {
                        "code": "LEI-14133",
                        "title": "Lei nº 14.133/2021 · Recebimento do Objeto",
                        "section": "Art. 140 · Recebimento Provisório e Definitivo",
                        "origin": "Legislação Federal",
                    }
                ],
            }
        ],
    },
    {
        "key": "meio_ambiente",
        "keywords": (
            "meio ambiente",
            "ambiental",
            "licenciamento",
            "residuo",
            "arborizac",
            "saneamento",
            "sustentabilidade",
            "desmatamento",
        ),
        "primary": {
            "slug_hint": "gestao-ambiental",
            "name": "Assistente de Gestão Ambiental",
            "role": "MEIO AMBIENTE · LICENCIAMENTO",
            "tone": "green",
            "unit_scope": "Secretaria de Meio Ambiente",
            "summary": (
                "Apoia triagem de processos de licenciamento ambiental, controle de "
                "condicionantes e minutas técnicas em modo assistido."
            ),
            "instructions": (
                "1. Conferir documentação mínima de pedidos de licenciamento e poda/arborização.\n"
                "2. Monitorar prazos de condicionantes ambientais e encaminhar alertas.\n"
                "3. Nunca deferir licenças ou aplicar autuações automaticamente."
            ),
            "skill_ids": ["sk-triagem", "sk-lgpd"],
            "connector_ids": ["conn-google-docs", "conn-google-drive"],
            "quick_prompts": [
                {
                    "label": "Checklist de licenciamento",
                    "prompt": "Liste os documentos essenciais para conferência preliminar de licenciamento ambiental.",
                },
                {
                    "label": "Prazos de condicionantes",
                    "prompt": "Organize alertas preventivos para acompanhamento de condicionantes ambientais.",
                },
                {
                    "label": "Minuta de vistoria",
                    "prompt": "Prepare roteiro estruturado de relatório de vistoria ambiental para revisão técnica.",
                },
            ],
            "initial_prompt": (
                "Organize os processos de licenciamento e prazos de condicionantes "
                "ambientais para revisão da equipe técnica."
            ),
            "sources": [
                {
                    "code": "LEI-6938",
                    "title": "Lei nº 6.938/1981 · Política Nacional do Meio Ambiente",
                    "section": "Art. 10 · Licenciamento Ambiental",
                    "origin": "Legislação Federal",
                }
            ],
        },
        "complementary": [
            {
                "slug_hint": "monitor-condicionantes",
                "name": "Monitor de Licenças & Condicionantes",
                "role": "AMBIENTAL · PRAZOS",
                "tone": "teal",
                "unit_scope": "Fiscalização e Controle Ambiental",
                "summary": (
                    "Acompanha vencimentos de licenças, relatórios de resíduos e "
                    "prazos de resposta a notificações."
                ),
                "instructions": (
                    "1. Sinalizar licenças com renovação prevista nos próximos 120 dias.\n"
                    "2. Consolidar pendências documentais para revisão do analista ambiental."
                ),
                "skill_ids": ["sk-vigencia"],
                "connector_ids": ["conn-google-calendar", "conn-google-sheets"],
                "quick_prompts": [
                    {
                        "label": "Licenças a renovar",
                        "prompt": "Estruture lista de verificação para pedidos de renovação de licença ambiental.",
                    },
                    {
                        "label": "Gestão de resíduos",
                        "prompt": "Prepare resumo de indicadores para acompanhamento de resíduos sólidos.",
                    },
                    {
                        "label": "Ofício técnico",
                        "prompt": "Elabore minuta de pedido de complementação técnica para revisão humana.",
                    },
                ],
                "initial_prompt": "Monitorar prazos de licenças e condicionantes ambientais.",
                "sources": [
                    {
                        "code": "LC-140",
                        "title": "LC nº 140/2011 · Cooperação Ambiental",
                        "section": "Art. 9º · Competências Municipais",
                        "origin": "Legislação Federal",
                    }
                ],
            }
        ],
    },
    {
        "key": "juridico",
        "keywords": (
            "juridic",
            "procuradoria",
            "parecer",
            "assessoria juridica",
            "judicial",
            "mandado",
            "oficio judicial",
            "normativo",
            "decreto",
            "portaria",
        ),
        "primary": {
            "slug_hint": "apoio-juridico",
            "name": "Apoio Jurídico & Procuradoria",
            "role": "JURÍDICO · PROCURADORIA",
            "tone": "purple",
            "unit_scope": "Procuradoria-Geral · Consultivo",
            "summary": (
                "Organiza checklists de instrução processual, prazos de ofícios "
                "judiciais e minutas preliminares para revisão exclusiva de procuradores."
            ),
            "instructions": (
                "1. Separar fatos documentados de lacunas que exigem diligência da unidade de origem.\n"
                "2. Citar dispositivos legais aplicáveis sem emitir parecer vinculante definitivo.\n"
                "3. Toda minuta exige revisão e assinatura exclusiva de procurador/assessor jurídico."
            ),
            "skill_ids": ["sk-14133", "sk-lgpd"],
            "connector_ids": ["conn-google-docs", "conn-google-drive"],
            "quick_prompts": [
                {
                    "label": "Checklist Art. 53",
                    "prompt": "Confira se o processo licitatório contém todos os elementos para controle prévio de legalidade.",
                },
                {
                    "label": "Triar ofício judicial",
                    "prompt": "Extraia prazo, objeto e secretaria responsável do ofício judicial recebido (ocultando CPFs).",
                },
                {
                    "label": "Minuta de despacho",
                    "prompt": "Redija minuta preliminar de despacho saneador apontando documentos ausentes.",
                },
            ],
            "initial_prompt": (
                "Organize a conferência preliminar de processos encaminhados à "
                "Procuradoria e sinalize prazos críticos para revisão humana."
            ),
            "sources": [
                {
                    "code": "LEI-14133",
                    "title": "Lei nº 14.133/2021 · Controle Prévio de Legalidade",
                    "section": "Art. 53 · Assessoramento Jurídico",
                    "origin": "Legislação Federal",
                }
            ],
        },
        "complementary": [
            {
                "slug_hint": "prazos-judiciais-normativos",
                "name": "Pesquisador Normativo & Prazos",
                "role": "NORMATIVOS · PRAZOS",
                "tone": "blue",
                "unit_scope": "Procuradoria · Controle de Prazos e Legislação",
                "summary": (
                    "Acompanha prazos de respostas a órgãos de controle (TCE/MP) e "
                    "organiza referências de decretos e portarias."
                ),
                "instructions": (
                    "1. Alertar sobre prazos de ofícios do TCE, Ministério Público e Judiciário.\n"
                    "2. Listar normas correlatas com fonte explícita para conferência humana."
                ),
                "skill_ids": ["sk-lgpd"],
                "connector_ids": ["conn-google-calendar", "conn-google-docs"],
                "quick_prompts": [
                    {
                        "label": "Prazos TCE / MP",
                        "prompt": "Organize um roteiro de acompanhamento de prazos de ofícios de órgãos de controle.",
                    },
                    {
                        "label": "Revisão de minuta",
                        "prompt": "Verifique clareza, numeração e remissões legais da minuta de portaria.",
                    },
                    {
                        "label": "Histórico normativo",
                        "prompt": "Liste os pontos que precisam de conferência de vigência antes de citar o decreto.",
                    },
                ],
                "initial_prompt": "Organizar controle de prazos de ofícios e referências normativas.",
                "sources": [
                    {
                        "code": "LINDB",
                        "title": "Decreto-Lei nº 4.657/1942 · LINDB",
                        "section": "Art. 20 a Art. 22 · Segurança Jurídica na Gestão Pública",
                        "origin": "Legislação Federal",
                    }
                ],
            }
        ],
    },
    {
        "key": "protocolo",
        "keywords": (
            "protocolo",
            "arquivo",
            "sei",
            "processo administrativo",
            "tramitac",
            "oficio",
            "memorando",
            "expediente",
            "documental",
            "temporalidade",
        ),
        "primary": {
            "slug_hint": "protocolo-arquivo",
            "name": "Assistente de Protocolo & Arquivo",
            "role": "PROTOCOLO · ARQUIVO",
            "tone": "blue",
            "unit_scope": "Protocolo Geral · Gestão Documental",
            "summary": (
                "Classifica expedientes recebidos, sugere tramitação entre unidades "
                "e apoia organização arquivística com proteção LGPD."
            ),
            "instructions": (
                "1. Identificar tipo documental, assunto e unidade de destino recomendada.\n"
                "2. Conferir anexos obrigatórios e ocultar dados pessoais em resumos.\n"
                "3. Nunca protocolar, tramitar ou eliminar documentos automaticamente."
            ),
            "skill_ids": ["sk-triagem", "sk-lgpd"],
            "connector_ids": ["conn-gmail", "conn-google-drive"],
            "quick_prompts": [
                {
                    "label": "Classificar expediente",
                    "prompt": "Classifique o ofício recebido e sugira a fila de tramitação adequada.",
                },
                {
                    "label": "Checklist de autuação",
                    "prompt": "Verifique se o expediente possui os dados mínimos para abertura de processo administrativo.",
                },
                {
                    "label": "Tabela de temporalidade",
                    "prompt": "Prepare nota orientativa de conferência arquivística conforme a Lei de Arquivos.",
                },
            ],
            "initial_prompt": (
                "Classifique os expedientes pendentes no Protocolo e sugira "
                "encaminhamentos para revisão humana."
            ),
            "sources": [
                {
                    "code": "LEI-8159",
                    "title": "Lei nº 8.159/1991 · Política Nacional de Arquivos Públicos",
                    "section": "Cap. I · Gestão de Documentos",
                    "origin": "Legislação Federal",
                },
                {
                    "code": "LEI-9784",
                    "title": "Lei nº 9.784/1999 · Processo Administrativo",
                    "section": "Cap. II · Forma, Tempo e Lugar dos Atos",
                    "origin": "Legislação Federal",
                },
            ],
        },
        "complementary": [
            {
                "slug_hint": "triador-expedientes",
                "name": "Triador de Expedientes & Ofícios",
                "role": "EXPEDIENTES · TRAMITAÇÃO",
                "tone": "green",
                "unit_scope": "Expediente · Triagem Interna",
                "summary": (
                    "Resume ofícios e memorandos extensos e prepara despachos de "
                    "encaminhamento interno."
                ),
                "instructions": (
                    "1. Extrair remetente, assunto, prazo e unidade destinatária.\n"
                    "2. Preparar minuta curta de encaminhamento para conferência do servidor."
                ),
                "skill_ids": ["sk-triagem"],
                "connector_ids": ["conn-gmail", "conn-google-docs"],
                "quick_prompts": [
                    {
                        "label": "Resumir ofício",
                        "prompt": "Faça uma síntese objetiva do ofício recebido destacando prazos e anexos.",
                    },
                    {
                        "label": "Minuta de encaminhamento",
                        "prompt": "Redija despacho curto de encaminhamento à secretaria competente.",
                    },
                    {
                        "label": "Conferir pendências",
                        "prompt": "Liste os expedientes sem número de processo ou unidade de origem definida.",
                    },
                ],
                "initial_prompt": "Resumir expedientes pendentes e sugerir encaminhamentos.",
                "sources": [
                    {
                        "code": "LEI-9784",
                        "title": "Lei nº 9.784/1999 · Processo Administrativo",
                        "section": "Art. 22 · Atos do Processo",
                        "origin": "Legislação Federal",
                    }
                ],
            }
        ],
    },
]


def _match_domains(prompt: str) -> list[dict[str, Any]]:
    norm = _normalize(prompt)
    scored: list[tuple[int, int, dict[str, Any]]] = []
    for idx, spec in enumerate(_DOMAIN_SPECS):
        hits = sum(1 for kw in spec["keywords"] if kw in norm)
        if hits > 0:
            scored.append((hits, -idx, spec))
    scored.sort(reverse=True)
    return [item[2] for item in scored]


def _extract_custom_topic(safe_prompt: str) -> str:
    cleaned = safe_prompt.strip().rstrip(".!?")
    # Remove leading creation phrases to isolate the user's subject
    cleaned = re.sub(
        r"^(?:por\s+favor[,\s]*)?(?:eu\s+)?(?:gostaria\s+de\s+|quero\s+|preciso\s+de\s+)?"
        r"(?:crie|criar|cria|monte|montar|monta|configure|configurar|gere|gerar|"
        r"construa|construir|adicione|adicionar)?\s*"
        r"(?:um|uma|uns|umas|nov[oa]s?)?\s*"
        r"(?:equipes?|times?|agentes?|bots?|assistentes?)\s*"
        r"(?:de\s+(?:agentes?|bots?|assistentes?)\s*)?"
        r"(?:para|de|sobre|voltad[oa]s?\s+para|focad[oa]s?\s+em|que\s+ajude\s+com|"
        r"que\s+acompanhe|para\s+acompanhar|para\s+gerir|para\s+apoiar)?\s*",
        "",
        cleaned,
        flags=re.IGNORECASE,
    ).strip(" :-,.")
    if not cleaned or len(cleaned) < 3:
        return "Gestão Pública"
    # Keep a concise, readable topic title
    words = cleaned.split()
    topic = " ".join(words[:6])
    return topic[0].upper() + topic[1:]


def _build_custom_topic_bots(safe_prompt: str, is_team: bool) -> list[dict[str, Any]]:
    topic = _extract_custom_topic(safe_prompt)
    role_tag = _slugify(topic, max_len=18).replace("-", " ").upper()
    default_source = [
        {
            "code": "BASE-A0",
            "title": "Diretrizes de Governança A0 · Cotegov Agents",
            "section": "Operação Assistida · Fontes e Revisão Humana",
            "origin": "Cérebro Institucional",
        }
    ]

    if not is_team:
        return [
            _make_bot(
                slug_hint=topic,
                name=f"Assistente de {topic}",
                role=f"{role_tag} · ASSISTIDO",
                tone="teal",
                unit_scope=f"Unidade Responsável · {topic}",
                summary=(
                    f"Apoia triagem, acompanhamento de prazos e minutas sobre {topic} "
                    "com fontes visíveis e revisão humana obrigatória."
                ),
                instructions=(
                    f"1. Organizar demandas e checklists relacionados a {topic}.\n"
                    "2. Separar fatos comprovados de pontos que exigem conferência documental.\n"
                    "3. Aplicar minimização LGPD e nunca executar atos decisórios automaticamente."
                ),
                skill_ids=["sk-triagem", "sk-lgpd"],
                connector_ids=["conn-google-docs", "conn-google-sheets"],
                quick_prompts=[
                    {
                        "label": "Triar demanda",
                        "prompt": f"Organize e classifique esta demanda sobre {topic} indicando próximos passos para revisão humana.",
                    },
                    {
                        "label": "Checklist de conferência",
                        "prompt": f"Monte um checklist de documentos e prazos essenciais para {topic}.",
                    },
                    {
                        "label": "Minuta de encaminhamento",
                        "prompt": f"Prepare uma minuta de despacho preliminar sobre {topic} para conferência da chefia.",
                    },
                ],
                initial_prompt=(
                    f"Organize as demandas prioritárias de {topic} e prepare um "
                    "roteiro de conferência para revisão humana."
                ),
                sources=default_source,
            )
        ]

    return [
        _make_bot(
            slug_hint=f"coord-{topic}",
            name=f"Coordenador de {topic}",
            role=f"{role_tag} · TRIAGEM",
            tone="green",
            unit_scope=f"Coordenação · {topic}",
            summary=(
                f"Recebe e prioriza demandas relacionadas a {topic}, sugerindo "
                "a fila responsável e encaminhamentos preliminares."
            ),
            instructions=(
                f"1. Classificar solicitações de {topic} por urgência e unidade.\n"
                "2. Acionar abstinência segura quando faltarem dados essenciais.\n"
                "3. Submeter todo despacho à aprovação do servidor responsável."
            ),
            skill_ids=["sk-triagem", "sk-lgpd"],
            connector_ids=["conn-gmail", "conn-google-docs"],
            quick_prompts=[
                {
                    "label": "Priorizar fila",
                    "prompt": f"Classifique as demandas pendentes de {topic} por prioridade e unidade.",
                },
                {
                    "label": "Resumo gerencial",
                    "prompt": f"Consolide um resumo semanal das principais demandas de {topic}.",
                },
                {
                    "label": "Pedido de esclarecimento",
                    "prompt": f"Prepare minuta solicitando dados complementares para um processo de {topic}.",
                },
            ],
            initial_prompt=f"Priorizar e organizar as demandas de {topic} para revisão humana.",
            sources=default_source,
        ),
        _make_bot(
            slug_hint=f"analista-{topic}",
            name=f"Analista Técnico de {topic}",
            role=f"{role_tag} · ANÁLISE",
            tone="purple",
            unit_scope=f"Núcleo Técnico · {topic}",
            summary=(
                f"Prepara checklists técnicos, notas preliminares e conferência "
                f"documental focada em {topic}."
            ),
            instructions=(
                f"1. Conferir requisitos técnicos e anexos dos processos de {topic}.\n"
                "2. Citar fontes e normativos aplicáveis de forma explícita.\n"
                "3. Nunca aprovar, assinar ou publicar atos em nome do servidor."
            ),
            skill_ids=["sk-triagem"],
            connector_ids=["conn-google-docs", "conn-google-drive"],
            quick_prompts=[
                {
                    "label": "Checklist documental",
                    "prompt": f"Verifique os itens obrigatórios para instrução de processo de {topic}.",
                },
                {
                    "label": "Nota técnica preliminar",
                    "prompt": f"Estruture uma nota técnica preliminar sobre {topic} para revisão humana.",
                },
                {
                    "label": "Pontos de atenção",
                    "prompt": f"Destaque riscos e lacunas documentais comuns em demandas de {topic}.",
                },
            ],
            initial_prompt=f"Preparar análise preliminar e checklist documental para {topic}.",
            sources=default_source,
        ),
        _make_bot(
            slug_hint=f"prazos-{topic}",
            name=f"Monitor de Prazos — {topic}",
            role=f"{role_tag} · PRAZOS",
            tone="blue",
            unit_scope=f"Controle de Prazos · {topic}",
            summary=(
                f"Acompanha vencimentos, cronogramas e conformidade LGPD em "
                f"processos ligados a {topic}."
            ),
            instructions=(
                f"1. Sinalizar prazos críticos de {topic} com antecedência preventiva.\n"
                "2. Conferir minimização de dados pessoais (LGPD) antes de minutas finais.\n"
                "3. Encaminhar alertas para revisão humana."
            ),
            skill_ids=["sk-vigencia", "sk-lgpd"],
            connector_ids=["conn-google-calendar", "conn-google-sheets"],
            quick_prompts=[
                {
                    "label": "Alertas de prazo",
                    "prompt": f"Organize um calendário preventivo de prazos críticos para {topic}.",
                },
                {
                    "label": "Revisão LGPD",
                    "prompt": f"Confira se a minuta sobre {topic} respeita a minimização de dados pessoais.",
                },
                {
                    "label": "Pendências abertas",
                    "prompt": f"Liste pendências que exigem resposta da equipe responsável por {topic}.",
                },
            ],
            initial_prompt=f"Monitorar prazos e conformidade LGPD dos processos de {topic}.",
            sources=default_source,
        ),
    ]


def build_proposed_bots(prompt: str) -> list[dict[str, Any]]:
    """Build 1 custom agent or a 2-3 agent complementary team matching the user's prompt."""
    safe_prompt = mask_pii(prompt.strip())
    is_team = _is_team_request(safe_prompt)
    matched = _match_domains(safe_prompt)

    if not matched:
        return _build_custom_topic_bots(safe_prompt, is_team=is_team)

    if not is_team:
        primary_spec = matched[0]["primary"]
        unit_scope = primary_spec["unit_scope"]
        summary = primary_spec["summary"]
        if len(matched) >= 2:
            secondary_scope = matched[1]["primary"]["unit_scope"]
            unit_scope = f"{unit_scope} · {secondary_scope.split('·')[0].strip()}"
            summary = f"{summary} Integrado ao contexto solicitado pela equipe."
        return [
            _make_bot(
                slug_hint=primary_spec["slug_hint"],
                name=primary_spec["name"],
                role=primary_spec["role"],
                tone=primary_spec["tone"],
                unit_scope=unit_scope,
                summary=summary,
                instructions=primary_spec["instructions"],
                skill_ids=primary_spec["skill_ids"],
                connector_ids=primary_spec["connector_ids"],
                quick_prompts=primary_spec["quick_prompts"],
                initial_prompt=primary_spec["initial_prompt"],
                sources=primary_spec["sources"],
            )
        ]

    # Multi-agent team: 2-3 complementary agents
    proposed: list[dict[str, Any]] = []
    if len(matched) >= 2:
        # Combine primary specialists from up to 3 matched domains
        for domain in matched[:3]:
            spec = domain["primary"]
            proposed.append(
                _make_bot(
                    slug_hint=spec["slug_hint"],
                    name=spec["name"],
                    role=spec["role"],
                    tone=spec["tone"],
                    unit_scope=spec["unit_scope"],
                    summary=spec["summary"],
                    instructions=spec["instructions"],
                    skill_ids=spec["skill_ids"],
                    connector_ids=spec["connector_ids"],
                    quick_prompts=spec["quick_prompts"],
                    initial_prompt=spec["initial_prompt"],
                    sources=spec["sources"],
                )
            )
    else:
        # Single matched domain + its complementary specialists (2-3 total)
        domain = matched[0]
        all_specs = [domain["primary"], *domain.get("complementary", [])][:3]
        for spec in all_specs:
            proposed.append(
                _make_bot(
                    slug_hint=spec["slug_hint"],
                    name=spec["name"],
                    role=spec["role"],
                    tone=spec["tone"],
                    unit_scope=spec["unit_scope"],
                    summary=spec["summary"],
                    instructions=spec["instructions"],
                    skill_ids=spec["skill_ids"],
                    connector_ids=spec["connector_ids"],
                    quick_prompts=spec["quick_prompts"],
                    initial_prompt=spec["initial_prompt"],
                    sources=spec["sources"],
                )
            )

    return proposed


def build_agent_proposal(prompt: str) -> dict[str, Any]:
    """Create a complete local proposal for the dedicated endpoint and safe fallback."""
    safe_prompt = mask_pii(prompt.strip())
    agents = build_proposed_bots(safe_prompt)
    if len(agents) == 1:
        reply = f'Preparei a proposta do agente "{agents[0]["name"]}" para revisão humana e possível ativação.'
    else:
        reply = f'Montei uma equipe de {len(agents)} agentes complementares para revisão humana e possível ativação.'
    return {"reply": reply, "proposedAgents": agents, "usedLlm": False}


def format_proposed_bots_spec(proposed: list[dict[str, Any]], safe_prompt: str) -> str:
    """Format a human-readable A0 specification draft for the proposed agent(s)."""
    lines = [
        "Especificação Preliminar de Agente(s) — Governança A0",
        f'Solicitação de origem: "{safe_prompt}"',
        "",
    ]
    for idx, bot in enumerate(proposed, start=1):
        lines.append(f"{idx}. {bot['name']} ({bot['role']})")
        lines.append(f"   - Unidade / Escopo: {bot['unitScope']}")
        lines.append(f"   - Autonomia: {bot['autonomy']}")
        lines.append(f"   - Resumo: {bot['summary']}")
        lines.append(f"   - Habilidades vinculadas: {', '.join(bot['skillIds']) or 'Nenhuma'}")
        lines.append(f"   - Conectores sugeridos (somente leitura): {', '.join(bot['connectorIds']) or 'Nenhum'}")
        lines.append(f"   - Salvaguarda A0: {bot['guardrail']}")
        lines.append("")
    lines.append(
        "Próximo passo humano: confirme a ativação no catálogo de agentes ou ajuste nome, "
        "escopo, habilidades e conectores antes de ativar."
    )
    return "\n".join(lines)
