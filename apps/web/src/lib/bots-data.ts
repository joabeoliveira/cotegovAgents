export type BotTone = "green" | "purple" | "blue" | "orange" | "coral" | "teal";

export type BotId = string;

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
  status: "ativo" | "pausado";
  unitScope: string;
  pendingCount: number;
  summary: string;
  instructions: string;
  guardrail: string;
  isCustom?: boolean;
  skillIds: string[];
  connectorIds: string[];
  quickPrompts: Array<{
    label: string;
    prompt: string;
  }>;
  initialPrompt: string;
  sources: BotSource[];
}

export interface BotRoutine {
  id: string;
  name: string;
  botId: BotId;
  schedule: string;
  description: string;
  active: boolean;
  lastRun: string;
}

export interface SkillAttachment {
  name: string;
  sizeLabel: string;
}

export interface BotSkill {
  id: string;
  code: string;
  name: string;
  version: string;
  description: string;
  procedure: string;
  linkedBotIds: BotId[];
  iconSymbol?: string;
  iconColor?: string;
  files?: SkillAttachment[];
}

export type ConnectorCategory =
  | "Ecossistema Cotegov"
  | "Google Workspace"
  | "Microsoft 365"
  | "Mensageria"
  | "Portais Públicos"
  | "Produtividade e Dados";

export type ConnectorAuthMethod = "oauth2" | "api_key" | "bot_token" | "public_api";

export interface BotConnector {
  id: string;
  name: string;
  category: ConnectorCategory;
  mode: "Somente leitura (A0)";
  description: string;
  developer: string;
  authMethods: ConnectorAuthMethod[];
  capabilities: string[];
  iconBg: string;
  iconText: string;
  secretLabel?: string;
  secretPlaceholder?: string;
  requiresBaseUrl?: boolean;
  defaultBaseUrl?: string;
  requiresExtraId?: boolean;
  extraIdLabel?: string;
  extraIdPlaceholder?: string;
  docsUrl?: string;
  connected: boolean;
  linkedBotIds: BotId[];
}

export interface PublicToolLookup {
  tool: string;
  status: "ok" | "unavailable";
  checkedAt: string;
  url: string;
  summary: string;
  items: string[];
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
  toolCalls?: PublicToolLookup[];
}

export const INITIAL_SKILLS: BotSkill[] = [
  {
    id: "sk-triagem",
    code: "SK-01",
    name: "Triagem por prioridade Saúde/Educação",
    version: "v2.1",
    description:
      "Classifica demandas internas priorizando impacto direto no atendimento ao cidadão.",
    procedure:
      "1. Identificar unidade solicitante e objeto.\n2. Se envolver Saúde ou Educação, marcar prioridade Alta.\n3. Se faltar processo ou setor, acionar abstinência segura.",
    linkedBotIds: ["gestao", "estoque"],
  },
  {
    id: "sk-14133",
    code: "SK-02",
    name: "Checklist Fase Preparatória · Lei 14.133",
    version: "v1.4",
    description:
      "Verifica presença de DFD, ETP, Termo de Referência e pesquisa de preços com 3 fontes.",
    procedure:
      "1. Conferir DFD e ETP.\n2. Conferir Termo de Referência assinado.\n3. Sinalizar lacunas documentais para revisão humana do pregoeiro.",
    linkedBotIds: ["pregoeiro"],
  },
  {
    id: "sk-vigencia",
    code: "SK-03",
    name: "Monitoramento de Vigência Contratual (60/30d)",
    version: "v1.2",
    description:
      "Gera lembretes preventivos e minutas de verificação de prorrogação contratual.",
    procedure:
      "1. Checar dias restantes de vigência.\n2. Se <= 60 dias, preparar aviso ao fiscal.\n3. Nunca aplicar sanções ou atestar notas automaticamente.",
    linkedBotIds: ["fiscal", "financeiro"],
  },
  {
    id: "sk-lgpd",
    code: "SK-04",
    name: "Minimização de Dados Pessoais (LGPD)",
    version: "v1.0",
    description:
      "Evita repetição de CPF, RG ou dados sensíveis em minutas e resumos administrativos.",
    procedure:
      "1. Detectar menções a dados pessoais.\n2. Substituir por referência ao número do protocolo.\n3. Registrar alerta de privacidade na resposta.",
    linkedBotIds: ["rh", "gestao"],
  },
];

