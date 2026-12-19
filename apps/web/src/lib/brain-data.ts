import { BotId } from "./bots-data";

export type SourceClassification = "Público" | "Interno";

export interface WikiFolder {
  id: string;
  name: string;
  description: string;
  isSystemDefault?: boolean;
}

export interface WikiTable {
  headers: string[];
  rows: string[][];
}

export interface WikiSection {
  id: string;
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
  table?: WikiTable;
}

export interface WikiPage {
  id: string;
  code: string;
  folderId: string;
  title: string;
  summary: string;
  version: string;
  revision: number;
  updatedAt: string;
  classification: SourceClassification;
  origin: string;
  isSystemDefault?: boolean;
  linkedBots: BotId[];
  relatedPageIds: string[];
  sections: WikiSection[];
  deletedAt?: string;
}

export interface PersonalMemoryRevision {
  id: string;
  date: string;
  note: string;
  content: {
    sobreMim: string;
    meuTrabalho: string;
    contextoRecorrente: string;
    preferencias: string;
  };
}

export interface DriveItem {
  id: string;
  name: string;
  kind: "folder" | "pdf" | "doc" | "sheet";
  folderName: string;
  sizeLabel: string;
  updatedAt: string;
  classification: SourceClassification;
  indexed: boolean;
  piiChecked: boolean;
}

export const INITIAL_FOLDERS: WikiFolder[] = [
  {
    id: "pref-cotegov",
    name: "Preferências Cotegov",
    description:
      "Mapa de organização de pastas, regras institucionais e diretrizes que todos os bots seguem.",
    isSystemDefault: true,
  },
  {
    id: "info-orgao",
    name: "Informações do Órgão",
    description:
      "Estrutura administrativa, secretarias, contatos internos e manuais de triagem.",
    isSystemDefault: true,
  },
  {
    id: "legislacao",
    name: "Legislação e Normas",
    description:
      "Leis federais, decretos e normas de governança citadas nas respostas dos bots.",
  },
  {
    id: "licitacoes-contratos",
    name: "Licitações e Contratos",
    description:
      "Checklists de fase preparatória, modelos de diligência e manuais de fiscalização.",
  },
];

