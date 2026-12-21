import { BotId } from "@/lib/bots-data";

export interface TemplateField {
  key: string;
  label: string;
  placeholder: string;
  required?: boolean;
}

export type TemplateCategoryGroup =
  | "Todos"
  | "Licitações"
  | "Coordenação"
  | "Contratos"
  | "Pesquisa de Preços";

export interface PublicTemplate {
  id: string;
  shortCode: string;
  title: string;
  description: string;
  botId: BotId;
  botLabel: string;
  category: string;
  categoryGroup: Exclude<TemplateCategoryGroup, "Todos">;
  legalBasis: string;
  sections: string[];
  fields: TemplateField[];
}

export const TEMPLATE_CATEGORY_GROUPS: TemplateCategoryGroup[] = [
  "Todos",
  "Licitações",
  "Coordenação",
  "Contratos",
  "Pesquisa de Preços",
];

export const PUBLIC_TEMPLATES: PublicTemplate[] = [
  {
    id: "etp-14133",
    shortCode: "ETP",
    title: "Estudo Técnico Preliminar (ETP)",
    description:
      "Minuta preparatória de ETP com diagnóstico da necessidade, requisitos, levantamento de mercado e estimativa preliminar.",
    botId: "pregoeiro",
    botLabel: "Pregoeiro AI",
    category: "Licitações · Lei 14.133",
    categoryGroup: "Licitações",
    legalBasis: "Lei nº 14.133/2021, art. 18, § 1º",
    sections: [
      "Descrição da necessidade da contratação",
      "Alinhamento ao PCA e requisitos técnicos",
      "Levantamento de mercado e alternativas",
      "Estimativa de quantidades, valor e prazo",
      "Posicionamento conclusivo sobre viabilidade",
    ],
    fields: [
      {
        key: "unidadeDemandante",
        label: "Unidade Demandante",
        placeholder: "Ex.: Secretaria Municipal de Saúde — Coord. de Atenção Básica",
        required: true,
      },
      {
        key: "objetoContratacao",
        label: "Objeto da Contratação",
        placeholder: "Ex.: Aquisição de insumos hospitalares para unidades de pronto atendimento",
        required: true,
      },
      {
        key: "estimativaPrazo",
        label: "Estimativa / Prazo",
        placeholder: "Ex.: R$ 480.000,00 · vigência de 12 meses · entrega parcelada",
      },
    ],
  },
  {
    id: "tr-14133",
    shortCode: "TR",
    title: "Termo de Referência (TR)",
    description:
      "Estrutura completa de Termo de Referência com definição do objeto, modelo de execução, gestão contratual e critérios de medição.",
    botId: "pregoeiro",
    botLabel: "Pregoeiro AI",
    category: "Licitações · Lei 14.133",
    categoryGroup: "Licitações",
    legalBasis: "Lei nº 14.133/2021, art. 6º, XXIII e art. 40",
    sections: [
      "Definição do objeto e natureza da contratação",
      "Fundamentação e descrição da solução",
      "Requisitos, obrigações e modelo de execução",
      "Critérios de medição, pagamento e fiscalização",
      "Forma e critério de seleção do fornecedor",
    ],
    fields: [
      {
        key: "unidade",
        label: "Unidade",
        placeholder: "Ex.: Secretaria de Administração e Planejamento",
        required: true,
      },
      {
        key: "objeto",
        label: "Objeto",
        placeholder: "Ex.: Contratação de serviços continuados de limpeza e conservação predial",
        required: true,
      },
      {
        key: "criterioJulgamento",
        label: "Critério de Julgamento",
        placeholder: "Ex.: Menor preço por lote / Menor preço global (Pregão Eletrônico)",
      },
    ],
  },
  {
    id: "despacho-triagem",
    shortCode: "DSP",
    title: "Despacho de Triagem Administrativa",
    description:
      "Minuta de despacho inicial com classificação de prioridade, verificação documental e sugestão de encaminhamento entre setores.",
    botId: "gestao",
    botLabel: "Gestão Pública",
    category: "Coordenação",
    categoryGroup: "Coordenação",
    legalBasis: "Boas práticas de instrução processual · Lei nº 14.133/2021",
    sections: [
      "Identificação do processo e origem",
      "Síntese objetiva da demanda",
      "Checklist de instrução e pendências",
      "Proposta de encaminhamento e prazos",
    ],
    fields: [
      {
        key: "protocoloProcesso",
        label: "Protocolo / Processo",
        placeholder: "Ex.: SEI 2026.004182-7 / Processo Administrativo nº 142/2026",
        required: true,
      },
      {
        key: "secretariaSolicitante",
        label: "Secretaria Solicitante",
        placeholder: "Ex.: Secretaria Municipal de Educação",
        required: true,
      },
      {
        key: "resumoPedido",
        label: "Resumo do Pedido",
        placeholder: "Ex.: Solicitação de abertura de licitação para transporte escolar rural",
        required: true,
      },
    ],
  },
  {
    id: "parecer-repactuacao-pcfp",
    shortCode: "PCFP",
    title: "Parecer de Repactuação / PCFP",
    description:
      "Análise técnica preparatória de pedido de repactuação ou reajuste com conferência de CCT, insumos, encargos e memória de cálculo.",
    botId: "contratos",
    botLabel: "Gestão de Contratos",
    category: "Contratos · RepactuaGov",
    categoryGroup: "Contratos",
    legalBasis: "Lei nº 14.133/2021, arts. 25, § 8º, 92 e 135 · IN SEGES 05/2017",
    sections: [
      "Identificação contratual e tempestividade",
      "Base normativa e convenção coletiva (CCT)",
      "Conferência dos módulos da PCFP e itens não renováveis",
      "Pontos de diligência e recomendação técnica",
    ],
    fields: [
      {
        key: "contratoNumero",
        label: "Contrato nº",
        placeholder: "Ex.: Contrato nº 038/2025 — Processo 091/2025",
        required: true,
      },
      {
        key: "empresaContratada",
        label: "Empresa Contratada",
        placeholder: "Ex.: Serviços Gerais Exemplo Ltda. (CNPJ a confirmar)",
        required: true,
      },
      {
        key: "cctIndice",
        label: "CCT / Índice de Reajuste",
        placeholder: "Ex.: CCT 2026/2027 (SEAC/SINDILIMP) · IPCA para insumos",
      },
    ],
  },
  {
    id: "notificacao-fiscalizacao",
    shortCode: "NFC",
    title: "Notificação de Fiscalização Contratual",
    description:
      "Minuta formal de notificação à contratada para esclarecimentos e regularização de ocorrência registrada pela fiscalização.",
    botId: "contratos",
    botLabel: "Gestão de Contratos",
    category: "Contratos",
    categoryGroup: "Contratos",
    legalBasis: "Lei nº 14.133/2021, arts. 117, 155 e 156",
    sections: [
      "Identificação do contrato e da fiscalização",
      "Relato circunstanciado da ocorrência",
      "Cláusulas contratuais de referência",
      "Prazo para manifestação e regularização",
    ],
    fields: [
      {
        key: "contratoNumero",
        label: "Contrato nº",
        placeholder: "Ex.: Contrato nº 019/2025 — Manutenção Predial",
        required: true,
      },
      {
        key: "ocorrenciaIdentificada",
        label: "Ocorrência Identificada",
        placeholder: "Ex.: Atraso injustificado na entrega de OS e ausência de posto de trabalho",
        required: true,
      },
      {
        key: "prazoResposta",
        label: "Prazo de Resposta",
        placeholder: "Ex.: 5 (cinco) dias úteis a contar do recebimento",
      },
    ],
  },
  {
    id: "pesquisa-precos-in65",
    shortCode: "PP65",
    title: "Pesquisa de Preços (IN SEGES 65/2021)",
    description:
      "Roteiro e minuta de mapa comparativo de preços priorizando fontes públicas oficiais (PNCP e Compras.gov) com crítica estatística.",
    botId: "compras",
    botLabel: "Compras & Preços",
    category: "Pesquisa de Preços · Cotegov",
    categoryGroup: "Pesquisa de Preços",
    legalBasis: "Lei nº 14.133/2021, art. 23 · IN SEGES/ME nº 65/2021",
    sections: [
      "Especificação do item e código CATMAT/CATSER",
      "Parâmetros de pesquisa priorizados (art. 5º, IN 65/2021)",
      "Metodologia estatística (média, mediana e expurgo de outliers)",
      "Checklist de evidências e fontes para o mapa comparativo",
    ],
    fields: [
      {
        key: "itemCatmat",
        label: "Item / CATMAT",
        placeholder: "Ex.: Papel sulfite A4 75g/m² caixa c/ 10 resmas (CATMAT 461828)",
        required: true,
      },
      {
        key: "quantidade",
        label: "Quantidade",
        placeholder: "Ex.: 600 caixas para consumo estimado de 12 meses",
        required: true,
      },
      {
        key: "fontesPrioritarias",
        label: "Fontes Prioritárias (PNCP / Compras.gov)",
        placeholder: "Ex.: Painel de Preços Compras.gov, atas vigentes no PNCP e contratos similares",
      },
    ],
  },
];

