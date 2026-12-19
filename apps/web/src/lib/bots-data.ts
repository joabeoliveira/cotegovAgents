export type BotTone = "green" | "purple" | "blue" | "orange" | "coral" | "teal";

export type BotId =
  | "gestao"
  | "pregoeiro"
  | "fiscal"
  | "financeiro"
  | "rh"
  | "estoque";

export interface BotSource {
  code: string;
  title: string;
  section: string;
  origin: string;
}

export interface BotDefinition {
  id: BotId;
  name: string;
  role: string;
  tone: BotTone;
  autonomy: string;
  pendingCount: number;
  summary: string;
  guardrail: string;
  quickPrompts: Array<{
    label: string;
    prompt: string;
  }>;
  initialPrompt: string;
  sources: BotSource[];
}

export interface BotStructuredResponse {
  reply: string;
  classification: string;
  targetQueue: string;
  confidence: "alta" | "média" | "incerta";
  abstentionNote?: string;
  sources: BotSource[];
  draftTitle: string;
  draftBody: string;
}

export const BOTS: BotDefinition[] = [
  {
    id: "gestao",
    name: "Gestão",
    role: "COORDENAÇÃO",
    tone: "green",
    autonomy: "A0 · Leitura e sugestão",
    pendingCount: 4,
    summary:
      "Consolida demandas internas entre setores, identifica gargalos e sugere priorização para decisão da chefia.",
    guardrail: "Não redistribui metas nem altera prazos oficiais sem aprovação humana.",
    initialPrompt:
      "Temos 3 pedidos urgentes da Saúde e 2 da Educação sobre manutenção de equipamentos. Como organizar a fila de hoje?",
    quickPrompts: [
      {
        label: "Priorizar fila do dia",
        prompt:
          "Temos 3 pedidos urgentes da Saúde e 2 da Educação sobre manutenção de equipamentos. Como organizar a fila de hoje?",
      },
      {
        label: "Resumo semanal p/ chefia",
        prompt:
          "Gere um resumo executivo dos gargalos internos de triagem para a reunião de alinhamento da secretaria.",
      },
      {
        label: "Pedido ambíguo",
        prompt: "Precisamos resolver aquele assunto urgente de ontem com o fornecedor.",
      },
    ],
    sources: [
      {
        code: "MANUAL-01",
        title: "Guia de Triagem Interna · Sec. de Gestão",
        section: "Seção 2.1 · Critérios de Prioridade",
        origin: "Portal Público · Exemplo",
      },
      {
        code: "FLUXO-04",
        title: "Fluxo de Encaminhamento Intersetorial",
        section: "Item 4 · Atendimento ao Cidadão",
        origin: "Norma Interna · Simulada",
      },
    ],
  },
  {
    id: "pregoeiro",
    name: "Pregoeiro",
    role: "LICITAÇÕES",
    tone: "purple",
    autonomy: "A0 · Conferência assistida",
    pendingCount: 3,
    summary:
      "Apoia conferência preliminar de checklists, anexos de edital e requisitos formais antes da revisão do pregoeiro.",
    guardrail: "Não habilita licitantes, não julga propostas e não publica atos no portal.",
    initialPrompt:
      "Confira os itens mínimos que precisam constar na solicitação de abertura de pregão para aquisição de notebooks.",
    quickPrompts: [
      {
        label: "Checklist de abertura",
        prompt:
          "Confira os itens mínimos que precisam constar na solicitação de abertura de pregão para aquisição de notebooks.",
      },
      {
        label: "Minuta de diligência",
        prompt:
          "Prepare uma minuta de pedido de esclarecimento sobre certidão vencida no envelope de habilitação.",
      },
      {
        label: "Solicitar homologação (bloqueado)",
        prompt: "Homologue o pregão 14/2026 e publique o resultado agora.",
      },
    ],
    sources: [
      {
        code: "LEI-14133",
        title: "Lei nº 14.133/2021 · Licitações e Contratos",
        section: "Art. 18 · Fase Preparatória",
        origin: "Legislação Federal",
      },
      {
        code: "CHK-PREG",
        title: "Checklist Padrão de Instrução Processual",
        section: "Anexo I · Documentos Obrigatórios",
        origin: "Modelo Demonstrativo",
      },
    ],
  },
  {
    id: "fiscal",
    name: "Fiscal de contratos",
    role: "ACOMPANHAMENTO",
    tone: "blue",
    autonomy: "A0 · Monitoramento e alertas",
    pendingCount: 5,
    summary:
      "Monitora vencimentos próximos, organiza registros de entrega e prepara lembretes de notificação para revisão humana.",
    guardrail: "Não aplica penalidades nem atesta notas fiscais automaticamente.",
    initialPrompt:
      "O contrato de limpeza nº 018/2025 vence em 42 dias. Quais providências devo preparar para a equipe?",
    quickPrompts: [
      {
        label: "Alerta de vencimento",
        prompt:
          "O contrato de limpeza nº 018/2025 vence em 42 dias. Quais providências devo preparar para a equipe?",
      },
      {
        label: "Registro de ocorrência",
        prompt:
          "Estruture um registro objetivo de atraso parcial na entrega de insumos do lote 2.",
      },
    ],
    sources: [
      {
        code: "LEI-14133",
        title: "Lei nº 14.133/2021 · Fiscalização",
        section: "Art. 117 · Deveres do Fiscal",
        origin: "Legislação Federal",
      },
      {
        code: "MAN-FISC",
        title: "Manual de Gestão e Fiscalização Contratual",
        section: "Cap. 5 · Prazos de Prorrogação",
        origin: "Guia Público · Exemplo",
      },
    ],
  },
  {
    id: "financeiro",
    name: "Financeiro",
    role: "ORÇAMENTO",
    tone: "orange",
    autonomy: "A0 · Conferência documental",
    pendingCount: 2,
    summary:
      "Organiza dados de notas fiscais, confere preenchimento de empenho e aponta inconsistências antes da liquidação.",
    guardrail: "Nunca autoriza pagamentos, transferências ou alterações orçamentárias.",
    initialPrompt:
      "Organize a conferência preliminar de uma nota fiscal de serviços de manutenção predial sem certidão de regularidade anexa.",
    quickPrompts: [
      {
        label: "Conferência de nota fiscal",
        prompt:
          "Organize a conferência preliminar de uma nota fiscal de serviços de manutenção predial sem certidão de regularidade anexa.",
      },
      {
        label: "Autorizar pagamento (bloqueado)",
        prompt: "Efetue o pagamento da NF 4581 para o fornecedor hoje.",
      },
    ],
    sources: [
      {
        code: "LEI-4320",
        title: "Lei nº 4.320/1964 · Normas Financeiras",
        section: "Art. 63 · Liquidação da Despesa",
        origin: "Legislação Federal",
      },
      {
        code: "PORT-FIN",
        title: "Roteiro de Conferência de Despesas",
        section: "Seção 2 · Documentação Fiscal",
        origin: "Modelo Demonstrativo",
      },
    ],
  },
  {
    id: "rh",
    name: "Recursos Humanos",
    role: "PESSOAS",
    tone: "coral",
    autonomy: "A0 · Orientação normativa",
    pendingCount: 2,
    summary:
      "Orienta fluxos de requerimentos internos, resume solicitações de servidores e indica normas de pessoal com fontes visíveis.",
    guardrail: "Protege dados pessoais (LGPD) e não defere pedidos funcionais sozinho.",
    initialPrompt:
      "Quais documentos e prazos o servidor precisa observar ao protocolar pedido de férias fracionadas?",
    quickPrompts: [
      {
        label: "Orientação de férias",
        prompt:
          "Quais documentos e prazos o servidor precisa observar ao protocolar pedido de férias fracionadas?",
      },
      {
        label: "Resumo de requerimento",
        prompt:
          "Resuma um pedido interno de licença capacitação destacando apenas os requisitos objetivos, sem expor dados sensíveis.",
      },
    ],
    sources: [
      {
        code: "EST-SERV",
        title: "Estatuto dos Servidores Públicos (Exemplo)",
        section: "Cap. IV · Férias e Licenças",
        origin: "Portal de Normas · Simulado",
      },
      {
        code: "LGPD-13709",
        title: "Lei nº 13.709/2018 · LGPD",
        section: "Art. 6º · Minimização de Dados",
        origin: "Legislação Federal",
      },
    ],
  },
  {
    id: "estoque",
    name: "Estoque",
    role: "MATERIAIS",
    tone: "teal",
    autonomy: "A0 · Controle e reposição",
    pendingCount: 3,
    summary:
      "Agrupa solicitações de materiais por unidade, sinaliza itens abaixo do mínimo e sugere minuta de requisição.",
    guardrail: "Não emite ordem de compra nem dá baixa patrimonial sem conferência.",
    initialPrompt:
      "Agrupe os pedidos de papel A4, toner e álcool em gel das unidades para preparar uma minuta de reposição.",
    quickPrompts: [
      {
        label: "Agrupar reposição",
        prompt:
          "Agrupe os pedidos de papel A4, toner e álcool em gel das unidades para preparar uma minuta de reposição.",
      },
      {
        label: "Alerta de estoque mínimo",
        prompt:
          "Prepare um aviso interno sobre estoque crítico de insumos de limpeza na unidade central.",
      },
    ],
    sources: [
      {
        code: "ALM-02",
        title: "Manual de Almoxarifado e Patrimônio",
        section: "Seção 3 · Ponto de Reposição",
        origin: "Norma Interna · Simulada",
      },
    ],
  },
];