export const INITIAL_CONNECTORS: BotConnector[] = [
  {
    id: "conn-cotegov",
    name: "Cotegov",
    category: "Ecossistema Cotegov",
    mode: "Somente leitura (A0)",
    description:
      "Sistema de gestão de licitações e pesquisa de preços públicos para consulta de cotações, processos e referências.",
    developer: "Cotegov",
    authMethods: ["api_key"],
    capabilities: [
      "Consultar pesquisas de preços públicos e cestas de cotações.",
      "Ler dados de processos licitatórios em fase preparatória.",
      "Apoiar conferência de anexos sem alterar registros no sistema.",
    ],
    iconBg: "#2d7a62",
    iconText: "CG",
    requiresBaseUrl: true,
    defaultBaseUrl: "http://localhost:8001/health",
    secretLabel: "API Key / Bearer Token do Cotegov",
    secretPlaceholder: "cg_live_...",
    connected: false,
    linkedBotIds: ["pregoeiro", "gestao", "financeiro"],
  },
  {
    id: "conn-repactuagov",
    name: "RepactuaGov",
    category: "Ecossistema Cotegov",
    mode: "Somente leitura (A0)",
    description:
      "Sistema de criação e edição de PCFP, repactuação de preços e reajustes de contratos administrativos.",
    developer: "Cotegov",
    authMethods: ["api_key"],
    capabilities: [
      "Consultar planilhas de custos e formação de preços (PCFP).",
      "Acompanhar pedidos de repactuação e reajustes contratuais.",
      "Preparar notas técnicas e alertas de vigência para revisão humana.",
    ],
    iconBg: "#4f46e5",
    iconText: "RG",
    requiresBaseUrl: true,
    defaultBaseUrl: "http://localhost:8002/health",
    secretLabel: "API Key / Bearer Token do RepactuaGov",
    secretPlaceholder: "rg_live_...",
    connected: false,
    linkedBotIds: ["fiscal", "financeiro", "pregoeiro"],
  },
  {
    id: "conn-gmail",
    name: "Gmail",
    category: "Google Workspace",
    mode: "Somente leitura (A0)",
    description:
      "Leia caixas de entrada institucionais para triar demandas, resumir mensagens e preparar rascunhos sem envio automático.",
    developer: "Google",
    authMethods: ["oauth2"],
    capabilities: [
      "Ler e classificar e-mails recebidos (escopo gmail.readonly).",
      "Extrair pedidos internos e sugerir fila responsável.",
      "Nunca envia e-mails automaticamente (revisão humana obrigatória).",
    ],
    iconBg: "#dc2626",
    iconText: "M",
    docsUrl: "https://developers.google.com/gmail/api",
    connected: false,
    linkedBotIds: ["gestao", "pregoeiro"],
  },
  {
    id: "conn-google-sheets",
    name: "Google Sheets",
    category: "Google Workspace",
    mode: "Somente leitura (A0)",
    description:
      "Consulte planilhas de contratos, estoques, orçamentos e controles administrativos em modo leitura.",
    developer: "Google",
    authMethods: ["oauth2"],
    capabilities: [
      "Ler abas e intervalos de planilhas institucionais (spreadsheets.readonly).",
      "Cruzar prazos de contratos, saldos de estoque e checklists.",
      "Gerar resumos e minutas sem sobrescrever células.",
    ],
    iconBg: "#16a34a",
    iconText: "GS",
    docsUrl: "https://developers.google.com/sheets/api",
    connected: false,
    linkedBotIds: ["financeiro", "estoque", "fiscal"],
  },
  {
    id: "conn-google-docs",
    name: "Google Docs",
    category: "Google Workspace",
    mode: "Somente leitura (A0)",
    description:
      "Leia minutas, ofícios, termos de referência e manuais salvos no Google Docs para consulta e citação.",
    developer: "Google",
    authMethods: ["oauth2"],
    capabilities: [
      "Ler estrutura e trechos de documentos (documents.readonly).",
      "Conferir checklists de DFD, ETP e Termos de Referência.",
      "Citar seções específicas com rastreabilidade.",
    ],
    iconBg: "#2563eb",
    iconText: "GD",
    docsUrl: "https://developers.google.com/docs/api",
    connected: false,
    linkedBotIds: ["pregoeiro", "gestao", "rh"],
  },
  {
    id: "conn-google-drive",
    name: "Google Drive",
    category: "Google Workspace",
    mode: "Somente leitura (A0)",
    description:
      "Pesquise pastas e arquivos institucionais compartilhados no Drive para abastecer a Base de Conhecimento.",
    developer: "Google",
    authMethods: ["oauth2"],
    capabilities: [
      "Listar pastas e localizar PDFs/documentos autorizados (drive.readonly).",
      "Sincronizar referências sem modificar ou apagar arquivos.",
    ],
    iconBg: "#0284c7",
    iconText: "DR",
    docsUrl: "https://developers.google.com/drive/api",
    connected: false,
    linkedBotIds: ["gestao", "pregoeiro", "fiscal"],
  },
  {
    id: "conn-google-calendar",
    name: "Google Calendar",
    category: "Google Workspace",
    mode: "Somente leitura (A0)",
    description:
      "Consulte datas de sessões públicas, vencimentos de contratos e reuniões das secretarias.",
    developer: "Google",
    authMethods: ["oauth2"],
    capabilities: [
      "Ler agenda de sessões de pregão e reuniões internas (calendar.readonly).",
      "Preparar pautas e lembretes preventivos para a equipe.",
    ],
    iconBg: "#3b82f6",
    iconText: "GC",
    docsUrl: "https://developers.google.com/calendar/api",
    connected: false,
    linkedBotIds: ["gestao", "pregoeiro", "fiscal"],
  },
  {
    id: "conn-telegram",
    name: "Telegram",
    category: "Mensageria",
    mode: "Somente leitura (A0)",
    description:
      "Conecte um bot do Telegram via @BotFather para receber alertas internos e triar solicitações da equipe.",
    developer: "Telegram",
    authMethods: ["bot_token"],
    capabilities: [
      "Validar identidade do bot ao vivo na API oficial (getMe).",
      "Receber comandos internos e encaminhar para revisão em Filas.",
      "Enviar notificações somente quando autorizado pela governança.",
    ],
    iconBg: "#0ea5e9",
    iconText: "TG",
    secretLabel: "Bot Token (@BotFather)",
    secretPlaceholder: "123456789:AAH...",
    docsUrl: "https://core.telegram.org/bots/api",
    connected: false,
    linkedBotIds: ["gestao", "fiscal"],
  },
  {
    id: "conn-whatsapp",
    name: "WhatsApp Business",
    category: "Mensageria",
    mode: "Somente leitura (A0)",
    description:
      "Integre a WhatsApp Cloud API (Meta) para receber protocolos internos e preparar respostas sob supervisão humana.",
    developer: "Meta",
    authMethods: ["api_key"],
    capabilities: [
      "Validar Phone Number ID e Token permanente na Meta Graph API.",
      "Organizar mensagens recebidas na fila humana (aba Filas).",
      "Manter envio de resposta condicionado à aprovação do servidor.",
    ],
    iconBg: "#15803d",
    iconText: "WA",
    secretLabel: "Permanent Access Token (Meta Cloud API)",
    secretPlaceholder: "EAAG...",
    requiresExtraId: true,
    extraIdLabel: "Phone Number ID",
    extraIdPlaceholder: "109876543210987",
    docsUrl: "https://developers.facebook.com/docs/whatsapp/cloud-api",
    connected: false,
    linkedBotIds: ["gestao"],
  },
  {
    id: "conn-ms-teams",
    name: "Microsoft Teams",
    category: "Microsoft 365",
    mode: "Somente leitura (A0)",
    description:
      "Conecte equipes e canais do Microsoft 365 usados em órgãos públicos para acompanhar demandas e pautas.",
    developer: "Microsoft",
    authMethods: ["oauth2"],
    capabilities: [
      "Autenticar via Microsoft Entra ID (OAuth 2.0).",
      "Consultar canais e equipes em modo somente leitura.",
    ],
    iconBg: "#4338ca",
    iconText: "MT",
    docsUrl: "https://learn.microsoft.com/graph/api/resources/teams-api-overview",
    connected: false,
    linkedBotIds: ["gestao", "rh"],
  },
  {
    id: "conn-onedrive",
    name: "OneDrive",
    category: "Microsoft 365",
    mode: "Somente leitura (A0)",
    description:
      "Consulte planilhas, ofícios e pastas armazenadas no OneDrive institucional do Microsoft 365.",
    developer: "Microsoft",
    authMethods: ["oauth2"],
    capabilities: [
      "Ler documentos e pastas compartilhadas (Files.Read).",
      "Referenciar arquivos sem alterar ou excluir documentos.",
    ],
    iconBg: "#0369a1",
    iconText: "OD",
    docsUrl: "https://learn.microsoft.com/onedrive/developer/",
    connected: false,
    linkedBotIds: ["pregoeiro", "financeiro", "estoque"],
  },
  {
    id: "conn-slack",
    name: "Slack",
    category: "Mensageria",
    mode: "Somente leitura (A0)",
    description:
      "Conecte um workspace do Slack via Bot Token (xoxb) para acompanhar canais técnicos e de suporte.",
    developer: "Slack",
    authMethods: ["bot_token"],
    capabilities: [
      "Validar token ao vivo via auth.test.",
      "Consolidar chamados internos de TI e gestão.",
    ],
    iconBg: "#7c3aed",
    iconText: "SL",
    secretLabel: "Bot User OAuth Token",
    secretPlaceholder: "xoxb-...",
    docsUrl: "https://api.slack.com/",
    connected: false,
    linkedBotIds: ["gestao"],
  },
  {
    id: "conn-pncp",
    name: "PNCP · Portal Nacional",
    category: "Portais Públicos",
    mode: "Somente leitura (A0)",
    description:
      "API pública oficial do Portal Nacional de Contratações Públicas para consulta de editais, atas e contratos.",
    developer: "Gov.br",
    authMethods: ["public_api"],
    capabilities: [
      "Testar conectividade ao vivo na API pública do PNCP (sem chave).",
      "Consultar editais, atas de registro de preços e contratos públicos.",
    ],
    iconBg: "#1d4ed8",
    iconText: "PN",
    docsUrl: "https://pncp.gov.br/api/consulta/swagger-ui/index.html",
    connected: false,
    linkedBotIds: ["pregoeiro", "fiscal"],
  },
  {
    id: "conn-comprasgov",
    name: "Compras.gov.br",
    category: "Portais Públicos",
    mode: "Somente leitura (A0)",
    description:
      "API de Dados Abertos de Compras Públicas para pesquisa de preços, CATMAT/CATSER e histórico de pregões.",
    developer: "Gov.br",
    authMethods: ["public_api"],
    capabilities: [
      "Testar acesso ao vivo na API Dados Abertos Compras.gov.br.",
      "Consultar referências de preços e catálogo de materiais/serviços.",
    ],
    iconBg: "#1e40af",
    iconText: "CG",
    docsUrl: "https://dadosabertos.compras.gov.br/swagger-ui/index.html",
    connected: false,
    linkedBotIds: ["pregoeiro", "estoque"],
  },
  {
    id: "conn-diario",
    name: "Diário Oficial Municipal",
    category: "Portais Públicos",
    mode: "Somente leitura (A0)",
    description:
      "Consulte portarias, decretos e extratos de contratos publicados no Diário Oficial via URL RSS/API.",
    developer: "Portal Municipal",
    authMethods: ["public_api"],
    capabilities: [
      "Monitorar publicações oficiais e extratos de contratos.",
      "Vincular referências publicadas às respostas dos bots.",
    ],
    iconBg: "#0f766e",
    iconText: "DO",
    requiresBaseUrl: true,
    defaultBaseUrl: "https://www.in.gov.br",
    connected: false,
    linkedBotIds: ["gestao", "fiscal", "rh"],
  },
  {
    id: "conn-notion",
    name: "Notion",
    category: "Produtividade e Dados",
    mode: "Somente leitura (A0)",
    description:
      "Leia páginas, wikis internas e bases de acompanhamento de projetos criadas no Notion.",
    developer: "Notion",
    authMethods: ["api_key"],
    capabilities: [
      "Validar Internal Integration Token ao vivo na API oficial.",
      "Consultar páginas e checklists sem editar conteúdo.",
    ],
    iconBg: "#27272a",
    iconText: "N",
    secretLabel: "Internal Integration Token",
    secretPlaceholder: "ntn_... ou secret_...",
    docsUrl: "https://developers.notion.com/",
    connected: false,
    linkedBotIds: ["gestao", "pregoeiro"],
  },
  {
    id: "conn-airtable",
    name: "Airtable",
    category: "Produtividade e Dados",
    mode: "Somente leitura (A0)",
    description:
      "Consulte bases estruturadas, tabelas de acompanhamento de processos e checklists operacionais.",
    developer: "Airtable",
    authMethods: ["api_key"],
    capabilities: [
      "Validar Personal Access Token ao vivo (meta/whoami).",
      "Consultar bases, tabelas e registros em modo leitura.",
    ],
    iconBg: "#ca8a04",
    iconText: "AT",
    secretLabel: "Personal Access Token",
    secretPlaceholder: "pat...",
    docsUrl: "https://airtable.com/developers/web/api/introduction",
    connected: false,
    linkedBotIds: ["gestao", "fiscal"],
  },
  {
    id: "conn-tavily",
    name: "Tavily Search",
    category: "Produtividade e Dados",
    mode: "Somente leitura (A0)",
    description:
      "Busca web estruturada com citações verificáveis para pesquisa de jurisprudência, editais e normas públicas.",
    developer: "Tavily",
    authMethods: ["api_key"],
    capabilities: [
      "Pesquisar fontes públicas na web com URLs e trechos citados.",
      "Apoiar levantamento preliminar de concorrência e normas.",
    ],
    iconBg: "#0891b2",
    iconText: "TV",
    secretLabel: "Tavily API Key",
    secretPlaceholder: "tvly-...",
    docsUrl: "https://docs.tavily.com/",
    connected: false,
    linkedBotIds: ["pregoeiro", "gestao"],
  },
  {
    id: "conn-firecrawl",
    name: "Firecrawl",
    category: "Produtividade e Dados",
    mode: "Somente leitura (A0)",
    description:
      "Extração limpa em Markdown de páginas de portais públicos, editais e diários oficiais.",
    developer: "Firecrawl",
    authMethods: ["api_key"],
    capabilities: [
      "Converter páginas públicas em texto estruturado para análise.",
      "Alimentar o Cérebro com documentos normativos.",
    ],
    iconBg: "#ea580c",
    iconText: "FC",
    secretLabel: "Firecrawl API Key",
    secretPlaceholder: "fc-...",
    docsUrl: "https://docs.firecrawl.dev/",
    connected: false,
    linkedBotIds: ["pregoeiro", "fiscal"],
  },
];

