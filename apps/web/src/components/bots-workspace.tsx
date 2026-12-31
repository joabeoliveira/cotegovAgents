"use client";

import {
  ChangeEvent,
  FormEvent,
  KeyboardEvent as ReactKeyboardEvent,
  ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import {
  BOTS,
  BotConnector,
  BotDefinition,
  BotId,
  BotReportSchedule,
  BotRoutine,
  BotSkill,
  BotSource,
  BotStructuredResponse,
  BotTone,
  generateBotResponse,
  INITIAL_CONNECTORS,
  INITIAL_ROUTINES,
  INITIAL_SKILLS,
} from "@/lib/bots-data";
import { INITIAL_WIKI_PAGES, WikiPage } from "@/lib/brain-data";
import {
  BotEditorDrawer,
  RoutinesView,
  SkillsView,
} from "@/components/bots-management-views";
import { BotAvatar } from "@/components/bot-avatar";
import { ConnectorsDirectory } from "@/components/connectors-directory";
import { BrainView } from "@/components/brain-view";
import { HubHomeView } from "@/components/hub-home-view";
import { QueuesView } from "@/components/queues-view";
import { SettingsView } from "@/components/settings-view";
import { TeamView } from "@/components/team-view";
import {
  KillSwitchInfo,
  NotificationPopover,
} from "@/components/notification-popover";
import { DraftDiffPanel } from "@/components/draft-diff-panel";
import { MarkdownMessage } from "@/components/markdown-message";
import {
  formatReportScheduleShort,
  ReportsView,
} from "@/components/reports-view";
import {
  BotUsageSummary,
  FloatingCoordinatorMessage,
  SquadOrgView,
} from "@/components/squad-org-view";
import { useSpeechInput } from "@/hooks/use-speech-input";
import { useSpeechOutput } from "@/hooks/use-speech-output";
import styles from "./bots-workspace.module.css";

export type RailArea =
  | "inicio"
  | "bots"
  | "time"
  | "crm"
  | "cerebro"
  | "personalizar"
  | "config";

type SidebarView =
  | "equipe"
  | "chat"
  | "aguardando"
  | "relatorios"
  | "rotinas"
  | "skills"
  | "conectores";
type CustomizableRailKey = "time" | "crm" | "cerebro";
type WaitingTab = "tudo" | "respostas" | "aprovacoes" | "melhorias";
type ReviewStatus = "pendente" | "aprovado" | "ajuste" | "descartado";
type FontScale = "normal" | "large";

const SLASH_COMMANDS = [
  {
    command: "/resumir",
    description: "Resumir documento ou texto em tópicos objetivos",
    prompt: "Resuma o documento ou texto enviado em tópicos objetivos. Destaque as informações principais e preserve os dados importantes.",
  },
  {
    command: "/minuta",
    description: "Redigir minuta de ofício ou despacho formal",
    prompt: "Redija uma minuta formal de ofício ou despacho com base nas informações fornecidas. Organize o texto com clareza e indique os dados que precisam ser preenchidos.",
  },
  {
    command: "/checklist",
    description: "Gerar lista de verificação de conformidade",
    prompt: "Crie uma lista de verificação de conformidade com base no documento ou nas informações fornecidas. Separe os itens por etapa e indique o que precisa ser confirmado.",
  },
  {
    command: "/riscos",
    description: "Apontar lacunas, prazos críticos e pontos de atenção",
    prompt: "Analise as informações fornecidas e aponte lacunas, prazos críticos e pontos de atenção. Explique de forma objetiva o que deve ser verificado.",
  },
  {
    command: "/criar-agente",
    description: "Pedir para criar um novo agente sob medida",
    prompt: "Quero criar um novo agente sob medida. Ajude-me a definir sua finalidade, responsabilidades, limites e informações necessárias.",
  },
  {
    command: "/criar-equipe",
    description: "Pedir para montar uma equipe de agentes para um setor",
    prompt: "Quero montar uma equipe de agentes para um setor. Ajude-me a definir os papéis, responsabilidades e como a equipe deve trabalhar em conjunto.",
  },
] as const;

type ExtendedStructuredResponse = BotStructuredResponse & {
  piiMasked?: boolean;
  showDraftCard?: boolean;
  providerUsed?: string;
  customToolCalls?: BotStructuredResponse["toolCalls"];
};

interface CustomHttpTool {
  id: string;
  name: string;
  method: string;
  kind?: string;
}

interface TrashedBotEntry {
  bot: BotDefinition;
  deletedAt: string;
}

const TRASHED_BOTS_STORAGE_KEY = "cotegov.trashedBots.v1";
const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

function formatProviderUsed(providerUsed?: string): string {
  const provider = providerUsed?.trim();
  if (!provider) return "Não informado pelo serviço";
  if (provider.startsWith("ai:")) return `IA ativa · ${provider.slice(3)}`;
  if (provider.startsWith("error:")) return `Erro informado pelo serviço · ${provider.slice(6)}`;
  if (["local", "local_rules", "api:local_rules"].includes(provider)) return "Modo local";
  if (provider === "policy_gate_a0") return "Bloqueio preventivo · política A0";
  if (provider === "abstention_gate_a0") return "Abstenção preventiva · política A0";
  return provider;
}

interface ChatMessage {
  id: string;
  sender: "user" | "bot";
  text: string;
  timestamp: string;
  attachmentName?: string;
  structured?: ExtendedStructuredResponse;
  showChoices?: boolean;
  interrupted?: boolean;
  reactions?: string[];
  starred?: boolean;
}

interface BotConversation {
  id: string;
  title: string;
  updatedAt: string;
  archived?: boolean;
  messages: ChatMessage[];
}

interface BotMemory {
  id: string;
  content: string;
}

interface PendingDraft {
  id: string;
  botId: BotId;
  botName: string;
  botTone: BotTone;
  title: string;
  targetQueue: string;
  body: string;
  originalBody?: string;
  reviewNote?: string;
  status: ReviewStatus;
  createdAt: string;
  sources: BotStructuredResponse["sources"];
}

interface SuggestedSkillProposal {
  id: string;
  name: string;
  description: string;
  instructions: string;
  trigger?: string;
}

type ProposedAgent = BotDefinition & {
  suggestedSkills?: SuggestedSkillProposal[];
};

function withOriginalBody(draft: PendingDraft): PendingDraft {
  return {
    ...draft,
    originalBody: draft.originalBody ?? draft.body,
  };
}

function nowTime() {
  return new Date().toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function createInitialConversation(bot: BotDefinition): BotConversation {
  const exampleResponse = generateBotResponse(bot, bot.initialPrompt);
  return {
    id: `${bot.id}-conv-1`,
    title: bot.initialPrompt.slice(0, 42) + (bot.initialPrompt.length > 42 ? "…" : ""),
    updatedAt: "13:27",
    messages: [
      {
        id: `${bot.id}-welcome`,
        sender: "bot",
        text: `Olá! Sou o agente ${bot.name} (${bot.role.toLowerCase()}). ${bot.summary} O que você quer organizar primeiro?`,
        timestamp: "09:04",
        showChoices: true,
      },
      {
        id: `${bot.id}-u1`,
        sender: "user",
        text: bot.initialPrompt,
        timestamp: "13:26",
      },
      {
        id: `${bot.id}-b1`,
        sender: "bot",
        text: exampleResponse.reply,
        timestamp: "13:27",
        structured: exampleResponse,
      },
    ],
  };
}

function createInitialDrafts(): PendingDraft[] {
  return BOTS.slice(0, 3).map((bot) => {
    const res = generateBotResponse(bot, bot.initialPrompt);
    return {
      id: `draft-init-${bot.id}`,
      botId: bot.id,
      botName: bot.name,
      botTone: bot.tone,
      title: res.draftTitle,
      targetQueue: res.targetQueue,
      body: res.draftBody,
      originalBody: res.draftBody,
      status: "pendente",
      createdAt: "13:27",
      sources: res.sources,
    };
  });
}

const REVIEW_STATUS_LABELS: Record<ReviewStatus, string> = {
  pendente: "Aguardando revisão",
  aprovado: "Aprovado p/ uso manual",
  ajuste: "Ajuste solicitado",
  descartado: "Descartado",
};

const RAIL_VISIBILITY_STORAGE_KEY = "cotegov_rail_visibility";

const BOT_PROVIDER_LABELS: Record<string, string> = {
  local: "Modo Local",
  deepseek: "DeepSeek",
  openrouter: "OpenRouter",
  openai: "OpenAI",
  gemini: "Google Gemini",
  ollama: "Ollama",
  custom: "Personalizado",
};

function formatBotProviderBadge(preset?: string): string | null {
  if (!preset || preset === "default") return null;
  return BOT_PROVIDER_LABELS[preset] ?? preset;
}

function buildLocalDraftMarkdown(draft: PendingDraft): string {
  const sourcesBlock =
    draft.sources.length > 0
      ? draft.sources
          .map(
            (src) =>
              `- **${src.code}** — ${src.title}${
                src.section ? ` (${src.section})` : ""
              }${src.origin ? ` · ${src.origin}` : ""}`
          )
          .join("\n")
      : "- Sem fontes registradas.";

  return [
    `# ${draft.title}`,
    "",
    `- **Agente responsável:** ${draft.botName}`,
    `- **Fila sugerida:** ${draft.targetQueue}`,
    `- **Status de revisão:** ${REVIEW_STATUS_LABELS[draft.status]}`,
    `- **Registrado em:** ${draft.createdAt}`,
    `- **Governança:** Modo Assistido · Revisão humana obrigatória`,
    "",
    "## Rascunho",
    "",
    draft.body || "_Rascunho sem conteúdo._",
    "",
    "## Fontes citadas",
    "",
    sourcesBlock,
    "",
  ].join("\n");
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function BotsWorkspace({
  initialArea = "inicio",
}: {
  initialArea?: RailArea;
} = {}) {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [railArea, setRailArea] = useState<RailArea>(initialArea);
  const [personalizeOpen, setPersonalizeOpen] = useState(false);
  const [railVisibility, setRailVisibility] = useState<
    Record<CustomizableRailKey, boolean>
  >({
    time: true,
    crm: true,
    cerebro: true,
  });
  const [sidebarView, setSidebarView] = useState<SidebarView>("equipe");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // Dynamic bots, routines, skills, connectors
  const [bots, setBots] = useState<BotDefinition[]>(() => BOTS);
  const [trashedBots, setTrashedBots] = useState<TrashedBotEntry[]>([]);
  const [botUsageById, setBotUsageById] = useState<
    Record<string, BotUsageSummary>
  >({});
  const [routines, setRoutines] = useState<BotRoutine[]>(() => INITIAL_ROUTINES);
  const [skills, setSkills] = useState<BotSkill[]>(() => INITIAL_SKILLS);
  const [trashedSkills, setTrashedSkills] = useState<BotSkill[]>([]);
  const [connectors, setConnectors] = useState<BotConnector[]>(
    () => INITIAL_CONNECTORS
  );
  const [customHttpTools, setCustomHttpTools] = useState<CustomHttpTool[]>([]);

  // Waiting view filters & All Bots modal
  const [waitingTab, setWaitingTab] = useState<WaitingTab>("tudo");
  const [waitingBotFilter, setWaitingBotFilter] = useState<"all" | BotId>("all");
  const [allBotsModalOpen, setAllBotsModalOpen] = useState(false);
  const [allBotsTab, setAllBotsTab] = useState<
    "ativos" | "arquivados" | "excluidos"
  >("ativos");
  const [allBotsSearch, setAllBotsSearch] = useState("");

  const [selectedBotId, setSelectedBotId] = useState<BotId>("gestao");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [conversationSearchOpen, setConversationSearchOpen] = useState(false);
  const [conversationSearchQuery, setConversationSearchQuery] = useState("");
  const conversationSearchInputRef = useRef<HTMLInputElement | null>(null);
  const [fontScale, setFontScale] = useState<FontScale>("normal");
  const [composerText, setComposerText] = useState("");
  const [handoffMessageId, setHandoffMessageId] = useState<string | null>(null);
  const [toolsPopoverOpen, setToolsPopoverOpen] = useState(false);
  const [conversationConnectorIds, setConversationConnectorIds] = useState<Record<string, string[]>>({});
  const [slashMenuOpen, setSlashMenuOpen] = useState(false);
  const [slashMenuActiveIndex, setSlashMenuActiveIndex] = useState(0);
  const composerTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [attachedFile, setAttachedFile] = useState<{
    name: string;
    snippet: string;
  } | null>(null);
  const [paperclipOpen, setPaperclipOpen] = useState(false);
  const [wikiPickerExpanded, setWikiPickerExpanded] = useState(false);
  const [wikiPages, setWikiPages] = useState<WikiPage[]>(
    () => INITIAL_WIKI_PAGES
  );
  const [wikiPagesLoaded, setWikiPagesLoaded] = useState(false);
  const [wikiSearchQuery, setWikiSearchQuery] = useState("");
  const [selectedWikiPageIds, setSelectedWikiPageIds] = useState<string[]>([]);
  const [expandedDetailsIds, setExpandedDetailsIds] = useState<
    Record<string, boolean>
  >({});
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [openActionMenuId, setOpenActionMenuId] = useState<string | null>(null);
  const [historyPopoverOpen, setHistoryPopoverOpen] = useState(false);
  const [showArchivedConvs, setShowArchivedConvs] = useState(false);
  const [historySearch, setHistorySearch] = useState("");
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [memories, setMemories] = useState<BotMemory[]>([]);
  const [memoryDraft, setMemoryDraft] = useState("");
  const [memoryBusy, setMemoryBusy] = useState(false);
  const [memoryError, setMemoryError] = useState<string | null>(null);
  const [rememberingMessageId, setRememberingMessageId] = useState<string | null>(null);
  const [messageMemoryDraft, setMessageMemoryDraft] = useState("");
  const [memoryNoticeId, setMemoryNoticeId] = useState<string | null>(null);
  const [quickActionBusy, setQuickActionBusy] = useState<Record<string, "wiki" | "queue" | undefined>>({});
  const [quickActionFeedback, setQuickActionFeedback] = useState<Record<string, { kind: "success" | "error"; action: "wiki" | "queue" } | undefined>>({});
  const speech = useSpeechInput((text) =>
    setComposerText((current) => `${current}${current ? " " : ""}${text}`)
  );

  // Drawers
  const [drawerDraftId, setDrawerDraftId] = useState<string | null>(null);
  const [drawerMode, setDrawerMode] = useState<"edit" | "diff">("edit");
  const [exportingFormat, setExportingFormat] = useState<"docx" | "md" | null>(
    null
  );
  const [drawerExportNotice, setDrawerExportNotice] = useState<string | null>(
    null
  );
  const [routineToast, setRoutineToast] = useState<string | null>(null);
  const [botEditorOpen, setBotEditorOpen] = useState(false);
  const [openGalleryOnEditorMount, setOpenGalleryOnEditorMount] = useState(false);
  const [editingBotTarget, setEditingBotTarget] =
    useState<BotDefinition | null>(null);

  // Conversations per bot
  const [conversationsByBot, setConversationsByBot] = useState<
    Record<BotId, BotConversation[]>
  >(() =>
    Object.fromEntries(
      BOTS.map((bot) => [bot.id, [createInitialConversation(bot)]])
    )
  );
  const [activeConvIdByBot, setActiveConvIdByBot] = useState<
    Record<BotId, string>
  >(() => Object.fromEntries(BOTS.map((bot) => [bot.id, `${bot.id}-conv-1`])));

  const [drafts, setDrafts] = useState<PendingDraft[]>(() => createInitialDrafts());
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [scopedUnit, setScopedUnit] = useState<string | null>(null);
  const [sendingMessage, setSendingMessage] = useState(false);
  const [creatorChatRequested, setCreatorChatRequested] = useState(false);
  const [localModeNoticeVisible, setLocalModeNoticeVisible] = useState(false);
  const [liveStageLabel, setLiveStageLabel] = useState<string | null>(null);
  const [streamingText, setStreamingText] = useState("");
  const [interrupted, setInterrupted] = useState(false);
  const streamAbortRef = useRef<AbortController | null>(null);
  const [sessionUser, setSessionUser] = useState<{
    name: string;
    initials: string;
    role: string;
    unit: string;
    email: string;
    access_level: string;
  } | null>(null);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [readDraftIds, setReadDraftIds] = useState<Set<string>>(
    () => new Set()
  );
  const [killSwitch, setKillSwitch] = useState<KillSwitchInfo | null>(null);
  const notifWrapRef = useRef<HTMLDivElement | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const analysisFileInputRef = useRef<HTMLInputElement | null>(null);
  const paperclipWrapRef = useRef<HTMLDivElement | null>(null);
  const idCounterRef = useRef(1);
  const routineToastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/bots/ai-config", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return;
        const config = (await response.json()) as {
          preset?: string;
          mode?: string;
          hasApiKey?: boolean;
        };
        if (cancelled) return;
        if (
          config.preset === "local" ||
          (config.mode === "local_rules" && config.hasApiKey === false)
        ) {
          setLocalModeNoticeVisible(true);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/connectors", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return;
        const data = (await response.json()) as {
          custom_tools?: unknown;
          customTools?: unknown;
        };
        const tools = Array.isArray(data.custom_tools)
          ? data.custom_tools
          : Array.isArray(data.customTools)
            ? data.customTools
            : [];
        if (cancelled) return;
        setCustomHttpTools(
          tools.filter(
            (tool): tool is CustomHttpTool =>
              Boolean(
                tool &&
                  typeof tool === "object" &&
                  "id" in tool &&
                  typeof tool.id === "string" &&
                  "name" in tool &&
                  typeof tool.name === "string" &&
                  "method" in tool &&
                  typeof tool.method === "string" &&
                  tool.method.toUpperCase() === "GET" &&
                  (!("kind" in tool) || tool.kind === "http_api")
              )
          )
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const raw = window.localStorage.getItem(RAIL_VISIBILITY_STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw) as Partial<
          Record<CustomizableRailKey, unknown>
        >;
        if (!parsed || typeof parsed !== "object") return;
        setRailVisibility({
          time: typeof parsed.time === "boolean" ? parsed.time : true,
          crm: typeof parsed.crm === "boolean" ? parsed.crm : true,
          cerebro: typeof parsed.cerebro === "boolean" ? parsed.cerebro : true,
        });
      } catch {
        // Ignore invalid localStorage payload
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    return () => {
      if (routineToastTimerRef.current !== null) {
        window.clearTimeout(routineToastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!personalizeOpen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setPersonalizeOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [personalizeOpen]);

  useEffect(() => {
    if (!paperclipOpen) return;
    function handlePointerDown(e: MouseEvent) {
      if (
        paperclipWrapRef.current &&
        !paperclipWrapRef.current.contains(e.target as Node)
      ) {
        setPaperclipOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setPaperclipOpen(false);
      }
    }
    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [paperclipOpen]);

  useEffect(() => {
    if (!paperclipOpen || wikiPagesLoaded) return;
    let cancelled = false;
    fetch("/api/workspace/state", { cache: "no-store" })
      .then(async (resp) => {
        if (cancelled) return;
        if (!resp.ok) {
          setWikiPagesLoaded(true);
          return;
        }
        const data = (await resp.json()) as { pages?: WikiPage[] };
        if (cancelled) return;
        if (data.pages && data.pages.length > 0) {
          setWikiPages((prev) => {
            const byId = new Map(prev.map((p) => [p.id, p]));
            for (const remote of data.pages!) {
              if (remote && remote.id) {
                byId.set(remote.id, remote);
              }
            }
            return Array.from(byId.values());
          });
        }
        setWikiPagesLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setWikiPagesLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [paperclipOpen, wikiPagesLoaded]);

  function toggleRailModule(key: CustomizableRailKey) {
    const willHide = railVisibility[key];
    setRailVisibility((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        window.localStorage.setItem(
          RAIL_VISIBILITY_STORAGE_KEY,
          JSON.stringify(next)
        );
      } catch {
        // Ignore storage errors
      }
      return next;
    });
    if (willHide && railArea === key) {
      setRailArea("inicio");
    }
  }

  function selectDrawerDraft(id: string | null) {
    setDrawerDraftId(id);
    setDrawerMode("edit");
    setDrawerExportNotice(null);
  }

  function showRoutineToast(message: string) {
    setRoutineToast(message);
    if (routineToastTimerRef.current !== null) {
      window.clearTimeout(routineToastTimerRef.current);
    }
    routineToastTimerRef.current = window.setTimeout(() => {
      setRoutineToast(null);
      routineToastTimerRef.current = null;
    }, 4500);
  }

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/me", { cache: "no-store" })
      .then(async (resp) => {
        if (cancelled || !resp.ok) return;
        const data = (await resp.json()) as {
          authenticated?: boolean;
          user?: {
            name: string;
            initials: string;
            role: string;
            unit: string;
            email: string;
            access_level: string;
          } | null;
        };
        if (!cancelled && data.authenticated && data.user) {
          setSessionUser(data.user);
        }
      })
      .catch(() => {});

    fetch("/api/bots/state", { cache: "no-store" })
      .then(async (resp) => {
        if (cancelled) return;
        if (!resp.ok) {
          setApiOnline(false);
          return;
        }
        const data = (await resp.json()) as {
          drafts?: PendingDraft[];
          scopedUnit?: string | null;
        };
        if (cancelled) return;
        setApiOnline(true);
        if (data.scopedUnit) {
          setScopedUnit(data.scopedUnit);
        }
        if (data.drafts && data.drafts.length > 0) {
          setDrafts((prev) => {
            const prevById = new Map(prev.map((p) => [p.id, p]));
            const incoming = data.drafts!.map((d) => {
              const existing = prevById.get(d.id);
              return {
                ...d,
                originalBody:
                  existing?.originalBody ?? d.originalBody ?? d.body,
                reviewNote: existing?.reviewNote ?? d.reviewNote,
              };
            });
            const existingIds = new Set(incoming.map((d) => d.id));
            return [
              ...incoming,
              ...prev.filter((p) => !existingIds.has(p.id)),
            ];
          });
        }
      })
      .catch(() => {
        if (!cancelled) setApiOnline(false);
      });

    fetch("/api/bots/catalog", { cache: "no-store" })
      .then(async (resp) => {
        if (cancelled || !resp.ok) return;
        const data = (await resp.json()) as {
          bots?: BotDefinition[];
          skills?: BotSkill[];
          routines?: BotRoutine[];
          trashedBots?: TrashedBotEntry[];
        };
        if (cancelled) return;
        if (Array.isArray(data.trashedBots)) {
          const remoteTrashed = data.trashedBots;
          setTrashedBots(remoteTrashed);
          try {
            window.localStorage.setItem(
              TRASHED_BOTS_STORAGE_KEY,
              JSON.stringify(remoteTrashed)
            );
          } catch {
            // Ignore storage quota errors
          }
        }
        if (Array.isArray(data.bots)) {
          const remoteBots = data.bots;
          setBots(remoteBots);
          setConversationsByBot((prev) => {
            const next = { ...prev };
            for (const bot of remoteBots) {
              if (!next[bot.id]) {
                next[bot.id] = [createInitialConversation(bot)];
              }
            }
            return next;
          });
          setActiveConvIdByBot((prev) => {
            const next = { ...prev };
            for (const bot of remoteBots) {
              if (!next[bot.id]) {
                next[bot.id] = `${bot.id}-conv-1`;
              }
            }
            return next;
          });
        }
        if (Array.isArray(data.skills)) {
          setSkills(data.skills);
        }
        if (Array.isArray(data.routines)) {
          setRoutines(data.routines);
        }
      })
      .catch(() => {});

    fetch("/api/bots/conversations", { cache: "no-store" })
      .then(async (resp) => {
        if (cancelled || !resp.ok) return;
        const data = (await resp.json()) as {
          conversationsByBot?: Record<string, BotConversation[]>;
        };
        if (
          cancelled ||
          !data.conversationsByBot ||
          typeof data.conversationsByBot !== "object"
        ) {
          return;
        }
        const hydratedEntries = Object.entries(data.conversationsByBot).filter(
          ([, convs]) => Array.isArray(convs) && convs.length > 0
        );
        if (hydratedEntries.length === 0) return;

        setConversationsByBot((prev) => {
          const next = { ...prev };
          for (const [botId, convs] of hydratedEntries) {
            next[botId] = convs;
          }
          return next;
        });
        setActiveConvIdByBot((prev) => {
          const next = { ...prev };
          for (const [botId, convs] of hydratedEntries) {
            const preferred = convs.find((c) => !c.archived) ?? convs[0];
            if (preferred?.id) {
              next[botId] = preferred.id;
            }
          }
          return next;
        });
      })
      .catch(() => {});

    fetch("/api/bots/kill-switch", { cache: "no-store" })
      .then(async (resp) => {
        if (cancelled || !resp.ok) return;
        const data = (await resp.json()) as Partial<KillSwitchInfo>;
        if (cancelled || !data) return;
        setKillSwitch({
          paused: Boolean(data.paused),
          reason: typeof data.reason === "string" ? data.reason : "",
          updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : "",
          updatedBy: typeof data.updatedBy === "string" ? data.updatedBy : "",
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (sidebarView !== "equipe" && sidebarView !== "relatorios") return;
    let cancelled = false;
    fetch("/api/metrics/governance", { cache: "no-store" })
      .then(async (resp) => {
        if (cancelled || !resp.ok) return;
        const data = (await resp.json()) as {
          ai_usage?: {
            totals?: { calls?: number };
            byAgent?: Array<{
              botId?: string;
              calls?: number;
              tokensEstimated?: number;
            }>;
          };
        };
        if (cancelled) return;
        const totalCalls = Math.max(data.ai_usage?.totals?.calls ?? 0, 0);
        const nextMap: Record<string, BotUsageSummary> = {};
        for (const row of data.ai_usage?.byAgent ?? []) {
          const key = row.botId?.trim();
          if (!key) continue;
          const calls = row.calls ?? 0;
          nextMap[key] = {
            calls,
            tokensEstimated: row.tokensEstimated ?? 0,
            sharePct: totalCalls > 0 ? (calls / totalCalls) * 100 : 0,
          };
        }
        setBotUsageById(nextMap);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [sidebarView, bots.length]);

  function syncCatalogToApi(
    nextBots: BotDefinition[],
    nextSkills: BotSkill[],
    nextRoutines: BotRoutine[],
    nextTrashedBots: TrashedBotEntry[] = trashedBots
  ) {
    void fetch("/api/bots/catalog", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bots: nextBots,
        skills: nextSkills,
        routines: nextRoutines,
        trashedBots: nextTrashedBots,
      }),
    }).catch(() => {});
  }

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(TRASHED_BOTS_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as TrashedBotEntry[];
      if (!Array.isArray(parsed)) return;
      const now = Date.now();
      const valid = parsed.filter(
        (entry) =>
          entry &&
          entry.bot &&
          typeof entry.bot.id === "string" &&
          typeof entry.deletedAt === "string" &&
          now - new Date(entry.deletedAt).getTime() < TRASH_RETENTION_MS
      );
      setTrashedBots(valid);
      if (valid.length !== parsed.length) {
        window.localStorage.setItem(
          TRASHED_BOTS_STORAGE_KEY,
          JSON.stringify(valid)
        );
      }
    } catch {
      // Ignore malformed localStorage
    }
  }, []);

  function persistTrashedBots(next: TrashedBotEntry[]) {
    setTrashedBots(next);
    try {
      window.localStorage.setItem(
        TRASHED_BOTS_STORAGE_KEY,
        JSON.stringify(next)
      );
    } catch {
      // Ignore storage quota errors
    }
  }

  function syncBotConversationsToApi(botId: BotId, convs: BotConversation[]) {
    void fetch(`/api/bots/conversations/${encodeURIComponent(botId)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversations: convs }),
    }).catch(() => {});
  }

  function nextId(prefix: string) {
    idCounterRef.current += 1;
    return `${prefix}-${idCounterRef.current}`;
  }

  function installSuggestedSkills(
    suggestedSkills: SuggestedSkillProposal[],
    targetBotId: BotId,
    baseBots: BotDefinition[] = bots,
    baseSkills: BotSkill[] = skills,
    persist = true
  ) {
    const targetBot = baseBots.find((bot) => bot.id === targetBotId);
    if (!targetBot || suggestedSkills.length === 0) {
      return { nextBots: baseBots, nextSkills: baseSkills, skillIds: [] as string[] };
    }

    const usedIds = new Set(baseSkills.map((skill) => skill.id));
    const usedCodes = new Set(baseSkills.map((skill) => skill.code));
    const addedSkills = suggestedSkills.map((proposal, index): BotSkill => {
      let id = proposal.id.trim() || nextId("sk");
      while (usedIds.has(id)) id = nextId("sk");
      usedIds.add(id);

      let codeIndex = baseSkills.length + index + 1;
      let code = `SK-${String(codeIndex).padStart(2, "0")}`;
      while (usedCodes.has(code)) {
        codeIndex += 1;
        code = `SK-${String(codeIndex).padStart(2, "0")}`;
      }
      usedCodes.add(code);

      return {
        id,
        code,
        name: proposal.name,
        version: "v1.0",
        description: proposal.description,
        procedure: proposal.trigger
          ? `Gatilho: ${proposal.trigger}\n\n${proposal.instructions}`
          : proposal.instructions,
        linkedBotIds: [targetBotId],
      };
    });
    const skillIds = addedSkills.map((skill) => skill.id);
    const nextSkills = [...addedSkills, ...baseSkills];
    const nextBots = baseBots.map((bot) =>
      bot.id === targetBotId
        ? { ...bot, skillIds: [...new Set([...bot.skillIds, ...skillIds])] }
        : bot
    );

    if (persist) {
      setBots(nextBots);
      setSkills(nextSkills);
      syncCatalogToApi(nextBots, nextSkills, routines);
    }
    return { nextBots, nextSkills, skillIds };
  }

  const creatorFallbackBot = useMemo<BotDefinition | null>(() => {
    return {
      id: "gestao",
      name: "Assistente Criador",
      role: "CRIAÇÃO DE AGENTES",
      tone: "purple",
      autonomy: "Modo Assistido · Leitura e sugestão",
      status: "ativo",
      unitScope: "Todo o órgão",
      pendingCount: 0,
      summary:
        "Ajuda a definir e criar agentes especializados para as necessidades do órgão.",
      instructions:
        "Entenda a necessidade do usuário e proponha agentes com finalidade, responsabilidades e limites claros.",
      guardrail:
        "Peça revisão humana antes de ativar ou usar qualquer agente criado.",
      isCustom: true,
      skillIds: [],
      connectorIds: [],
      allowedConnectorIds: [],
      quickPrompts: [],
      initialPrompt:
        "Descreva o agente que você precisa criar e a tarefa que ele deve apoiar.",
      sources: [],
    };
  }, []);
  const creatorConversationHasMessages = creatorFallbackBot
    ? (conversationsByBot[creatorFallbackBot.id] ?? []).some(
        (conversation) => conversation.messages.length > 0
      )
    : false;
  const activeBot = useMemo(
    () =>
      (bots.length === 0 &&
      (creatorChatRequested || sendingMessage || creatorConversationHasMessages)
        ? creatorFallbackBot
        : null) ??
      bots.find((b) => b.id === selectedBotId) ??
      bots[0] ??
      BOTS[0] ??
      null,
    [
      bots,
      selectedBotId,
      creatorChatRequested,
      sendingMessage,
      creatorConversationHasMessages,
      creatorFallbackBot,
    ]
  );
  const activeBotId = activeBot?.id ?? "";

  const botConversations = useMemo(
    () => (activeBotId ? conversationsByBot[activeBotId] ?? [] : []),
    [conversationsByBot, activeBotId]
  );

  const activeConversation = useMemo(() => {
    if (!activeBotId) return null;
    const targetId = activeConvIdByBot[activeBotId];
    return (
      botConversations.find((c) => c.id === targetId) ??
      botConversations[0] ??
      null
    );
  }, [botConversations, activeConvIdByBot, activeBotId]);

  const activeMessages = activeConversation?.messages ?? [];
  const activeConnectorIds = conversationConnectorIds[activeConversation?.id ?? activeBotId] ?? activeBot?.allowedConnectorIds ?? [];
  const starredMessageCount = activeMessages.filter((message) => message.sender === "bot" && message.starred).length;
  const [showStarredMessages, setShowStarredMessages] = useState(false);
  const visibleMessages = showStarredMessages && starredMessageCount > 0
    ? activeMessages.filter((message) => message.sender === "bot" && message.starred)
    : activeMessages;
  const normalizedConversationSearch = conversationSearchQuery.trim().toLocaleLowerCase("pt-BR");
  const searchedMessages = normalizedConversationSearch
    ? visibleMessages.filter((message) => message.text.toLocaleLowerCase("pt-BR").includes(normalizedConversationSearch))
    : visibleMessages;

  useEffect(() => {
    if (conversationSearchOpen) conversationSearchInputRef.current?.focus();
  }, [conversationSearchOpen]);

  useEffect(() => {
    if (!openActionMenuId) return;
    const menuId = openActionMenuId;
    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Element;
      if (!target.closest(`[data-message-actions="${CSS.escape(menuId)}"]`)) {
        setOpenActionMenuId(null);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpenActionMenuId(null);
    }
    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [openActionMenuId]);

  useEffect(() => {
    if (!conversationSearchOpen) return;
    function handleConversationSearchKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setConversationSearchOpen(false);
        setConversationSearchQuery("");
      }
    }
    window.addEventListener("keydown", handleConversationSearchKeyDown);
    return () => window.removeEventListener("keydown", handleConversationSearchKeyDown);
  }, [conversationSearchOpen]);
  const { supported: speechSupported, speakingId, speak, stop } = useSpeechOutput();

  function exportConversation() {
    if (!activeConversation) return;
    const exportedAt = new Date();
    const dateLabel = new Intl.DateTimeFormat("pt-BR", {
      dateStyle: "long",
      timeStyle: "short",
    }).format(exportedAt);
    const content = [
      `# ${activeConversation.title}`,
      "",
      `**Agente:** ${activeBot.name}`,
      `**Conversa:** ${activeConversation.title}`,
      `**Exportada em:** ${dateLabel}`,
      "",
      "## Mensagens",
      "",
      ...activeMessages.flatMap((message) => [
        `### ${message.sender === "bot" ? activeBot.name : "Você"} · ${message.timestamp}`,
        "",
        message.text,
        "",
      ]),
    ].join("\n");
    const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const safeTitle = activeConversation.title
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .toLowerCase() || "conversa";
    link.href = url;
    link.download = `${safeTitle}.md`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function saveMessageToBrain(message: ChatMessage) {
    if (quickActionBusy[message.id]) return;
    setQuickActionBusy((current) => ({ ...current, [message.id]: "wiki" }));
    setQuickActionFeedback((current) => ({ ...current, [message.id]: undefined }));
    const pageId = `page-bot-${crypto.randomUUID()}`;
    const folderId = activeBot.id === "pregoeiro" || activeBot.id === "fiscal"
      ? "licitacoes-contratos"
      : activeBot.id === "financeiro"
        ? "legislacao"
        : "info-orgao";
    const date = new Date().toLocaleDateString("pt-BR");
    const page: WikiPage = {
      id: pageId,
      code: `BOT-${pageId.slice(-8).toUpperCase()}`,
      folderId,
      title: `Nota — ${activeBot.name} (${date})`,
      summary: message.text.slice(0, 220),
      version: "v1.0",
      revision: 1,
      updatedAt: date,
      classification: "Interno",
      origin: `Resposta do agente ${activeBot.name}`,
      linkedBots: [activeBot.id],
      relatedPageIds: [],
      sections: [{ id: "resposta", heading: "Resposta do agente", paragraphs: [message.text] }],
    };
    try {
      const response = await fetch(`/api/workspace/wiki/${encodeURIComponent(pageId)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: page }),
      });
      if (!response.ok) throw new Error();
      setQuickActionFeedback((current) => ({ ...current, [message.id]: { kind: "success", action: "wiki" } }));
    } catch {
      setQuickActionFeedback((current) => ({ ...current, [message.id]: { kind: "error", action: "wiki" } }));
    } finally {
      setQuickActionBusy((current) => ({ ...current, [message.id]: undefined }));
    }
  }

  async function sendMessageToQueue(message: ChatMessage) {
    if (quickActionBusy[message.id]) return;
    setQuickActionBusy((current) => ({ ...current, [message.id]: "queue" }));
    setQuickActionFeedback((current) => ({ ...current, [message.id]: undefined }));
    const messageIndex = activeMessages.findIndex((item) => item.id === message.id);
    const originalRequest = activeMessages.slice(0, messageIndex).reverse().find((item) => item.sender === "user")?.text ?? "Pedido não disponível nesta conversa.";
    const id = `tkt-${crypto.randomUUID()}`;
    const ticket = {
      id,
      protocol: `PROT-${new Date().getFullYear()}-${id.slice(-8).toUpperCase()}`,
      title: `${activeBot.name} · ${originalRequest.slice(0, 80)}`,
      unit: sessionUser?.unit ?? "Sec. de Gestão Pública",
      requester: sessionUser?.name ?? "Solicitação pelo Chat dos Agentes",
      channel: "Chat dos Agentes",
      priority: "Média" as const,
      status: "aguardando" as const,
      assignee: null,
      waitMinutes: 0,
      waitLabel: "agora",
      suggestedBotId: activeBot.id,
      suggestedQueue: message.structured?.targetQueue ?? `${activeBot.name} · Triagem`,
      classification: message.structured?.classification ?? "Triagem de solicitação",
      sources: message.structured?.sources ?? [],
      draftText: message.text,
      messages: [
        { id: `${id}-pedido`, author: sessionUser?.name ?? "Solicitante", role: "solicitante" as const, time: nowTime(), text: originalRequest },
        { id: `${id}-resumo`, author: activeBot.name, role: "bot" as const, time: nowTime(), text: message.text },
      ],
    };
    try {
      const response = await fetch(`/api/workspace/tickets/${encodeURIComponent(id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: ticket }),
      });
      if (!response.ok) throw new Error();
      setQuickActionFeedback((current) => ({ ...current, [message.id]: { kind: "success", action: "queue" } }));
    } catch {
      setQuickActionFeedback((current) => ({ ...current, [message.id]: { kind: "error", action: "queue" } }));
    } finally {
      setQuickActionBusy((current) => ({ ...current, [message.id]: undefined }));
    }
  }

  useEffect(() => {
    if (!memoryOpen || !activeBotId) return;
    let cancelled = false;
    setMemoryError(null);
    fetch(`/api/bots/${encodeURIComponent(activeBotId)}/memories`, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Não foi possível carregar a memória.");
        const data = (await response.json()) as { memories?: Array<{ id?: unknown; content?: unknown; text?: unknown; note?: unknown }>; items?: Array<{ id?: unknown; content?: unknown; text?: unknown; note?: unknown }> } | Array<{ id?: unknown; content?: unknown; text?: unknown; note?: unknown }>;
        const items = Array.isArray(data) ? data : data.memories ?? data.items ?? [];
        if (!cancelled) setMemories(items.filter((item) => typeof item.id === "string").map((item) => ({ id: item.id as string, content: String(item.content ?? item.text ?? item.note ?? "") })));
      })
      .catch(() => { if (!cancelled) { setMemories([]); setMemoryError("Não foi possível carregar a memória agora."); } });
    return () => { cancelled = true; };
  }, [activeBotId, memoryOpen]);

  async function addMemory(content: string) {
    const trimmed = content.trim();
    if (!trimmed || memoryBusy || !activeBotId) return false;
    setMemoryBusy(true);
    setMemoryError(null);
    try {
      const response = await fetch(`/api/bots/${encodeURIComponent(activeBotId)}/memories`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: trimmed }),
      });
      if (!response.ok) throw new Error("Não foi possível salvar.");
      const data = await response.json().catch(() => ({})) as { memory?: { id?: string; content?: string }; id?: string; content?: string };
      const item = data.memory ?? data;
      if (item.id) setMemories((prev) => [{ id: item.id!, content: item.content ?? trimmed }, ...prev]);
      else {
        const refreshed = await fetch(`/api/bots/${encodeURIComponent(activeBot.id)}/memories`, { cache: "no-store" });
        if (refreshed.ok) {
          const body = await refreshed.json() as { memories?: Array<{ id: string; content?: string }> };
          if (body.memories) setMemories(body.memories.map((memory) => ({ id: memory.id, content: memory.content ?? "" })));
        }
      }
      setMemoryDraft("");
      return true;
    } catch {
      setMemoryError("Não foi possível salvar o lembrete. Tente novamente.");
      return false;
    } finally { setMemoryBusy(false); }
  }

  async function removeMemory(memoryId: string) {
    setMemoryError(null);
    try {
      const response = await fetch(`/api/bots/${encodeURIComponent(activeBot.id)}/memories/${encodeURIComponent(memoryId)}`, { method: "DELETE" });
      if (!response.ok) throw new Error("Não foi possível remover.");
      setMemories((prev) => prev.filter((memory) => memory.id !== memoryId));
    } catch { setMemoryError("Não foi possível remover este lembrete agora."); }
  }

  function regenerateMessage(messageId: string) {
    if (!activeConversation || sendingMessage) return;
    const index = activeConversation.messages.findIndex((message) => message.id === messageId);
    const previousUserMessage = activeConversation.messages.slice(0, index).reverse().find((message) => message.sender === "user");
    if (previousUserMessage) void sendPrompt(previousUserMessage.text, activeBot.id, null);
  }

  const filteredBots = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return bots;
    return bots.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        b.role.toLowerCase().includes(q) ||
        b.summary.toLowerCase().includes(q)
    );
  }, [bots, searchQuery]);

  const pendingDrafts = useMemo(
    () => drafts.filter((d) => d.status === "pendente"),
    [drafts]
  );

  const pendingCount = pendingDrafts.length;

  const unreadNotifCount = useMemo(() => {
    const unreadDrafts = pendingDrafts.filter(
      (d) => !readDraftIds.has(d.id)
    ).length;
    return unreadDrafts + (killSwitch?.paused ? 1 : 0);
  }, [pendingDrafts, readDraftIds, killSwitch]);

  const activeDrawerDraft = useMemo(
    () => drafts.find((d) => d.id === drawerDraftId) ?? null,
    [drafts, drawerDraftId]
  );

  const activeWikiPages = useMemo(
    () => wikiPages.filter((p) => !p.deletedAt),
    [wikiPages]
  );

  const filteredWikiPages = useMemo(() => {
    const q = wikiSearchQuery.trim().toLowerCase();
    if (!q) return activeWikiPages;
    return activeWikiPages.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.summary.toLowerCase().includes(q)
    );
  }, [activeWikiPages, wikiSearchQuery]);

  const selectedWikiPages = useMemo(
    () => activeWikiPages.filter((p) => selectedWikiPageIds.includes(p.id)),
    [activeWikiPages, selectedWikiPageIds]
  );

  function toggleWikiPageSelection(pageId: string) {
    setSelectedWikiPageIds((prev) =>
      prev.includes(pageId)
        ? prev.filter((id) => id !== pageId)
        : [...prev, pageId]
    );
  }

  function toggleMessageDetails(msgId: string) {
    setExpandedDetailsIds((prev) => ({
      ...prev,
      [msgId]: !prev[msgId],
    }));
  }

  function scrollToLatest() {
    feedEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }

  async function handleAnalyzeDocumentFile(file: File) {
    const bot = activeBot;
    const time = nowTime();
    const convId =
      activeConvIdByBot[bot.id] ?? conversationsByBot[bot.id]?.[0]?.id;
    if (!convId) return;
    setSendingMessage(true);
    setConversationsByBot((prev) => ({
      ...prev,
      [bot.id]: (prev[bot.id] ?? []).map((conv) =>
        conv.id === convId
          ? {
              ...conv,
              updatedAt: time,
              messages: [
                ...conv.messages,
                {
                  id: nextId("u"),
                  sender: "user",
                  text: "Analise este documento ou planilha.",
                  timestamp: time,
                  attachmentName: file.name,
                },
              ],
            }
          : conv
      ),
    }));
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () =>
          typeof reader.result === "string"
            ? resolve(reader.result)
            : reject(new Error("Leitura inválida"));
        reader.onerror = () =>
          reject(new Error("Não foi possível ler o arquivo."));
        reader.readAsDataURL(file);
      });
      const contentBase64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
      const response = await fetch(`/api/bots/${bot.id}/analyze-document`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename: file.name,
          content_base64: contentBase64,
          bot_name: bot.name,
          bot_role: bot.role,
          bot_tone: bot.tone,
        }),
      });
      if (!response.ok) {
        const message =
          response.status === 413
            ? "O arquivo excede o limite de 5 MB."
            : "A análise não pôde ser concluída no momento. Tente novamente.";
        throw new Error(message);
      }
      const result = (await response.json()) as {
        structured: ExtendedStructuredResponse;
        draft: PendingDraft;
      };
      const normalizedDraft = withOriginalBody(result.draft);
      setApiOnline(true);
      setDrafts((prev) => [
        normalizedDraft,
        ...prev.filter((draft) => draft.id !== normalizedDraft.id),
      ]);
      setConversationsByBot((prev) => ({
        ...prev,
        [bot.id]: (prev[bot.id] ?? []).map((conv) =>
          conv.id === convId
            ? {
                ...conv,
                updatedAt: time,
                messages: [
                  ...conv.messages,
                  {
                    id: nextId("b"),
                    sender: "bot",
                    text: result.structured.reply,
                    timestamp: time,
                    structured: result.structured,
                  },
                ],
              }
            : conv
        ),
      }));
    } catch (error) {
      setApiOnline(false);
      setConversationsByBot((prev) => ({
        ...prev,
        [bot.id]: (prev[bot.id] ?? []).map((conv) =>
          conv.id === convId
            ? {
                ...conv,
                messages: [
                  ...conv.messages,
                  {
                    id: nextId("b"),
                    sender: "bot",
                    text: `Não foi possível analisar o documento. ${
                      error instanceof Error
                        ? error.message
                        : "Verifique a conexão e tente novamente."
                    }`,
                    timestamp: nowTime(),
                  },
                ],
              }
            : conv
        ),
      }));
    } finally {
      setSendingMessage(false);
      window.setTimeout(scrollToLatest, 60);
    }
  }

  function handleAttachFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const lowerName = file.name.toLowerCase();
    if (
      lowerName.endsWith(".xlsx") ||
      lowerName.endsWith(".pdf") ||
      lowerName.endsWith(".docx")
    ) {
      void handleAnalyzeDocumentFile(file);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      setAttachedFile({
        name: file.name,
        snippet: text.slice(0, 600),
      });
    };
    reader.readAsText(file);
  }

  async function handleAnalyzeDocument(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    await handleAnalyzeDocumentFile(file);
  }

  async function sendPrompt(
    rawText: string,
    overrideBotId?: BotId,
    overrideAttachment?: { name: string; snippet: string } | null
  ) {
    const targetBot =
      (overrideBotId ? bots.find((b) => b.id === overrideBotId) : null) ??
      (bots.length === 0 ? creatorFallbackBot : null) ??
      activeBot;
    const effectiveAttachment =
      overrideAttachment !== undefined ? overrideAttachment : attachedFile;
    const effectiveWikiPages = overrideBotId ? [] : selectedWikiPages;
    const trimmed = rawText.trim();
    if (
      (!trimmed && !effectiveAttachment && effectiveWikiPages.length === 0) ||
      sendingMessage
    ) {
      return;
    }

    const displayPrompt =
      trimmed ||
      (effectiveAttachment
        ? `Analise o arquivo anexado (${effectiveAttachment.name}).`
        : `Consulte as páginas do Cérebro selecionadas (${effectiveWikiPages
            .map((p) => p.title)
            .join(", ")}).`);

    const contextParts: string[] = [displayPrompt];
    if (effectiveAttachment) {
      contextParts.push(
        `[Anexo ${effectiveAttachment.name}]: ${effectiveAttachment.snippet}`
      );
    }
    if (effectiveWikiPages.length > 0) {
      const wikiBlocks = effectiveWikiPages.map((page) => {
        const firstParagraph = page.sections[0]?.paragraphs?.[0] ?? "";
        const excerpt = [page.summary, firstParagraph]
          .filter(Boolean)
          .join(" ")
          .slice(0, 320);
        return `[Página do Cérebro: ${page.title} (${page.code})]: ${excerpt}`;
      });
      contextParts.push(wikiBlocks.join("\n"));
    }
    const promptForBot = contextParts.join("\n\n");

    const wikiSources: BotSource[] = effectiveWikiPages.map((page) => ({
      code: page.code,
      title: page.title,
      section: page.sections[0]?.heading || "Base de Conhecimento",
      origin: page.origin || "Cérebro do Órgão",
    }));
    const seenSourceCodes = new Set(targetBot.sources.map((s) => s.code));
    const mergedSources: BotSource[] = [
      ...targetBot.sources,
      ...wikiSources.filter((s) => !seenSourceCodes.has(s.code)),
    ];

    const time = nowTime();
    const userMsgId = nextId("u");
    const botMsgId = nextId("b");
    const targetBotConvs = conversationsByBot[targetBot.id] ?? [];
    const targetConvId =
      activeConvIdByBot[targetBot.id] ?? targetBotConvs[0]?.id ?? nextId("conv");
    const currentConvId = targetConvId;
    const activeConversation = targetBotConvs.find(
      (conversation) => conversation.id === currentConvId
    );
    const conversationHistory = (activeConversation?.messages ?? [])
      .slice(-10)
      .map((message) => ({
        role: message.sender === "user" ? "user" as const : "assistant" as const,
        content: message.text,
      }));
    const activeSkills = skills
      .filter(
        (skill) =>
          targetBot.skillIds.includes(skill.id) ||
          skill.linkedBotIds.includes(targetBot.id)
      )
      .map((skill) => ({
        name: skill.name,
        description: skill.description,
        instructions: skill.procedure,
        trigger: "",
      }));
    const attachmentName = effectiveAttachment?.name;

    setComposerText("");
    setAttachedFile(null);
    setSelectedWikiPageIds([]);
    setPaperclipOpen(false);
    setWikiPickerExpanded(false);
    setWikiSearchQuery("");
    setSendingMessage(true);
    setLiveStageLabel("Analisando solicitação...");

    const userMsg: ChatMessage = {
      id: userMsgId,
      sender: "user",
      text: displayPrompt,
      timestamp: time,
      attachmentName,
    };

    const existingList = conversationsByBot[targetBot.id] ?? [];
    const convExists = existingList.some((c) => c.id === currentConvId);
    const afterUserList: BotConversation[] = convExists
      ? existingList.map((c) =>
          c.id === currentConvId
            ? {
                ...c,
                title:
                  c.messages.length <= 1
                    ? displayPrompt.slice(0, 42)
                    : c.title,
                updatedAt: time,
                messages: [...c.messages, userMsg],
              }
            : c
        )
      : [
          {
            id: currentConvId,
            title: displayPrompt.slice(0, 42),
            updatedAt: time,
            messages: [userMsg],
          },
          ...existingList,
        ];

    // Optimistically append user message
    setConversationsByBot((prev) => ({
      ...prev,
      [targetBot.id]: afterUserList,
    }));
    setActiveConvIdByBot((prev) => ({ ...prev, [targetBot.id]: currentConvId }));
    window.setTimeout(scrollToLatest, 40);

    const providerPreset =
      targetBot.aiProviderPreset && targetBot.aiProviderPreset !== "default"
        ? targetBot.aiProviderPreset
        : undefined;
    const modelOverride = targetBot.aiModelOverride?.trim() || undefined;

    const chatPayload = {
      bot_name: targetBot.name,
      bot_role: targetBot.role,
      bot_tone: targetBot.tone,
      bot_instructions: targetBot.instructions || undefined,
      active_skills: activeSkills,
      conversation_history: conversationHistory,
      prompt: promptForBot,
      sources: mergedSources,
      knowledge_scopes: targetBot.knowledgeScopes ?? [],
      allowed_connector_ids: conversationConnectorIds[currentConvId] ?? targetBot.allowedConnectorIds ?? [],
      provider_preset: providerPreset,
      model_override: modelOverride,
    };

    let structured: ExtendedStructuredResponse | null = null;
    let persistedDraft: PendingDraft | null = null;
    let partialReply = "";
    const controller = new AbortController();
    streamAbortRef.current = controller;
    setStreamingText("");
    setInterrupted(false);

    try {
      // 1. Try live streaming endpoint first
      try {
        const streamResp = await fetch(
          `/api/bots/${encodeURIComponent(targetBot.id)}/chat/stream`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(chatPayload),
            signal: controller.signal,
          }
        );

        if (streamResp.status === 403 || streamResp.status === 429) {
          const errJson = (await streamResp.json().catch(() => ({}))) as {
            detail?: string;
          };
          const detailText =
            errJson.detail ||
            "Acesso ou cota temporariamente restrita para este agente.";
          structured = {
            ...generateBotResponse(targetBot, promptForBot),
            reply: detailText,
            showDraftCard: false,
          };
          persistedDraft = {
            id: nextId("draft"),
            botId: targetBot.id,
            botName: targetBot.name,
            botTone: targetBot.tone,
            title: structured.draftTitle,
            targetQueue: structured.targetQueue,
            body: "",
            originalBody: "",
            status: "pendente",
            createdAt: time,
            sources: [],
          };
          setApiOnline(true);
        } else if (streamResp.ok && streamResp.body) {
          const reader = streamResp.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split(/\r?\n/);
            buffer = lines.pop() ?? "";

            for (const rawLine of lines) {
              const line = rawLine.trim();
              if (!line.startsWith("data:")) continue;
              const jsonText = line.slice(5).trim();
              if (!jsonText || jsonText === "[DONE]") continue;
              try {
                const evt = JSON.parse(jsonText) as {
                  type?: string;
                  text?: string;
                  label?: string;
                  message?: string;
                  stage?: string;
                  structured?: ExtendedStructuredResponse;
                  draft?: PendingDraft;
                };
                if (evt.type === "delta" && evt.text) {
                  partialReply += evt.text;
                  setStreamingText((prev) => prev + evt.text);
                } else if (evt.type === "done" && evt.structured && evt.draft) {
                  structured = evt.structured;
                  persistedDraft = withOriginalBody(evt.draft);
                  setApiOnline(true);
                } else {
                  const stageText = evt.label || evt.message || evt.stage;
                  if (typeof stageText === "string" && stageText.trim()) {
                    setLiveStageLabel(stageText.trim());
                  }
                }
              } catch {
                // Ignore malformed partial chunk
              }
            }
          }

          if (buffer.trim().startsWith("data:")) {
            const jsonText = buffer.trim().slice(5).trim();
            if (jsonText && jsonText !== "[DONE]") {
              try {
                const evt = JSON.parse(jsonText) as {
                  type?: string;
                  structured?: ExtendedStructuredResponse;
                  draft?: PendingDraft;
                };
                if (evt.type === "done" && evt.structured && evt.draft) {
                  structured = evt.structured;
                  persistedDraft = withOriginalBody(evt.draft);
                  setApiOnline(true);
                }
              } catch {
                // Ignore trailing fragment
              }
            }
          }
        }
      } catch {
        if (controller.signal.aborted) {
          structured = { ...generateBotResponse(targetBot, promptForBot), reply: partialReply };
          persistedDraft = {
            id: nextId("draft"), botId: targetBot.id, botName: targetBot.name, botTone: targetBot.tone,
            title: structured.draftTitle, targetQueue: structured.targetQueue, body: structured.draftBody,
            originalBody: structured.draftBody, status: "pendente", createdAt: time, sources: structured.sources,
          };
          setInterrupted(true);
        } else {
        // Fall back to standard JSON endpoint below
        }
      }

      // 2. Fallback to standard non-streaming endpoint
      if ((!structured || !persistedDraft) && !controller.signal.aborted) {
        setLiveStageLabel("Preparando resposta...");
        const resp = await fetch(
          `/api/bots/${encodeURIComponent(targetBot.id)}/chat`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(chatPayload),
          }
        );
        if (resp.status === 403 || resp.status === 429) {
          const errJson = (await resp.json().catch(() => ({}))) as {
            detail?: string;
          };
          const detailText =
            errJson.detail ||
            "Acesso ou cota temporariamente restrita para este agente.";
          structured = {
            ...generateBotResponse(targetBot, promptForBot),
            reply: detailText,
            showDraftCard: false,
          };
          persistedDraft = {
            id: nextId("draft"),
            botId: targetBot.id,
            botName: targetBot.name,
            botTone: targetBot.tone,
            title: structured.draftTitle,
            targetQueue: structured.targetQueue,
            body: "",
            originalBody: "",
            status: "pendente",
            createdAt: time,
            sources: [],
          };
          setApiOnline(true);
        } else {
          if (!resp.ok) throw new Error("api_error");
          const data = (await resp.json()) as {
            structured: ExtendedStructuredResponse;
            draft: PendingDraft;
          };
          structured = data.structured;
          persistedDraft = withOriginalBody(data.draft);
          setApiOnline(true);
        }
      }
    } catch {
      // 3. Offline local fallback
      structured = generateBotResponse(targetBot, promptForBot);
      persistedDraft = {
        id: nextId("draft"),
        botId: targetBot.id,
        botName: targetBot.name,
        botTone: targetBot.tone,
        title: structured.draftTitle,
        targetQueue: structured.targetQueue,
        body: structured.draftBody,
        originalBody: structured.draftBody,
        status: "pendente",
        createdAt: time,
        sources: structured.sources,
      };
    } finally {
      streamAbortRef.current = null;
      setSendingMessage(false);
      setLiveStageLabel(null);
    }

    const finalStructured = structured ?? generateBotResponse(targetBot, promptForBot);
    const finalDraft = persistedDraft ?? {
      id: nextId("draft"), botId: targetBot.id, botName: targetBot.name, botTone: targetBot.tone,
      title: finalStructured.draftTitle, targetQueue: finalStructured.targetQueue,
      body: finalStructured.draftBody, originalBody: finalStructured.draftBody,
      status: "pendente" as const, createdAt: time, sources: finalStructured.sources,
    };

    const afterBotList: BotConversation[] = afterUserList.map((c) =>
      c.id === currentConvId
        ? {
            ...c,
            updatedAt: time,
            messages: [
              ...c.messages,
              {
                id: botMsgId,
                sender: "bot",
                text: finalStructured.reply,
                timestamp: time,
                structured: finalStructured,
                interrupted,
              },
            ],
          }
        : c
    );

    setConversationsByBot((prev) => ({
      ...prev,
      [targetBot.id]: afterBotList,
    }));
    syncBotConversationsToApi(targetBot.id, afterBotList);

    setDrafts((prev) => [finalDraft, ...prev]);
    window.setTimeout(scrollToLatest, 60);
  }

  function stopResponse() {
    streamAbortRef.current?.abort();
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSlashMenuOpen(false);
    void sendPrompt(composerText);
  }

  const slashQuery = composerText.match(/^\/([^\s/]*)$/)?.[1];
  const filteredSlashCommands =
    slashQuery === undefined
      ? []
      : SLASH_COMMANDS.filter((item) =>
          item.command.slice(1).startsWith(slashQuery.toLocaleLowerCase("pt-BR"))
        );

  function selectSlashCommand(command: (typeof SLASH_COMMANDS)[number]) {
    const nextText = composerText.replace(/^\/[^\s/]*/, command.prompt);
    setComposerText(nextText);
    setSlashMenuOpen(false);
    setSlashMenuActiveIndex(0);
    requestAnimationFrame(() => composerTextareaRef.current?.focus());
  }

  function handleComposerKeyDown(event: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if (slashMenuOpen && filteredSlashCommands.length > 0) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const direction = event.key === "ArrowDown" ? 1 : -1;
        setSlashMenuActiveIndex((index) =>
          (index + direction + filteredSlashCommands.length) % filteredSlashCommands.length
        );
        return;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        selectSlashCommand(filteredSlashCommands[slashMenuActiveIndex] ?? filteredSlashCommands[0]);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setSlashMenuOpen(false);
        return;
      }
    } else if (event.key === "Escape" && slashMenuOpen) {
      setSlashMenuOpen(false);
      return;
    }

    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      setSlashMenuOpen(false);
      sendPrompt(composerText);
    }
  }

  function startNewConversation() {
    const convId = nextId(`${activeBot.id}-conv`);
    const welcomeId = nextId("welcome");
    const newConv: BotConversation = {
      id: convId,
      title: "Nova conversa",
      updatedAt: nowTime(),
      messages: [
        {
          id: welcomeId,
          sender: "bot",
          text: `Nova conversa iniciada com o agente ${activeBot.name}. Como posso ajudar na triagem ou preparação de rascunhos hoje?`,
          timestamp: nowTime(),
          showChoices: true,
        },
      ],
    };

    const nextConvs = [newConv, ...(conversationsByBot[activeBot.id] ?? [])];
    setConversationsByBot((prev) => ({
      ...prev,
      [activeBot.id]: nextConvs,
    }));
    syncBotConversationsToApi(activeBot.id, nextConvs);
    setActiveConvIdByBot((prev) => ({ ...prev, [activeBot.id]: convId }));
    setHistoryPopoverOpen(false);
    setSidebarView("chat");
  }

  function toggleArchiveConversation(convId: string) {
    const nextConvs = (conversationsByBot[activeBot.id] ?? []).map((c) =>
      c.id === convId ? { ...c, archived: !c.archived } : c
    );
    setConversationsByBot((prev) => ({
      ...prev,
      [activeBot.id]: nextConvs,
    }));
    syncBotConversationsToApi(activeBot.id, nextConvs);
  }

  function renameConversation(convId: string) {
    const conversation = (conversationsByBot[activeBot.id] ?? []).find((c) => c.id === convId);
    if (!conversation) return;
    const title = window.prompt("Digite o novo nome da conversa:", conversation.title)?.trim();
    if (!title || title === conversation.title) return;
    const nextConvs = (conversationsByBot[activeBot.id] ?? []).map((c) =>
      c.id === convId ? { ...c, title } : c
    );
    setConversationsByBot((prev) => ({ ...prev, [activeBot.id]: nextConvs }));
    syncBotConversationsToApi(activeBot.id, nextConvs);
  }

  function deleteConversation(convId: string) {
    const current = conversationsByBot[activeBot.id] ?? [];
    if (current.length <= 1) {
      window.alert("Mantenha pelo menos uma conversa para este agente.");
      return;
    }
    if (!window.confirm("Excluir esta conversa? Esta ação não pode ser desfeita.")) return;
    const nextConvs = current.filter((c) => c.id !== convId);
    setConversationsByBot((prev) => ({ ...prev, [activeBot.id]: nextConvs }));
    syncBotConversationsToApi(activeBot.id, nextConvs);
    if (activeConvIdByBot[activeBot.id] === convId) {
      setActiveConvIdByBot((prev) => ({ ...prev, [activeBot.id]: nextConvs[0].id }));
    }
  }

  function toggleReaction(msgId: string, emoji: string) {
    if (!activeConversation) return;
    setConversationsByBot((prev) => ({
      ...prev,
      [activeBot.id]: (prev[activeBot.id] ?? []).map((conv) =>
        conv.id === activeConversation.id
          ? {
              ...conv,
              messages: conv.messages.map((m) => {
                if (m.id !== msgId) return m;
                const current = m.reactions ?? [];
                const next = current.includes(emoji)
                  ? current.filter((x) => x !== emoji)
                  : [...current, emoji];
                return { ...m, reactions: next };
              }),
            }
          : conv
      ),
    }));
  }

  function toggleStarredMessage(msgId: string) {
    if (!activeConversation) return;
    const nextConvs = (conversationsByBot[activeBot.id] ?? []).map((conv) =>
      conv.id === activeConversation.id
        ? {
            ...conv,
            messages: conv.messages.map((message) =>
              message.id === msgId
                ? { ...message, starred: !message.starred }
                : message
            ),
          }
        : conv
    );
    setConversationsByBot((previous) => ({ ...previous, [activeBot.id]: nextConvs }));
    syncBotConversationsToApi(activeBot.id, nextConvs);
  }

  function handoffToAgent(destination: BotDefinition, messageText: string) {
    const conversationId = nextId(`${destination.id}-conv`);
    const forwardedText = `Encaminhado do agente ${activeBot.name}:\n\n${messageText}\n\nPor favor, dê continuidade sob sua especialidade.`;
    const conversation: BotConversation = {
      id: conversationId,
      title: `Encaminhamento · ${activeBot.name}`,
      updatedAt: nowTime(),
      messages: [],
    };
    const nextConversations = [conversation, ...(conversationsByBot[destination.id] ?? [])];
    setConversationsByBot((current) => ({ ...current, [destination.id]: nextConversations }));
    setActiveConvIdByBot((current) => ({ ...current, [destination.id]: conversationId }));
    syncBotConversationsToApi(destination.id, nextConversations);
    setSelectedBotId(destination.id);
    setSidebarView("chat");
    setComposerText(forwardedText);
    setHandoffMessageId(null);
    setOpenActionMenuId(null);
    window.setTimeout(() => composerTextareaRef.current?.focus(), 50);
  }

  function copyMessage(msgId: string, text: string) {
    void navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedMsgId(msgId);
    window.setTimeout(() => {
      setCopiedMsgId((curr) => (curr === msgId ? null : curr));
    }, 1600);
  }

  function openDraftForStructured(structured: BotStructuredResponse) {
    const existing = drafts.find(
      (d) => d.botId === activeBot.id && d.title === structured.draftTitle
    );
    if (existing) {
      selectDrawerDraft(existing.id);
      return;
    }
    const id = nextId("draft-open");
    setDrafts((prev) => [
      {
        id,
        botId: activeBot.id,
        botName: activeBot.name,
        botTone: activeBot.tone,
        title: structured.draftTitle,
        targetQueue: structured.targetQueue,
        body: structured.draftBody,
        originalBody: structured.draftBody,
        status: "pendente",
        createdAt: nowTime(),
        sources: structured.sources,
      },
      ...prev,
    ]);
    selectDrawerDraft(id);
  }

  async function handleExportDraft(
    draft: PendingDraft,
    format: "docx" | "md"
  ) {
    if (exportingFormat) return;
    setExportingFormat(format);
    setDrawerExportNotice(null);

    try {
      const resp = await fetch(
        `/api/bots/drafts/${encodeURIComponent(draft.id)}/export?format=${format}`,
        { cache: "no-store" }
      );
      if (resp.ok) {
        const blob = await resp.blob();
        triggerBlobDownload(blob, `cotegov-${draft.id}.${format}`);
        return;
      }
      throw new Error(`export_${resp.status}`);
    } catch {
      const markdown = buildLocalDraftMarkdown(draft);
      const blob = new Blob([markdown], {
        type: "text/markdown;charset=utf-8",
      });
      triggerBlobDownload(blob, `cotegov-${draft.id}.md`);
      if (format === "docx") {
        setDrawerExportNotice(
          "Sem conexão com o servidor no momento; rascunho exportado localmente em texto (.md)."
        );
      }
    } finally {
      setExportingFormat(null);
    }
  }

  function updateDraft(
    id: string,
    patch: Partial<
      Pick<
        PendingDraft,
        "title" | "targetQueue" | "body" | "status" | "reviewNote"
      >
    >
  ) {
    setDrafts((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );

    const hasRemoteFields =
      patch.title !== undefined ||
      patch.targetQueue !== undefined ||
      patch.body !== undefined ||
      patch.status !== undefined;

    if (apiOnline && hasRemoteFields) {
      void fetch(`/api/bots/drafts/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: patch.title,
          target_queue: patch.targetQueue,
          body: patch.body,
          status: patch.status,
        }),
      }).catch(() => {});
    }
  }

  function handleReviewDecision(
    draft: PendingDraft,
    status: "aprovado" | "ajuste"
  ) {
    const trimmedNote = draft.reviewNote?.trim() ?? "";
    if (!trimmedNote) {
      updateDraft(draft.id, { status });
      return;
    }

    const decisionLabel =
      status === "aprovado" ? "Aprovação humana" : "Solicitação de ajuste";
    const footerNote = `---\nNota da revisão humana (${decisionLabel}): ${trimmedNote}`;
    const trimmedBody = draft.body.trimEnd();
    const nextBody = trimmedBody.endsWith(footerNote)
      ? draft.body
      : trimmedBody.length > 0
        ? `${trimmedBody}\n\n${footerNote}`
        : footerNote;

    updateDraft(draft.id, { status, body: nextBody });
  }

  function activateProposedBots(
    proposedList: ProposedAgent[],
    openFirst: boolean
  ) {
    const existingIds = new Set(bots.map((b) => b.id));
    const toCreate = proposedList
      .filter((pb) => !existingIds.has(pb.id))
      .map<BotDefinition>((pb) => {
        const bot: BotDefinition = { ...pb };
        delete (bot as ProposedAgent).suggestedSkills;
        return {
          ...bot,
          autonomy: pb.autonomy || "Modo Assistido · Leitura e sugestão",
          status: pb.status ?? "ativo",
          isCustom: true,
          pendingCount: pb.pendingCount ?? 0,
          skillIds: pb.skillIds ?? [],
          connectorIds: pb.connectorIds ?? [],
          quickPrompts: pb.quickPrompts ?? [],
          sources: pb.sources ?? [],
        };
      });

    if (toCreate.length === 0) {
      if (openFirst && proposedList[0]) {
        setSelectedBotId(proposedList[0].id);
        setSidebarView("chat");
      }
      return;
    }

    let nextBots = [...bots, ...toCreate];
    let nextSkills = skills;
    for (const bot of toCreate) {
      const proposal = proposedList.find((item) => item.id === bot.id);
      if (proposal?.suggestedSkills?.length) {
        const installed = installSuggestedSkills(
          proposal.suggestedSkills,
          bot.id,
          nextBots,
          nextSkills,
          false
        );
        nextBots = installed.nextBots;
        nextSkills = installed.nextSkills;
      }
    }
    const newConversations: Record<BotId, BotConversation[]> = {};
    const newActiveConvIds: Record<BotId, string> = {};

    for (const bot of toCreate) {
      const initConv = createInitialConversation(bot);
      newConversations[bot.id] = [initConv];
      newActiveConvIds[bot.id] = initConv.id;
    }

    setBots(nextBots);
    setSkills(nextSkills);
    setConversationsByBot((prev) => ({ ...prev, ...newConversations }));
    setActiveConvIdByBot((prev) => ({ ...prev, ...newActiveConvIds }));
    syncCatalogToApi(nextBots, nextSkills, routines);

    if (openFirst) {
      const first = toCreate[0];
      setSelectedBotId(first.id);
      setSidebarView("chat");
      showRoutineToast(`Agente "${first.name}" criado e pronto para uso!`);
    } else if (toCreate.length === 1) {
      showRoutineToast(`Agente "${toCreate[0].name}" criado e pronto para uso!`);
    } else {
      showRoutineToast(
        `Equipe criada com ${toCreate.length} novos agentes prontos para uso!`
      );
    }
  }

  // Bot CRUD handlers
  function handleSaveBot(data: {
    name: string;
    role: string;
    tone: BotTone;
    unitScope: string;
    summary: string;
    instructions: string;
    guardrail: string;
    status: "ativo" | "pausado";
    aiProviderPreset?: string;
    aiModelOverride?: string;
    skillIds: string[];
    connectorIds: string[];
    knowledgeScopes?: string[];
    allowedConnectorIds?: string[];
    quickPrompts?: BotDefinition["quickPrompts"];
    suggestedSkills?: SuggestedSkillProposal[];
  }) {
    const suggestedSkills =
      data.suggestedSkills ??
      (editingBotTarget as ProposedAgent | null)?.suggestedSkills;
    const botData = { ...data };
    delete botData.suggestedSkills;
    const existsInCatalog = editingBotTarget
      ? bots.some((b) => b.id === editingBotTarget.id)
      : false;

    if (editingBotTarget && existsInCatalog) {
      const nextBots = bots.map((b) =>
        b.id === editingBotTarget.id ? { ...b, ...botData } : b
      );
      if (suggestedSkills?.length) {
        installSuggestedSkills(suggestedSkills, editingBotTarget.id, nextBots);
      } else {
        setBots(nextBots);
        syncCatalogToApi(nextBots, skills, routines);
      }
    } else {
      const id = editingBotTarget ? editingBotTarget.id : nextId("bot");
      const created: BotDefinition = {
        id,
        ...botData,
        autonomy: "Modo Assistido · Leitura e sugestão",
        pendingCount: 0,
        isCustom: true,
        createdBy: sessionUser?.email,
        initialPrompt:
          editingBotTarget?.initialPrompt ||
          `Como posso ajudar em ${data.role.toLowerCase()} hoje?`,
        quickPrompts:
          data.quickPrompts && data.quickPrompts.length > 0
            ? data.quickPrompts
            : editingBotTarget?.quickPrompts &&
          editingBotTarget.quickPrompts.length > 0
            ? editingBotTarget.quickPrompts
            : [
                {
                  label: "Organizar solicitação",
                  prompt: `Organize esta demanda interna da área ${data.role.toLowerCase()} com fontes e rascunho.`,
                },
                {
                  label: "Conferir lacunas",
                  prompt:
                    "Quais informações estão faltando para encaminhar este pedido?",
                },
              ],
        sources:
          editingBotTarget?.sources && editingBotTarget.sources.length > 0
            ? editingBotTarget.sources
            : [
                {
                  code: "BASE-01",
                  title: "Base de Conhecimento · Cotegov Agents",
                  section: data.unitScope,
                  origin: "Cérebro Local",
                },
              ],
      };
      const initConv = createInitialConversation(created);
      const nextBots = [...bots, created];
      if (suggestedSkills?.length) {
        installSuggestedSkills(suggestedSkills, id, nextBots);
      } else {
        setBots(nextBots);
        syncCatalogToApi(nextBots, skills, routines);
      }
      setConversationsByBot((prev) => ({ ...prev, [id]: [initConv] }));
      setActiveConvIdByBot((prev) => ({ ...prev, [id]: initConv.id }));
      setSelectedBotId(id);
      setSidebarView("chat");
      showRoutineToast(`Agente "${created.name}" criado e pronto para uso!`);
    }
    setBotEditorOpen(false);
    setEditingBotTarget(null);
  }

  function handleDuplicateBot(source: BotDefinition) {
    let id = nextId("bot");
    while (bots.some((bot) => bot.id === id)) id = nextId("bot");
    const duplicate: BotDefinition = {
      ...source,
      id,
      name: `${source.name} (cópia)`,
      isCustom: true,
      pendingCount: 0,
    };
    const nextBots = [...bots, duplicate];
    const initialConversation = createInitialConversation(duplicate);
    setBots(nextBots);
    syncCatalogToApi(nextBots, skills, routines);
    setConversationsByBot((previous) => ({
      ...previous,
      [id]: [initialConversation],
    }));
    setActiveConvIdByBot((previous) => ({
      ...previous,
      [id]: initialConversation.id,
    }));
    setSelectedBotId(id);
    setSidebarView("chat");
    setBotEditorOpen(false);
    setEditingBotTarget(null);
    showRoutineToast(`Agente "${duplicate.name}" duplicado e salvo no catálogo.`);
  }

  function handlePatchBot(botId: BotId, patch: Partial<BotDefinition>) {
    const nextBots = bots.map((b) => (b.id === botId ? { ...b, ...patch } : b));
    setBots(nextBots);
    syncCatalogToApi(nextBots, skills, routines);
    showRoutineToast("Ficha do agente atualizada.");
  }

  function handleSaveReportSchedule(
    botId: BotId,
    schedule: BotReportSchedule | null
  ) {
    const targetBot = bots.find((b) => b.id === botId);
    if (!targetBot) return;
    const nextBots = bots.map((b) =>
      b.id === botId ? { ...b, reportSchedule: schedule } : b
    );
    const routineId = `rot-report-${botId}`;
    let nextRoutines: BotRoutine[];
    if (schedule) {
      const label = formatReportScheduleShort(schedule);
      const existing = routines.find((r) => r.id === routineId);
      const updatedRoutine: BotRoutine = {
        id: routineId,
        name: `Relatório periódico · ${targetBot.name}`,
        botId,
        schedule: label,
        description: `Consolida automaticamente o relatório executivo periódico de ${targetBot.name} para revisão humana na aba Relatórios.`,
        active: true,
        lastRun: existing?.lastRun ?? "Agendado",
      };
      nextRoutines = existing
        ? routines.map((r) => (r.id === routineId ? updatedRoutine : r))
        : [updatedRoutine, ...routines];
      showRoutineToast(
        `Relatório de ${targetBot.name} agendado (${label}).`
      );
    } else {
      nextRoutines = routines.filter((r) => r.id !== routineId);
      showRoutineToast(`Agendamento de relatório de ${targetBot.name} removido.`);
    }
    setBots(nextBots);
    setRoutines(nextRoutines);
    syncCatalogToApi(nextBots, skills, nextRoutines);
  }

  function handleDeleteBot(botId: BotId) {
    const target = bots.find((b) => b.id === botId);
    const nextBots = bots.filter((b) => b.id !== botId);
    let nextTrashed = trashedBots;
    if (target) {
      nextTrashed = [
        { bot: target, deletedAt: new Date().toISOString() },
        ...trashedBots.filter((entry) => entry.bot.id !== target.id),
      ];
      persistTrashedBots(nextTrashed);
      showRoutineToast(
        `Agente "${target.name}" movido para a lixeira (recuperável por 30 dias).`
      );
    }
    setBots(nextBots);
    syncCatalogToApi(nextBots, skills, routines, nextTrashed);
    if (selectedBotId === botId) {
      setSelectedBotId(nextBots[0]?.id ?? "gestao");
    }
    setBotEditorOpen(false);
    setEditingBotTarget(null);
  }

  function handleRestoreBot(botId: BotId) {
    const entry = trashedBots.find((item) => item.bot.id === botId);
    if (!entry) return;
    const restored = entry.bot;
    const nextTrashed = trashedBots.filter((item) => item.bot.id !== botId);
    persistTrashedBots(nextTrashed);
    const exists = bots.some((b) => b.id === restored.id);
    const nextBots = exists ? bots : [...bots, restored];
    setBots(nextBots);
    syncCatalogToApi(nextBots, skills, routines, nextTrashed);
    showRoutineToast(`Agente "${restored.name}" restaurado para a equipe.`);
  }

  function handlePermanentDeleteBot(botId: BotId) {
    const nextTrashed = trashedBots.filter((item) => item.bot.id !== botId);
    persistTrashedBots(nextTrashed);
    syncCatalogToApi(bots, skills, routines, nextTrashed);
    showRoutineToast("Agente removido definitivamente da lixeira.");
  }

  // Routines CRUD + Run
  function handleSaveRoutine(
    data: Omit<BotRoutine, "id" | "lastRun" | "active">,
    editingId: string | null
  ) {
    const nextRoutines = editingId
      ? routines.map((r) => (r.id === editingId ? { ...r, ...data } : r))
      : [
          {
            id: nextId("rot"),
            ...data,
            active: true,
            lastRun: "Ainda não executada",
          },
          ...routines,
        ];
    setRoutines(nextRoutines);
    syncCatalogToApi(bots, skills, nextRoutines);
  }

  async function handleRunRoutine(routine: BotRoutine) {
    const bot = bots.find((b) => b.id === routine.botId) ?? bots[0];
    const toastMessage = `Rotina "${routine.name}" executada — rascunho enviado para Aguardando você.`;

    try {
      const resp = await fetch("/api/bots/routines/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          routine_id: routine.id,
          routine_name: routine.name,
          bot_id: bot.id,
          bot_name: bot.name,
          bot_role: bot.role,
          bot_tone: bot.tone,
          description: routine.description,
          schedule: routine.schedule,
        }),
      });
      if (!resp.ok) throw new Error("routine_run_error");
      const data = (await resp.json()) as {
        executedAt?: string;
        draft?: PendingDraft;
      };
      if (!data.draft) throw new Error("routine_run_missing_draft");

      const executedAt = data.executedAt ?? `Hoje · ${nowTime()}`;
      const nextRoutines = routines.map((r) =>
        r.id === routine.id ? { ...r, lastRun: executedAt } : r
      );
      setRoutines(nextRoutines);
      setDrafts((prev) => [withOriginalBody(data.draft!), ...prev]);
      syncCatalogToApi(bots, skills, nextRoutines);
      setApiOnline(true);
      showRoutineToast(toastMessage);
      return;
    } catch {
      const draftId = nextId("draft-rot");
      const time = nowTime();
      const nextRoutines = routines.map((r) =>
        r.id === routine.id ? { ...r, lastRun: `Hoje · ${time}` } : r
      );
      setRoutines(nextRoutines);
      syncCatalogToApi(bots, skills, nextRoutines);
      const fallbackBody = `Execução assistida da rotina "${routine.name}" (${routine.schedule}).\n\nResumo preparado pelo agente ${bot.name}:\n${routine.description}\n\nPróximo passo: conferir os itens levantados e aprovar para uso manual.`;
      setDrafts((prev) => [
        {
          id: draftId,
          botId: bot.id,
          botName: bot.name,
          botTone: bot.tone,
          title: `[Rotina] ${routine.name}`,
          targetQueue: `${bot.unitScope} · Revisão humana`,
          body: fallbackBody,
          originalBody: fallbackBody,
          status: "pendente",
          createdAt: time,
          sources: bot.sources,
        },
        ...prev,
      ]);
      showRoutineToast(toastMessage);
    }
  }

  // Skills CRUD
  function handleSaveSkill(
    data: Omit<BotSkill, "id" | "code" | "version">,
    editingId: string | null
  ) {
    const nextSkills = editingId
      ? skills.map((s) => {
          if (s.id !== editingId) return s;
          const minor = Number(s.version.split(".")[1] ?? "0") + 1;
          const major = s.version.split(".")[0] ?? "v1";
          return { ...s, ...data, version: `${major}.${minor}` };
        })
      : [
          {
            id: nextId("sk"),
            code: `SK-${String(skills.length + 1).padStart(2, "0")}`,
            version: "v1.0",
            ...data,
          },
          ...skills,
        ];
    setSkills(nextSkills);
    syncCatalogToApi(bots, nextSkills, routines);
  }

  const visibleHistoryConvs = useMemo(
    () =>
      botConversations.filter((c) =>
        (showArchivedConvs ? true : !c.archived) &&
        c.title.toLocaleLowerCase("pt-BR").includes(historySearch.toLocaleLowerCase("pt-BR"))
      ),
    [botConversations, showArchivedConvs, historySearch]
  );

  return (
    <div
      className={`${styles.appShell} ${
        theme === "light" ? styles.themeLight : styles.themeDark
      } ${fontScale === "large" ? styles.fontLarge : ""}`}
    >
      <input
        accept=".xlsx,.pdf,.docx,.csv,.md,.txt"
        className={styles.hiddenFileInput}
        onChange={handleAttachFile}
        ref={fileInputRef}
        type="file"
      />
      <input
        accept=".pdf,.docx,.xlsx,.csv,.md,.txt"
        className={styles.hiddenFileInput}
        onChange={handleAnalyzeDocument}
        ref={analysisFileInputRef}
        type="file"
      />

      {/* Global Top Bar (48px) */}
      <header className={styles.topBar}>
        <div className={styles.topLeft}>
          <Link
            className={styles.workspaceBtn}
            href="/"
            title="Voltar para a página inicial do Cotegov Agents"
          >
            <span aria-hidden="true" className={styles.orgIcon}>
              <svg fill="none" height="14" viewBox="0 0 24 24" width="14">
                <path
                  d="M4 20V6a2 2 0 0 1 2-2h7v16M13 10h5a2 2 0 0 1 2 2v8M8 8h1M8 12h1M8 16h1M16 14h1M16 17h1"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.9"
                />
              </svg>
            </span>
            <span className={styles.workspaceName}>Cotegov · Gestão Pública</span>
            <svg
              aria-hidden="true"
              className={styles.chevron}
              fill="none"
              height="13"
              viewBox="0 0 24 24"
              width="13"
            >
              <path
                d="m6 9 6 6 6-6"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
              />
            </svg>
          </Link>
        </div>

        <div className={styles.topRight}>
          <button
            aria-label="Abrir busca global e comandos (Ctrl+K)"
            onClick={() =>
              window.dispatchEvent(new CustomEvent("cotegov:open-search"))
            }
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              height: "30px",
              padding: "0 10px",
              borderRadius: "8px",
              border: "1px solid var(--sq-border)",
              background: "var(--sq-card)",
              color: "var(--sq-text-secondary)",
              fontSize: "0.78rem",
              fontWeight: 500,
              cursor: "pointer",
            }}
            title="Busca global e comandos (Ctrl+K)"
            type="button"
          >
            <svg
              aria-hidden="true"
              fill="none"
              height="14"
              viewBox="0 0 24 24"
              width="14"
            >
              <circle
                cx="11"
                cy="11"
                r="7"
                stroke="currentColor"
                strokeWidth="1.9"
              />
              <path
                d="m20 20-3.5-3.5"
                stroke="currentColor"
                strokeLinecap="round"
                strokeWidth="1.9"
              />
            </svg>
            <span>Buscar</span>
            <kbd
              style={{
                padding: "1px 5px",
                borderRadius: "5px",
                background: "var(--sq-rail)",
                border: "1px solid var(--sq-border)",
                fontFamily: "var(--font-mono), ui-monospace, monospace",
                fontSize: "0.68rem",
                lineHeight: 1.4,
                color: "var(--sq-text)",
              }}
            >
              Ctrl K
            </kbd>
          </button>

          <button
            aria-label={theme === "dark" ? "Ativar modo claro" : "Ativar modo escuro"}
            className={styles.topIconBtn}
            onClick={() => setTheme((prev) => (prev === "dark" ? "light" : "dark"))}
            title={theme === "dark" ? "Ativar modo claro" : "Ativar modo escuro"}
            type="button"
          >
            {theme === "dark" ? (
              <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 24 24" width="16">
                <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.8" />
                <path
                  d="M12 2.5v2.2M12 19.3v2.2M4.7 4.7l1.6 1.6M17.7 17.7l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.7 19.3l1.6-1.6M17.7 6.3l1.6-1.6"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeWidth="1.8"
                />
              </svg>
            ) : (
              <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 24 24" width="16">
                <path
                  d="M20.4 14.5A8.5 8.5 0 0 1 9.5 3.6a8.5 8.5 0 1 0 10.9 10.9Z"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.8"
                />
              </svg>
            )}
          </button>

          <div className={styles.notifMenuWrap} ref={notifWrapRef}>
            <button
              aria-expanded={notifOpen}
              aria-haspopup="dialog"
              aria-label="Notificações"
              className={styles.topIconBtn}
              onClick={() => {
                setNotifOpen((prev) => !prev);
                setUserMenuOpen(false);
              }}
              title="Central de Notificações"
              type="button"
            >
              <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 24 24" width="16">
                <path
                  d="M15 18H5.5c1.2-1.4 2-3.2 2-6a4.5 4.5 0 0 1 9 0c0 2.8.8 4.6 2 6H15Zm0 0a3 3 0 0 1-6 0"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.8"
                />
              </svg>
              {unreadNotifCount > 0 ? (
                <span
                  className={`${styles.notifBadge} ${
                    killSwitch?.paused ? styles.notifBadgeAlert : ""
                  }`}
                >
                  {unreadNotifCount > 9 ? "9+" : unreadNotifCount}
                </span>
              ) : null}
            </button>

            <NotificationPopover
              anchorRef={notifWrapRef}
              killSwitch={killSwitch}
              onClose={() => setNotifOpen(false)}
              onKillSwitchUpdate={setKillSwitch}
              onMarkAllRead={() => {
                setReadDraftIds((prev) => {
                  const next = new Set(prev);
                  for (const d of pendingDrafts) {
                    next.add(d.id);
                  }
                  return next;
                });
              }}
              onOpenAllWaiting={() => {
                setRailArea("bots");
                setSidebarView("aguardando");
                setNotifOpen(false);
              }}
              onOpenQueues={() => {
                setRailArea("crm");
                setNotifOpen(false);
              }}
              onSelectDraft={(draftId) => {
                selectDrawerDraft(draftId);
                setReadDraftIds((prev) => {
                  const next = new Set(prev);
                  next.add(draftId);
                  return next;
                });
                setNotifOpen(false);
              }}
              open={notifOpen}
              pendingDrafts={pendingDrafts}
              readDraftIds={readDraftIds}
            />
          </div>

          <div className={styles.userMenuWrap}>
            <button
              aria-expanded={userMenuOpen}
              aria-label="Menu da sessão do servidor"
              className={styles.userAvatar}
              onClick={() => setUserMenuOpen((prev) => !prev)}
              title={
                sessionUser
                  ? `${sessionUser.name} · ${sessionUser.unit}`
                  : "Sessão local · Clique para entrar"
              }
              type="button"
            >
              {sessionUser?.initials ?? "JO"}
            </button>

            {userMenuOpen ? (
              <div className={styles.userPopover}>
                <div className={styles.userPopoverInfo}>
                  <strong>{sessionUser?.name ?? "Sessão Local"}</strong>
                  <span>
                    {sessionUser
                      ? `${sessionUser.role} · ${sessionUser.unit}`
                      : "Entre para assinar revisões na auditoria"}
                  </span>
                  {sessionUser ? <small>{sessionUser.email}</small> : null}
                </div>

                <Link
                  className={styles.userPopoverAction}
                  href="/login"
                  onClick={() => setUserMenuOpen(false)}
                >
                  {sessionUser ? "Trocar servidor" : "Entrar com conta local"}
                </Link>

                {sessionUser ? (
                  <button
                    className={styles.userPopoverLogout}
                    onClick={() => {
                      void fetch("/api/auth/logout", { method: "POST" }).finally(
                        () => {
                          setSessionUser(null);
                          setUserMenuOpen(false);
                        }
                      );
                    }}
                    type="button"
                  >
                    Sair da sessão
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </header>

      {/* Main App Body */}
      <div className={styles.body}>
        {/* 1. Far-Left Floating Icon Rail */}
        <nav aria-label="Áreas do HUB" className={styles.rail}>
          <div className={styles.railGroup}>
            <button
              className={`${styles.railItem} ${
                railArea === "inicio" ? styles.railItemActive : ""
              }`}
              onClick={() => {
                setRailArea("inicio");
                setSidebarCollapsed(false);
              }}
              type="button"
            >
              <svg aria-hidden="true" fill="none" height="18" viewBox="0 0 24 24" width="18">
                <path
                  d="m4 10.5 8-6.5 8 6.5V20a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1v-9.5Z"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.7"
                />
              </svg>
              <span>Início</span>
            </button>

            <button
              className={`${styles.railItem} ${
                railArea === "bots" ? styles.railItemActive : ""
              }`}
              onClick={() => {
                setRailArea("bots");
                setSidebarCollapsed(false);
              }}
              type="button"
            >
              <BotAvatar size={20} tone="purple" />
              <span>Agentes</span>
            </button>

            {railVisibility.time ? (
              <button
                className={`${styles.railItem} ${
                  railArea === "time" ? styles.railItemActive : ""
                }`}
                onClick={() => setRailArea("time")}
                type="button"
              >
                <svg aria-hidden="true" fill="none" height="18" viewBox="0 0 24 24" width="18">
                  <path
                    d="M16 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 17.5V19M10 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM20 19v-1.2a3 3 0 0 0-2.3-2.9M15.8 3.3a3.5 3.5 0 0 1 0 6.4"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.7"
                  />
                </svg>
                <span>Time</span>
              </button>
            ) : null}

            {railVisibility.crm ? (
              <button
                className={`${styles.railItem} ${
                  railArea === "crm" ? styles.railItemActive : ""
                }`}
                onClick={() => setRailArea("crm")}
                type="button"
              >
                <svg aria-hidden="true" fill="none" height="18" viewBox="0 0 24 24" width="18">
                  <path
                    d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v7A2.5 2.5 0 0 1 16.5 16H10l-4.5 3.5V16A2.5 2.5 0 0 1 5 13.5v-7Z"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.7"
                  />
                </svg>
                <span>Filas</span>
              </button>
            ) : null}

            {railVisibility.cerebro ? (
              <button
                className={`${styles.railItem} ${
                  railArea === "cerebro" ? styles.railItemActive : ""
                }`}
                onClick={() => setRailArea("cerebro")}
                type="button"
              >
                <svg aria-hidden="true" fill="none" height="18" viewBox="0 0 24 24" width="18">
                  <path
                    d="M12 4.5a3.5 3.5 0 0 0-3.4 2.7A3.2 3.2 0 0 0 6 10.3a3.2 3.2 0 0 0 1 2.4 3.2 3.2 0 0 0 1.4 5.3A3.4 3.4 0 0 0 12 20m0-15.5a3.5 3.5 0 0 1 3.4 2.7 3.2 3.2 0 0 1 2.6 3.1 3.2 3.2 0 0 1-1 2.4 3.2 3.2 0 0 1-1.4 5.3A3.4 3.4 0 0 1 12 20m0-15.5V20"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.65"
                  />
                </svg>
                <span>Cérebro</span>
              </button>
            ) : null}
          </div>

          <div className={styles.railBottom}>
            <div className={styles.railDivider} />
            <button
              aria-expanded={personalizeOpen}
              aria-haspopup="dialog"
              className={`${styles.railItem} ${
                personalizeOpen ? styles.railItemActive : ""
              }`}
              onClick={() => setPersonalizeOpen((prev) => !prev)}
              type="button"
            >
              <svg aria-hidden="true" fill="none" height="18" viewBox="0 0 24 24" width="18">
                <path
                  d="M4 7h10M18 7h2M4 12h4M12 12h8M4 17h12M20 17h0M14 5v4M8 10v4M16 15v4"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeWidth="1.7"
                />
              </svg>
              <span>Personalizar</span>
            </button>

            <button
              aria-label="Configurações"
              className={`${styles.railIconOnly} ${
                railArea === "config" ? styles.railItemActive : ""
              }`}
              onClick={() => setRailArea("config")}
              title="Configurações"
              type="button"
            >
              <svg aria-hidden="true" fill="none" height="17" viewBox="0 0 24 24" width="17">
                <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.7" />
                <path
                  d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.2a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.2a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3h.1a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.2a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8v.1a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.2a1.6 1.6 0 0 0-1.5 1Z"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
              </svg>
            </button>
          </div>
        </nav>

        {/* 2 & 3. Area-specific Secondary Sidebar + Main Inset Canvas */}
        {railArea === "inicio" ? (
          <HubHomeView
            bots={bots}
            onOpenAllBots={() => {
              setOpenGalleryOnEditorMount(true);
              setBotEditorOpen(true);
            }}
            onOpenWaiting={() => {
              setRailArea("bots");
              setSidebarView("aguardando");
            }}
            onOpenBotChat={(botId) => {
              setSelectedBotId(botId);
              setRailArea("bots");
              setSidebarView("chat");
            }}
            onSelectBot={(botId) => {
              setSelectedBotId(botId);
            }}
            onSendFromHome={(botId, prompt, attachment) => {
              if (bots.length === 0) setCreatorChatRequested(true);
              const resolvedBotId = bots.find((bot) => bot.id === botId)?.id ?? creatorFallbackBot?.id ?? botId;
              setSelectedBotId(resolvedBotId);
              setRailArea("bots");
              setSidebarView("chat");
              void sendPrompt(prompt, resolvedBotId, attachment);
            }}
            onToggleSidebar={setSidebarCollapsed}
            pendingCount={pendingCount}
            selectedBotId={selectedBotId}
            sidebarCollapsed={sidebarCollapsed}
            userName={sessionUser?.name}
          />
        ) : railArea === "cerebro" ? (
          <BrainView
            onOpenBotChat={(botId) => {
              setSelectedBotId(botId);
              setRailArea("bots");
              setSidebarView("chat");
            }}
            onToggleSidebar={setSidebarCollapsed}
            sidebarCollapsed={sidebarCollapsed}
          />
        ) : railArea === "crm" ? (
          <QueuesView
            bots={bots}
            onOpenBotChat={(botId) => {
              setSelectedBotId(botId);
              setRailArea("bots");
              setSidebarView("chat");
            }}
            onToggleSidebar={setSidebarCollapsed}
            sidebarCollapsed={sidebarCollapsed}
          />
        ) : railArea === "time" ? (
          <TeamView
            bots={bots}
            onOpenBotChat={(botId) => {
              setSelectedBotId(botId);
              setRailArea("bots");
              setSidebarView("chat");
            }}
            onToggleSidebar={setSidebarCollapsed}
            sidebarCollapsed={sidebarCollapsed}
          />
        ) : railArea === "personalizar" || railArea === "config" ? (
          <SettingsView
            fontScale={fontScale}
            initialTab={
              railArea === "personalizar" ? "aparencia" : "ia_governanca"
            }
            key={railArea}
            onChangeFontScale={setFontScale}
            onChangeTheme={setTheme}
            onToggleSidebar={setSidebarCollapsed}
            sidebarCollapsed={sidebarCollapsed}
            theme={theme}
          />
        ) : (
          <>
            {/* Secondary Sidebar (Bots) */}
            {!sidebarCollapsed ? (
              <aside aria-label="Navegação de agentes" className={styles.sidebar}>
                <div className={styles.sidebarHeader}>
                  <div className={styles.sidebarTitleRow}>
                    <h1>Agentes</h1>
                    <span
                      className={styles.infoIcon}
                      title="Modo assistido: agentes sugerem e preparam rascunhos com revisão humana obrigatória"
                    >
                      ⓘ
                    </span>
                  </div>
                  <button
                    aria-label="Recolher barra lateral"
                    className={styles.collapseBtn}
                    onClick={() => setSidebarCollapsed(true)}
                    title="Recolher barra lateral"
                    type="button"
                  >
                    «
                  </button>
                </div>

                <nav aria-label="Vistas dos agentes" className={styles.viewNav}>
                  <button
                    className={`${styles.viewNavItem} ${
                      sidebarView === "equipe" ? styles.viewNavItemActive : ""
                    }`}
                    onClick={() => setSidebarView("equipe")}
                    type="button"
                  >
                    <svg aria-hidden="true" fill="none" height="15" viewBox="0 0 24 24" width="15">
                      <rect height="4.5" rx="1.2" stroke="currentColor" strokeWidth="1.7" width="6" x="9" y="3.5" />
                      <rect height="4.5" rx="1.2" stroke="currentColor" strokeWidth="1.7" width="5.5" x="3.5" y="15.5" />
                      <rect height="4.5" rx="1.2" stroke="currentColor" strokeWidth="1.7" width="5.5" x="15" y="15.5" />
                      <path
                        d="M12 8v4M6.25 15.5V12h11.5v3.5"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="1.7"
                      />
                    </svg>
                    <span>Minha Equipe</span>
                    <span className={styles.sidebarCountMuted}>
                      {bots.length}
                    </span>
                  </button>

                  <button
                    className={`${styles.viewNavItem} ${
                      sidebarView === "aguardando" ? styles.viewNavItemActive : ""
                    }`}
                    onClick={() => setSidebarView("aguardando")}
                    type="button"
                  >
                    <svg aria-hidden="true" fill="none" height="15" viewBox="0 0 24 24" width="15">
                      <path
                        d="M7 4h10M7 20h10M8 4v3a4 4 0 0 0 4 4 4 4 0 0 0 4-4V4M8 20v-3a4 4 0 0 1 4-4 4 4 0 0 1 4 4v3"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="1.7"
                      />
                    </svg>
                    <span>Aguardando você</span>
                    {pendingCount > 0 ? (
                      <span className={styles.sidebarPill}>{pendingCount}</span>
                    ) : null}
                  </button>

                  <button
                    className={`${styles.viewNavItem} ${
                      sidebarView === "relatorios" ? styles.viewNavItemActive : ""
                    }`}
                    onClick={() => setSidebarView("relatorios")}
                    type="button"
                  >
                    <svg aria-hidden="true" fill="none" height="15" viewBox="0 0 24 24" width="15">
                      <path
                        d="M5 19h14M7 16V9M12 16V5M17 16v-4"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="1.7"
                      />
                    </svg>
                    <span>Relatórios</span>
                    <span className={styles.sidebarCountMuted}>
                      {drafts.filter((d) => d.status !== "descartado" && d.body.trim().length > 0).length}
                    </span>
                  </button>

                  <button
                    className={`${styles.viewNavItem} ${
                      sidebarView === "rotinas" ? styles.viewNavItemActive : ""
                    }`}
                    onClick={() => setSidebarView("rotinas")}
                    type="button"
                  >
                    <svg aria-hidden="true" fill="none" height="15" viewBox="0 0 24 24" width="15">
                      <rect
                        height="15"
                        rx="2.5"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        width="16"
                        x="4"
                        y="5"
                      />
                      <path
                        d="M8 3v4M16 3v4M4 10h16"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeWidth="1.7"
                      />
                    </svg>
                    <span>Rotinas</span>
                    <span className={styles.sidebarCountMuted}>
                      {routines.filter((r) => r.active).length}
                    </span>
                  </button>

                  <button
                    className={`${styles.viewNavItem} ${
                      sidebarView === "skills" ? styles.viewNavItemActive : ""
                    }`}
                    onClick={() => setSidebarView("skills")}
                    type="button"
                  >
                    <svg aria-hidden="true" fill="none" height="15" viewBox="0 0 24 24" width="15">
                      <path
                        d="m12 3 2.4 5.2 5.6.6-4.2 3.8 1.2 5.5L12 15.3 7 18.1l1.2-5.5L4 8.8l5.6-.6L12 3Z"
                        stroke="currentColor"
                        strokeLinejoin="round"
                        strokeWidth="1.7"
                      />
                    </svg>
                    <span>Skills</span>
                    <span className={styles.sidebarCountMuted}>
                      {skills.length}
                    </span>
                  </button>

                  <button
                    className={`${styles.viewNavItem} ${
                      sidebarView === "conectores" ? styles.viewNavItemActive : ""
                    }`}
                    onClick={() => setSidebarView("conectores")}
                    type="button"
                  >
                    <svg aria-hidden="true" fill="none" height="15" viewBox="0 0 24 24" width="15">
                      <path
                        d="M9 7V4M15 7V4M7 7h10v4a5 5 0 0 1-10 0V7ZM12 16v4"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="1.7"
                      />
                    </svg>
                    <span>Conectores</span>
                    <span className={styles.sidebarCountMuted}>
                      {connectors.filter((c) => c.connected).length}
                    </span>
                  </button>
                </nav>

                <div className={styles.sectionHeaderRow}>
                  <span className={styles.sectionMicroTitle}>SEUS AGENTES</span>
                  <div className={styles.sectionHeaderIcons}>
                    <button
                      aria-label="Buscar agente"
                      className={styles.microIconBtn}
                      onClick={() => setSearchOpen((prev) => !prev)}
                      title="Buscar agente"
                      type="button"
                    >
                      <svg aria-hidden="true" fill="none" height="13" viewBox="0 0 24 24" width="13">
                        <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="2" />
                        <path d="m16 16 4 4" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
                      </svg>
                    </button>
                    <button
                      aria-label="Galeria de agentes"
                      className={styles.microIconBtn}
                      onClick={() => {
                        setEditingBotTarget(null);
                        setOpenGalleryOnEditorMount(true);
                        setBotEditorOpen(true);
                      }}
                      title="Galeria de agentes"
                      type="button"
                      style={{ width: "auto", padding: "0 5px", fontSize: 9 }}
                    >
                      ✦ Galeria
                    </button>
                    <button
                      aria-label="Novo agente"
                      className={styles.microIconBtn}
                      onClick={() => {
                        setEditingBotTarget(null);
                        setOpenGalleryOnEditorMount(false);
                        setBotEditorOpen(true);
                      }}
                      title="Criar novo agente"
                      type="button"
                    >
                      +
                    </button>
                  </div>
                </div>

                {searchOpen ? (
                  <input
                    aria-label="Filtrar agentes"
                    autoFocus
                    className={styles.sidebarSearch}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar agente..."
                    type="search"
                    value={searchQuery}
                  />
                ) : null}

                <div className={styles.botList}>
                  {filteredBots.map((bot) => {
                    const isActive =
                      sidebarView === "chat" && selectedBotId === bot.id;
                    return (
                      <button
                        className={`${styles.botRow} ${
                          isActive ? styles.botRowActive : ""
                        }`}
                        key={bot.id}
                        onClick={() => {
                          setSelectedBotId(bot.id);
                          setSidebarView("chat");
                          setHistoryPopoverOpen(false);
                        }}
                        type="button"
                      >
                        <BotAvatar size={30} tone={bot.tone} />
                        <div className={styles.botRowText}>
                          <strong>{bot.name}</strong>
                          <span>
                            {bot.status === "pausado" ? "Pausado · " : ""}
                            {bot.role}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className={styles.sidebarFooterRow}>
                  <button
                    className={styles.viewAllBtn}
                    onClick={() => {
                      setAllBotsTab("ativos");
                      setAllBotsModalOpen(true);
                    }}
                    type="button"
                  >
                    <svg aria-hidden="true" fill="none" height="14" viewBox="0 0 24 24" width="14">
                      <rect height="6" rx="1.2" stroke="currentColor" strokeWidth="1.7" width="6" x="4" y="4" />
                      <rect height="6" rx="1.2" stroke="currentColor" strokeWidth="1.7" width="6" x="14" y="4" />
                      <rect height="6" rx="1.2" stroke="currentColor" strokeWidth="1.7" width="6" x="4" y="14" />
                      <rect height="6" rx="1.2" stroke="currentColor" strokeWidth="1.7" width="6" x="14" y="14" />
                    </svg>
                    <span>Ver todos</span>
                  </button>
                  <button
                    aria-label={`Agentes excluídos (${trashedBots.length})`}
                    className={styles.trashIconBtn}
                    onClick={() => {
                      setAllBotsTab("excluidos");
                      setAllBotsModalOpen(true);
                    }}
                    title="Agentes excluídos (lixeira 30 dias)"
                    type="button"
                  >
                    <svg aria-hidden="true" fill="none" height="14" viewBox="0 0 24 24" width="14">
                      <path
                        d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="1.7"
                      />
                    </svg>
                    {trashedBots.length > 0 ? (
                      <span className={styles.trashCountDot}>
                        {trashedBots.length}
                      </span>
                    ) : null}
                  </button>
                </div>
              </aside>
            ) : null}

            {/* Main Inset Workspace Canvas */}
            <main className={styles.canvas}>
              {sidebarView === "equipe" ? (
                (() => {
                  const coordId = creatorFallbackBot?.id ?? bots[0]?.id ?? "gestao";
                  const coordConvs = conversationsByBot[coordId] ?? [];
                  const coordConv =
                    coordConvs.find((c) => c.id === activeConvIdByBot[coordId]) ??
                    coordConvs[0] ??
                    null;
                  const coordMessages: FloatingCoordinatorMessage[] = (
                    coordConv?.messages ?? []
                  ).map((m) => ({
                    id: m.id,
                    sender: m.sender,
                    text: m.text,
                    timestamp: m.timestamp,
                    proposedBots: m.structured?.proposedBots?.map((pb) => ({
                      id: pb.id,
                      name: pb.name,
                      role: pb.role,
                      tone: pb.tone,
                    })),
                  }));
                  return (
                    <SquadOrgView
                      bots={bots}
                      botUsageById={botUsageById}
                      connectors={connectors}
                      coordinatorMessages={coordMessages}
                      coordinatorSending={sendingMessage}
                      coordinatorStageLabel={liveStageLabel ?? ""}
                      coordinatorStreamingText={streamingText}
                      onActivateProposedBot={(proposedId) => {
                        const allProposals = (coordConv?.messages ?? []).flatMap(
                          (m) =>
                            (m.structured?.proposedBots as
                              | ProposedAgent[]
                              | undefined) ?? []
                        );
                        const match = allProposals.find(
                          (item) => item.id === proposedId
                        );
                        if (match) {
                          activateProposedBots([match], false);
                        }
                      }}
                      onCreateBotFromScratch={() => {
                        setEditingBotTarget(null);
                        setOpenGalleryOnEditorMount(false);
                        setBotEditorOpen(true);
                      }}
                      onEditBot={(bot) => {
                        setEditingBotTarget(bot);
                        setOpenGalleryOnEditorMount(false);
                        setBotEditorOpen(true);
                      }}
                      onExpandCoordinatorChat={() => {
                        setCreatorChatRequested(true);
                        setSelectedBotId(coordId);
                        setSidebarView("chat");
                        setHistoryPopoverOpen(false);
                      }}
                      onOpenBotChat={(botId, prefillPrompt) => {
                        setSelectedBotId(botId);
                        setSidebarView("chat");
                        setHistoryPopoverOpen(false);
                        if (prefillPrompt) {
                          setComposerText(prefillPrompt);
                          window.setTimeout(
                            () => composerTextareaRef.current?.focus(),
                            60
                          );
                        }
                      }}
                      onOpenConnectors={() => setSidebarView("conectores")}
                      onOpenGallery={() => {
                        setEditingBotTarget(null);
                        setOpenGalleryOnEditorMount(true);
                        setBotEditorOpen(true);
                      }}
                      onOpenRoutines={() => setSidebarView("rotinas")}
                      onOpenSkills={() => setSidebarView("skills")}
                      onSendCoordinatorMessage={(prompt) => {
                        setCreatorChatRequested(true);
                        void sendPrompt(prompt, coordId);
                      }}
                      onUpdateBot={handlePatchBot}
                      pendingDraftCount={pendingCount}
                      routines={routines}
                      skills={skills}
                    />
                  );
                })()
              ) : sidebarView === "relatorios" ? (
                <ReportsView
                  bots={bots}
                  botUsageById={botUsageById}
                  exportingFormat={exportingFormat}
                  generating={sendingMessage}
                  onExportReport={(reportId, format) => {
                    const target = drafts.find((d) => d.id === reportId);
                    if (target) void handleExportDraft(target, format);
                  }}
                  onGenerateReport={async (botId, topic) => {
                    await sendPrompt(topic, botId);
                    showRoutineToast("Relatório gerado e salvo para revisão.");
                  }}
                  onOpenBotChat={(botId) => {
                    setSelectedBotId(botId);
                    setSidebarView("chat");
                    setHistoryPopoverOpen(false);
                  }}
                  onOpenReview={(reportId) => selectDrawerDraft(reportId)}
                  onSaveReportSchedule={handleSaveReportSchedule}
                  reports={drafts}
                />
              ) : bots.length === 0 &&
              !creatorChatRequested &&
              !sendingMessage &&
              !creatorConversationHasMessages ? (
                <section aria-labelledby="bots-empty-title" className={styles.botsEmptyState}>
                  <BotAvatar animated size={48} tone="purple" />
                  <h1 id="bots-empty-title">Monte o ecossistema de agentes do seu órgão</h1>
                  <p>Nenhum agente foi ativado ainda. Explore especialistas prontos ou crie um agente sob medida para começar.</p>
                  <div className={styles.botsEmptyActions}>
                    <button className={styles.botsEmptyPrimary} onClick={() => { setOpenGalleryOnEditorMount(true); setBotEditorOpen(true); }} type="button">Explorar Galeria (14 especialistas)</button>
                    <button className={styles.botsEmptySecondary} onClick={() => { setEditingBotTarget(null); setOpenGalleryOnEditorMount(false); setBotEditorOpen(true); }} type="button">+ Criar novo agente</button>
                  </div>
                  <small>Você também pode pedir a criação de agentes pelo chat na tela Início.</small>
                </section>
              ) : sidebarView === "chat" ? (
                <>
                  {localModeNoticeVisible ? (
                    <div className={styles.localModeNotice} role="status">
                      <span>
                        Respostas em modo local (sem modelo externo) — conecte um provedor (OmniRoute, DeepSeek, Gemini ou OpenAI) em{" "}
                        <Link href="/configuracoes">Configurações</Link>.
                      </span>
                      <button
                        aria-label="Ocultar aviso de modo local"
                        onClick={() => setLocalModeNoticeVisible(false)}
                        type="button"
                      >
                        ×
                      </button>
                    </div>
                  ) : null}
                  {/* Chat Header */}
                  <div className={styles.chatHeader}>
                    <div className={styles.chatHeaderLeft}>
                      {sidebarCollapsed ? (
                        <button
                          aria-label="Expandir barra lateral"
                          className={styles.headerIconBtn}
                          onClick={() => setSidebarCollapsed(false)}
                          title="Expandir barra lateral"
                          type="button"
                        >
                          »
                        </button>
                      ) : null}
                      <BotAvatar size={34} tone={activeBot.tone} />
                      <div className={styles.chatIdentity}>
                        <strong>{activeBot.name}</strong>
                        <span className={styles.chatSubRole}>
                          {activeBot.role} · {activeBot.unitScope}
                        </span>
                        <span className={styles.onlineRow}>
                          <i
                            style={{
                              background:
                                activeBot.status === "ativo"
                                  ? "var(--sq-online)"
                                  : "#f59e0b",
                            }}
                          />{" "}
                          {activeBot.status === "ativo" ? "online" : "pausado"} ·{" "}
                          {activeBot.autonomy.replace(
                            /^A0\s*·\s*/i,
                            "Modo Assistido · "
                          )}
                          {formatBotProviderBadge(activeBot.aiProviderPreset) ? (
                            <span className={styles.providerHeaderBadge}>
                              {" "}
                              ·{" "}
                              {formatBotProviderBadge(
                                activeBot.aiProviderPreset
                              )}
                            </span>
                          ) : null}
                          {apiOnline ? " · Conectado ao servidor" : ""}
                          {scopedUnit ? ` · ${scopedUnit}` : ""}
                        </span>
                      </div>
                    </div>

                    <div className={styles.chatHeaderRight}>
                      <button
                        aria-label="Buscar na conversa"
                        aria-pressed={conversationSearchOpen}
                        className={`${styles.headerIconBtn} ${conversationSearchOpen ? styles.toolIconBtnActive : ""}`}
                        onClick={() => {
                          setConversationSearchOpen((open) => !open);
                          if (conversationSearchOpen) setConversationSearchQuery("");
                        }}
                        title="Buscar na conversa"
                        type="button"
                      >
                        <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 24 24" width="16">
                          <circle cx="10.8" cy="10.8" r="6.8" stroke="currentColor" strokeWidth="1.8" />
                          <path d="m16 16 4.2 4.2" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
                        </svg>
                      </button>
                      {starredMessageCount > 0 ? (
                        <button
                          aria-pressed={showStarredMessages}
                          className={`${styles.headerTextBtn} ${showStarredMessages ? styles.favoriteFilterActive : ""}`}
                          onClick={() => setShowStarredMessages((shown) => !shown)}
                          type="button"
                        >
                          {showStarredMessages ? "Ver todas" : `Favoritas (${starredMessageCount})`}
                        </button>
                      ) : null}
                      <button
                        className={styles.headerTextBtn}
                        disabled={!activeConversation}
                        onClick={exportConversation}
                        type="button"
                      >
                        Exportar conversa (.md)
                      </button>
                      <div className={styles.headerPopoverWrap}>
                        <button className={styles.headerTextBtn} onClick={() => setMemoryOpen((open) => !open)} type="button" aria-expanded={memoryOpen}>
                          Memória ({memories.length})
                        </button>
                        {memoryOpen ? (
                          <div className={styles.memoryPopover}>
                            <div className={styles.historyPopoverTop}><strong>Memória do agente</strong><button className={styles.archiveBtn} onClick={() => setMemoryOpen(false)} type="button" aria-label="Fechar memória">×</button></div>
                            {memoryError ? <p className={styles.memoryError} role="status">{memoryError}</p> : null}
                            <form className={styles.memoryForm} onSubmit={(event) => { event.preventDefault(); void addMemory(memoryDraft); }}>
                              <input aria-label="Novo lembrete" className={styles.memoryInput} maxLength={500} onChange={(event) => setMemoryDraft(event.target.value)} placeholder="Ex.: Usar assinatura da Diretoria de Compras" value={memoryDraft} />
                              <button className={styles.memorySubmit} disabled={!memoryDraft.trim() || memoryBusy} type="submit">Adicionar</button>
                            </form>
                            <div className={styles.memoryList}>
                              {memories.length ? memories.map((memory) => <div className={styles.memoryItem} key={memory.id}><span>{memory.content}</span><button className={styles.archiveBtn} onClick={() => void removeMemory(memory.id)} type="button" aria-label="Remover lembrete">×</button></div>) : <p className={styles.memoryEmpty}>{memoryError ? "A memória não está disponível." : "Ainda não há lembretes salvos."}</p>}
                            </div>
                          </div>
                        ) : null}
                      </div>
                      {/* History / Threads Popover */}
                      <div className={styles.headerPopoverWrap}>
                        <button
                          className={styles.headerTextBtn}
                          onClick={() =>
                            setHistoryPopoverOpen((prev) => !prev)
                          }
                          title="Histórico de conversas deste agente"
                          type="button"
                        >
                          Conversas ({botConversations.length})
                        </button>

                        {historyPopoverOpen ? (
                          <div className={styles.historyPopover}>
                            <div className={styles.historyPopoverTop}>
                              <strong>Conversas · {activeBot.name}</strong>
                              <label className={styles.archiveToggle}>
                                <input
                                  checked={showArchivedConvs}
                                  onChange={(e) =>
                                    setShowArchivedConvs(e.target.checked)
                                  }
                                  type="checkbox"
                                />
                                Arquivadas
                              </label>
                            </div>
                            <input
                              aria-label="Buscar conversa no histórico"
                              className={styles.historySearchInput}
                              onChange={(event) => setHistorySearch(event.target.value)}
                              placeholder="Buscar conversas..."
                              type="search"
                              value={historySearch}
                            />
                            <div className={styles.historyList}>
                              {visibleHistoryConvs.map((conv) => (
                                <div
                                  className={`${styles.historyItem} ${
                                    conv.id === activeConversation?.id
                                      ? styles.historyItemActive
                                      : ""
                                  }`}
                                  key={conv.id}
                                >
                                  <button
                                    className={styles.historySelectBtn}
                                    onClick={() => {
                                      setActiveConvIdByBot((prev) => ({
                                        ...prev,
                                        [activeBot.id]: conv.id,
                                      }));
                                      setHistoryPopoverOpen(false);
                                    }}
                                    type="button"
                                  >
                                    <span>{conv.title}</span>
                                    <small>{conv.updatedAt}</small>
                                  </button>
                                  <button
                                    className={styles.archiveBtn}
                                    aria-label={`Renomear conversa ${conv.title}`}
                                    onClick={() => renameConversation(conv.id)}
                                    title="Renomear conversa"
                                    type="button"
                                  >
                                    ✎
                                  </button>
                                  <button
                                    className={styles.archiveBtn}
                                    aria-label={`Excluir conversa ${conv.title}`}
                                    onClick={() => deleteConversation(conv.id)}
                                    title="Excluir conversa"
                                    type="button"
                                  >
                                    ×
                                  </button>
                                  <button
                                    className={styles.archiveBtn}
                                    onClick={() =>
                                      toggleArchiveConversation(conv.id)
                                    }
                                    title={
                                      conv.archived
                                        ? "Desarquivar conversa"
                                        : "Arquivar conversa"
                                    }
                                    type="button"
                                  >
                                    {conv.archived ? "↩" : "🗂"}
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : null}
                      </div>

                      <button
                        className={styles.headerTextBtn}
                        onClick={() => {
                          setEditingBotTarget(activeBot);
                          setBotEditorOpen(true);
                        }}
                        title="Configurar instruções, habilidades e conectores deste agente"
                        type="button"
                      >
                        Configurar
                      </button>

                      <button
                        aria-label="Nova conversa"
                        className={styles.headerIconBtn}
                        onClick={startNewConversation}
                        title="Nova conversa"
                        type="button"
                      >
                        <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 24 24" width="16">
                          <path
                            d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v7A2.5 2.5 0 0 1 16.5 16H10l-4.5 3.5V16A2.5 2.5 0 0 1 5 13.5v-7Z"
                            stroke="currentColor"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth="1.7"
                          />
                          <path
                            d="M12 7.5v5M9.5 10h5"
                            stroke="currentColor"
                            strokeLinecap="round"
                            strokeWidth="1.7"
                          />
                        </svg>
                      </button>

                      <button
                        aria-label="Ajustar tamanho da leitura"
                        className={styles.headerIconBtn}
                        onClick={() =>
                          setFontScale((prev) =>
                            prev === "normal" ? "large" : "normal"
                          )
                        }
                        title={
                          fontScale === "normal"
                            ? "Aumentar tamanho da leitura"
                            : "Restaurar tamanho da leitura"
                        }
                        type="button"
                      >
                        <span className={styles.aaLabel}>AA</span>
                      </button>
                    </div>
                  </div>

                  {conversationSearchOpen ? (
                    <div className={styles.conversationSearchBar} role="search">
                      <label className={styles.conversationSearchField}>
                        <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 24 24" width="16">
                          <circle cx="10.8" cy="10.8" r="6.8" stroke="currentColor" strokeWidth="1.8" />
                          <path d="m16 16 4.2 4.2" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
                        </svg>
                        <input
                          aria-label="Buscar mensagens nesta conversa"
                          className={styles.conversationSearchInput}
                          onChange={(event) => setConversationSearchQuery(event.target.value)}
                          placeholder="Buscar mensagens nesta conversa"
                          ref={conversationSearchInputRef}
                          type="search"
                          value={conversationSearchQuery}
                        />
                      </label>
                      <span aria-live="polite" className={styles.conversationSearchCount}>
                        {normalizedConversationSearch
                          ? `${searchedMessages.length} ${searchedMessages.length === 1 ? "mensagem encontrada" : "mensagens encontradas"}`
                          : `${visibleMessages.length} ${visibleMessages.length === 1 ? "mensagem na conversa" : "mensagens na conversa"}`}
                      </span>
                      <button aria-label="Fechar busca na conversa" className={styles.conversationSearchClose} onClick={() => { setConversationSearchOpen(false); setConversationSearchQuery(""); }} type="button">×</button>
                    </div>
                  ) : null}

                  {/* Message Feed */}
                  <div className={styles.feedScroll}>
                    <div className={styles.feedInner}>
                      <div className={styles.dateDivider}>
                        <span>Hoje</span>
                      </div>

                      {normalizedConversationSearch && searchedMessages.length === 0 ? (
                        <div className={styles.conversationSearchEmpty} role="status">
                          <strong>Nenhuma mensagem encontrada</strong>
                          <span>Tente outro termo para encontrar uma mensagem.</span>
                          <button className={styles.conversationSearchClear} onClick={() => setConversationSearchQuery("")} type="button">Limpar busca</button>
                        </div>
                      ) : null}

                      {searchedMessages.map((msg) =>
                        msg.sender === "bot" ? (
                          <div className={styles.botMsgRow} key={msg.id}>
                            <div className={styles.botMsgAvatar}>
                              <BotAvatar size={30} tone={activeBot.tone} />
                            </div>

                            <div className={styles.botMsgCol}>
                              <div className={styles.msgMeta}>
                                <span className={styles.msgAuthor}>
                                  {activeBot.name}
                                </span>
                                <span className={styles.msgTime}>
                                  {msg.timestamp}
                                </span>
                              </div>

                              <div className={`${styles.botBubble} ${msg.starred ? styles.botBubbleStarred : ""}`}>
                                <MarkdownMessage className={styles.msgParagraph} content={msg.text} />
                                {msg.interrupted ? <small className={styles.interruptedNote}>Resposta interrompida pelo usuário</small> : null}

                                {msg.showChoices ? (
                                  <div className={styles.bubbleSection}>
                                    <p className={styles.choiceHeading}>
                                      Escolha uma resposta
                                    </p>
                                    <div className={styles.choiceList}>
                                      {activeBot.quickPrompts.map((qp) => (
                                        <button
                                          className={styles.choiceBtn}
                                          key={qp.label}
                                          onClick={() => sendPrompt(qp.prompt)}
                                          type="button"
                                        >
                                          {qp.label}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                ) : null}

                                {msg.structured &&
                                (msg.structured.showDraftCard === true ||
                                  (msg.structured.showDraftCard === undefined &&
                                    Boolean(msg.structured.draftTitle?.trim()) &&
                                    Boolean(msg.structured.draftBody?.trim()))) ? (
                                  <div className={styles.bubbleSection}>
                                    {msg.structured.abstentionNote ? (
                                      <div className={styles.warnBox}>
                                        {msg.structured.abstentionNote}
                                      </div>
                                    ) : null}

                                    <div className={styles.resultMetaRow}>
                                      <span className={styles.resultTitle}>
                                        {msg.structured.draftTitle}
                                      </span>
                                      <span className={styles.resultSep}>·</span>
                                      <span className={styles.resultSub}>
                                        {msg.structured.classification}
                                      </span>
                                    </div>

                                    <div className={styles.sourcesLine}>
                                      {msg.structured.sources.map((src) => (
                                        <span
                                          className={styles.sourceTag}
                                          key={src.code}
                                        >
                                          {src.code} · {src.section}
                                        </span>
                                      ))}
                                    </div>

                                    {msg.structured.toolCalls &&
                                    msg.structured.toolCalls.length > 0 ? (
                                      <div className={styles.toolCallsBox}>
                                        <span className={styles.toolCallsHeading}>
                                          Consulta pública ao vivo (somente leitura)
                                        </span>
                                        {msg.structured.toolCalls.map((tc) => (
                                          <div
                                            className={styles.toolCallCard}
                                            key={`${tc.tool}-${tc.checkedAt}`}
                                          >
                                            <div className={styles.toolCallTop}>
                                              <strong>{tc.tool}</strong>
                                              <span
                                                className={
                                                  tc.status === "ok"
                                                    ? styles.toolCallStatusOk
                                                    : styles.toolCallStatusWarn
                                                }
                                              >
                                                {tc.status === "ok"
                                                  ? "Verificado"
                                                  : "Indisponível"}
                                              </span>
                                              <span className={styles.toolCallTime}>
                                                {tc.checkedAt}
                                              </span>
                                            </div>
                                            <p className={styles.toolCallSummary}>
                                              {tc.summary}
                                            </p>
                                            {tc.items.length > 0 ? (
                                              <ul className={styles.toolCallItems}>
                                                {tc.items.map((item) => (
                                                  <li key={item}>{item}</li>
                                                ))}
                                              </ul>
                                            ) : null}
                                            <a
                                              className={styles.toolCallLink}
                                              href={tc.url}
                                              rel="noreferrer noopener"
                                              target="_blank"
                                            >
                                              Abrir portal oficial ↗
                                            </a>
                                          </div>
                                        ))}
                                      </div>
                                    ) : null}

                                    {msg.structured.proposedBots &&
                                    msg.structured.proposedBots.length > 0 ? (
                                      <div className={styles.proposedBotsSection}>
                                        {(() => {
                                          const proposedList =
                                            msg.structured!.proposedBots! as ProposedAgent[];
                                          const uncreatedCount =
                                            proposedList.filter(
                                              (pb) =>
                                                !bots.some(
                                                  (b) => b.id === pb.id
                                                )
                                            ).length;

                                          return (
                                            <>
                                              {proposedList.length > 1 &&
                                              uncreatedCount > 0 ? (
                                                <div
                                                  className={
                                                    styles.proposedBotsBar
                                                  }
                                                >
                                                  <span
                                                    className={
                                                      styles.proposedBotsHeading
                                                    }
                                                  >
                                                    Equipe sugerida (
                                                    {proposedList.length}{" "}
                                                    agentes)
                                                  </span>
                                                  <button
                                                    className={
                                                      styles.proposedTeamBtn
                                                    }
                                                    onClick={() =>
                                                      activateProposedBots(
                                                        proposedList,
                                                        false
                                                      )
                                                    }
                                                    type="button"
                                                  >
                                                    ✓ Criar toda a equipe (
                                                    {uncreatedCount} agentes)
                                                  </button>
                                                </div>
                                              ) : null}

                                              <div
                                                className={
                                                  styles.proposedBotsGrid
                                                }
                                              >
                                                {proposedList.map((pb) => {
                                                  const isCreated = bots.some(
                                                    (b) => b.id === pb.id
                                                  );
                                                  return (
                                                    <article
                                                      className={
                                                        styles.proposedBotCard
                                                      }
                                                      key={pb.id}
                                                    >
                                                      <div
                                                        className={
                                                          styles.proposedBotHeader
                                                        }
                                                      >
                                                        <BotAvatar
                                                          animated
                                                          size={38}
                                                          tone={pb.tone}
                                                        />
                                                        <div
                                                          className={
                                                            styles.proposedBotIdentity
                                                          }
                                                        >
                                                          <strong
                                                            className={
                                                              styles.proposedBotName
                                                            }
                                                          >
                                                            {pb.name}
                                                          </strong>
                                                          <span
                                                            className={
                                                              styles.proposedBotRole
                                                            }
                                                          >
                                                            {pb.role}
                                                          </span>
                                                        </div>
                                                      </div>

                                                      <p
                                                        className={
                                                          styles.proposedBotSummary
                                                        }
                                                      >
                                                        {pb.summary}
                                                      </p>

                                                      {pb.suggestedSkills?.length ? (
                                                        <p className={styles.proposedBotSkills}>
                                                          <span aria-hidden="true">✦</span>{" "}
                                                          {pb.suggestedSkills.length} {pb.suggestedSkills.length === 1 ? "habilidade incluída:" : "habilidades incluídas:"}{" "}
                                                          {pb.suggestedSkills.map((skill) => skill.name).join(" · ")}
                                                        </p>
                                                      ) : null}

                                                      <span
                                                        className={
                                                          styles.proposedBotScope
                                                        }
                                                      >
                                                        {pb.unitScope}
                                                      </span>

                                                      <div
                                                        className={
                                                          styles.proposedBotActions
                                                        }
                                                      >
                                                        {isCreated ? (
                                                          <>
                                                            <span
                                                              className={
                                                                styles.proposedCreatedBadge
                                                              }
                                                            >
                                                              ✓ Criado
                                                            </span>
                                                            <button
                                                              className={
                                                                styles.proposedSecondaryBtn
                                                              }
                                                              onClick={() => {
                                                                setSelectedBotId(
                                                                  pb.id
                                                                );
                                                                setSidebarView(
                                                                  "chat"
                                                                );
                                                              }}
                                                              type="button"
                                                            >
                                                              Abrir conversa →
                                                            </button>
                                                          </>
                                                        ) : (
                                                          <>
                                                            <button
                                                              className={
                                                                styles.proposedPrimaryBtn
                                                              }
                                                              onClick={() =>
                                                                activateProposedBots(
                                                                  [pb],
                                                                  true
                                                                )
                                                              }
                                                              type="button"
                                                            >
                                                              ✓ Criar e abrir
                                                            </button>
                                                            <button
                                                              className={
                                                                styles.proposedSecondaryBtn
                                                              }
                                                              onClick={() => {
                                                                setEditingBotTarget(
                                                                  pb
                                                                );
                                                                setBotEditorOpen(
                                                                  true
                                                                );
                                                              }}
                                                              type="button"
                                                            >
                                                              Personalizar
                                                            </button>
                                                          </>
                                                        )}
                                                      </div>
                                                    </article>
                                                  );
                                                })}
                                              </div>
                                            </>
                                          );
                                        })()}
                                      </div>
                                    ) : null}

                                    <div className={styles.resultActions}>
                                      <button
                                        className={styles.outlineBtn}
                                        onClick={() =>
                                          openDraftForStructured(msg.structured!)
                                        }
                                        type="button"
                                      >
                                        Abrir rascunho para revisão
                                      </button>
                                    </div>
                                  </div>
                                ) : null}
                              </div>

                              {/* Message Actions Bar */}
                              <div className={styles.messageActionsWrap} data-message-actions={msg.id}>
                                <div className={styles.msgActionsRow}>
                                  <button className={styles.msgActionChip} onClick={() => copyMessage(msg.id, msg.text)} type="button">
                                    {copiedMsgId === msg.id ? "✓ Copiado" : "Copiar"}
                                  </button>
                                  <button className={styles.msgActionChip} disabled={sendingMessage} onClick={() => regenerateMessage(msg.id)} type="button">Regenerar</button>
                                  <button
                                    aria-label={msg.starred ? "Remover dos favoritos" : "Favoritar"}
                                    aria-pressed={Boolean(msg.starred)}
                                    className={`${styles.msgActionChip} ${styles.favoriteAction} ${msg.starred ? styles.msgActionChipActive : ""}`}
                                    onClick={() => toggleStarredMessage(msg.id)}
                                    title={msg.starred ? "Remover dos favoritos" : "Favoritar"}
                                    type="button"
                                  >{msg.starred ? "★" : "☆"}</button>
                                  {(msg.reactions ?? []).filter((reaction) => reaction === "👍" || reaction === "✅").map((reaction) => (
                                    <span aria-label={reaction === "👍" ? "Marcado como útil" : "Marcado como revisado"} className={styles.reactionBadge} key={reaction}>{reaction}</span>
                                  ))}
                                  <button aria-expanded={openActionMenuId === msg.id} aria-haspopup="menu" aria-label="Mais ações" className={`${styles.msgActionChip} ${styles.moreActionsBtn}`} onClick={() => setOpenActionMenuId((current) => current === msg.id ? null : msg.id)} type="button">⋯</button>
                                </div>
                                {openActionMenuId === msg.id ? (
                                  <div className={styles.messageActionsMenu} role="menu" aria-label="Mais ações">
                                    <button className={styles.messageMenuItem} onClick={() => { setHandoffMessageId((current) => current === msg.id ? null : msg.id); }} role="menuitem" type="button"><span aria-hidden="true">⇄</span>Encaminhar para outro agente</button>
                                    {speechSupported ? <button className={styles.messageMenuItem} onClick={() => { if (speakingId === msg.id) stop(); else speak(msg.id, msg.text); setOpenActionMenuId(null); }} role="menuitem" type="button"><span aria-hidden="true">♫</span>{speakingId === msg.id ? "Parar áudio" : "Ouvir resposta"}</button> : null}
                                    <button className={styles.messageMenuItem} onClick={() => { setRememberingMessageId((current) => current === msg.id ? null : msg.id); setMessageMemoryDraft(msg.text.slice(0, 500)); setOpenActionMenuId(null); }} role="menuitem" type="button"><span aria-hidden="true">＋</span>Salvar na memória</button>
                                    <button className={styles.messageMenuItem} disabled={Boolean(quickActionBusy[msg.id]) || quickActionFeedback[msg.id]?.kind === "success" && quickActionFeedback[msg.id]?.action === "wiki"} onClick={() => { void saveMessageToBrain(msg); setOpenActionMenuId(null); }} role="menuitem" type="button"><span aria-hidden="true">▤</span>{quickActionBusy[msg.id] === "wiki" ? "Salvando…" : quickActionFeedback[msg.id]?.kind === "success" && quickActionFeedback[msg.id]?.action === "wiki" ? "Salvo no Cérebro" : "Salvar no Cérebro"}</button>
                                    <button className={styles.messageMenuItem} disabled={Boolean(quickActionBusy[msg.id]) || quickActionFeedback[msg.id]?.kind === "success" && quickActionFeedback[msg.id]?.action === "queue"} onClick={() => { void sendMessageToQueue(msg); setOpenActionMenuId(null); }} role="menuitem" type="button"><span aria-hidden="true">↗</span>{quickActionBusy[msg.id] === "queue" ? "Enviando…" : quickActionFeedback[msg.id]?.kind === "success" && quickActionFeedback[msg.id]?.action === "queue" ? "Enviado para Fila" : "Enviar para Fila"}</button>
                                    {msg.structured ? <button aria-expanded={Boolean(expandedDetailsIds[msg.id])} className={styles.messageMenuItem} onClick={() => { toggleMessageDetails(msg.id); setOpenActionMenuId(null); }} role="menuitem" type="button"><span aria-hidden="true">⌕</span>{expandedDetailsIds[msg.id] ? "Ocultar detalhes" : "Ver detalhes"}</button> : null}
                                    <div className={styles.messageMenuReactions}>
                                      {(["👍", "✅"] as const).map((emoji) => <button aria-pressed={msg.reactions?.includes(emoji) ?? false} className={`${styles.messageReactionBtn} ${msg.reactions?.includes(emoji) ? styles.messageReactionActive : ""}`} key={emoji} onClick={() => { toggleReaction(msg.id, emoji); setOpenActionMenuId(null); }} type="button">{emoji} {emoji === "👍" ? "Útil" : "Revisado"}</button>)}
                                    </div>
                                  </div>
                                ) : null}
                                {handoffMessageId === msg.id ? (
                                  <div className={styles.handoffPopover} aria-label="Escolher agente de destino" role="dialog">
                                    <strong>Encaminhar para</strong>
                                    {bots.filter((bot) => bot.status === "ativo" && bot.id !== activeBot.id).map((bot) => (
                                      <button className={styles.handoffOption} key={bot.id} onClick={() => handoffToAgent(bot, msg.text)} type="button">
                                        <BotAvatar size={28} tone={bot.tone} />
                                        <span><b>{bot.name}</b><small>{bot.unitScope}</small></span>
                                      </button>
                                    ))}
                                    {bots.filter((bot) => bot.status === "ativo" && bot.id !== activeBot.id).length === 0 ? <small>Nenhum outro agente ativo.</small> : null}
                                  </div>
                                ) : null}
                              </div>                              {rememberingMessageId === msg.id ? (
                                <form className={styles.messageMemoryForm} onSubmit={async (event) => { event.preventDefault(); const saved = await addMemory(messageMemoryDraft); if (saved) { setRememberingMessageId(null); setMemoryNoticeId(msg.id); window.setTimeout(() => setMemoryNoticeId((current) => current === msg.id ? null : current), 2200); } }}>
                                  <input aria-label="Lembrete para salvar na memória" className={styles.memoryInput} maxLength={500} onChange={(event) => setMessageMemoryDraft(event.target.value)} value={messageMemoryDraft} />
                                  <button className={styles.memorySubmit} disabled={!messageMemoryDraft.trim() || memoryBusy} type="submit">Salvar</button>
                                </form>
                              ) : null}
                              {memoryNoticeId === msg.id ? <small className={styles.memorySavedNotice}>Salvo na memória</small> : null}
                              {quickActionFeedback[msg.id] ? (
                                <small className={quickActionFeedback[msg.id]?.kind === "success" ? styles.quickActionSuccess : styles.quickActionError} role="status">
                                  {quickActionFeedback[msg.id]?.kind === "success" ? (
                                    <>{quickActionFeedback[msg.id]?.action === "wiki" ? "Salvo no Cérebro" : "Enviado para Fila"}. <Link href={quickActionFeedback[msg.id]?.action === "wiki" ? "/cerebro" : "/filas"}>Abrir {quickActionFeedback[msg.id]?.action === "wiki" ? "Cérebro" : "Filas"}</Link></>
                                  ) : "Não foi possível concluir. Tente novamente."}
                                </small>
                              ) : null}

                              {msg.structured && expandedDetailsIds[msg.id] ? (
                                <div className={styles.detailsPanel}>
                                  <div className={styles.detailsGrid}>
                                    <div className={styles.detailsItem}>
                                      <span className={styles.detailsLabel}>
                                        Motor de IA
                                      </span>
                                      <strong className={styles.detailsValue}>
                                        {formatProviderUsed(msg.structured.providerUsed)}
                                      </strong>
                                    </div>
                                    <div className={styles.detailsItem}>
                                      <span className={styles.detailsLabel}>
                                        Classificação
                                      </span>
                                      <strong className={styles.detailsValue}>
                                        {msg.structured.classification}
                                      </strong>
                                    </div>
                                    <div className={styles.detailsItem}>
                                      <span className={styles.detailsLabel}>
                                        Fila sugerida
                                      </span>
                                      <strong className={styles.detailsValue}>
                                        {msg.structured.targetQueue}
                                      </strong>
                                    </div>
                                    <div className={styles.detailsItem}>
                                      <span className={styles.detailsLabel}>
                                        Nível de confiança
                                      </span>
                                      <span
                                        className={`${styles.confidenceBadge} ${
                                          msg.structured.confidence === "alta"
                                            ? styles.confidenceHigh
                                            : msg.structured.confidence ===
                                              "média"
                                            ? styles.confidenceMedium
                                            : styles.confidenceLow
                                        }`}
                                      >
                                        {msg.structured.confidence}
                                      </span>
                                    </div>
                                    <div className={styles.detailsItem}>
                                      <span className={styles.detailsLabel}>
                                        Fontes consultadas
                                      </span>
                                      <strong className={styles.detailsValue}>
                                        {msg.structured.sources.length}{" "}
                                        {msg.structured.sources.length === 1
                                          ? "fonte"
                                          : "fontes"}
                                        {msg.structured.toolCalls &&
                                        msg.structured.toolCalls.length > 0
                                          ? ` · ${
                                              msg.structured.toolCalls.length
                                            } ${
                                              msg.structured.toolCalls.length ===
                                              1
                                                ? "consulta pública"
                                                : "consultas públicas"
                                            }`
                                          : ""}
                                      </strong>
                                    </div>
                                    {[...(msg.structured.toolCalls ?? []), ...(msg.structured.customToolCalls ?? [])].length > 0 ? (
                                      <div className={styles.detailsItem}>
                                        <span className={styles.detailsLabel}>
                                          Ferramentas consultadas
                                        </span>
                                        <strong className={styles.detailsValue}>
                                          {[...(msg.structured.toolCalls ?? []), ...(msg.structured.customToolCalls ?? [])]
                                            .map((toolCall) => toolCall.tool)
                                            .join(" · ")}
                                        </strong>
                                      </div>
                                    ) : null}
                                  </div>
                                  <div className={styles.detailsPrivacyRow}>
                                    <span className={styles.detailsLabel}>
                                      Proteção de privacidade
                                    </span>
                                    <span
                                      className={
                                        msg.structured.piiMasked
                                          ? styles.privacyProtected
                                          : styles.privacyNeutral
                                      }
                                    >
                                      {msg.structured.piiMasked
                                        ? "Dados pessoais protegidos automaticamente (LGPD)"
                                        : "Nenhum dado sensível detectado"}
                                    </span>
                                  </div>
                                </div>
                              ) : null}
                            </div>
                          </div>
                        ) : (
                          <div className={styles.userMsgRow} key={msg.id}>
                            <span className={styles.userTime}>
                              {msg.timestamp}
                            </span>
                            <div className={styles.userBubble}>
                              {msg.attachmentName ? (
                                <span className={styles.userAttachChip}>
                                  📎 {msg.attachmentName}
                                </span>
                              ) : null}
                              <span>{msg.text}</span>
                            </div>
                          </div>
                        )
                      )}

                      {sendingMessage ? (
                        <div className={styles.botMsgRow} aria-live="polite">
                          <div className={styles.botMsgAvatar}>
                            <BotAvatar
                              animated
                              size={30}
                              thinking
                              tone={activeBot.tone}
                            />
                          </div>
                          <div className={styles.botMsgCol}>
                            <div className={styles.msgMeta}>
                              <span className={styles.msgAuthor}>
                                {activeBot.name}
                              </span>
                            </div>
                            <div className={styles.liveStatusBubble}>
                              <span
                                aria-hidden="true"
                                className={styles.livePulseDot}
                              />
                              <span>
                                {liveStageLabel || "Preparando resposta..."}
                              </span>
                              {!streamingText && interrupted ? <small>Resposta interrompida pelo usuário</small> : null}
                            </div>
                            {streamingText ? (
                              <div className={styles.botBubble} style={{ marginTop: 8 }}>
                                <MarkdownMessage className={styles.streamedReply} content={streamingText} />
                                {interrupted ? <small className={styles.interruptedNote}>Resposta interrompida pelo usuário</small> : null}
                              </div>
                            ) : null}
                            <button className={styles.stopResponseButton} onClick={stopResponse} type="button">Parar resposta</button>
                          </div>
                        </div>
                      ) : null}

                      <div ref={feedEndRef} />
                    </div>
                  </div>

                  {/* Floating Bottom Composer */}
                  <div className={styles.composerWrap}>
                    <div className={styles.composerInner}>
                      {(activeConnectorIds.length > 0 || (activeBot.knowledgeScopes?.length ?? 0) > 0) ? (
                        <div className={styles.chatToolsWrap}>
                          <button aria-expanded={toolsPopoverOpen} className={styles.chatToolsPill} onClick={() => setToolsPopoverOpen((open) => !open)} type="button">
                            {activeConnectorIds.length > 0 ? `🔌 ${activeConnectorIds.length} integrações` : `📚 ${activeBot.knowledgeScopes?.length ?? 0} pastas`}
                          </button>
                          {toolsPopoverOpen ? <div className={styles.chatToolsPopover} role="dialog" aria-label="Ferramentas desta conversa">
                            <strong>Integrações nesta conversa</strong>
                            {(activeBot.allowedConnectorIds ?? []).map((connectorId) => {
                              const connector = connectors.find((item) => item.id === connectorId);
                              const customTool = customHttpTools.find((item) => item.id === connectorId);
                              if (!connector && !customTool) return null;
                              const enabled = activeConnectorIds.includes(connectorId);
                              return <label className={styles.chatToolOption} key={connectorId}><span>{connector?.name ?? customTool?.name}</span><input checked={enabled} onChange={() => setConversationConnectorIds((current) => ({ ...current, [activeConversation?.id ?? activeBot.id]: enabled ? activeConnectorIds.filter((id) => id !== connectorId) : [...activeConnectorIds, connectorId] }))} type="checkbox" /></label>;
                            })}
                            {(activeBot.allowedConnectorIds ?? []).length === 0 ? <small>Este agente não tem integrações disponíveis.</small> : null}
                          </div> : null}
                        </div>
                      ) : null}
                      <div
                        className={styles.composerMascot}
                        title={`${activeBot.name} · ${activeBot.autonomy.replace(
                          /^A0\s*·\s*/i,
                          "Modo Assistido · "
                        )}`}
                      >
                        <span
                          className={`${styles.mascotSpeech} ${
                            sendingMessage ? styles.mascotSpeechVisible : ""
                          }`}
                        >
                          {sendingMessage
                            ? liveStageLabel || "Consultando fontes..."
                            : `${activeBot.name} · Revisão humana`}
                        </span>
                        <BotAvatar
                          animated
                          excited={composerText.trim().length > 0}
                          showArms
                          size={54}
                          thinking={sendingMessage}
                          tone={activeBot.tone}
                        />
                      </div>

                      <form className={styles.composerBox} onSubmit={handleSubmit}>
                        {slashMenuOpen && slashQuery !== undefined ? (
                          <div
                            aria-label="Atalhos de mensagem"
                            className={styles.slashCommandPopover}
                            id="slash-command-list"
                            role="listbox"
                          >
                            {filteredSlashCommands.length > 0 ? (
                              filteredSlashCommands.map((command, index) => (
                                <button
                                  aria-selected={index === slashMenuActiveIndex}
                                  className={`${styles.slashCommandOption} ${
                                    index === slashMenuActiveIndex
                                      ? styles.slashCommandOptionActive
                                      : ""
                                  }`}
                                  id={`slash-command-option-${index}`}
                                  key={command.command}
                                  onClick={() => selectSlashCommand(command)}
                                  onMouseDown={(event) => event.preventDefault()}
                                  role="option"
                                  type="button"
                                >
                                  <span>{command.command}</span>
                                  <small>{command.description}</small>
                                </button>
                              ))
                            ) : (
                              <p className={styles.slashCommandEmpty}>
                                Nenhum atalho encontrado.
                              </p>
                            )}
                          </div>
                        ) : null}
                        {attachedFile || selectedWikiPages.length > 0 ? (
                          <div className={styles.composerContextChips}>
                            {attachedFile ? (
                              <span className={styles.contextChip}>
                                <span>📎 {attachedFile.name}</span>
                                <button
                                  aria-label="Remover anexo"
                                  className={styles.contextChipRemove}
                                  onClick={() => setAttachedFile(null)}
                                  type="button"
                                >
                                  ×
                                </button>
                              </span>
                            ) : null}
                            {selectedWikiPages.map((page) => (
                              <span
                                className={`${styles.contextChip} ${styles.contextChipWiki}`}
                                key={page.id}
                              >
                                <span>📘 {page.title}</span>
                                <button
                                  aria-label={`Remover página ${page.title}`}
                                  className={styles.contextChipRemove}
                                  onClick={() =>
                                    toggleWikiPageSelection(page.id)
                                  }
                                  type="button"
                                >
                                  ×
                                </button>
                              </span>
                            ))}
                          </div>
                        ) : null}

                        <textarea
                          aria-label={`Mensagem para ${activeBot.name}`}
                          aria-activedescendant={
                            slashMenuOpen && filteredSlashCommands.length > 0
                              ? `slash-command-option-${slashMenuActiveIndex}`
                              : undefined
                          }
                          aria-controls="slash-command-list"
                          aria-haspopup="listbox"
                          className={styles.composerTextarea}
                          onChange={(e) => {
                            setComposerText(e.target.value);
                            setSlashMenuOpen(/^\/[^\s/]*$/.test(e.target.value));
                            setSlashMenuActiveIndex(0);
                          }}
                          onKeyDown={handleComposerKeyDown}
                          placeholder="Digite sua mensagem ou anexe um arquivo ou página do Cérebro..."
                          ref={composerTextareaRef}
                          rows={2}
                          value={composerText}
                        />

                        <div className={styles.composerToolbar}>
                          <div className={styles.composerToolsLeft}>
                            <button
                              aria-label={speech.listening ? "Parar ditado por voz" : "Iniciar ditado por voz"}
                              aria-pressed={speech.listening}
                              className={`${styles.toolIconBtn} ${speech.listening ? styles.speechListening : ""}`}
                              onClick={speech.toggle}
                              title={speech.error ?? "Ditado de voz em português"}
                              type="button"
                            >
                              🎙
                            </button>
                            {speech.listening || speech.error ? (
                              <span className={styles.speechStatus} role="status">
                                {speech.listening ? "Ouvindo…" : speech.error}
                              </span>
                            ) : null}
                            <button
                              className={styles.analyzeDocumentBtn}
                              disabled={sendingMessage}
                              onClick={() =>
                                analysisFileInputRef.current?.click()
                              }
                              type="button"
                            >
                              Analisar Documento / Planilha
                            </button>

                            <div
                              className={styles.paperclipWrap}
                              ref={paperclipWrapRef}
                            >
                              <button
                                aria-expanded={paperclipOpen}
                                aria-haspopup="dialog"
                                aria-label="Incluir arquivo ou página do Cérebro"
                                className={`${styles.toolIconBtn} ${
                                  paperclipOpen || selectedWikiPages.length > 0
                                    ? styles.toolIconBtnActive
                                    : ""
                                }`}
                                onClick={() => {
                                  setPaperclipOpen((prev) => {
                                    const next = !prev;
                                    if (!next) setWikiPickerExpanded(false);
                                    return next;
                                  });
                                }}
                                title="Incluir arquivo ou norma"
                                type="button"
                              >
                                <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 24 24" width="16">
                                  <path
                                    d="m21 11.5-8.8 8.8a5 5 0 0 1-7.1-7.1l9.2-9.2a3.5 3.5 0 0 1 5 5l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.1-8.1"
                                    stroke="currentColor"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    strokeWidth="1.7"
                                  />
                                </svg>
                              </button>

                              {paperclipOpen ? (
                                <div
                                  aria-label="Incluir arquivo ou norma"
                                  className={styles.paperclipPopover}
                                  role="dialog"
                                >
                                  <div className={styles.paperclipHeader}>
                                    <strong>Incluir arquivo ou norma</strong>
                                  </div>

                                  <button
                                    className={styles.paperclipOption}
                                    disabled={sendingMessage}
                                    onClick={() => {
                                      setPaperclipOpen(false);
                                      setWikiPickerExpanded(false);
                                      fileInputRef.current?.click();
                                    }}
                                    type="button"
                                  >
                                    <span>📎 Anexar arquivo ou planilha</span>
                                    <small>.xlsx, .pdf, .docx, .csv, .md</small>
                                  </button>

                                  <button
                                    aria-expanded={wikiPickerExpanded}
                                    className={`${styles.paperclipOption} ${
                                      wikiPickerExpanded
                                        ? styles.paperclipOptionActive
                                        : ""
                                    }`}
                                    onClick={() =>
                                      setWikiPickerExpanded((prev) => !prev)
                                    }
                                    type="button"
                                  >
                                    <span className={styles.paperclipOptionRow}>
                                      <span>📘 Incluir página do Cérebro</span>
                                      <span className={styles.paperclipOptionRight}>
                                        {selectedWikiPageIds.length > 0 ? (
                                          <span className={styles.paperclipBadge}>
                                            {selectedWikiPageIds.length}
                                          </span>
                                        ) : null}
                                        <span>
                                          {wikiPickerExpanded ? "▴" : "▾"}
                                        </span>
                                      </span>
                                    </span>
                                    <small>
                                      Selecione normas e manuais como contexto
                                    </small>
                                  </button>

                                  {wikiPickerExpanded ? (
                                    <div className={styles.wikiPickerBox}>
                                      <input
                                        aria-label="Buscar página do Cérebro"
                                        className={styles.wikiSearchInput}
                                        onChange={(e) =>
                                          setWikiSearchQuery(e.target.value)
                                        }
                                        placeholder="Buscar página ou código..."
                                        type="search"
                                        value={wikiSearchQuery}
                                      />
                                      <div className={styles.wikiPickerList}>
                                        {filteredWikiPages.length > 0 ? (
                                          filteredWikiPages.map((page) => {
                                            const checked =
                                              selectedWikiPageIds.includes(
                                                page.id
                                              );
                                            return (
                                              <label
                                                className={`${styles.wikiPickerItem} ${
                                                  checked
                                                    ? styles.wikiPickerItemChecked
                                                    : ""
                                                }`}
                                                key={page.id}
                                              >
                                                <input
                                                  checked={checked}
                                                  onChange={() =>
                                                    toggleWikiPageSelection(
                                                      page.id
                                                    )
                                                  }
                                                  type="checkbox"
                                                />
                                                <span
                                                  className={
                                                    styles.wikiPickerText
                                                  }
                                                >
                                                  <strong>{page.title}</strong>
                                                  <small>{page.code}</small>
                                                </span>
                                              </label>
                                            );
                                          })
                                        ) : (
                                          <p className={styles.wikiPickerEmpty}>
                                            Nenhuma página encontrada.
                                          </p>
                                        )}
                                      </div>
                                    </div>
                                  ) : null}
                                </div>
                              ) : null}
                            </div>

                            <button
                              aria-label="Gravar áudio (em breve)"
                              className={styles.toolIconBtn}
                              disabled
                              title="Áudio disponível em etapa futura"
                              type="button"
                            >
                              <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 24 24" width="16">
                                <rect
                                  height="11"
                                  rx="3"
                                  stroke="currentColor"
                                  strokeWidth="1.7"
                                  width="6"
                                  x="9"
                                  y="3"
                                />
                                <path
                                  d="M6 11a6 6 0 0 0 12 0M12 17v4M9 21h6"
                                  stroke="currentColor"
                                  strokeLinecap="round"
                                  strokeWidth="1.7"
                                />
                              </svg>
                            </button>
                          </div>

                          <button
                            aria-label="Enviar mensagem"
                            className={styles.sendSquareBtn}
                            disabled={
                              !composerText.trim() &&
                              !attachedFile &&
                              selectedWikiPages.length === 0
                            }
                            type="submit"
                          >
                            <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 24 24" width="16">
                              <path
                                d="M21 3 10 14M21 3l-7 18-4-7-7-4 18-7Z"
                                stroke="currentColor"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth="1.8"
                              />
                            </svg>
                          </button>
                        </div>
                      </form>
                    </div>

                    <button
                      aria-label="Ir para a última mensagem"
                      className={styles.scrollLatestBtn}
                      onClick={scrollToLatest}
                      title="Ir para a última mensagem"
                      type="button"
                    >
                      ↓
                    </button>
                  </div>
                </>
              ) : sidebarView === "aguardando" ? (
                <div className={styles.waitingWrap}>
                  <div className={styles.waitingInner}>
                    {/* Night-Sky Hero Banner with Clickable Bot Mascots */}
                    <div className={styles.waitingBanner}>
                      <div className={styles.waitingMascots}>
                        {bots.slice(0, 6).map((b) => (
                          <button
                            className={styles.waitingMascotBtn}
                            key={b.id}
                            onClick={() =>
                              setWaitingBotFilter((prev) =>
                                prev === b.id ? "all" : b.id
                              )
                            }
                            title={`Filtrar pendências de ${b.name}`}
                            type="button"
                          >
                            <BotAvatar size={46} tone={b.tone} />
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Header Row: Title + Bot Filter Dropdown */}
                    <div className={styles.waitingHeaderRow}>
                      <h1>Aguardando você</h1>
                      <select
                        aria-label="Filtrar pendências por agente"
                        className={styles.waitingBotSelect}
                        onChange={(e) => setWaitingBotFilter(e.target.value)}
                        value={waitingBotFilter}
                      >
                        <option value="all">Todos os agentes</option>
                        {bots.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* 4-Tab Segmented Bar */}
                    <div className={styles.waitingTabsTrack}>
                      {(
                        [
                          { id: "tudo", label: "Tudo" },
                          { id: "respostas", label: "Respostas" },
                          { id: "aprovacoes", label: "Aprovações" },
                          { id: "melhorias", label: "Melhorias dos agentes" },
                        ] as const
                      ).map((t) => (
                        <button
                          className={`${styles.waitingTabBtn} ${
                            waitingTab === t.id ? styles.waitingTabBtnActive : ""
                          }`}
                          key={t.id}
                          onClick={() => setWaitingTab(t.id)}
                          type="button"
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>

                    {/* Filtered Pending List or Dashed Empty State */}
                    {(() => {
                      const visibleDrafts = drafts.filter((d) => {
                        if (
                          waitingBotFilter !== "all" &&
                          d.botId !== waitingBotFilter
                        ) {
                          return false;
                        }
                        if (waitingTab === "respostas") {
                          return d.status === "ajuste";
                        }
                        if (waitingTab === "aprovacoes") {
                          return d.status === "pendente";
                        }
                        if (waitingTab === "melhorias") {
                          return false;
                        }
                        return d.status !== "descartado";
                      });

                      if (visibleDrafts.length === 0) {
                        return (
                          <div className={styles.waitingEmptyBox}>
                            <div className={styles.waitingEmptyIcon}>✓</div>
                            <strong>Nada esperando por você</strong>
                            <p>
                              Quando um agente precisar de uma resposta, de uma
                              aprovação ou da sua revisão, o pedido aparece
                              aqui.
                            </p>
                          </div>
                        );
                      }

                      return (
                        <div className={styles.waitingList}>
                          {visibleDrafts.map((draft) => (
                            <article
                              className={styles.waitingRow}
                              key={draft.id}
                            >
                              <div className={styles.waitingRowLeft}>
                                <BotAvatar size={28} tone={draft.botTone} />
                                <div>
                                  <strong>{draft.title}</strong>
                                  <span>
                                    Agente {draft.botName} · {draft.targetQueue} ·{" "}
                                    {draft.createdAt}
                                  </span>
                                </div>
                              </div>
                              <div className={styles.waitingRowRight}>
                                <span
                                  className={`${styles.statusPill} ${
                                    styles[`st_${draft.status}`]
                                  }`}
                                >
                                  {REVIEW_STATUS_LABELS[draft.status]}
                                </span>
                                <button
                                  className={styles.outlineBtn}
                                  onClick={() => selectDrawerDraft(draft.id)}
                                  type="button"
                                >
                                  Revisar
                                </button>
                              </div>
                            </article>
                          ))}
                        </div>
                      );
                    })()}
                  </div>
                </div>
              ) : sidebarView === "rotinas" ? (
                <RoutinesView
                  bots={bots}
                  onDeleteRoutine={(id) => {
                    const nextRoutines = routines.filter((r) => r.id !== id);
                    setRoutines(nextRoutines);
                    syncCatalogToApi(bots, skills, nextRoutines);
                  }}
                  onRunRoutine={(routine) => {
                    void handleRunRoutine(routine);
                  }}
                  onSaveRoutine={handleSaveRoutine}
                  onToggleRoutine={(id) => {
                    const nextRoutines = routines.map((r) =>
                      r.id === id ? { ...r, active: !r.active } : r
                    );
                    setRoutines(nextRoutines);
                    syncCatalogToApi(bots, skills, nextRoutines);
                  }}
                  routines={routines}
                />
              ) : sidebarView === "skills" ? (
                <SkillsView
                  bots={bots}
                  onDeletePermanentSkill={(id) =>
                    setTrashedSkills((prev) => prev.filter((s) => s.id !== id))
                  }
                  onRestoreSkill={(id) => {
                    const target = trashedSkills.find((s) => s.id === id);
                    if (!target) return;
                    const nextSkills = [target, ...skills];
                    setTrashedSkills((prev) => prev.filter((s) => s.id !== id));
                    setSkills(nextSkills);
                    syncCatalogToApi(bots, nextSkills, routines);
                  }}
                  onSaveSkill={handleSaveSkill}
                  onTrashSkill={(id) => {
                    const target = skills.find((s) => s.id === id);
                    if (!target) return;
                    const nextSkills = skills.filter((s) => s.id !== id);
                    setSkills(nextSkills);
                    setTrashedSkills((prev) => [target, ...prev]);
                    syncCatalogToApi(bots, nextSkills, routines);
                  }}
                  skills={skills}
                  trashedSkills={trashedSkills}
                />
              ) : (
                <ConnectorsDirectory
                  connectors={connectors}
                  onSyncConnectedIds={(connectedIds) => {
                    const idSet = new Set(connectedIds);
                    setConnectors((prev) =>
                      prev.map((c) => ({
                        ...c,
                        connected: idSet.has(c.id),
                      }))
                    );
                  }}
                />
              )}
            </main>
          </>
        )}
      </div>

      {/* Slide-Over Drawer: Human Draft Review */}
      {activeDrawerDraft ? (
        <div
          aria-modal="true"
          className={styles.drawerOverlay}
          onClick={() => selectDrawerDraft(null)}
          role="dialog"
        >
          <div
            className={styles.drawerPanel}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.drawerHeader}>
              <div>
                <span className={styles.drawerEyebrow}>
                  REVISÃO HUMANA · AGENTE {activeDrawerDraft.botName.toUpperCase()}
                </span>
                <h3>{activeDrawerDraft.title}</h3>
              </div>
              <button
                aria-label="Fechar revisão"
                className={styles.headerIconBtn}
                onClick={() => selectDrawerDraft(null)}
                type="button"
              >
                ✕
              </button>
            </div>

            <div className={styles.drawerBody}>
              <span
                className={`${styles.statusPill} ${
                  styles[`st_${activeDrawerDraft.status}`]
                }`}
              >
                {REVIEW_STATUS_LABELS[activeDrawerDraft.status]}
              </span>

              <label className={styles.drawerField}>
                Título
                <input
                  onChange={(e) =>
                    updateDraft(activeDrawerDraft.id, { title: e.target.value })
                  }
                  type="text"
                  value={activeDrawerDraft.title}
                />
              </label>

              <label className={styles.drawerField}>
                Fila sugerida
                <input
                  onChange={(e) =>
                    updateDraft(activeDrawerDraft.id, {
                      targetQueue: e.target.value,
                    })
                  }
                  type="text"
                  value={activeDrawerDraft.targetQueue}
                />
              </label>

              <div className={styles.drawerModeSection}>
                <div
                  aria-label="Modo de visualização do rascunho"
                  className={styles.drawerSegmented}
                  role="tablist"
                >
                  <button
                    aria-selected={drawerMode === "edit"}
                    className={`${styles.drawerSegmentBtn} ${
                      drawerMode === "edit" ? styles.drawerSegmentActive : ""
                    }`}
                    onClick={() => setDrawerMode("edit")}
                    role="tab"
                    type="button"
                  >
                    Editar texto
                  </button>
                  <button
                    aria-selected={drawerMode === "diff"}
                    className={`${styles.drawerSegmentBtn} ${
                      drawerMode === "diff" ? styles.drawerSegmentActive : ""
                    }`}
                    onClick={() => setDrawerMode("diff")}
                    role="tab"
                    type="button"
                  >
                    <span>Comparar alterações</span>
                    {activeDrawerDraft.body !==
                    (activeDrawerDraft.originalBody ??
                      activeDrawerDraft.body) ? (
                      <span
                        aria-hidden="true"
                        className={styles.drawerSegmentDot}
                      />
                    ) : null}
                  </button>
                </div>

                {drawerMode === "edit" ? (
                  <label className={styles.drawerField}>
                    Rascunho editável
                    <textarea
                      onChange={(e) =>
                        updateDraft(activeDrawerDraft.id, {
                          body: e.target.value,
                        })
                      }
                      rows={10}
                      value={activeDrawerDraft.body}
                    />
                  </label>
                ) : (
                  <DraftDiffPanel
                    currentText={activeDrawerDraft.body}
                    originalText={
                      activeDrawerDraft.originalBody ?? activeDrawerDraft.body
                    }
                  />
                )}
              </div>

              <label className={styles.drawerReviewNoteField}>
                Nota da revisão humana (opcional)
                <input
                  onChange={(e) =>
                    updateDraft(activeDrawerDraft.id, {
                      reviewNote: e.target.value,
                    })
                  }
                  placeholder="Ex.: Registrar observação ou ajuste para o encaminhamento..."
                  type="text"
                  value={activeDrawerDraft.reviewNote ?? ""}
                />
              </label>

              <div className={styles.drawerSources}>
                <span>Fontes citadas:</span>
                <div className={styles.sourcesLine}>
                  {activeDrawerDraft.sources.map((src) => (
                    <span className={styles.sourceTag} key={src.code}>
                      {src.code} · {src.title}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {drawerExportNotice ? (
              <div className={styles.drawerExportNotice} role="status">
                <span>{drawerExportNotice}</span>
                <button
                  aria-label="Fechar aviso"
                  className={styles.drawerNoticeClose}
                  onClick={() => setDrawerExportNotice(null)}
                  type="button"
                >
                  ✕
                </button>
              </div>
            ) : null}

            <div className={styles.drawerFooter}>
              <div className={styles.drawerExportRow}>
                <button
                  className={styles.exportDrawerBtn}
                  disabled={exportingFormat !== null}
                  onClick={() =>
                    void handleExportDraft(activeDrawerDraft, "docx")
                  }
                  type="button"
                >
                  {exportingFormat === "docx"
                    ? "Exportando..."
                    : "↓ Word (.docx)"}
                </button>
                <button
                  className={styles.exportDrawerBtn}
                  disabled={exportingFormat !== null}
                  onClick={() =>
                    void handleExportDraft(activeDrawerDraft, "md")
                  }
                  type="button"
                >
                  {exportingFormat === "md"
                    ? "Exportando..."
                    : "↓ Markdown (.md)"}
                </button>
              </div>
              <div className={styles.drawerActionsRow}>
                <button
                  className={styles.primaryDrawerBtn}
                  onClick={() =>
                    handleReviewDecision(activeDrawerDraft, "aprovado")
                  }
                  type="button"
                >
                  Aprovar para uso manual
                </button>
                <button
                  className={styles.outlineBtn}
                  onClick={() =>
                    handleReviewDecision(activeDrawerDraft, "ajuste")
                  }
                  type="button"
                >
                  Solicitar ajuste
                </button>
                <button
                  className={styles.dangerOutlineBtn}
                  onClick={() =>
                    updateDraft(activeDrawerDraft.id, {
                      status: "descartado",
                      body: "",
                    })
                  }
                  type="button"
                >
                  Descartar
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Centered Modal: Todos os bots (matches reference Ver todos modal) */}
      {allBotsModalOpen ? (
        <div
          aria-modal="true"
          className={styles.allBotsOverlay}
          onClick={() => setAllBotsModalOpen(false)}
          role="dialog"
        >
          <div
            className={styles.allBotsModal}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.allBotsHeader}>
              <div className={styles.allBotsHeaderLeft}>
                <BotAvatar size={28} tone="purple" />
                <div>
                  <h3>Todos os agentes</h3>
                  <span>Escolha um dos agentes que você pode usar.</span>
                </div>
              </div>
              <button
                aria-label="Fechar"
                className={styles.headerIconBtn}
                onClick={() => setAllBotsModalOpen(false)}
                type="button"
              >
                ✕
              </button>
            </div>

            <div className={styles.allBotsTabs}>
              <button
                className={`${styles.allBotsTabBtn} ${
                  allBotsTab === "ativos" ? styles.allBotsTabActive : ""
                }`}
                onClick={() => setAllBotsTab("ativos")}
                type="button"
              >
                Ativos
              </button>
              <button
                className={`${styles.allBotsTabBtn} ${
                  allBotsTab === "arquivados" ? styles.allBotsTabActive : ""
                }`}
                onClick={() => setAllBotsTab("arquivados")}
                type="button"
              >
                Arquivados
              </button>
              <button
                className={`${styles.allBotsTabBtn} ${
                  allBotsTab === "excluidos" ? styles.allBotsTabActive : ""
                }`}
                onClick={() => setAllBotsTab("excluidos")}
                type="button"
              >
                Excluídos{trashedBots.length > 0 ? ` (${trashedBots.length})` : ""}
              </button>
            </div>

            <input
              aria-label="Buscar agente"
              autoFocus
              className={styles.allBotsSearch}
              onChange={(e) => setAllBotsSearch(e.target.value)}
              placeholder="Buscar agente"
              type="search"
              value={allBotsSearch}
            />

            <div className={styles.allBotsList}>
              {allBotsTab === "excluidos" ? (
                trashedBots.filter((entry) =>
                  entry.bot.name
                    .toLowerCase()
                    .includes(allBotsSearch.trim().toLowerCase())
                ).length === 0 ? (
                  <p className={styles.trashEmptyHint}>
                    Nenhum agente na lixeira. Agentes excluídos ficam
                    disponíveis para restauração por até 30 dias.
                  </p>
                ) : (
                  trashedBots
                    .filter((entry) =>
                      entry.bot.name
                        .toLowerCase()
                        .includes(allBotsSearch.trim().toLowerCase())
                    )
                    .map((entry) => {
                      const daysLeft = Math.max(
                        1,
                        Math.ceil(
                          (TRASH_RETENTION_MS -
                            (Date.now() - new Date(entry.deletedAt).getTime())) /
                            (24 * 60 * 60 * 1000)
                        )
                      );
                      return (
                        <div className={styles.allBotsRow} key={entry.bot.id}>
                          <div className={styles.allBotsSelectBtn}>
                            <BotAvatar size={28} tone={entry.bot.tone} />
                            <div className={styles.trashedBotMeta}>
                              <strong>{entry.bot.name}</strong>
                              <small>Expira em {daysLeft}d</small>
                            </div>
                          </div>
                          <div className={styles.trashedBotActions}>
                            <button
                              className={styles.outlineBtn}
                              onClick={() => handleRestoreBot(entry.bot.id)}
                              type="button"
                            >
                              Restaurar
                            </button>
                            <button
                              className={styles.dangerOutlineBtn}
                              onClick={() =>
                                handlePermanentDeleteBot(entry.bot.id)
                              }
                              type="button"
                            >
                              Excluir
                            </button>
                          </div>
                        </div>
                      );
                    })
                )
              ) : (
                bots
                  .filter((b) =>
                    allBotsTab === "ativos"
                      ? b.status === "ativo"
                      : b.status === "pausado"
                  )
                  .filter((b) =>
                    b.name
                      .toLowerCase()
                      .includes(allBotsSearch.trim().toLowerCase())
                  )
                  .map((b) => (
                    <div className={styles.allBotsRow} key={b.id}>
                      <button
                        className={styles.allBotsSelectBtn}
                        onClick={() => {
                          setSelectedBotId(b.id);
                          setSidebarView("chat");
                          setAllBotsModalOpen(false);
                        }}
                        type="button"
                      >
                        <BotAvatar size={28} tone={b.tone} />
                        <strong>{b.name}</strong>
                      </button>
                      <button
                        className={styles.outlineBtn}
                        onClick={() => {
                          setAllBotsModalOpen(false);
                          setEditingBotTarget(b);
                          setBotEditorOpen(true);
                        }}
                        type="button"
                      >
                        Configurar
                      </button>
                    </div>
                  ))
              )}
            </div>

            <div className={styles.allBotsFooter}>
              <button
                className={styles.whiteActionBtn}
                onClick={() => {
                  setAllBotsModalOpen(false);
                  setEditingBotTarget(null);
                  setBotEditorOpen(true);
                }}
                type="button"
              >
                + Novo agente
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Floating Popover: Personalizar barra de navegação */}
      {personalizeOpen ? (
        <>
          <div
            aria-hidden="true"
            className={styles.personalizeBackdrop}
            onClick={() => setPersonalizeOpen(false)}
          />
          <div
            aria-label="Personalizar barra de navegação"
            className={styles.personalizePopover}
            role="dialog"
          >
            <div className={styles.personalizeHeader}>
              <h2 className={styles.personalizeTitle}>
                Personalizar barra de navegação
              </h2>
              <button
                aria-label="Fechar"
                className={styles.personalizeClose}
                onClick={() => setPersonalizeOpen(false)}
                type="button"
              >
                ×
              </button>
            </div>

            {(() => {
              const railModules: {
                key: CustomizableRailKey;
                label: string;
                icon: ReactNode;
              }[] = [
                {
                  key: "time",
                  label: "Time",
                  icon: (
                    <svg
                      aria-hidden="true"
                      fill="none"
                      height="16"
                      viewBox="0 0 24 24"
                      width="16"
                    >
                      <path
                        d="M16 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 17.5V19M10 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM20 19v-1.2a3 3 0 0 0-2.3-2.9M15.8 3.3a3.5 3.5 0 0 1 0 6.4"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="1.7"
                      />
                    </svg>
                  ),
                },
                {
                  key: "crm",
                  label: "Filas",
                  icon: (
                    <svg
                      aria-hidden="true"
                      fill="none"
                      height="16"
                      viewBox="0 0 24 24"
                      width="16"
                    >
                      <path
                        d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v7A2.5 2.5 0 0 1 16.5 16H10l-4.5 3.5V16A2.5 2.5 0 0 1 5 13.5v-7Z"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="1.7"
                      />
                    </svg>
                  ),
                },
                {
                  key: "cerebro",
                  label: "Cérebro",
                  icon: (
                    <svg
                      aria-hidden="true"
                      fill="none"
                      height="16"
                      viewBox="0 0 24 24"
                      width="16"
                    >
                      <path
                        d="M12 4.5a3.5 3.5 0 0 0-3.4 2.7A3.2 3.2 0 0 0 6 10.3a3.2 3.2 0 0 0 1 2.4 3.2 3.2 0 0 0 1.4 5.3A3.4 3.4 0 0 0 12 20m0-15.5a3.5 3.5 0 0 1 3.4 2.7 3.2 3.2 0 0 1 2.6 3.1 3.2 3.2 0 0 1-1 2.4 3.2 3.2 0 0 1-1.4 5.3A3.4 3.4 0 0 1 12 20m0-15.5V20"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="1.65"
                      />
                    </svg>
                  ),
                },
              ];
              const inBar = railModules.filter((m) => railVisibility[m.key]);
              const outOfBar = railModules.filter((m) => !railVisibility[m.key]);

              return (
                <>
                  <div className={styles.personalizeGroup}>
                    <span className={styles.personalizeGroupLabel}>
                      Na barra
                    </span>
                    {inBar.length > 0 ? (
                      inBar.map((mod) => (
                        <div className={styles.personalizeRow} key={mod.key}>
                          <span className={styles.personalizeRowLabel}>
                            {mod.icon}
                            <span>{mod.label}</span>
                          </span>
                          <button
                            aria-checked="true"
                            aria-label={`Ocultar ${mod.label} da barra`}
                            className={`${styles.personalizeToggle} ${styles.personalizeToggleOn}`}
                            onClick={() => toggleRailModule(mod.key)}
                            role="switch"
                            type="button"
                          >
                            <span className={styles.personalizeToggleThumb} />
                          </button>
                        </div>
                      ))
                    ) : (
                      <p className={styles.personalizeEmpty}>
                        Nenhum módulo opcional na barra
                      </p>
                    )}
                  </div>

                  <div className={styles.personalizeDivider} />

                  <div className={styles.personalizeGroup}>
                    <span className={styles.personalizeGroupLabel}>
                      Fora da barra
                    </span>
                    {outOfBar.length > 0 ? (
                      outOfBar.map((mod) => (
                        <div className={styles.personalizeRow} key={mod.key}>
                          <span className={styles.personalizeRowLabel}>
                            {mod.icon}
                            <span>{mod.label}</span>
                          </span>
                          <button
                            aria-checked="false"
                            aria-label={`Mostrar ${mod.label} na barra`}
                            className={styles.personalizeToggle}
                            onClick={() => toggleRailModule(mod.key)}
                            role="switch"
                            type="button"
                          >
                            <span className={styles.personalizeToggleThumb} />
                          </button>
                        </div>
                      ))
                    ) : (
                      <p className={styles.personalizeEmpty}>
                        Todos os módulos estão na barra
                      </p>
                    )}
                  </div>
                </>
              );
            })()}
          </div>
        </>
      ) : null}

      {/* Slide-Over Drawer: Create / Configure Bot */}
      {botEditorOpen ? (
        <BotEditorDrawer
          bots={bots}
          connectors={connectors}
          editingBot={editingBotTarget}
          onClose={() => {
            setBotEditorOpen(false);
            setEditingBotTarget(null);
            setOpenGalleryOnEditorMount(false);
          }}
          onDelete={handleDeleteBot}
          onDuplicate={handleDuplicateBot}
          onSave={handleSaveBot}
          openGalleryOnMount={openGalleryOnEditorMount}
          skills={skills}
        />
      ) : null}

      {routineToast ? (
        <div
          aria-live="polite"
          className={styles.routineToast}
          role="status"
        >
          <span aria-hidden="true" className={styles.routineToastDot} />
          <span>{routineToast}</span>
          <button
            aria-label="Fechar notificação"
            className={styles.routineToastClose}
            onClick={() => setRoutineToast(null)}
            type="button"
          >
            ✕
          </button>
        </div>
      ) : null}
    </div>
  );
}