export const INITIAL_WIKI_PAGES: WikiPage[] = [
  {
    id: "page-org-pastas",
    code: "MAP-01",
    folderId: "pref-cotegov",
    title: "Organização de pastas",
    summary:
      "Mapa de pastas da Base de Conhecimento e do Drive desta organização. Os bots seguem este mapa para guardar e encontrar tudo.",
    version: "v2.4",
    revision: 14,
    updatedAt: "18/12/2026",
    classification: "Público",
    origin: "Governança Cotegov Agents",
    isSystemDefault: true,
    linkedBots: ["gestao", "pregoeiro", "fiscal", "financeiro", "rh", "estoque"],
    relatedPageIds: ["page-guia-triagem", "page-lei-14133", "page-lgpd"],
    sections: [
      {
        id: "areas",
        heading: "Áreas e pastas oficiais",
        table: {
          headers: ["Área", "Pasta na Base", "Pasta no Drive", "O que guarda"],
          rows: [
            [
              "Gestão",
              "Informações do Órgão",
              "Gestão",
              "Prioridades, indicadores, atas e fluxo de triagem",
            ],
            [
              "Licitações",
              "Licitações e Contratos",
              "Editais",
              "Checklists de pregão, DFD, ETP, TR e diligências",
            ],
            [
              "Fiscalização",
              "Licitações e Contratos",
              "Contratos",
              "Prazos de vigência, ocorrências e manuais de ateste",
            ],
            [
              "Financeiro",
              "Legislação e Normas",
              "Financeiro",
              "Roteiros de conferência fiscal e Lei nº 4.320/1964",
            ],
            [
              "RH",
              "Informações do Órgão",
              "Pessoas",
              "Fluxos de férias, licenças e orientações sem dados pessoais",
            ],
            [
              "Estoque",
              "Informações do Órgão",
              "Almoxarifado",
              "Ponto de reposição e minutas de requisição de materiais",
            ],
          ],
        },
      },
      {
        id: "documentos-esperados",
        heading: "Informações do Órgão: documentos esperados",
        bullets: [
          "Guia de Triagem Interna: critérios objetivos de prioridade e filas por secretaria.",
          "Normas de Contratação: Lei nº 14.133/2021 e checklists de fase preparatória.",
          "Manual de Fiscalização: prazos de prorrogação (60/30 dias) e registro de ocorrências.",
          "Tom institucional e LGPD: linguagem clara, impessoal e minimização de dados pessoais.",
          "Quem é quem: responsáveis por revisão humana em cada unidade administrativa.",
        ],
      },
      {
        id: "regras-orgao",
        heading: "Regras desta organização (Nível A0)",
        paragraphs: [
          "Todos os bots operam em modo assistido: organizam demandas, citam fontes versionadas e preparam rascunhos editáveis.",
          "Nenhuma escrita em sistema externo, assinatura oficial, pagamento ou publicação é executada automaticamente sem validação humana.",
        ],
      },
    ],
  },
  {
    id: "page-guia-triagem",
    code: "MANUAL-01",
    folderId: "info-orgao",
    title: "Guia de Triagem Interna · Secretaria de Gestão",
    summary:
      "Critérios de classificação, priorização e encaminhamento de solicitações internas entre unidades.",
    version: "v2.1",
    revision: 8,
    updatedAt: "17/12/2026",
    classification: "Público",
    origin: "Portal Municipal · Exemplo Demonstrativo",
    linkedBots: ["gestao", "estoque"],
    relatedPageIds: ["page-org-pastas", "page-lgpd"],
    sections: [
      {
        id: "criterios-prioridade",
        heading: "Critérios de prioridade",
        bullets: [
          "Alta: impacto direto no atendimento ao cidadão (Saúde, Educação ou serviços essenciais).",
          "Média: demandas administrativas internas com prazo definido em calendário.",
          "Revisão manual imediata: pedidos ambíguos, sem unidade solicitante ou sem número de processo.",
        ],
      },
      {
        id: "tratamento-incerteza",
        heading: "Abstinência em entradas ambíguas",
        paragraphs: [
          "Quando a solicitação não identificar objeto, processo ou unidade de origem, o bot deve sinalizar incerteza e gerar pedido de esclarecimento em vez de encaminhar automaticamente.",
        ],
      },
    ],
  },
  {
    id: "page-lei-14133",
    code: "LEI-14133",
    folderId: "legislacao",
    title: "Lei nº 14.133/2021 · Licitações e Contratos",
    summary:
      "Dispositivos principais de fase preparatória, habilitação e fiscalização contratual citados pelos bots.",
    version: "v2021.4",
    revision: 5,
    updatedAt: "18/12/2026",
    classification: "Público",
    origin: "Planalto · Legislação Federal",
    linkedBots: ["pregoeiro", "fiscal"],
    relatedPageIds: ["page-chk-pregao", "page-manual-fiscal"],
    sections: [
      {
        id: "art-18",
        heading: "Art. 18 · Fase preparatória",
        paragraphs: [
          "A fase preparatória do processo licitatório é caracterizada pelo planejamento e deve compatibilizar-se com o plano de contratações anual e com as leis orçamentárias.",
        ],
      },
      {
        id: "art-117",
        heading: "Art. 117 · Fiscalização do contrato",
        paragraphs: [
          "A execução do contrato deverá ser acompanhada e fiscalizada por 1 (um) ou mais fiscais do contrato, representantes da Administração especialmente designados.",
        ],
      },
    ],
  },
  {
    id: "page-lgpd",
    code: "LGPD-13709",
    folderId: "legislacao",
    title: "Lei nº 13.709/2018 · Minimização de Dados (LGPD)",
    summary:
      "Regras de privacidade, necessidade e proteção de dados pessoais no uso de bots de apoio administrativo.",
    version: "v2018.2",
    revision: 4,
    updatedAt: "14/12/2026",
    classification: "Público",
    origin: "Planalto · Legislação Federal",
    linkedBots: ["rh", "gestao", "financeiro"],
    relatedPageIds: ["page-org-pastas", "page-guia-triagem"],
    sections: [
      {
        id: "principio-necessidade",
        heading: "Art. 6º, III · Princípio da Necessidade",
        paragraphs: [
          "Limitação do tratamento ao mínimo necessário para a realização de suas finalidades, com abrangência dos dados pertinentes, proporcionais e não excessivos.",
        ],
      },
      {
        id: "boas-praticas-bots",
        heading: "Boas práticas na operação dos bots",
        bullets: [
          "Não incluir CPF, dados bancários pessoais ou laudos médicos em prompts demonstrativos.",
          "Usar apenas fontes públicas ou institucionais autorizadas na Base de Conhecimento.",
        ],
      },
    ],
  },
  {
    id: "page-chk-pregao",
    code: "CHK-PREG",
    folderId: "licitacoes-contratos",
    title: "Checklist de Abertura de Pregão Eletrônico",
    summary:
      "Conferência preliminar de anexos obrigatórios antes do envio do processo ao pregoeiro responsável.",
    version: "v1.4",
    revision: 6,
    updatedAt: "15/12/2026",
    classification: "Interno",
    origin: "Coordenação de Licitações · Simulado",
    linkedBots: ["pregoeiro"],
    relatedPageIds: ["page-lei-14133", "page-manual-fiscal"],
    sections: [
      {
        id: "itens-obrigatorios",
        heading: "Documentos mínimos exigidos",
        bullets: [
          "Documento de Formalização da Demanda (DFD) aprovado pela unidade requisitante.",
          "Estudo Técnico Preliminar (ETP) com justificativa da solução escolhida.",
          "Termo de Referência (TR) com critérios de aceitação e prazos de entrega.",
          "Pesquisa de preços consolidada com no mínimo 3 referências válidas.",
        ],
      },
    ],
  },
  {
    id: "page-manual-fiscal",
    code: "MAN-FISC",
    folderId: "licitacoes-contratos",
    title: "Manual de Fiscalização Contratual e Prazos",
    summary:
      "Roteiro para monitoramento de vigência, registro objetivo de ocorrências e preparação de notificações.",
    version: "v1.2",
    revision: 3,
    updatedAt: "14/12/2026",
    classification: "Público",
    origin: "Portal de Transparência · Exemplo",
    linkedBots: ["fiscal", "financeiro"],
    relatedPageIds: ["page-lei-14133", "page-chk-pregao"],
    sections: [
      {
        id: "prazos-prorrogacao",
        heading: "Prazos de alerta e prorrogação",
        bullets: [
          "60 dias antes do vencimento: abrir verificação de interesse na prorrogação ou nova licitação.",
          "30 dias antes do vencimento: conferir certidões de regularidade e saldo contratual.",
          "Qualquer atraso de entrega deve ser registrado com data, lote e evidência documental.",
        ],
      },
    ],
  },
];