export const INITIAL_ROUTINES: BotRoutine[] = [
  {
    id: "rot-1",
    name: "Alerta semanal de vigência contratual",
    botId: "fiscal",
    schedule: "Toda segunda-feira · 08:00",
    description:
      "Verifica contratos com menos de 60 dias para vencimento e prepara rascunho de aviso em Aguardando você.",
    active: true,
    lastRun: "Ontem · 08:00",
  },
  {
    id: "rot-2",
    name: "Resumo diário de prioridades da Saúde",
    botId: "gestao",
    schedule: "Dias úteis · 08:30",
    description:
      "Consolida demandas internas pendentes das unidades de saúde para conferência da coordenação.",
    active: true,
    lastRun: "Hoje · 08:30",
  },
  {
    id: "rot-3",
    name: "Consolidação de estoque mínimo",
    botId: "estoque",
    schedule: "Toda quinta-feira · 14:00",
    description:
      "Agrupa requisições de papel A4, toner e insumos abaixo de 25% do estoque mensal.",
    active: false,
    lastRun: "Ainda não executada",
  },
];

export const BOTS: BotDefinition[] = [
  {
    id: "gestao",
    name: "Gestão",
    role: "COORDENAÇÃO",
    tone: "green",
    autonomy: "A0 · Leitura e sugestão",
    status: "ativo",
    unitScope: "Secretaria de Gestão Pública",
    pendingCount: 4,
    summary:
      "Consolida demandas internas entre setores, identifica gargalos e sugere priorização para decisão da chefia.",
    instructions:
      "Organizar solicitações intersetoriais, aplicar critérios objetivos de prioridade do Guia de Triagem Interna e sempre sinalizar pedidos ambíguos.",
    guardrail: "Não redistribui metas nem altera prazos oficiais sem aprovação humana.",
    skillIds: ["sk-triagem", "sk-lgpd"],
    connectorIds: ["conn-cerebro", "conn-diario"],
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
    status: "ativo",
    unitScope: "Coordenação de Licitações",
    pendingCount: 3,
    summary:
      "Apoia conferência preliminar de checklists, anexos de edital e requisitos formais antes da revisão do pregoeiro.",
    instructions:
      "Validar presença de DFD, ETP, Termo de Referência e pesquisa de preços conforme Lei nº 14.133/2021, destacando lacunas.",
    guardrail: "Não habilita licitantes, não julga propostas e não publica atos no portal.",
    skillIds: ["sk-14133"],
    connectorIds: ["conn-pncp", "conn-cerebro", "conn-drive"],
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
    status: "ativo",
    unitScope: "Gestão e Fiscalização Contratual",
    pendingCount: 5,
    summary:
      "Monitora vencimentos próximos, organiza registros de entrega e prepara lembretes de notificação para revisão humana.",
    instructions:
      "Alertar prazos de vigência (60 e 30 dias), estruturar registros objetivos de ocorrência e citar o Art. 117 da Lei nº 14.133/2021.",
    guardrail: "Não aplica penalidades nem atesta notas fiscais automaticamente.",
    skillIds: ["sk-vigencia"],
    connectorIds: ["conn-pncp", "conn-diario", "conn-cerebro"],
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
    status: "ativo",
    unitScope: "Orçamento e Finanças",
    pendingCount: 2,
    summary:
      "Organiza dados de notas fiscais, confere preenchimento de empenho e aponta inconsistências antes da liquidação.",
    instructions:
      "Conferir documentos fiscais e certidões de regularidade antes da liquidação conforme Lei nº 4.320/1964.",
    guardrail: "Nunca autoriza pagamentos, transferências ou alterações orçamentárias.",
    skillIds: ["sk-vigencia"],
    connectorIds: ["conn-cerebro", "conn-drive"],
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
    status: "ativo",
    unitScope: "Recursos Humanos",
    pendingCount: 2,
    summary:
      "Orienta fluxos de requerimentos internos, resume solicitações de servidores e indica normas de pessoal com fontes visíveis.",
    instructions:
      "Indicar prazos e documentos de férias e licenças aplicando minimização de dados pessoais (LGPD).",
    guardrail: "Protege dados pessoais (LGPD) e não defere pedidos funcionais sozinho.",
    skillIds: ["sk-lgpd"],
    connectorIds: ["conn-diario", "conn-cerebro"],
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
    status: "ativo",
    unitScope: "Almoxarifado Central",
    pendingCount: 3,
    summary:
      "Agrupa solicitações de materiais por unidade, sinaliza itens abaixo do mínimo e sugere minuta de requisição.",
    instructions:
      "Consolidar pedidos semanais de insumos e sugerir minutas de reposição respeitando o estoque mínimo.",
    guardrail: "Não emite ordem de compra nem dá baixa patrimonial sem conferência.",
    skillIds: ["sk-triagem"],
    connectorIds: ["conn-cerebro", "conn-drive"],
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