export function buildTemplatePrompt(
  template: PublicTemplate,
  fieldValues: Record<string, string>
): string {
  const filledLines = template.fields.map((field) => {
    const rawValue = fieldValues[field.key]?.trim();
    const displayValue = rawValue ? rawValue : "[A preencher / confirmar na revisão técnica]";
    return `- **${field.label}:** ${displayValue}`;
  });

  const sectionsList = template.sections
    .map((section, index) => `${index + 1}. ${section}`)
    .join("\n");

  return [
    `Elabore uma **minuta preparatória (Nível A0)** de **${template.title}**.`,
    "",
    `**Categoria:** ${template.category}`,
    `**Fundamentação legal de referência:** ${template.legalBasis}`,
    "",
    "**Dados informados para o documento:**",
    ...filledLines,
    "",
    "**Estrutura esperada para exportação oficial (.docx):**",
    sectionsList,
    "",
    "**Diretrizes obrigatórias de governança (Nível A0):**",
    "- Estruture com títulos claros, linguagem administrativa formal e campos pendentes sinalizados entre colchetes.",
    "- Cite expressamente os dispositivos aplicáveis da legislação e indique fontes oficiais recomendadas para conferência.",
    "- Inclua ao final um bloco de pendências documentais e o aviso de revisão humana técnica e jurídica obrigatória antes da formalização.",
  ].join("\n");
}
