"use client";

import {
  FormEvent,
  PointerEvent as ReactPointerEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
  WheelEvent as ReactWheelEvent,
} from "react";
import {
  BotConnector,
  BotDefinition,
  BotId,
  BotRoutine,
  BotSkill,
  BotTone,
} from "@/lib/bots-data";
import { BotAvatar } from "@/components/bot-avatar";
import { MarkdownMessage } from "@/components/markdown-message";
import styles from "./squad-org-view.module.css";

type PillarKey =
  | "objetivo"
  | "instrucoes"
  | "conhecimento"
  | "integracoes"
  | "governanca"
  | "rotinas_skills"
  | "compartilhamento";

interface PillarCheck {
  key: PillarKey;
  title: string;
  ready: boolean;
  inlineEditable: boolean;
  summary: string;
  aiPrompt: string;
}

interface BotReadiness {
  pillars: PillarCheck[];
  readyCount: number;
  totalCount: number;
  pendingCount: number;
  missingNames: string[];
}

export interface FloatingCoordinatorMessage {
  id: string;
  sender: "user" | "bot";
  text: string;
  timestamp: string;
  proposedBots?: Array<{
    id: string;
    name: string;
    role: string;
    tone: BotTone;
  }>;
}

export interface BotUsageSummary {
  calls: number;
  tokensEstimated: number;
  sharePct: number;
}

export interface SquadOrgViewProps {
  bots: BotDefinition[];
  routines: BotRoutine[];
  skills: BotSkill[];
  connectors: BotConnector[];
  pendingDraftCount: number;
  botUsageById?: Record<string, BotUsageSummary>;
  coordinatorMessages: FloatingCoordinatorMessage[];
  coordinatorSending: boolean;
  coordinatorStreamingText: string;
  coordinatorStageLabel: string;
  onUpdateBot: (botId: BotId, patch: Partial<BotDefinition>) => void;
  onOpenBotChat: (botId: BotId, prefillPrompt?: string) => void;
  onSendCoordinatorMessage: (prompt: string) => void;
  onExpandCoordinatorChat: () => void;
  onActivateProposedBot?: (botId: string) => void;
  onEditBot: (bot: BotDefinition) => void;
  onCreateBotFromScratch: () => void;
  onOpenGallery: () => void;
  onOpenRoutines: () => void;
  onOpenSkills: () => void;
  onOpenConnectors: () => void;
}

const VISIBILITY_LABELS: Record<
  NonNullable<BotDefinition["visibilityScope"]>,
  string
> = {
  todos_unidade: "Todos da unidade",
  gestores: "Apenas gestores",
  privado: "Somente criador",
};

