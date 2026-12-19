import { BotId, BotSource } from "./bots-data";

export type QueueViewId = "responder" | "sem_responsavel" | "adiadas" | "todas";
export type TicketPriority = "Alta" | "Média" | "Baixa";
export type TicketStatus = "aguardando" | "aprovado" | "adiado" | "esclarecimento";

export interface TicketMessage {
  id: string;
  author: string;
  role: "solicitante" | "bot" | "servidor";
  time: string;
  text: string;
  isInternalNote?: boolean;
}

export interface QueueTicket {
  id: string;
  protocol: string;
  title: string;
  unit: string;
  requester: string;
  channel: string;
  priority: TicketPriority;
  status: TicketStatus;
  assignee: string | null;
  waitMinutes: number;
  waitLabel: string;
  suggestedBotId: BotId;
  suggestedQueue: string;
  classification: string;
  uncertain?: boolean;
  abstentionNote?: string;
  sources: BotSource[];
  draftText: string;
  messages: TicketMessage[];
}

export const INITIAL_QUEUE_TICKETS: QueueTicket[] = [
  {
    id: "tkt-014",
    protocol: "PROT-2026-014",
    title: "Lentidão nos terminais de atendimento da UBS Central",
    unit: "Sec. de Saúde",
    requester: "Coordenação UBS Central",
    channel: "Portal Interno",
    priority: "Alta",
    status: "aguardando",
    assignee: null,
    waitMinutes: 140,
    waitLabel: "há 2h 20m",
    suggestedBotId: "gestao",
    suggestedQueue: "Suporte Técnico · Prioridade Saúde",
    classification: "Suporte de TI · Atendimento ao cidadão",
    sources: [
      {
        code: "MANUAL-01",
        title: "Guia de Triagem Interna · Sec. de Gestão",
        section: "Seção 2.1 · Prioridade Saúde",
        origin: "Portal Municipal · Exemplo",
      },
    ],
    draftText:
      "Encaminho em prioridade alta a demanda da UBS Central referente à lentidão nos terminais de recepção, considerando o impacto direto no atendimento ao cidadão (Guia de Triagem v2.1, Seção 2.1). Solicita-se verificação pela equipe de Suporte Técnico.",
    messages: [
      {
        id: "m-14-1",
        author: "Coordenação UBS Central",
        role: "solicitante",
        time: "10:15",
        text: "Os três computadores da recepção da UBS Central estão muito lentos desde o início do expediente, atrasando o cadastro de pacientes.",
      },
      {
        id: "m-14-2",
        author: "Bot Gestão",
        role: "bot",
        time: "10:16",
        text: "Classifiquei como prioridade Alta por impacto direto em atendimento de Saúde e preparei a minuta de encaminhamento para o Suporte Técnico.",
      },
    ],
  },
  {
    id: "tkt-015",
    protocol: "PROT-2026-015",
    title: "Conferência de abertura de pregão — aquisição de notebooks",
    unit: "Sec. de Educação",
    requester: "Diretoria Administrativa",
    channel: "Protocolo Digital",
    priority: "Média",
    status: "aguardando",
    assignee: "JO · Coordenação",
    waitMinutes: 95,
    waitLabel: "há 1h 35m",
    suggestedBotId: "pregoeiro",
    suggestedQueue: "Licitações · Fase Preparatória",
    classification: "Licitações · Conferência de anexos",
    sources: [
      {
        code: "LEI-14133",
        title: "Lei nº 14.133/2021 · Licitações e Contratos",
        section: "Art. 18 · Fase Preparatória",
        origin: "Legislação Federal",
      },
      {
        code: "CHK-PREG",
        title: "Checklist de Abertura de Pregão Eletrônico",
        section: "Anexo I · Documentos Obrigatórios",
        origin: "Modelo Demonstrativo",
      },
    ],
    draftText:
      "Processo analisado preliminarmente quanto aos anexos obrigatórios da fase preparatória (Lei nº 14.133/2021, Art. 18). DFD e TR localizados; recomenda-se conferir a assinatura da pesquisa de preços antes do envio oficial ao pregoeiro.",
    messages: [
      {
        id: "m-15-1",
        author: "Diretoria Administrativa",
        role: "solicitante",
        time: "11:00",
        text: "Solicitamos conferência dos documentos anexados para abertura do pregão eletrônico de 25 notebooks destinados às escolas municipais.",
      },
      {
        id: "m-15-2",
        author: "Bot Pregoeiro",
        role: "bot",
        time: "11:01",
        text: "Conferi o checklist preliminar. DFD e TR estão presentes, mas a pesquisa de preços precisa de conferência humana quanto às 3 fontes válidas.",
      },
    ],
  },
  {
    id: "tkt-016",
    protocol: "PROT-2026-016",
    title: "Alerta de vigência — Contrato de Limpeza nº 018/2025 (42 dias)",
    unit: "Sec. de Gestão Pública",
    requester: "Monitoramento Preventivo",
    channel: "Alerta Interno",
    priority: "Alta",
    status: "aguardando",
    assignee: null,
    waitMinutes: 65,
    waitLabel: "há 1h 05m",
    suggestedBotId: "fiscal",
    suggestedQueue: "Fiscalização de Contratos",
    classification: "Vigência contratual · Prorrogação",
    sources: [
      {
        code: "LEI-14133",
        title: "Lei nº 14.133/2021 · Fiscalização",
        section: "Art. 117 · Deveres do Fiscal",
        origin: "Legislação Federal",
      },
      {
        code: "MAN-FISC",
        title: "Manual de Fiscalização Contratual",
        section: "Cap. 5 · Prazos de Prorrogação",
        origin: "Portal de Transparência · Exemplo",
      },
    ],
    draftText:
      "Aviso preventivo ao fiscal responsável: o Contrato nº 018/2025 atinge o término de vigência em 42 dias. Sugere-se iniciar a verificação de interesse na prorrogação e conferência das certidões de regularidade.",
    messages: [
      {
        id: "m-16-1",
        author: "Bot Fiscal de contratos",
        role: "bot",
        time: "11:30",
        text: "Identifiquei contrato com vencimento inferior a 60 dias. Preparei lembrete estruturado para decisão do fiscal titular.",
      },
    ],
  },
  {
    id: "tkt-017",
    protocol: "PROT-2026-017",
    title: "Pedido incompleto sobre fornecedor de ontem",
    unit: "Unidade não informada",
    requester: "Setor Administrativo",
    channel: "E-mail Interno",
    priority: "Média",
    status: "esclarecimento",
    assignee: null,
    waitMinutes: 40,
    waitLabel: "há 40m",
    suggestedBotId: "gestao",
    suggestedQueue: "Fila de conferência manual",
    classification: "Entrada ambígua · Abstinência segura",
    uncertain: true,
    abstentionNote:
      "Abstinência acionada: a mensagem não informa número de processo, contrato ou unidade solicitante.",
    sources: [
      {
        code: "MANUAL-01",
        title: "Guia de Triagem Interna · Sec. de Gestão",
        section: "Abstinência em entradas ambíguas",
        origin: "Portal Municipal · Exemplo",
      },
    ],
    draftText:
      "Prezado(a), para dar andamento à solicitação recebida, favor informar a unidade de origem, o número do processo/contrato e o objeto detalhado da demanda.",
    messages: [
      {
        id: "m-17-1",
        author: "Setor Administrativo",
        role: "solicitante",
        time: "11:55",
        text: "Precisamos resolver aquele assunto urgente de ontem com o fornecedor.",
      },
      {
        id: "m-17-2",
        author: "Bot Gestão",
        role: "bot",
        time: "11:55",
        text: "Sinalizei incerteza por falta de dados mínimos e preparei um pedido objetivo de esclarecimento para revisão humana.",
      },
    ],
  },
  {
    id: "tkt-018",
    protocol: "PROT-2026-018",
    title: "Agrupamento semanal de reposição — papel A4 e toner",
    unit: "Almoxarifado Central",
    requester: "Setor de Materiais",
    channel: "Portal Interno",
    priority: "Baixa",
    status: "adiado",
    assignee: "JO · Coordenação",
    waitMinutes: 210,
    waitLabel: "há 3h 30m",
    suggestedBotId: "estoque",
    suggestedQueue: "Estoque · Reposição semanal",
    classification: "Materiais · Ponto de reposição",
    sources: [
      {
        code: "ALM-02",
        title: "Manual de Almoxarifado e Ponto de Reposição",
        section: "Seção 3 · Ponto de Reposição",
        origin: "Setor de Materiais · Simulado",
      },
    ],
    draftText:
      "Minuta consolidada de reposição semanal: 40 resmas de papel A4 e 6 toners para distribuição às unidades administrativas, sujeita à conferência do saldo físico.",
    messages: [
      {
        id: "m-18-1",
        author: "Setor de Materiais",
        role: "solicitante",
        time: "09:05",
        text: "Solicitamos consolidar os pedidos de papel A4 e toner das 4 unidades para o fechamento da sexta-feira.",
      },
      {
        id: "m-18-2",
        author: "Bot Estoque",
        role: "bot",
        time: "09:06",
        text: "Agrupei os itens solicitados e deixei a minuta pronta para conferência na janela semanal.",
      },
    ],
  },
];