export const INITIAL_MEMORY_REVISIONS: PersonalMemoryRevision[] = [
  {
    id: "rev-2",
    date: "18/12/2026 · 11:30",
    note: "Preferências iniciais de triagem e tom institucional",
    content: {
      sobreMim:
        "Atuo na coordenação da Secretaria de Gestão Pública (ambiente demonstrativo Cotegov Agents) revisando triagens, minutas e alertas preparados pelos bots.",
      meuTrabalho:
        "Acompanho demandas intersetoriais, processos licitatórios, vigência de contratos e conferências preliminares de documentos antes da assinatura oficial.",
      contextoRecorrente:
        "Priorizar demandas com impacto em Saúde e Educação; sempre relacionar a norma ou manual aplicável (ex.: Lei nº 14.133/2021, Guia de Triagem Interna).",
      preferencias:
        "Respostas objetivas em tópicos, rascunhos prontos para edição manual, alertas explícitos quando faltar informação e zero execução automática externa.",
    },
  },
  {
    id: "rev-1",
    date: "15/12/2026 · 09:15",
    note: "Criação da memória inicial",
    content: {
      sobreMim: "Servidor responsável pela revisão dos fluxos assistidos no protótipo.",
      meuTrabalho: "Triagem de demandas internas e acompanhamento de prazos.",
      contextoRecorrente: "Ambiente de testes com dados sintéticos e fontes públicas.",
      preferencias: "Linguagem clara em português do Brasil.",
    },
  },
];

export const INITIAL_DRIVE_ITEMS: DriveItem[] = [
  {
    id: "drv-f1",
    name: "Editais e Pregões",
    kind: "folder",
    folderName: "Drive do órgão",
    sizeLabel: "2 arquivos",
    updatedAt: "17/12/2026",
    classification: "Público",
    indexed: true,
    piiChecked: true,
  },
  {
    id: "drv-f2",
    name: "Manuais Internos",
    kind: "folder",
    folderName: "Drive do órgão",
    sizeLabel: "2 arquivos",
    updatedAt: "16/12/2026",
    classification: "Interno",
    indexed: true,
    piiChecked: true,
  },
  {
    id: "drv-1",
    name: "Guia-Triagem-Interna-v2.1.pdf",
    kind: "pdf",
    folderName: "Manuais Internos",
    sizeLabel: "420 KB",
    updatedAt: "17/12/2026",
    classification: "Público",
    indexed: true,
    piiChecked: true,
  },
  {
    id: "drv-2",
    name: "Checklist-Fase-Preparatoria-Pregao.pdf",
    kind: "pdf",
    folderName: "Editais e Pregões",
    sizeLabel: "285 KB",
    updatedAt: "15/12/2026",
    classification: "Interno",
    indexed: true,
    piiChecked: true,
  },
  {
    id: "drv-3",
    name: "Planilha-Vigencia-Contratos-2026.xlsx",
    kind: "sheet",
    folderName: "Editais e Pregões",
    sizeLabel: "148 KB",
    updatedAt: "14/12/2026",
    classification: "Interno",
    indexed: true,
    piiChecked: true,
  },
  {
    id: "drv-4",
    name: "Orientacoes-Ferias-Licencas.docx",
    kind: "doc",
    folderName: "Manuais Internos",
    sizeLabel: "198 KB",
    updatedAt: "10/12/2026",
    classification: "Público",
    indexed: false,
    piiChecked: true,
  },
];