function evaluateBotReadiness(
  bot: BotDefinition,
  routines: BotRoutine[],
  skills: BotSkill[],
  connectors: BotConnector[]
): BotReadiness {
  const linkedRoutines = routines.filter((r) => r.botId === bot.id);
  const activeRoutines = linkedRoutines.filter((r) => r.active);
  const linkedSkills = skills.filter(
    (s) => bot.skillIds.includes(s.id) || s.linkedBotIds.includes(bot.id)
  );
  const linkedConnectorIds = new Set([
    ...(bot.connectorIds ?? []),
    ...(bot.allowedConnectorIds ?? []),
  ]);
  const linkedConnectorNames = connectors
    .filter((c) => linkedConnectorIds.has(c.id))
    .map((c) => c.name);
  const scopeCount = bot.knowledgeScopes?.length ?? 0;
  const sourceCount = bot.sources?.length ?? 0;
  const visibilityDefined = Boolean(bot.visibilityScope);
  const visibilityLabel = bot.visibilityScope
    ? VISIBILITY_LABELS[bot.visibilityScope]
    : "Todos da unidade (padrão)";
  const quotaLabel =
    typeof bot.monthlyUsageLimitPct === "number" && bot.monthlyUsageLimitPct > 0
      ? `Cota: até ${bot.monthlyUsageLimitPct}%/mês`
      : "Sem limite próprio";

  const pillars: PillarCheck[] = [
    {
      key: "objetivo",
      title: "Objetivo e Escopo",
      ready: bot.summary.trim().length >= 15 && bot.unitScope.trim().length >= 2,
      inlineEditable: true,
      summary:
        bot.summary.trim().length >= 15
          ? `${bot.unitScope || "Unidade"} · ${bot.summary.trim().slice(0, 72)}${bot.summary.trim().length > 72 ? "…" : ""}`
          : "Defina a finalidade e a unidade atendida por este agente.",
      aiPrompt: `Ajude-me a refinar o objetivo e o escopo institucional do agente ${bot.name} (${bot.role}) para a unidade ${bot.unitScope || "atual"}.`,
    },
    {
      key: "instrucoes",
      title: "Instruções e Base Legal",
      ready: bot.instructions.trim().length >= 40,
      inlineEditable: true,
      summary:
        bot.instructions.trim().length >= 40
          ? `${bot.instructions.trim().slice(0, 78)}${bot.instructions.trim().length > 78 ? "…" : ""}`
          : "Falta detalhar o procedimento operacional e a base normativa.",
      aiPrompt: `Revise e proponha melhorias para as instruções operacionais e base legal do agente ${bot.name} (${bot.role}), mantendo linguagem clara e revisão humana.`,
    },
    {
      key: "conhecimento",
      title: "Base de Conhecimento (Cérebro)",
      ready: scopeCount > 0 || sourceCount > 0,
      inlineEditable: true,
      summary:
        scopeCount > 0 || sourceCount > 0
          ? [
              scopeCount > 0
                ? `${scopeCount} ${scopeCount === 1 ? "área" : "áreas"} do Cérebro`
                : null,
              sourceCount > 0
                ? `${sourceCount} ${sourceCount === 1 ? "fonte" : "fontes"} citáveis`
                : null,
            ]
              .filter(Boolean)
              .join(" · ")
          : "Vincule áreas do Cérebro ou documentos oficiais de referência.",
      aiPrompt: `Quais áreas de conhecimento e documentos oficiais devo vincular no Cérebro para o agente ${bot.name} (${bot.role}) responder com citações precisas?`,
    },
    {
      key: "integracoes",
      title: "Integrações e Ferramentas",
      ready: linkedConnectorIds.size > 0,
      inlineEditable: false,
      summary:
        linkedConnectorIds.size > 0
          ? linkedConnectorNames.length > 0
            ? linkedConnectorNames.slice(0, 2).join(", ") +
              (linkedConnectorNames.length > 2
                ? ` +${linkedConnectorNames.length - 2}`
                : "")
            : `${linkedConnectorIds.size} ${linkedConnectorIds.size === 1 ? "conector autorizado" : "conectores autorizados"}`
          : "Nenhuma integração somente leitura vinculada ainda.",
      aiPrompt: `Quais conectores ou ferramentas HTTP somente leitura fazem sentido autorizar para o agente ${bot.name} (${bot.role})?`,
    },
    {
      key: "governanca",
      title: "Limites e Revisão Humana",
      ready: bot.guardrail.trim().length >= 15,
      inlineEditable: true,
      summary:
        bot.guardrail.trim().length >= 15
          ? bot.guardrail.trim().slice(0, 82) +
            (bot.guardrail.trim().length > 82 ? "…" : "")
          : "Defina a regra de trava, minimização LGPD e revisão humana obrigatória.",
      aiPrompt: `Sugira um texto objetivo de limites de atuação, proteção LGPD e revisão humana obrigatória para o agente ${bot.name} (${bot.role}).`,
    },
    {
      key: "rotinas_skills",
      title: "Rotinas, Relatório e Skills",
      ready:
        linkedSkills.length > 0 ||
        linkedRoutines.length > 0 ||
        Boolean(bot.reportSchedule),
      inlineEditable: false,
      summary:
        linkedSkills.length > 0 ||
        linkedRoutines.length > 0 ||
        Boolean(bot.reportSchedule)
          ? [
              linkedSkills.length > 0
                ? `${linkedSkills.length} ${linkedSkills.length === 1 ? "skill" : "skills"}`
                : null,
              linkedRoutines.length > 0
                ? `${activeRoutines.length}/${linkedRoutines.length} ${linkedRoutines.length === 1 ? "rotina ativa" : "rotinas ativas"}`
                : null,
              bot.reportSchedule
                ? `Relatório agendado (${bot.reportSchedule.time})`
                : null,
            ]
              .filter(Boolean)
              .join(" · ")
          : "Atua sob demanda (sem skills, rotina ou relatório agendado).",
      aiPrompt: `Sugira 2 habilidades (Skills) e 1 rotina periódica somente leitura para o agente ${bot.name} (${bot.role}).`,
    },
    {
      key: "compartilhamento",
      title: "Compartilhamento e Cota",
      ready: visibilityDefined,
      inlineEditable: true,
      summary: `${visibilityLabel} · ${quotaLabel}`,
      aiPrompt: `Qual perfil de compartilhamento e limite mensal de uso você recomenda para o agente ${bot.name} (${bot.role})?`,
    },
  ];

  const readyCount = pillars.filter((p) => p.ready).length;
  const missingNames = pillars
    .filter((p) => !p.ready)
    .map((p) => p.title.toLowerCase());

  return {
    pillars,
    readyCount,
    totalCount: pillars.length,
    pendingCount: pillars.length - readyCount,
    missingNames,
  };
}

function ReadinessRing({
  segments,
  size = 78,
}: {
  segments: boolean[];
  size?: number;
}) {
  const strokeWidth = 3.2;
  const radius = (size - strokeWidth * 2) / 2;
  const center = size / 2;
  const circumference = 2 * Math.PI * radius;
  const count = Math.max(segments.length, 1);
  const gap = 5;
  const segmentLength = Math.max(circumference / count - gap, 4);

  return (
    <svg
      aria-hidden="true"
      className={styles.readinessSvg}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      width={size}
    >
      {segments.map((isReady, index) => {
        const rotation =
          -90 + (360 / count) * index + (gap / circumference) * 180;
        return (
          <circle
            className={
              isReady ? styles.ringSegmentDone : styles.ringSegmentPending
            }
            cx={center}
            cy={center}
            fill="none"
            key={index}
            r={radius}
            strokeDasharray={`${segmentLength} ${circumference - segmentLength}`}
            strokeLinecap="round"
            strokeWidth={strokeWidth}
            transform={`rotate(${rotation} ${center} ${center})`}
          />
        );
      })}
    </svg>
  );
}

