import { BOTS, BotId } from "./bots-data";

export interface TeamMember {
  id: string;
  name: string;
  initials: string;
  role: string;
  unit: string;
  online: boolean;
  color: string;
}

export interface RoomChecklistItem {
  id: string;
  label: string;
  owner: string;
  due: string;
  done: boolean;
}

export interface RoomMessage {
  id: string;
  authorName: string;
  authorInitials?: string;
  authorColor?: string;
  botId?: BotId;
  time: string;
  text: string;
  checklistTitle?: string;
  checklistBadge?: string;
  checklist?: RoomChecklistItem[];
  reactions?: Array<{ emoji: string; count: number }>;
}

export interface TeamRoom {
  id: string;
  name: string;
  description: string;
  memberIds: string[];
  botIds: BotId[];
  messages: RoomMessage[];
}

export interface DirectMessage {
  id: string;
  fromMe: boolean;
  time: string;
  text: string;
}

export interface DirectThread {
  memberId: string;
  unread: number;
  messages: DirectMessage[];
}

export interface TeamMeeting {
  id: string;
  title: string;
  schedule: string;
  unit: string;
  participants: number;
  agenda: string[];
}

export const TEAM_MEMBERS: TeamMember[] = [
  {
    id: "m-jo",
    name: "Joabe Oliveira",
    initials: "JO",
    role: "Coordenação",
    unit: "Sec. de Gestão Pública",
    online: true,
    color: "#6d5ce7",
  },
  {
    id: "m-ana",
    name: "Ana Paula Mendes",
    initials: "AP",
    role: "Pregoeira",
    unit: "Licitações",
    online: true,
    color: "#2d8a63",
  },
  {
    id: "m-carlos",
    name: "Carlos Silva",
    initials: "CS",
    role: "Fiscal de Contratos",
    unit: "Gestão Contratual",
    online: true,
    color: "#2f7dd1",
  },
  {
    id: "m-marina",
    name: "Marina Costa",
    initials: "MC",
    role: "Analista Financeira",
    unit: "Orçamento e Finanças",
    online: false,
    color: "#d67e28",
  },
  {
    id: "m-rafael",
    name: "Rafael Souza",
    initials: "RS",
    role: "Gestão de Pessoas",
    unit: "Recursos Humanos",
    online: true,
    color: "#d45b68",
  },
];

export const INITIAL_ROOMS: TeamRoom[] = [
  {
    id: "room-pregao",
    name: "pregao-notebooks-2026",
    description:
      "Alinhamento da fase preparatória do pregão de notebooks para escolas municipais.",
    memberIds: ["m-jo", "m-ana", "m-carlos", "m-marina"],
    botIds: ["pregoeiro", "gestao"],
    messages: [
      {
        id: "rm-1",
        authorName: "Ana Paula Mendes",
        authorInitials: "AP",
        authorColor: "#2d8a63",
        time: "09:41",
        text: "DFD e Termo de Referência já foram revisados pela Educação. Falta fechar a conferência da pesquisa de preços.",
      },
      {
        id: "rm-2",
        authorName: "Joabe Oliveira",
        authorInitials: "JO",
        authorColor: "#6d5ce7",
        time: "09:44",
        text: "@Pregoeiro organiza os próximos passos da fase preparatória com base na Lei 14.133.",
      },
      {
        id: "rm-3",
        authorName: "Bot Pregoeiro",
        botId: "pregoeiro",
        time: "09:44",
        text: "Checklist preliminar estruturado com base na Lei nº 14.133/2021 (Art. 18) e no CHK-PREG para conferência da equipe:",
        checklistTitle: "Próximos passos · Pregão Notebooks",
        checklistBadge: "A0 · Revisão humana",
        checklist: [
          {
            id: "chk-1",
            label: "Validar assinatura do DFD e do Termo de Referência",
            owner: "Ana Paula",
            due: "Hoje",
            done: true,
          },
          {
            id: "chk-2",
            label: "Conferir mínimo de 3 fontes válidas na pesquisa de preços",
            owner: "Marina",
            due: "Qua",
            done: false,
          },
          {
            id: "chk-3",
            label: "Encaminhar processo para parecer jurídico manual",
            owner: "Joabe",
            due: "Qui",
            done: false,
          },
        ],
        reactions: [
          { emoji: "✅", count: 2 },
          { emoji: "🙌", count: 1 },
        ],
      },
    ],
  },
  {
    id: "room-saude",
    name: "triagem-saude",
    description:
      "Priorização de chamados críticos das unidades básicas de saúde e manutenção.",
    memberIds: ["m-jo", "m-carlos", "m-rafael"],
    botIds: ["gestao", "estoque"],
    messages: [
      {
        id: "rm-s1",
        authorName: "Carlos Silva",
        authorInitials: "CS",
        authorColor: "#2f7dd1",
        time: "10:18",
        text: "UBS Central reportou lentidão nos 3 terminais da recepção. Já abrimos o protocolo PROT-2026-014.",
      },
      {
        id: "rm-s2",
        authorName: "Bot Gestão",
        botId: "gestao",
        time: "10:19",
        text: "Sinalizei prioridade Alta conforme Guia de Triagem Interna (Seção 2.1). Aguardando confirmação da coordenação para despacho ao Suporte Técnico.",
      },
    ],
  },
  {
    id: "room-contratos",
    name: "contratos-vigencia",
    description:
      "Acompanhamento de prazos de prorrogação, ocorrências e checklists fiscais.",
    memberIds: ["m-jo", "m-carlos", "m-marina"],
    botIds: ["fiscal", "financeiro"],
    messages: [
      {
        id: "rm-c1",
        authorName: "Bot Fiscal de contratos",
        botId: "fiscal",
        time: "11:30",
        text: "Lembrete preventivo: Contrato de Limpeza nº 018/2025 vence em 42 dias. Sugiro iniciar verificação de prorrogação e certidões.",
      },
    ],
  },
];