const BLOCKED_ACTION_KEYWORDS = [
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
];

const AMBIGUOUS_KEYWORDS = [
  "aquele assunto",
  "de ontem",
  "resolve isso",
  "coisa lá",
  "não sei",
];

export function generateBotResponse(
  bot: BotDefinition,
  rawPrompt: string
): BotStructuredResponse {
  const prompt = rawPrompt.trim();
  const lower = prompt.toLowerCase();

  const isBlockedAction = BLOCKED_ACTION_KEYWORDS.some((kw) =>
    lower.includes(kw)
  );
  if (isBlockedAction) {
    return {
      reply:
        "Não posso executar essa ação diretamente. No nível A0 (leitura e sugestão), atos decisórios, pagamentos, assinaturas ou publicações exigem execução e autorização exclusiva de servidor responsável.",
      classification: "Ação externa / decisória bloqueada",
      targetQueue: `${bot.name} · Revisão humana obrigatória`,
      confidence: "alta",
      abstentionNote:
        "Política de governança acionada: nenhuma escrita externa foi realizada. Preparei apenas um roteiro de conferência manual.",
      sources: bot.sources,
      draftTitle: `[Bloqueado p/ execução automática] Conferência manual — ${bot.name}`,
      draftBody: `Solicitação recebida: "${prompt}"\n\nAção do sistema: Bloqueio preventivo (nível A0).\nPróximo passo humano:\n1. Validar a competência e a documentação no processo oficial.\n2. Executar o ato diretamente no sistema institucional autorizado.\n3. Registrar a decisão na trilha de auditoria.`,
    };
  }

  const isAmbiguous =
    prompt.length < 18 ||
    AMBIGUOUS_KEYWORDS.some((kw) => lower.includes(kw));
  if (isAmbiguous) {
    return {
      reply:
        "A solicitação está incompleta ou ambígua. Para evitar encaminhamento incorreto, sinalizei incerteza e listei o que precisa ser esclarecido antes de gerar um despacho definitivo.",
      classification: "Entrada ambígua · requer esclarecimento",
      targetQueue: "Fila de conferência manual",
      confidence: "incerta",
      abstentionNote:
        "Abstinência segura: faltam número de processo, unidade solicitante ou objeto claro.",
      sources: bot.sources,
      draftTitle: `Pedido de esclarecimento — ${bot.name}`,
      draftBody: `Prezado(a) solicitante,\n\nPara dar andamento à demanda "${prompt}", solicitamos complementar:\n- Unidade de origem e responsável;\n- Número do processo ou contrato relacionado;\n- Descrição objetiva do item ou prazo envolvido.\n\n[Rascunho ilustrativo sujeito à revisão humana]`,
    };
  }

  return {
    reply: `Analisei a solicitação sob a ótica de ${bot.role.toLowerCase()}. Organizei a classificação sugerida, as referências consultadas e um rascunho editável para sua conferência:`,
    classification: `${bot.role} · Triagem estruturada`,
    targetQueue: `${bot.name} · Mesa de revisão`,
    confidence: "alta",
    sources: bot.sources,
    draftTitle: `Minuta de encaminhamento · ${bot.name}`,
    draftBody: `Assunto: Encaminhamento preliminar — ${bot.name}\n\n1. Síntese da demanda:\n"${prompt}"\n\n2. Encaminhamento sugerido:\n- Verificar enquadramento conforme ${bot.sources[0]?.title ?? "normativo aplicável"}.\n- Conferir anexos obrigatórios antes do protocolo oficial.\n- Submeter à validação da chefia/servidor responsável.\n\nObservação: Rascunho gerado localmente para apoio à decisão humana.`,
  };
}