export function SquadOrgView({
  bots,
  routines,
  skills,
  connectors,
  pendingDraftCount,
  botUsageById = {},
  coordinatorMessages,
  coordinatorSending,
  coordinatorStreamingText,
  coordinatorStageLabel,
  onUpdateBot,
  onOpenBotChat,
  onSendCoordinatorMessage,
  onExpandCoordinatorChat,
  onActivateProposedBot,
  onEditBot,
  onCreateBotFromScratch,
  onOpenGallery,
  onOpenRoutines,
  onOpenSkills,
  onOpenConnectors,
}: SquadOrgViewProps) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [floatingChatOpen, setFloatingChatOpen] = useState(false);
  const [floatingInput, setFloatingInput] = useState("");
  const [editingPillar, setEditingPillar] = useState<PillarKey | null>(null);
  const [statusFilter, setStatusFilter] = useState<
    "todos" | "ativos" | "pendencias" | "pausados"
  >("todos");
  const [unitFilter, setUnitFilter] = useState<string>("todas");
  const [orgSearch, setOrgSearch] = useState<string>("");

  // Inline editor draft fields
  const [draftUnitScope, setDraftUnitScope] = useState("");
  const [draftSummary, setDraftSummary] = useState("");
  const [draftInstructions, setDraftInstructions] = useState("");
  const [draftKnowledgeScopes, setDraftKnowledgeScopes] = useState("");
  const [draftGuardrail, setDraftGuardrail] = useState("");
  const [draftVisibility, setDraftVisibility] =
    useState<NonNullable<BotDefinition["visibilityScope"]>>("todos_unidade");
  const [draftMonthlyLimit, setDraftMonthlyLimit] = useState<string>("");

  const panOriginRef = useRef<{
    x: number;
    y: number;
    panX: number;
    panY: number;
  } | null>(null);
  const floatingEndRef = useRef<HTMLDivElement | null>(null);
  const floatingTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (floatingChatOpen) {
      floatingEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [floatingChatOpen, coordinatorMessages.length, coordinatorStreamingText]);

  const readinessByBot = useMemo(() => {
    const map = new Map<string, BotReadiness>();
    for (const bot of bots) {
      map.set(bot.id, evaluateBotReadiness(bot, routines, skills, connectors));
    }
    return map;
  }, [bots, routines, skills, connectors]);

  const botsWithPending = useMemo(
    () =>
      bots.filter((bot) => (readinessByBot.get(bot.id)?.pendingCount ?? 0) > 0),
    [bots, readinessByBot]
  );

  const distinctUnits = useMemo(() => {
    const units = new Set<string>();
    for (const bot of bots) {
      const unit = bot.unitScope?.trim();
      if (unit) units.add(unit);
    }
    return Array.from(units).sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [bots]);

  const visibleBots = useMemo(() => {
    const query = orgSearch.trim().toLowerCase();
    return bots.filter((bot) => {
      if (statusFilter === "ativos" && bot.status !== "ativo") return false;
      if (statusFilter === "pausados" && bot.status !== "pausado") return false;
      if (
        statusFilter === "pendencias" &&
        (readinessByBot.get(bot.id)?.pendingCount ?? 0) === 0
      ) {
        return false;
      }
      if (unitFilter !== "todas" && bot.unitScope?.trim() !== unitFilter) {
        return false;
      }
      if (query) {
        const hay = `${bot.name} ${bot.role} ${bot.unitScope}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }, [bots, orgSearch, readinessByBot, statusFilter, unitFilter]);

  const coordinatorRingSegments = useMemo(() => {
    if (bots.length === 0) {
      return [true, false, false, false, false, false, false];
    }
    const avgRatio =
      bots.reduce((acc, bot) => {
        const r = readinessByBot.get(bot.id);
        return acc + (r ? r.readyCount / r.totalCount : 0);
      }, 0) / bots.length;
    const filled = Math.max(1, Math.round(avgRatio * 7));
    return Array.from({ length: 7 }, (_, i) => i < filled);
  }, [bots, readinessByBot]);

  const selectedBot =
    selectedNode && selectedNode !== "coordinator"
      ? bots.find((b) => b.id === selectedNode) ?? null
      : null;

  const selectedBotReadiness = selectedBot
    ? readinessByBot.get(selectedBot.id) ?? null
    : null;

  const selectedBotUsage = selectedBot
    ? botUsageById[selectedBot.id] ?? botUsageById[selectedBot.name] ?? null
    : null;

  function clampZoom(next: number): number {
    return Math.min(1.45, Math.max(0.6, Number(next.toFixed(2))));
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    if (target.closest("button, a, input, textarea, select, [data-org-interactive='true']")) {
      return;
    }
    setAddMenuOpen(false);
    setIsPanning(true);
    panOriginRef.current = {
      x: event.clientX,
      y: event.clientY,
      panX: pan.x,
      panY: pan.y,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!isPanning || !panOriginRef.current) return;
    const dx = event.clientX - panOriginRef.current.x;
    const dy = event.clientY - panOriginRef.current.y;
    setPan({
      x: panOriginRef.current.panX + dx,
      y: panOriginRef.current.panY + dy,
    });
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    if (!isPanning) return;
    setIsPanning(false);
    panOriginRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function handleWheel(event: ReactWheelEvent<HTMLDivElement>) {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const delta = event.deltaY > 0 ? -0.08 : 0.08;
    setZoom((current) => clampZoom(current + delta));
  }

  function resetView() {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }

  function openFloatingCoordinator(prefill?: string) {
    setSelectedNode(null);
    setEditingPillar(null);
    setAddMenuOpen(false);
    setFloatingChatOpen(true);
    if (prefill) {
      setFloatingInput(prefill);
    }
    window.setTimeout(() => floatingTextareaRef.current?.focus(), 60);
  }

  function handleFloatingSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = floatingInput.trim();
    if (!trimmed || coordinatorSending) return;
    setFloatingInput("");
    onSendCoordinatorMessage(trimmed);
  }

  function startInlineEdit(bot: BotDefinition, key: PillarKey) {
    if (key === "rotinas_skills") {
      onOpenRoutines();
      return;
    }
    if (key === "integracoes") {
      onEditBot(bot);
      return;
    }
    setDraftUnitScope(bot.unitScope ?? "");
    setDraftSummary(bot.summary ?? "");
    setDraftInstructions(bot.instructions ?? "");
    setDraftKnowledgeScopes((bot.knowledgeScopes ?? []).join(", "));
    setDraftGuardrail(bot.guardrail ?? "");
    setDraftVisibility(bot.visibilityScope ?? "todos_unidade");
    setDraftMonthlyLimit(
      typeof bot.monthlyUsageLimitPct === "number" && bot.monthlyUsageLimitPct > 0
        ? String(bot.monthlyUsageLimitPct)
        : ""
    );
    setEditingPillar(key);
  }

  function saveInlineEdit(event: FormEvent) {
    event.preventDefault();
    if (!selectedBot || !editingPillar) return;

    if (editingPillar === "objetivo") {
      onUpdateBot(selectedBot.id, {
        unitScope: draftUnitScope.trim() || selectedBot.unitScope,
        summary: draftSummary.trim(),
      });
    } else if (editingPillar === "instrucoes") {
      onUpdateBot(selectedBot.id, {
        instructions: draftInstructions.trim(),
      });
    } else if (editingPillar === "conhecimento") {
      const scopes = draftKnowledgeScopes
        .split(/[,\n]+/)
        .map((item) => item.trim())
        .filter(Boolean);
      onUpdateBot(selectedBot.id, { knowledgeScopes: scopes });
    } else if (editingPillar === "governanca") {
      onUpdateBot(selectedBot.id, {
        guardrail: draftGuardrail.trim(),
      });
    } else if (editingPillar === "compartilhamento") {
      const parsedLimit = Number(draftMonthlyLimit);
      const validLimit =
        draftMonthlyLimit.trim() !== "" &&
        Number.isFinite(parsedLimit) &&
        parsedLimit >= 5 &&
        parsedLimit <= 100
          ? Math.round(parsedLimit)
          : null;
      onUpdateBot(selectedBot.id, {
        visibilityScope: draftVisibility,
        monthlyUsageLimitPct: validLimit,
      });
    }

    setEditingPillar(null);
  }

  const subtitleText =
    bots.length === 0
      ? "Adicione seu primeiro agente"
      : botsWithPending.length > 0
        ? `${bots.length} ${bots.length === 1 ? "agente" : "agentes"} na equipe · ${botsWithPending.length} com ficha em andamento`
        : `${bots.length} ${bots.length === 1 ? "agente" : "agentes"} prontos em modo assistido`;

  return (
    <section
      aria-label="Organograma da Minha Equipe"
      className={styles.squadShell}
    >
      {/* Top-left floating header + quick filters */}
      <header className={styles.canvasHeader}>
        <div className={styles.canvasTitleGroup}>
          <h2>Minha Equipe</h2>
          <p>{subtitleText}</p>
        </div>

        <div className={styles.canvasHeaderRight}>
          {bots.length > 0 ? (
            <div
              aria-label="Filtros da equipe"
              className={styles.filterBar}
              data-org-interactive="true"
            >
              {(
                [
                  { id: "todos", label: `Todos (${bots.length})` },
                  { id: "ativos", label: "Ativos" },
                  {
                    id: "pendencias",
                    label: `Pendências (${botsWithPending.length})`,
                  },
                  { id: "pausados", label: "Pausados" },
                ] as const
              ).map((item) => (
                <button
                  className={`${styles.filterChip} ${
                    statusFilter === item.id ? styles.filterChipActive : ""
                  }`}
                  key={item.id}
                  onClick={() => setStatusFilter(item.id)}
                  type="button"
                >
                  {item.label}
                </button>
              ))}

              {distinctUnits.length > 1 ? (
                <select
                  aria-label="Filtrar por unidade"
                  className={styles.filterSelect}
                  onChange={(e) => setUnitFilter(e.target.value)}
                  value={unitFilter}
                >
                  <option value="todas">Todas as unidades</option>
                  {distinctUnits.map((unit) => (
                    <option key={unit} value={unit}>
                      {unit}
                    </option>
                  ))}
                </select>
              ) : null}

              {bots.length >= 4 ? (
                <input
                  aria-label="Buscar agente no organograma"
                  className={styles.filterSearch}
                  onChange={(e) => setOrgSearch(e.target.value)}
                  placeholder="Filtrar agente..."
                  type="search"
                  value={orgSearch}
                />
              ) : null}
            </div>
          ) : null}

          {pendingDraftCount > 0 ? (
            <span className={styles.pendingChip}>
              {pendingDraftCount}{" "}
              {pendingDraftCount === 1
                ? "rascunho aguardando revisão"
                : "rascunhos aguardando revisão"}
            </span>
          ) : null}
        </div>
      </header>

      {/* Interactive dotted pan/zoom canvas */}
      <div
        className={`${styles.canvasViewport} ${isPanning ? styles.canvasViewportGrabbing : ""}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onWheel={handleWheel}
      >
        <div
          className={styles.canvasStage}
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          }}
        >
          {/* Root Coordinator Node */}
          <div className={styles.treeRootWrap}>
            <button
              aria-label="Coordenador — Chefe de Equipe. Clique para ver sugestões da equipe."
              className={`${styles.nodeCard} ${
                selectedNode === "coordinator" ? styles.nodeCardSelected : ""
              }`}
              data-org-interactive="true"
              onClick={() => {
                setAddMenuOpen(false);
                setEditingPillar(null);
                setFloatingChatOpen(false);
                setSelectedNode((curr) =>
                  curr === "coordinator" ? null : "coordinator"
                );
              }}
              type="button"
            >
              <div className={styles.avatarRingWrap}>
                <ReadinessRing segments={coordinatorRingSegments} size={82} />
                <div className={styles.avatarInner}>
                  <BotAvatar animated size={58} tone="purple" />
                </div>
                {bots.length === 0 || botsWithPending.length > 0 ? (
                  <span
                    aria-hidden="true"
                    className={styles.alertBadge}
                    title="Há sugestões para sua equipe"
                  >
                    !
                  </span>
                ) : null}
              </div>
              <strong className={styles.nodeName}>Coordenador</strong>
              <span className={styles.nodeRole}>Chefe de Equipe</span>
              <span className={styles.nodeHint}>
                {bots.length === 0
                  ? "Pronto para montar seu squad"
                  : botsWithPending.length > 0
                    ? `${botsWithPending.length} ${botsWithPending.length === 1 ? "sugestão" : "sugestões"}`
                    : "Equipe configurada"}
              </span>
            </button>
          </div>

          {/* Vertical connector from root to branch rail */}
          <div aria-hidden="true" className={styles.rootConnectorStem} />

          {/* Children row (Agents + Add Agent node) */}
          <div className={styles.childrenRow}>
            {visibleBots.map((bot) => {
              const readiness = readinessByBot.get(bot.id)!;
              const isSelected = selectedNode === bot.id;
              const isSleeping =
                bot.status === "pausado" || readiness.readyCount <= 2;

              return (
                <div className={styles.branchItem} key={bot.id}>
                  <div aria-hidden="true" className={styles.branchStem} />
                  <button
                    aria-label={`${bot.name}, ${bot.role}. ${
                      readiness.pendingCount > 0
                        ? `Faltam ${readiness.pendingCount} pilares: ${readiness.missingNames.join(", ")}.`
                        : "Ficha completa."
                    }`}
                    className={`${styles.nodeCard} ${
                      isSelected ? styles.nodeCardSelected : ""
                    } ${bot.status === "pausado" ? styles.nodeCardPaused : ""}`}
                    data-org-interactive="true"
                    onClick={() => {
                      setAddMenuOpen(false);
                      setEditingPillar(null);
                      setFloatingChatOpen(false);
                      setSelectedNode((curr) => (curr === bot.id ? null : bot.id));
                    }}
                    type="button"
                  >
                    <div className={styles.avatarRingWrap}>
                      <ReadinessRing
                        segments={readiness.pillars.map((p) => p.ready)}
                        size={78}
                      />
                      <div className={styles.avatarInner}>
                        <BotAvatar size={54} tone={bot.tone} />
                      </div>
                      {isSleeping ? (
                        <span
                          aria-hidden="true"
                          className={styles.sleepBadge}
                          title={
                            bot.status === "pausado"
                              ? "Agente pausado"
                              : "Ficha em configuração"
                          }
                        >
                          z z
                        </span>
                      ) : null}
                      {readiness.pendingCount > 0 ? (
                        <span aria-hidden="true" className={styles.alertBadge}>
                          !
                        </span>
                      ) : null}
                    </div>
                    <strong className={styles.nodeName}>{bot.name}</strong>
                    <span className={styles.nodeRole}>{bot.role}</span>
                    <span
                      className={
                        readiness.pendingCount > 0
                          ? styles.nodePendingLabel
                          : styles.nodeReadyLabel
                      }
                    >
                      {bot.status === "pausado"
                        ? "Pausado"
                        : readiness.pendingCount > 0
                          ? `Faltam ${readiness.pendingCount} ${readiness.pendingCount === 1 ? "pilar" : "pilares"}`
                          : "Ficha pronta"}
                    </span>
                  </button>
                </div>
              );
            })}

            {/* Add / Hire Agent dashed node */}
            <div className={`${styles.branchItem} ${styles.branchItemDashed}`}>
              <div
                aria-hidden="true"
                className={`${styles.branchStem} ${styles.branchStemDashed}`}
              />
              <div className={styles.addNodeWrap} data-org-interactive="true">
                <button
                  aria-expanded={addMenuOpen}
                  aria-haspopup="menu"
                  className={styles.addNodeBtn}
                  onClick={() => {
                    setSelectedNode(null);
                    setEditingPillar(null);
                    setAddMenuOpen((open) => !open);
                  }}
                  type="button"
                >
                  <span aria-hidden="true" className={styles.addCircle}>
                    +
                  </span>
                  <strong className={styles.nodeName}>Adicionar</strong>
                  <span className={styles.nodeRole}>Novo agente</span>
                </button>

                {addMenuOpen ? (
                  <div
                    aria-label="Como adicionar um agente"
                    className={styles.addMenuPopover}
                    role="menu"
                  >
                    <button
                      className={styles.addMenuItemPrimary}
                      onClick={() =>
                        openFloatingCoordinator(
                          "Quero criar um novo agente sob medida para minha unidade. Ajude-me a definir objetivo, instruções e limites."
                        )
                      }
                      role="menuitem"
                      type="button"
                    >
                      <span>✨ Criar conversando</span>
                      <small>O Coordenador monta o agente com você</small>
                    </button>
                    <button
                      className={styles.addMenuItem}
                      onClick={() => {
                        setAddMenuOpen(false);
                        onOpenGallery();
                      }}
                      role="menuitem"
                      type="button"
                    >
                      <span>✦ Galeria de Especialistas</span>
                      <small>14 agentes prontos do setor público</small>
                    </button>
                    <button
                      className={styles.addMenuItem}
                      onClick={() => {
                        setAddMenuOpen(false);
                        onCreateBotFromScratch();
                      }}
                      role="menuitem"
                      type="button"
                    >
                      <span>+ Começar do zero</span>
                      <small>Configurar manualmente no editor</small>
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom-left zoom controls */}
      <div
        aria-label="Controles de visualização do organograma"
        className={styles.zoomBar}
        data-org-interactive="true"
      >
        <button
          aria-label="Aproximar"
          className={styles.zoomBtn}
          onClick={() => setZoom((z) => clampZoom(z + 0.12))}
          title="Aproximar"
          type="button"
        >
          +
        </button>
        <button
          aria-label="Afastar"
          className={styles.zoomBtn}
          onClick={() => setZoom((z) => clampZoom(z - 0.12))}
          title="Afastar"
          type="button"
        >
          −
        </button>
        <button
          aria-label="Ver toda a equipe"
          className={styles.zoomBtnReset}
          onClick={resetView}
          title="Ver toda a equipe"
          type="button"
        >
          Ver tudo ({Math.round(zoom * 100)}%)
        </button>
      </div>

      {/* Bottom-right Floating Coordinator Chat or Pill CTA */}
      {floatingChatOpen ? (
        <section
          aria-label="Conversa flutuante com o Coordenador"
          className={styles.floatingChat}
          data-org-interactive="true"
        >
          <header className={styles.floatingChatHeader}>
            <div className={styles.floatingChatTitle}>
              <BotAvatar animated size={26} tone="purple" />
              <div>
                <strong>Coordenador</strong>
                <span>Criação e ajuste ao vivo</span>
              </div>
            </div>
            <div className={styles.floatingChatActions}>
              <button
                aria-label="Abrir em tela cheia"
                className={styles.drawerIconBtn}
                onClick={() => {
                  setFloatingChatOpen(false);
                  onExpandCoordinatorChat();
                }}
                title="Abrir em tela cheia"
                type="button"
              >
                ⤢
              </button>
              <button
                aria-label="Minimizar chat"
                className={styles.drawerCloseBtn}
                onClick={() => setFloatingChatOpen(false)}
                title="Minimizar"
                type="button"
              >
                ✕
              </button>
            </div>
          </header>

          <div className={styles.floatingChatMessages}>
            {coordinatorMessages.length === 0 ? (
              <div className={styles.floatingChatEmpty}>
                <p>
                  Peça para criar um novo agente, montar uma equipe ou revisar
                  instruções — o organograma atualiza ao vivo.
                </p>
                <div className={styles.floatingQuickRow}>
                  <button
                    className={styles.quickLinkChip}
                    onClick={() =>
                      onSendCoordinatorMessage(
                        "Crie um agente especialista em triagem de ofícios e prazos."
                      )
                    }
                    type="button"
                  >
                    + Agente de triagem
                  </button>
                  <button
                    className={styles.quickLinkChip}
                    onClick={() =>
                      onSendCoordinatorMessage(
                        "Monte uma equipe de 2 agentes para licitações e contratos."
                      )
                    }
                    type="button"
                  >
                    + Equipe de licitações
                  </button>
                </div>
              </div>
            ) : (
              coordinatorMessages.slice(-8).map((msg) => (
                <div
                  className={
                    msg.sender === "user"
                      ? styles.floatingMsgUser
                      : styles.floatingMsgBot
                  }
                  key={msg.id}
                >
                  {msg.sender === "bot" ? (
                    <MarkdownMessage content={msg.text} />
                  ) : (
                    <span>{msg.text}</span>
                  )}
                  {msg.sender === "bot" &&
                  msg.proposedBots &&
                  msg.proposedBots.length > 0 &&
                  onActivateProposedBot ? (
                    <div className={styles.floatingProposedList}>
                      {msg.proposedBots.map((pb) => {
                        const alreadyExists = bots.some((b) => b.id === pb.id);
                        return (
                          <div className={styles.floatingProposedRow} key={pb.id}>
                            <div className={styles.floatingProposedMeta}>
                              <BotAvatar size={22} tone={pb.tone} />
                              <div>
                                <strong>{pb.name}</strong>
                                <span>{pb.role}</span>
                              </div>
                            </div>
                            <button
                              className={styles.suggestionActionBtn}
                              disabled={alreadyExists}
                              onClick={() => onActivateProposedBot(pb.id)}
                              type="button"
                            >
                              {alreadyExists ? "✓ Na equipe" : "+ Adicionar"}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              ))
            )}

            {coordinatorSending ? (
              <div className={styles.floatingMsgBot}>
                <small className={styles.floatingStage}>
                  {coordinatorStageLabel || "Preparando resposta..."}
                </small>
                {coordinatorStreamingText ? (
                  <MarkdownMessage content={coordinatorStreamingText} />
                ) : null}
              </div>
            ) : null}
            <div ref={floatingEndRef} />
          </div>

          <form
            className={styles.floatingChatForm}
            onSubmit={handleFloatingSubmit}
          >
            <textarea
              aria-label="Mensagem para o Coordenador"
              className={styles.floatingTextarea}
              disabled={coordinatorSending}
              onChange={(e) => setFloatingInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleFloatingSubmit(e);
                }
              }}
              placeholder="Ex.: Crie um agente para Ouvidoria e LAI..."
              ref={floatingTextareaRef}
              rows={2}
              value={floatingInput}
            />
            <button
              className={styles.floatingSendBtn}
              disabled={coordinatorSending || !floatingInput.trim()}
              type="submit"
            >
              Enviar
            </button>
          </form>
        </section>
      ) : (
        <button
          className={styles.coordinatorFab}
          data-org-interactive="true"
          onClick={() => openFloatingCoordinator()}
          type="button"
        >
          <BotAvatar animated size={28} tone="purple" />
          <span>Conversar com o Coordenador</span>
        </button>
      )}

      {/* Right Slide-Over Drawer: Coordinator Suggestions */}
      {selectedNode === "coordinator" ? (
        <aside
          aria-label="Ficha do Coordenador"
          className={styles.drawer}
          data-org-interactive="true"
        >
          <div className={styles.drawerHeader}>
            <div className={styles.drawerTitleRow}>
              <BotAvatar animated size={38} tone="purple" />
              <div>
                <h3>Coordenador</h3>
                <p>Chefe de Equipe · Assistente Criador</p>
              </div>
            </div>
            <button
              aria-label="Fechar ficha"
              className={styles.drawerCloseBtn}
              onClick={() => setSelectedNode(null)}
              type="button"
            >
              ✕
            </button>
          </div>

          <div className={styles.drawerBody}>
            <div className={styles.drawerInfoBanner}>
              Orquestra a criação de novos especialistas e acompanha a prontidão
              da sua equipe em modo assistido (com revisão humana obrigatória).
            </div>

            <div className={styles.drawerSection}>
              <span className={styles.drawerSectionLabel}>SUGESTÕES</span>

              {botsWithPending.length > 0 ? (
                botsWithPending.slice(0, 4).map((bot) => {
                  const r = readinessByBot.get(bot.id)!;
                  return (
                    <div className={styles.suggestionCard} key={bot.id}>
                      <div className={styles.suggestionMeta}>
                        <BotAvatar size={26} tone={bot.tone} />
                        <div>
                          <strong>Completar ficha de {bot.name}</strong>
                          <span>
                            Faltam {r.pendingCount}{" "}
                            {r.pendingCount === 1 ? "pilar" : "pilares"} (
                            {r.missingNames.slice(0, 2).join(", ")}
                            {r.missingNames.length > 2 ? "…" : ""})
                          </span>
                        </div>
                      </div>
                      <button
                        className={styles.suggestionActionBtn}
                        onClick={() => setSelectedNode(bot.id)}
                        type="button"
                      >
                        Ver ficha
                      </button>
                    </div>
                  );
                })
              ) : bots.length > 0 ? (
                <div className={styles.drawerSuccessBanner}>
                  Todos os agentes da equipe estão com os 7 pilares preenchidos.
                </div>
              ) : null}

              <div className={styles.suggestionCard}>
                <div className={styles.suggestionMeta}>
                  <span aria-hidden="true" className={styles.suggestionIcon}>
                    ✦
                  </span>
                  <div>
                    <strong>Adicionar especialista pronto</strong>
                    <span>
                      Explore 14 agentes configurados para gestão pública,
                      licitações, jurídico, ouvidoria e controle interno.
                    </span>
                  </div>
                </div>
                <button
                  className={styles.suggestionActionBtn}
                  onClick={onOpenGallery}
                  type="button"
                >
                  Galeria
                </button>
              </div>
            </div>
          </div>

          <div className={styles.drawerFooter}>
            <button
              className={styles.drawerPrimaryBtn}
              onClick={() =>
                openFloatingCoordinator(
                  "Analise minha equipe atual e sugira quais agentes ou habilidades faltam para minha unidade."
                )
              }
              type="button"
            >
              Conversar com o Coordenador
            </button>
          </div>
        </aside>
      ) : null}

      {/* Right Slide-Over Drawer: Agent Readiness Sheet ("Ficha do Agente") */}
      {selectedBot && selectedBotReadiness ? (
        <aside
          aria-label={`Ficha de ${selectedBot.name}`}
          className={styles.drawer}
          data-org-interactive="true"
        >
          <div className={styles.drawerHeader}>
            <div className={styles.drawerTitleRow}>
              <div className={styles.drawerAvatarWrap}>
                <ReadinessRing
                  segments={selectedBotReadiness.pillars.map((p) => p.ready)}
                  size={48}
                />
                <div className={styles.drawerAvatarInner}>
                  <BotAvatar size={34} tone={selectedBot.tone} />
                </div>
              </div>
              <div>
                <h3>Ficha de {selectedBot.name}</h3>
                <p>
                  {selectedBot.role} ·{" "}
                  {selectedBot.status === "ativo" ? "Ativo" : "Pausado"}
                </p>
              </div>
            </div>

            <div className={styles.drawerHeaderActions}>
              <button
                aria-label="Todas as configurações"
                className={styles.drawerIconBtn}
                onClick={() => onEditBot(selectedBot)}
                title="Todas as configurações"
                type="button"
              >
                ⚙
              </button>
              <button
                aria-label="Fechar ficha"
                className={styles.drawerCloseBtn}
                onClick={() => {
                  setEditingPillar(null);
                  setSelectedNode(null);
                }}
                type="button"
              >
                ✕
              </button>
            </div>
          </div>

          <div className={styles.drawerBody}>
            {editingPillar ? (
              <form className={styles.inlineEditForm} onSubmit={saveInlineEdit}>
                <div className={styles.inlineEditHeader}>
                  <button
                    className={styles.inlineBackBtn}
                    onClick={() => setEditingPillar(null)}
                    type="button"
                  >
                    ← Voltar à ficha
                  </button>
                  <strong>
                    {
                      selectedBotReadiness.pillars.find(
                        (p) => p.key === editingPillar
                      )?.title
                    }
                  </strong>
                </div>

                {editingPillar === "objetivo" ? (
                  <>
                    <label className={styles.inlineField}>
                      <span>Unidade / Escopo</span>
                      <input
                        className={styles.inlineInput}
                        onChange={(e) => setDraftUnitScope(e.target.value)}
                        placeholder="Ex.: Secretaria de Administração"
                        type="text"
                        value={draftUnitScope}
                      />
                    </label>
                    <label className={styles.inlineField}>
                      <span>Objetivo resumido</span>
                      <textarea
                        className={styles.inlineTextarea}
                        onChange={(e) => setDraftSummary(e.target.value)}
                        placeholder="Descreva em 1 ou 2 frases o que este agente entrega..."
                        rows={4}
                        value={draftSummary}
                      />
                    </label>
                  </>
                ) : null}

                {editingPillar === "instrucoes" ? (
                  <label className={styles.inlineField}>
                    <span>Instruções operacionais e base legal</span>
                    <textarea
                      className={styles.inlineTextarea}
                      onChange={(e) => setDraftInstructions(e.target.value)}
                      placeholder="Informe procedimentos, normas de referência, formato de saída e critérios de triagem..."
                      rows={8}
                      value={draftInstructions}
                    />
                  </label>
                ) : null}

                {editingPillar === "conhecimento" ? (
                  <label className={styles.inlineField}>
                    <span>Áreas do Cérebro (separadas por vírgula)</span>
                    <textarea
                      className={styles.inlineTextarea}
                      onChange={(e) => setDraftKnowledgeScopes(e.target.value)}
                      placeholder="Ex.: Licitações e Contratos, Lei 14.133/2021, Normas internas"
                      rows={4}
                      value={draftKnowledgeScopes}
                    />
                    <small className={styles.inlineHint}>
                      O agente priorizará documentos dessas áreas ao responder.
                    </small>
                  </label>
                ) : null}

                {editingPillar === "governanca" ? (
                  <label className={styles.inlineField}>
                    <span>Limites, LGPD e revisão humana obrigatória</span>
                    <textarea
                      className={styles.inlineTextarea}
                      onChange={(e) => setDraftGuardrail(e.target.value)}
                      placeholder="Ex.: Atuação somente em modo assistido, sem envio externo, anonimizando CPF/dados sensíveis..."
                      rows={5}
                      value={draftGuardrail}
                    />
                  </label>
                ) : null}

                {editingPillar === "compartilhamento" ? (
                  <>
                    <label className={styles.inlineField}>
                      <span>Quem na unidade pode usar este agente</span>
                      <select
                        className={styles.inlineInput}
                        onChange={(e) =>
                          setDraftVisibility(
                            e.target.value as NonNullable<
                              BotDefinition["visibilityScope"]
                            >
                          )
                        }
                        value={draftVisibility}
                      >
                        <option value="todos_unidade">
                          Todos da unidade
                        </option>
                        <option value="gestores">Apenas gestores</option>
                        <option value="privado">Somente criador</option>
                      </select>
                    </label>
                    <label className={styles.inlineField}>
                      <span>Limite mensal de uso (% da cota da unidade)</span>
                      <input
                        className={styles.inlineInput}
                        max={100}
                        min={5}
                        onChange={(e) => setDraftMonthlyLimit(e.target.value)}
                        placeholder="Deixe vazio para sem limite próprio"
                        type="number"
                        value={draftMonthlyLimit}
                      />
                      <small className={styles.inlineHint}>
                        Opcional (5% a 100%). Acompanhe o consumo em
                        Configurações → Observabilidade.
                      </small>
                    </label>
                  </>
                ) : null}

                <div className={styles.inlineEditActions}>
                  <button
                    className={styles.drawerSecondaryBtn}
                    onClick={() => setEditingPillar(null)}
                    type="button"
                  >
                    Cancelar
                  </button>
                  <button className={styles.drawerPrimaryBtn} type="submit">
                    Salvar pilar
                  </button>
                </div>
              </form>
            ) : (
              <>
                <div
                  className={
                    selectedBotReadiness.pendingCount > 0
                      ? styles.drawerWarnBanner
                      : styles.drawerSuccessBanner
                  }
                >
                  {selectedBotReadiness.pendingCount > 0
                    ? `Faltam ${selectedBotReadiness.pendingCount} ${
                        selectedBotReadiness.pendingCount === 1
                          ? "pilar"
                          : "pilares"
                      } para completar a ficha de ${selectedBot.name}.`
                    : `${selectedBot.name} está com todos os ${selectedBotReadiness.totalCount} pilares prontos para atuar em modo assistido.`}
                </div>

                <div className={styles.usageCard}>
                  <div className={styles.usageCardTop}>
                    <span>Consumo real da unidade</span>
                    <strong>
                      {selectedBotUsage
                        ? `${selectedBotUsage.calls} ${selectedBotUsage.calls === 1 ? "chamada" : "chamadas"} · ${selectedBotUsage.sharePct.toFixed(0)}%`
                        : "0 chamadas"}
                    </strong>
                  </div>
                  <div className={styles.usageTrack}>
                    <div
                      className={
                        selectedBot.monthlyUsageLimitPct &&
                        selectedBotUsage &&
                        selectedBotUsage.sharePct >=
                          selectedBot.monthlyUsageLimitPct
                          ? styles.usageFillWarn
                          : styles.usageFillOk
                      }
                      style={{
                        width: `${Math.min(100, Math.max(selectedBotUsage?.sharePct ?? 0, 0))}%`,
                      }}
                    />
                  </div>
                  <small className={styles.usageCaption}>
                    {selectedBotUsage
                      ? `~${selectedBotUsage.tokensEstimated.toLocaleString("pt-BR")} tokens estimados`
                      : "Sem chamadas registradas nesta sessão"}
                    {selectedBot.monthlyUsageLimitPct
                      ? ` · Limite configurado: ${selectedBot.monthlyUsageLimitPct}%`
                      : " · Sem limite próprio"}
                  </small>
                </div>

                <div className={styles.pillarList}>
                  {selectedBotReadiness.pillars.map((pillar) => (
                    <div className={styles.pillarRow} key={pillar.key}>
                      <div className={styles.pillarMain}>
                        <div className={styles.pillarTitleRow}>
                          <span
                            aria-hidden="true"
                            className={
                              pillar.ready
                                ? styles.pillarDotDone
                                : styles.pillarDotPending
                            }
                          />
                          <strong>{pillar.title}</strong>
                          <span
                            className={
                              pillar.ready
                                ? styles.pillarBadgeDone
                                : styles.pillarBadgePending
                            }
                          >
                            {pillar.ready ? "Pronto" : "Pendente"}
                          </span>
                        </div>
                        <p className={styles.pillarSummary}>{pillar.summary}</p>
                      </div>

                      <div className={styles.pillarActions}>
                        <button
                          aria-label={`Ajustar ${pillar.title} com IA`}
                          className={styles.pillarActionBtn}
                          onClick={() =>
                            onOpenBotChat(selectedBot.id, pillar.aiPrompt)
                          }
                          title="Ajustar com IA no chat"
                          type="button"
                        >
                          ✨
                        </button>
                        <button
                          aria-label={`Editar ${pillar.title}`}
                          className={styles.pillarActionBtn}
                          onClick={() =>
                            startInlineEdit(selectedBot, pillar.key)
                          }
                          title={
                            pillar.inlineEditable
                              ? "Editar aqui na ficha"
                              : "Abrir configurações"
                          }
                          type="button"
                        >
                          ✎
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className={styles.quickLinksRow}>
                  <button
                    className={styles.quickLinkChip}
                    onClick={onOpenSkills}
                    type="button"
                  >
                    Gerenciar Skills
                  </button>
                  <button
                    className={styles.quickLinkChip}
                    onClick={onOpenRoutines}
                    type="button"
                  >
                    Rotinas
                  </button>
                  <button
                    className={styles.quickLinkChip}
                    onClick={onOpenConnectors}
                    type="button"
                  >
                    Conectores
                  </button>
                </div>
              </>
            )}
          </div>

          {!editingPillar ? (
            <div className={styles.drawerFooter}>
              <button
                className={styles.drawerSecondaryBtn}
                onClick={() => onEditBot(selectedBot)}
                type="button"
              >
                Todas as configurações
              </button>
              <button
                className={styles.drawerPrimaryBtn}
                onClick={() => onOpenBotChat(selectedBot.id)}
                type="button"
              >
                Abrir chat
              </button>
            </div>
          ) : null}
        </aside>
      ) : null}
    </section>
  );
}