export const INITIAL_DM_THREADS: DirectThread[] = [
  {
    memberId: "m-ana",
    unread: 2,
    messages: [
      {
        id: "dm-1",
        fromMe: false,
        time: "10:12",
        text: "Oi Joabe! Conferi o checklist que o Bot Pregoeiro gerou, ficou muito bom.",
      },
      {
        id: "dm-2",
        fromMe: false,
        time: "10:14",
        text: "Você consegue validar a minuta da pesquisa de preços ainda hoje?",
      },
    ],
  },
  {
    memberId: "m-carlos",
    unread: 0,
    messages: [
      {
        id: "dm-3",
        fromMe: true,
        time: "09:30",
        text: "Carlos, acompanhou o alerta do contrato 018/2025?",
      },
      {
        id: "dm-4",
        fromMe: false,
        time: "09:35",
        text: "Sim! Já abri o rascunho em Filas para revisar com a área jurídica.",
      },
    ],
  },
  {
    memberId: "m-marina",
    unread: 0,
    messages: [
      {
        id: "dm-5",
        fromMe: false,
        time: "Ontem",
        text: "Enviei o roteiro atualizado de conferência fiscal na Base de Conhecimento.",
      },
    ],
  },
  {
    memberId: "m-rafael",
    unread: 0,
    messages: [
      {
        id: "dm-6",
        fromMe: true,
        time: "Ontem",
        text: "Rafael, lembra de revisar a página de férias sem incluir dados pessoais de servidores.",
      },
    ],
  },
];

export const INITIAL_MEETINGS: TeamMeeting[] = [
  {
    id: "meet-1",
    title: "Alinhamento semanal · Triagem e prioridades",
    schedule: "Segunda-feira · 09:00 – 09:45",
    unit: "Sec. de Gestão Pública",
    participants: 6,
    agenda: [
      "Revisar fila de alta prioridade (Saúde e Educação)",
      "Validar protocolos com abstinência segura pendentes de esclarecimento",
      "Definir atualização mensal das fontes no Cérebro",
    ],
  },
  {
    id: "meet-2",
    title: "Revisão de fase preparatória · Pregão Notebooks",
    schedule: "Quarta-feira · 14:30 – 15:15",
    unit: "Licitações e Educação",
    participants: 4,
    agenda: [
      "Conferência final de DFD, ETP, TR e pesquisa de preços",
      "Validação humana do checklist CHK-PREG antes do protocolo oficial",
    ],
  },
];

export function detectMentionedBot(text: string): BotId | null {
  const lower = text.toLowerCase();
  for (const bot of BOTS) {
    if (
      lower.includes(`@${bot.name.toLowerCase()}`) ||
      lower.includes(`@${bot.id}`)
    ) {
      return bot.id;
    }
  }
  return null;
}
