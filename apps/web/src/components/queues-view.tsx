"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { BotAvatar } from "@/components/bot-avatar";
import { BOTS, BotDefinition, BotId, BotTone, generateBotResponse } from "@/lib/bots-data";
import {
  INITIAL_QUEUE_TICKETS,
  QueueTicket,
  QueueViewId,
  TicketPriority,
  TicketStatus,
} from "@/lib/queues-data";
import styles from "./queues-view.module.css";

interface QueuesViewProps {
  bots?: BotDefinition[];
  sidebarCollapsed: boolean;
  onToggleSidebar: (collapsed: boolean) => void;
  onOpenBotChat: (botId: BotId) => void;
}

const BOT_NAME_MAP: Record<BotId, string> = BOTS.reduce(
  (acc, bot) => {
    acc[bot.id] = bot.name;
    return acc;
  },
  {} as Record<BotId, string>
);

const BOT_TONE_MAP: Record<BotId, BotTone> = BOTS.reduce(
  (acc, bot) => {
    acc[bot.id] = bot.tone;
    return acc;
  },
  {} as Record<BotId, BotTone>
);

const PRIORITY_WEIGHT: Record<TicketPriority, number> = {
  Alta: 3,
  Média: 2,
  Baixa: 1,
};

const STATUS_LABELS: Record<TicketStatus, string> = {
  aguardando: "Para responder",
  esclarecimento: "Requer esclarecimento",
  adiado: "Adiada",
  aprovado: "Aprovada p/ uso manual",
};

type DisplayMode = "lista" | "kanban";

const KANBAN_COLUMNS: {
  status: TicketStatus;
  label: string;
  accent: "purple" | "amber" | "blue" | "green";
}[] = [
  { status: "aguardando", label: "Para responder", accent: "purple" },
  { status: "esclarecimento", label: "Requer esclarecimento", accent: "amber" },
  { status: "adiado", label: "Adiada", accent: "blue" },
  { status: "aprovado", label: "Aprovada p/ uso manual", accent: "green" },
];

const NEXT_STATUS_MAP: Partial<Record<TicketStatus, TicketStatus>> = {
  aguardando: "esclarecimento",
  esclarecimento: "adiado",
  adiado: "aprovado",
};

const SLA_TARGET_MINUTES: Record<TicketPriority, number> = {
  Alta: 120,
  Média: 180,
  Baixa: 240,
};

type SlaState = "ok" | "warn" | "breach" | "done";

interface SlaInfo {
  state: SlaState;
  label: string;
  shortLabel: string;
  targetMinutes: number;
}

function getTicketSla(ticket: QueueTicket): SlaInfo {
  const targetMinutes = SLA_TARGET_MINUTES[ticket.priority];
  if (ticket.status === "aprovado") {
    return {
      state: "done",
      label: "Concluído",
      shortLabel: "Concluído",
      targetMinutes,
    };
  }
  if (ticket.waitMinutes >= targetMinutes) {
    return {
      state: "breach",
      label: "SLA estourado",
      shortLabel: "Estourado",
      targetMinutes,
    };
  }
  if (ticket.waitMinutes >= targetMinutes * 0.7) {
    return {
      state: "warn",
      label: "SLA em atenção",
      shortLabel: "Atenção",
      targetMinutes,
    };
  }
  return {
    state: "ok",
    label: "No prazo",
    shortLabel: "No prazo",
    targetMinutes,
  };
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function buildTicketsCsv(rows: QueueTicket[]): string {
  const header = [
    "Protocolo",
    "Titulo",
    "Unidade",
    "Prioridade",
    "Status",
    "SLA",
    "Agente",
  ];
  const lines = [
    header.join(","),
    ...rows.map((tkt) => {
      const sla = getTicketSla(tkt);
      const slaSummary =
        sla.state === "done"
          ? sla.label
          : `${sla.label} (${tkt.waitLabel})`;
      return [
        tkt.protocol,
        tkt.title,
        tkt.unit,
        tkt.priority,
        STATUS_LABELS[tkt.status],
        slaSummary,
        BOT_NAME_MAP[tkt.suggestedBotId] ?? tkt.suggestedBotId,
      ]
        .map((cell) => escapeCsvCell(String(cell)))
        .join(",");
    }),
  ];
  return `\uFEFF${lines.join("\r\n")}`;
}

function nowTime() {
  return new Date().toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function QueuesView({
  bots = BOTS,
  sidebarCollapsed,
  onToggleSidebar,
  onOpenBotChat,
}: QueuesViewProps) {
  const [tickets, setTickets] = useState<QueueTicket[]>(
    () => INITIAL_QUEUE_TICKETS
  );
  const [displayMode, setDisplayMode] = useState<DisplayMode>("lista");
  const [queueView, setQueueView] = useState<QueueViewId>("responder");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draggingTicketId, setDraggingTicketId] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<TicketStatus | null>(null);
  const [search, setSearch] = useState("");

  // Filter & Sort Popovers
  const [filterOpen, setFilterOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [filterBot, setFilterBot] = useState<"all" | BotId>("all");
  const [filterPriority, setFilterPriority] = useState<"all" | TicketPriority>(
    "all"
  );
  const [sortBy, setSortBy] = useState<"wait_desc" | "wait_asc" | "priority">(
    "wait_desc"
  );

  // Composer & New Demand Modal
  const [noteText, setNoteText] = useState("");
  const [creatingTicket, setCreatingTicket] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newUnit, setNewUnit] = useState("Sec. de Gestão Pública");
  const [newPriority, setNewPriority] = useState<TicketPriority>("Média");
  const [newBotId, setNewBotId] = useState<BotId>("gestao");
  const [newDescription, setNewDescription] = useState("");

  const idCounterRef = useRef(20);
  function nextId(prefix: string) {
    idCounterRef.current += 1;
    return `${prefix}-${idCounterRef.current}`;
  }

  useEffect(() => {
    let cancelled = false;
    fetch("/api/workspace/tickets", { cache: "no-store" })
      .then(async (resp) => {
        if (cancelled || !resp.ok) return;
        const data = (await resp.json()) as { tickets?: QueueTicket[] };
        if (cancelled || !data.tickets || data.tickets.length === 0) return;
        setTickets((prev) => {
          const map = new Map(prev.map((t) => [t.id, t]));
          for (const remote of data.tickets!) {
            map.set(remote.id, remote);
          }
          return Array.from(map.values());
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  function persistTicket(ticket: QueueTicket) {
    void fetch(`/api/workspace/tickets/${ticket.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: ticket }),
    }).catch(() => {});
  }

  const counts = useMemo(() => {
    const responder = tickets.filter(
      (t) => t.status === "aguardando" || t.status === "esclarecimento"
    ).length;
    const semResponsavel = tickets.filter(
      (t) =>
        t.assignee === null &&
        (t.status === "aguardando" || t.status === "esclarecimento")
    ).length;
    const adiadas = tickets.filter((t) => t.status === "adiado").length;
    return {
      responder,
      sem_responsavel: semResponsavel,
      adiadas,
      todas: tickets.length,
    };
  }, [tickets]);

  const visibleTickets = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = tickets.filter((t) => {
      if (
        queueView === "responder" &&
        t.status !== "aguardando" &&
        t.status !== "esclarecimento"
      ) {
        return false;
      }
      if (
        queueView === "sem_responsavel" &&
        (t.assignee !== null ||
          (t.status !== "aguardando" && t.status !== "esclarecimento"))
      ) {
        return false;
      }
      if (queueView === "adiadas" && t.status !== "adiado") {
        return false;
      }
      if (filterBot !== "all" && t.suggestedBotId !== filterBot) return false;
      if (filterPriority !== "all" && t.priority !== filterPriority) return false;
      if (!q) return true;
      return (
        t.protocol.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        t.unit.toLowerCase().includes(q) ||
        t.requester.toLowerCase().includes(q)
      );
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === "wait_desc") return b.waitMinutes - a.waitMinutes;
      if (sortBy === "wait_asc") return a.waitMinutes - b.waitMinutes;
      return PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
    });
  }, [tickets, queueView, search, filterBot, filterPriority, sortBy]);

  const kanbanTickets = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = tickets.filter((t) => {
      if (filterBot !== "all" && t.suggestedBotId !== filterBot) return false;
      if (filterPriority !== "all" && t.priority !== filterPriority) return false;
      if (!q) return true;
      return (
        t.protocol.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        t.unit.toLowerCase().includes(q) ||
        t.requester.toLowerCase().includes(q)
      );
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === "wait_desc") return b.waitMinutes - a.waitMinutes;
      if (sortBy === "wait_asc") return a.waitMinutes - b.waitMinutes;
      return PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
    });
  }, [tickets, search, filterBot, filterPriority, sortBy]);

  const kanbanColumnsMap = useMemo(() => {
    const grouped: Record<TicketStatus, QueueTicket[]> = {
      aguardando: [],
      esclarecimento: [],
      adiado: [],
      aprovado: [],
    };
    for (const tkt of kanbanTickets) {
      grouped[tkt.status].push(tkt);
    }
    return grouped;
  }, [kanbanTickets]);

  const selectedTicket = useMemo(
    () => tickets.find((t) => t.id === selectedId) ?? null,
    [tickets, selectedId]
  );

  function updateTicket(id: string, patch: Partial<QueueTicket>) {
    setTickets((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const updated = { ...item, ...patch };
        persistTicket(updated);
        return updated;
      })
    );
  }

  function handleSendNote(e: FormEvent) {
    e.preventDefault();
    if (!selectedTicket || !noteText.trim()) return;
    const msgId = nextId("msg");
    const text = noteText.trim();
    updateTicket(selectedTicket.id, {
      assignee: selectedTicket.assignee ?? "JO · Coordenação",
      messages: [
        ...selectedTicket.messages,
        {
          id: msgId,
          author: "JO · Servidor",
          role: "servidor",
          time: nowTime(),
          text,
          isInternalNote: true,
        },
      ],
    });
    setNoteText("");
  }

  function handleCreateTicket(e: FormEvent) {
    e.preventDefault();
    const title = newTitle.trim();
    const desc = newDescription.trim();
    if (!title) return;

    const bot = bots.find((b) => b.id === newBotId) ?? bots[0];
    if (!bot) return;
    const ai = generateBotResponse(bot, desc || title);
    const id = nextId("tkt");
    const protoNum = String(idCounterRef.current).padStart(3, "0");

    const created: QueueTicket = {
      id,
      protocol: `PROT-2026-${protoNum}`,
      title,
      unit: newUnit.trim() || "Sec. de Gestão Pública",
      requester: "Registro Interno (Simulado)",
      channel: "Portal Interno",
      priority: newPriority,
      status: ai.confidence === "incerta" ? "esclarecimento" : "aguardando",
      assignee: null,
      waitMinutes: 1,
      waitLabel: "agora",
      suggestedBotId: bot.id,
      suggestedQueue: ai.targetQueue,
      classification: ai.classification,
      uncertain: ai.confidence === "incerta",
      abstentionNote: ai.abstentionNote,
      sources: ai.sources,
      draftText: ai.draftBody,
      messages: [
        {
          id: nextId("m"),
          author: "Registro Interno",
          role: "solicitante",
          time: nowTime(),
          text: desc || title,
        },
        {
          id: nextId("m"),
          author: `Agente ${bot.name}`,
          role: "bot",
          time: nowTime(),
          text: ai.reply,
        },
      ],
    };

    setTickets((prev) => [created, ...prev]);
    persistTicket(created);
    setQueueView("responder");
    setSelectedId(created.id);
    setCreatingTicket(false);
    setNewTitle("");
    setNewDescription("");
  }

  function jumpToQueue(view: QueueViewId) {
    setQueueView(view);
    const firstMatch = tickets.find((t) =>
      view === "sem_responsavel"
        ? t.assignee === null &&
          (t.status === "aguardando" || t.status === "esclarecimento")
        : t.status === "aguardando" || t.status === "esclarecimento"
    );
    if (firstMatch) setSelectedId(firstMatch.id);
  }

  function handleAdvanceStatus(ticket: QueueTicket) {
    const nextStatus = NEXT_STATUS_MAP[ticket.status];
    if (!nextStatus) return;
    updateTicket(ticket.id, {
      status: nextStatus,
      ...(nextStatus === "aprovado"
        ? { assignee: ticket.assignee ?? "JO · Coordenação" }
        : {}),
    });
  }

  function handleExportCsv(rows: QueueTicket[]) {
    if (rows.length === 0) return;
    const csvContent = buildTicketsCsv(rows);
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download =
      displayMode === "kanban"
        ? "filas-kanban-cotegov.csv"
        : `filas-${queueView}-cotegov.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  function switchDisplayMode(mode: DisplayMode) {
    setDisplayMode(mode);
    setFilterOpen(false);
    setSortOpen(false);
    if (mode === "kanban") {
      setSelectedId(null);
    }
  }

  function getSlaPillClass(state: SlaState) {
    if (state === "breach") return styles.slaBreach;
    if (state === "warn") return styles.slaWarn;
    if (state === "done") return styles.slaDone;
    return styles.slaOk;
  }

  const hasActiveFilters = filterBot !== "all" || filterPriority !== "all";
  const selectedSla = selectedTicket ? getTicketSla(selectedTicket) : null;

  return (
    <>
      {/* 1. Wide Queue Sidebar (shown in Lista mode) */}
      {displayMode === "lista" && !sidebarCollapsed ? (
        <aside aria-label="Fila de demandas" className={styles.sidebar}>
          <div className={styles.sidebarHeader}>
            <h1>Filas</h1>
            <div className={styles.sidebarHeaderRight}>
              <div
                aria-label="Modo de visualização"
                className={styles.modeSwitcher}
                role="tablist"
              >
                <button
                  aria-selected={true}
                  className={`${styles.modeTab} ${styles.modeTabActive}`}
                  onClick={() => switchDisplayMode("lista")}
                  role="tab"
                  type="button"
                >
                  Lista
                </button>
                <button
                  aria-selected={false}
                  className={styles.modeTab}
                  onClick={() => switchDisplayMode("kanban")}
                  role="tab"
                  type="button"
                >
                  Kanban
                </button>
              </div>
              <button
                aria-label="Recolher lista de filas"
                className={styles.collapseBtn}
                onClick={() => onToggleSidebar(true)}
                title="Recolher lista"
                type="button"
              >
                «
              </button>
            </div>
          </div>

          {/* 2x2 Queue View Switcher Grid */}
          <div
            aria-label="Visões da caixa de entrada"
            className={styles.viewGrid}
          >
            <button
              className={`${styles.viewTab} ${
                queueView === "responder" ? styles.viewTabActive : ""
              }`}
              onClick={() => setQueueView("responder")}
              type="button"
            >
              <span className={styles.viewTabLabel}>
                <svg aria-hidden="true" fill="none" height="14" viewBox="0 0 24 24" width="14">
                  <path
                    d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v7A2.5 2.5 0 0 1 16.5 16H10l-4.5 3.5V16A2.5 2.5 0 0 1 5 13.5v-7Z"
                    stroke="currentColor"
                    strokeLinejoin="round"
                    strokeWidth="1.7"
                  />
                </svg>
                Para responder
              </span>
              <span className={styles.viewTabCount}>{counts.responder}</span>
            </button>

            <button
              className={`${styles.viewTab} ${
                queueView === "sem_responsavel" ? styles.viewTabActive : ""
              }`}
              onClick={() => setQueueView("sem_responsavel")}
              type="button"
            >
              <span className={styles.viewTabLabel}>
                <svg aria-hidden="true" fill="none" height="14" viewBox="0 0 24 24" width="14">
                  <circle cx="10" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.7" />
                  <path
                    d="M4 19a6 6 0 0 1 12 0M16.5 11l3 3m0-3-3 3"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeWidth="1.7"
                  />
                </svg>
                Sem responsável
              </span>
              <span className={styles.viewTabCount}>
                {counts.sem_responsavel}
              </span>
            </button>

            <button
              className={`${styles.viewTab} ${
                queueView === "adiadas" ? styles.viewTabActive : ""
              }`}
              onClick={() => setQueueView("adiadas")}
              type="button"
            >
              <span className={styles.viewTabLabel}>
                <svg aria-hidden="true" fill="none" height="14" viewBox="0 0 24 24" width="14">
                  <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.7" />
                  <path
                    d="M12 8v4l2.5 1.8"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeWidth="1.7"
                  />
                </svg>
                Adiadas
              </span>
              <span className={styles.viewTabCount}>{counts.adiadas}</span>
            </button>

            <button
              className={`${styles.viewTab} ${
                queueView === "todas" ? styles.viewTabActive : ""
              }`}
              onClick={() => setQueueView("todas")}
              type="button"
            >
              <span className={styles.viewTabLabel}>
                <svg aria-hidden="true" fill="none" height="14" viewBox="0 0 24 24" width="14">
                  <path
                    d="M4 13.5V17a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3.5M4 13.5l2.4-6.4A2 2 0 0 1 8.3 5.8h7.4a2 2 0 0 1 1.9 1.3L20 13.5M4 13.5h5l1.5 2h3l1.5-2h5"
                    stroke="currentColor"
                    strokeLinejoin="round"
                    strokeWidth="1.7"
                  />
                </svg>
                Todas
              </span>
              <span className={styles.viewTabCount}>{counts.todas}</span>
            </button>
          </div>

          {/* Search & Controls Row */}
          <div className={styles.controlsRow}>
            <input
              aria-label="Buscar demandas"
              className={styles.searchInput}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar"
              type="search"
              value={search}
            />

            <button
              aria-label="Nova demanda"
              className={styles.whiteSquareBtn}
              onClick={() => setCreatingTicket(true)}
              title="Registrar nova demanda interna"
              type="button"
            >
              +
            </button>

            <div className={styles.popoverWrap}>
              <button
                aria-label="Filtros"
                className={`${styles.squareIconBtn} ${
                  hasActiveFilters ? styles.squareIconBtnActive : ""
                }`}
                onClick={() => {
                  setFilterOpen((prev) => !prev);
                  setSortOpen(false);
                }}
                title="Filtros"
                type="button"
              >
                <svg aria-hidden="true" fill="none" height="15" viewBox="0 0 24 24" width="15">
                  <path
                    d="M4 7h10M18 7h2M4 12h4M12 12h8M4 17h12M14 5v4M8 10v4M16 15v4"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeWidth="1.7"
                  />
                </svg>
              </button>

              {filterOpen ? (
                <div className={styles.popoverCard}>
                  <div className={styles.popoverTitleRow}>
                    <strong>Filtros</strong>
                    {hasActiveFilters ? (
                      <button
                        className={styles.clearLink}
                        onClick={() => {
                          setFilterBot("all");
                          setFilterPriority("all");
                        }}
                        type="button"
                      >
                        Limpar
                      </button>
                    ) : null}
                  </div>

                  <label className={styles.popoverField}>
                    Agente sugerido
                    <select
                      onChange={(e) =>
                        setFilterBot(e.target.value as "all" | BotId)
                      }
                      value={filterBot}
                    >
                      <option value="all">Todos os agentes</option>
                      {BOTS.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className={styles.popoverField}>
                    Prioridade
                    <select
                      onChange={(e) =>
                        setFilterPriority(
                          e.target.value as "all" | TicketPriority
                        )
                      }
                      value={filterPriority}
                    >
                      <option value="all">Qualquer prioridade</option>
                      <option value="Alta">Alta</option>
                      <option value="Média">Média</option>
                      <option value="Baixa">Baixa</option>
                    </select>
                  </label>
                </div>
              ) : null}
            </div>

            <div className={styles.popoverWrap}>
              <button
                aria-label="Ordenar por"
                className={styles.squareIconBtn}
                onClick={() => {
                  setSortOpen((prev) => !prev);
                  setFilterOpen(false);
                }}
                title="Ordenar por"
                type="button"
              >
                <svg aria-hidden="true" fill="none" height="15" viewBox="0 0 24 24" width="15">
                  <path
                    d="M4 7h11M4 12h8M4 17h5M17 6v12m0 0-3-3m3 3 3-3"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.7"
                  />
                </svg>
              </button>

              {sortOpen ? (
                <div className={styles.popoverCard}>
                  <strong className={styles.popoverHeading}>Ordenar por</strong>
                  <button
                    className={`${styles.sortOption} ${
                      sortBy === "wait_desc" ? styles.sortOptionActive : ""
                    }`}
                    onClick={() => {
                      setSortBy("wait_desc");
                      setSortOpen(false);
                    }}
                    type="button"
                  >
                    Esperando há mais tempo
                  </button>
                  <button
                    className={`${styles.sortOption} ${
                      sortBy === "wait_asc" ? styles.sortOptionActive : ""
                    }`}
                    onClick={() => {
                      setSortBy("wait_asc");
                      setSortOpen(false);
                    }}
                    type="button"
                  >
                    Mais recentes primeiro
                  </button>
                  <button
                    className={`${styles.sortOption} ${
                      sortBy === "priority" ? styles.sortOptionActive : ""
                    }`}
                    onClick={() => {
                      setSortBy("priority");
                      setSortOpen(false);
                    }}
                    type="button"
                  >
                    Maior prioridade primeiro
                  </button>
                </div>
              ) : null}
            </div>
          </div>

          <div className={styles.listToolbarMeta}>
            <span className={styles.listCountLabel}>
              {visibleTickets.length}{" "}
              {visibleTickets.length === 1 ? "demanda" : "demandas"}
            </span>
            <button
              className={styles.exportBtn}
              disabled={visibleTickets.length === 0}
              onClick={() => handleExportCsv(visibleTickets)}
              title="Exportar fila filtrada em CSV (UTF-8)"
              type="button"
            >
              <svg
                aria-hidden="true"
                fill="none"
                height="13"
                viewBox="0 0 24 24"
                width="13"
              >
                <path
                  d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.8"
                />
              </svg>
              Exportar Fila (CSV)
            </button>
          </div>

          <div className={styles.listDivider} />

          {/* Queue List */}
          <div className={styles.ticketList}>
            {visibleTickets.length === 0 ? (
              <div className={styles.emptyList}>
                <div className={styles.emptyIconBox}>
                  <svg aria-hidden="true" fill="none" height="18" viewBox="0 0 24 24" width="18">
                    <path
                      d="M4 13.5V17a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3.5M4 13.5l2.4-6.4A2 2 0 0 1 8.3 5.8h7.4a2 2 0 0 1 1.9 1.3L20 13.5M4 13.5h5l1.5 2h3l1.5-2h5"
                      stroke="currentColor"
                      strokeLinejoin="round"
                      strokeWidth="1.7"
                    />
                  </svg>
                </div>
                <strong>Tudo respondido</strong>
                <p>Não há demandas nesta visão esperando sua equipe.</p>
              </div>
            ) : (
              visibleTickets.map((tkt) => {
                const isSelected = selectedId === tkt.id;
                const sla = getTicketSla(tkt);
                return (
                  <button
                    className={`${styles.ticketRow} ${
                      isSelected ? styles.ticketRowActive : ""
                    }`}
                    key={tkt.id}
                    onClick={() => setSelectedId(tkt.id)}
                    type="button"
                  >
                    <div className={styles.ticketRowTop}>
                      <span className={styles.protocolTag}>{tkt.protocol}</span>
                      <span
                        className={`${styles.slaPill} ${getSlaPillClass(
                          sla.state
                        )}`}
                        title={`${sla.label} · Meta: ${sla.targetMinutes} min`}
                      >
                        <span className={styles.slaDot} />
                        {sla.shortLabel} · {tkt.waitLabel}
                      </span>
                    </div>
                    <strong className={styles.ticketTitle}>{tkt.title}</strong>
                    <p
                      className={styles.ticketSub}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <BotAvatar
                        animated
                        size={20}
                        tone={BOT_TONE_MAP[tkt.suggestedBotId] ?? "purple"}
                      />
                      <span>
                        {tkt.unit} · Agente {BOT_NAME_MAP[tkt.suggestedBotId]}
                      </span>
                    </p>
                    <div className={styles.ticketRowFooter}>
                      <span
                        className={`${styles.priorityPill} ${
                          tkt.priority === "Alta"
                            ? styles.prioHigh
                            : tkt.priority === "Média"
                              ? styles.prioMed
                              : styles.prioLow
                        }`}
                      >
                        {tkt.priority}
                      </span>
                      <span className={styles.assigneeTag}>
                        {tkt.assignee ?? "Sem responsável"}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>
      ) : null}

      {/* 2. Main Inset Canvas */}
      <main className={styles.canvas}>
        {displayMode === "kanban" && !selectedTicket ? (
          <div className={styles.kanbanShell}>
            <div className={styles.kanbanToolbar}>
              <div className={styles.kanbanToolbarLeft}>
                <h1 className={styles.kanbanTitle}>Filas</h1>
                <div
                  aria-label="Modo de visualização"
                  className={styles.modeSwitcher}
                  role="tablist"
                >
                  <button
                    aria-selected={false}
                    className={styles.modeTab}
                    onClick={() => switchDisplayMode("lista")}
                    role="tab"
                    type="button"
                  >
                    Lista
                  </button>
                  <button
                    aria-selected={true}
                    className={`${styles.modeTab} ${styles.modeTabActive}`}
                    onClick={() => switchDisplayMode("kanban")}
                    role="tab"
                    type="button"
                  >
                    Kanban
                  </button>
                </div>
                <span className={styles.kanbanTotalBadge}>
                  {kanbanTickets.length}{" "}
                  {kanbanTickets.length === 1 ? "demanda" : "demandas"}
                </span>
              </div>

              <div className={styles.kanbanToolbarRight}>
                <input
                  aria-label="Buscar demandas no Kanban"
                  className={styles.kanbanSearchInput}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar protocolo, assunto ou unidade"
                  type="search"
                  value={search}
                />

                <div className={styles.popoverWrap}>
                  <button
                    aria-label="Filtros"
                    className={`${styles.squareIconBtn} ${
                      hasActiveFilters ? styles.squareIconBtnActive : ""
                    }`}
                    onClick={() => {
                      setFilterOpen((prev) => !prev);
                      setSortOpen(false);
                    }}
                    title="Filtros"
                    type="button"
                  >
                    <svg
                      aria-hidden="true"
                      fill="none"
                      height="15"
                      viewBox="0 0 24 24"
                      width="15"
                    >
                      <path
                        d="M4 7h10M18 7h2M4 12h4M12 12h8M4 17h12M14 5v4M8 10v4M16 15v4"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeWidth="1.7"
                      />
                    </svg>
                  </button>

                  {filterOpen ? (
                    <div className={styles.popoverCard}>
                      <div className={styles.popoverTitleRow}>
                        <strong>Filtros</strong>
                        {hasActiveFilters ? (
                          <button
                            className={styles.clearLink}
                            onClick={() => {
                              setFilterBot("all");
                              setFilterPriority("all");
                            }}
                            type="button"
                          >
                            Limpar
                          </button>
                        ) : null}
                      </div>

                      <label className={styles.popoverField}>
                        Agente sugerido
                        <select
                          onChange={(e) =>
                            setFilterBot(e.target.value as "all" | BotId)
                          }
                          value={filterBot}
                        >
                          <option value="all">Todos os agentes</option>
                          {BOTS.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className={styles.popoverField}>
                        Prioridade
                        <select
                          onChange={(e) =>
                            setFilterPriority(
                              e.target.value as "all" | TicketPriority
                            )
                          }
                          value={filterPriority}
                        >
                          <option value="all">Qualquer prioridade</option>
                          <option value="Alta">Alta</option>
                          <option value="Média">Média</option>
                          <option value="Baixa">Baixa</option>
                        </select>
                      </label>
                    </div>
                  ) : null}
                </div>

                <div className={styles.popoverWrap}>
                  <button
                    aria-label="Ordenar por"
                    className={styles.squareIconBtn}
                    onClick={() => {
                      setSortOpen((prev) => !prev);
                      setFilterOpen(false);
                    }}
                    title="Ordenar por"
                    type="button"
                  >
                    <svg
                      aria-hidden="true"
                      fill="none"
                      height="15"
                      viewBox="0 0 24 24"
                      width="15"
                    >
                      <path
                        d="M4 7h11M4 12h8M4 17h5M17 6v12m0 0-3-3m3 3 3-3"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="1.7"
                      />
                    </svg>
                  </button>

                  {sortOpen ? (
                    <div className={styles.popoverCard}>
                      <strong className={styles.popoverHeading}>
                        Ordenar por
                      </strong>
                      <button
                        className={`${styles.sortOption} ${
                          sortBy === "wait_desc" ? styles.sortOptionActive : ""
                        }`}
                        onClick={() => {
                          setSortBy("wait_desc");
                          setSortOpen(false);
                        }}
                        type="button"
                      >
                        Esperando há mais tempo
                      </button>
                      <button
                        className={`${styles.sortOption} ${
                          sortBy === "wait_asc" ? styles.sortOptionActive : ""
                        }`}
                        onClick={() => {
                          setSortBy("wait_asc");
                          setSortOpen(false);
                        }}
                        type="button"
                      >
                        Mais recentes primeiro
                      </button>
                      <button
                        className={`${styles.sortOption} ${
                          sortBy === "priority" ? styles.sortOptionActive : ""
                        }`}
                        onClick={() => {
                          setSortBy("priority");
                          setSortOpen(false);
                        }}
                        type="button"
                      >
                        Maior prioridade primeiro
                      </button>
                    </div>
                  ) : null}
                </div>

                <button
                  className={styles.exportToolbarBtn}
                  disabled={kanbanTickets.length === 0}
                  onClick={() => handleExportCsv(kanbanTickets)}
                  title="Exportar fila filtrada em CSV (UTF-8)"
                  type="button"
                >
                  <svg
                    aria-hidden="true"
                    fill="none"
                    height="14"
                    viewBox="0 0 24 24"
                    width="14"
                  >
                    <path
                      d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="1.8"
                    />
                  </svg>
                  Exportar Fila (CSV)
                </button>

                <button
                  className={styles.whitePrimaryBtn}
                  onClick={() => setCreatingTicket(true)}
                  type="button"
                >
                  + Nova demanda
                </button>
              </div>
            </div>

            <div className={styles.kanbanBoard}>
              {KANBAN_COLUMNS.map((col) => {
                const colTickets = kanbanColumnsMap[col.status];
                return (
                  <section
                    aria-label={col.label}
                    className={`${styles.kanbanColumn} ${
                      dragOverStatus === col.status
                        ? styles.kanbanColumnDropTarget
                        : ""
                    }`}
                    key={col.status}
                    onDragOver={(event) => event.preventDefault()}
                    onDragEnter={(event) => {
                      event.preventDefault();
                      setDragOverStatus(col.status);
                    }}
                    onDragLeave={(event) => {
                      if (
                        !event.currentTarget.contains(event.relatedTarget as Node | null)
                      ) {
                        setDragOverStatus(null);
                      }
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      const ticketId =
                        event.dataTransfer.getData("text/plain") || draggingTicketId;
                      const ticket = tickets.find((item) => item.id === ticketId);
                      if (ticket && ticket.status !== col.status) {
                        updateTicket(ticket.id, {
                          status: col.status,
                          ...(col.status === "aprovado"
                            ? { assignee: ticket.assignee ?? "JO · Coordenação" }
                            : {}),
                        });
                      }
                      setDraggingTicketId(null);
                      setDragOverStatus(null);
                    }}
                  >
                    <header className={styles.kanbanColHeader}>
                      <div className={styles.kanbanColTitleWrap}>
                        <span
                          className={`${styles.kanbanColDot} ${
                            col.accent === "purple"
                              ? styles.colDotPurple
                              : col.accent === "amber"
                                ? styles.colDotAmber
                                : col.accent === "blue"
                                  ? styles.colDotBlue
                                  : styles.colDotGreen
                          }`}
                        />
                        <h2>{col.label}</h2>
                      </div>
                      <span className={styles.kanbanColCount}>
                        {colTickets.length}
                      </span>
                    </header>

                    <div className={styles.kanbanColBody}>
                      {colTickets.length === 0 ? (
                        <div className={styles.kanbanEmptyCol}>
                          Sem demandas nesta etapa
                        </div>
                      ) : (
                        colTickets.map((tkt) => {
                          const sla = getTicketSla(tkt);
                          const nextStatus = NEXT_STATUS_MAP[tkt.status];
                          return (
                            <article
                              className={`${styles.kanbanCard} ${
                                draggingTicketId === tkt.id
                                  ? styles.kanbanCardDragging
                                  : ""
                              }`}
                              key={tkt.id}
                              onClick={() => setSelectedId(tkt.id)}
                              draggable
                              onDragStart={(event) => {
                                event.dataTransfer.setData("text/plain", tkt.id);
                                event.dataTransfer.effectAllowed = "move";
                                setDraggingTicketId(tkt.id);
                              }}
                              onDragEnd={() => {
                                setDraggingTicketId(null);
                                setDragOverStatus(null);
                              }}
                            >
                              <div className={styles.kanbanCardTop}>
                                <span className={styles.protocolTag}>
                                  {tkt.protocol}
                                </span>
                                <span
                                  className={`${styles.priorityPill} ${
                                    tkt.priority === "Alta"
                                      ? styles.prioHigh
                                      : tkt.priority === "Média"
                                        ? styles.prioMed
                                        : styles.prioLow
                                  }`}
                                >
                                  {tkt.priority}
                                </span>
                              </div>

                              <button
                                className={styles.kanbanCardTitleBtn}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedId(tkt.id);
                                }}
                                type="button"
                              >
                                {tkt.title}
                              </button>

                              <div className={styles.kanbanCardMeta}>
                                <span className={styles.unitBadge}>
                                  {tkt.unit}
                                </span>
                                <span
                                  className={`${styles.slaPill} ${getSlaPillClass(
                                    sla.state
                                  )}`}
                                  title={`${sla.label} · Meta: ${sla.targetMinutes} min`}
                                >
                                  <span className={styles.slaDot} />
                                  {sla.shortLabel} · {tkt.waitLabel}
                                </span>
                              </div>

                              <div className={styles.kanbanCardFooter}>
                                <span className={styles.kanbanBotChip}>
                                  <BotAvatar
                                    animated
                                    size={20}
                                    tone={
                                      BOT_TONE_MAP[tkt.suggestedBotId] ??
                                      "purple"
                                    }
                                  />
                                  <span>
                                    {BOT_NAME_MAP[tkt.suggestedBotId]}
                                  </span>
                                </span>

                                {nextStatus ? (
                                  <button
                                    className={styles.advanceBtn}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleAdvanceStatus(tkt);
                                    }}
                                    title={`Mover para ${STATUS_LABELS[nextStatus]}`}
                                    type="button"
                                  >
                                    Avançar →
                                  </button>
                                ) : (
                                  <span className={styles.doneBadge}>
                                    ✓ Aprovada
                                  </span>
                                )}
                              </div>
                            </article>
                          );
                        })
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
          </div>
        ) : !selectedTicket ? (
          <div className={styles.idleWrap}>
            {sidebarCollapsed ? (
              <div className={styles.idleFloatingControls}>
                <button
                  className={styles.expandFloatingBtn}
                  onClick={() => onToggleSidebar(false)}
                  type="button"
                >
                  » Mostrar filas
                </button>
                <div
                  aria-label="Modo de visualização"
                  className={styles.modeSwitcher}
                  role="tablist"
                >
                  <button
                    aria-selected={true}
                    className={`${styles.modeTab} ${styles.modeTabActive}`}
                    onClick={() => switchDisplayMode("lista")}
                    role="tab"
                    type="button"
                  >
                    Lista
                  </button>
                  <button
                    aria-selected={false}
                    className={styles.modeTab}
                    onClick={() => switchDisplayMode("kanban")}
                    role="tab"
                    type="button"
                  >
                    Kanban
                  </button>
                </div>
              </div>
            ) : null}

            <div className={styles.idleCenter}>
              <div className={styles.idleIconBox}>
                <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20">
                  <path
                    d="M4 13.5V17a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3.5M4 13.5l2.4-6.4A2 2 0 0 1 8.3 5.8h7.4a2 2 0 0 1 1.9 1.3L20 13.5M4 13.5h5l1.5 2h3l1.5-2h5"
                    stroke="currentColor"
                    strokeLinejoin="round"
                    strokeWidth="1.7"
                  />
                </svg>
              </div>
              <h2>Escolha uma demanda para começar</h2>
              <p>
                Use as visões ao lado para priorizar a triagem ou abra um dos
                resumos abaixo.
              </p>

              <div className={styles.kpiRow}>
                <button
                  className={styles.kpiCard}
                  onClick={() => jumpToQueue("responder")}
                  type="button"
                >
                  <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 24 24" width="16">
                    <path
                      d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v7A2.5 2.5 0 0 1 16.5 16H10l-4.5 3.5V16A2.5 2.5 0 0 1 5 13.5v-7Z"
                      stroke="currentColor"
                      strokeLinejoin="round"
                      strokeWidth="1.7"
                    />
                  </svg>
                  <div>
                    <strong>{counts.responder}</strong>
                    <span>Para responder</span>
                  </div>
                </button>

                <button
                  className={styles.kpiCard}
                  onClick={() => jumpToQueue("sem_responsavel")}
                  type="button"
                >
                  <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 24 24" width="16">
                    <circle cx="10" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.7" />
                    <path
                      d="M4 19a6 6 0 0 1 12 0M16.5 11l3 3m0-3-3 3"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeWidth="1.7"
                    />
                  </svg>
                  <div>
                    <strong>{counts.sem_responsavel}</strong>
                    <span>Sem responsável</span>
                  </div>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className={styles.detailShell}>
            {/* Detail Header */}
            <div className={styles.detailHeader}>
              <div className={styles.detailHeaderLeft}>
                {displayMode === "kanban" ? (
                  <button
                    className={styles.secondaryBtn}
                    onClick={() => setSelectedId(null)}
                    type="button"
                  >
                    ← Voltar ao Kanban
                  </button>
                ) : sidebarCollapsed ? (
                  <button
                    aria-label="Expandir filas"
                    className={styles.squareIconBtn}
                    onClick={() => onToggleSidebar(false)}
                    type="button"
                  >
                    »
                  </button>
                ) : null}
                <div>
                  <div className={styles.detailMetaTop}>
                    <span className={styles.protocolTag}>
                      {selectedTicket.protocol}
                    </span>
                    <span className={styles.statusChip}>
                      {STATUS_LABELS[selectedTicket.status]}
                    </span>
                    {selectedSla ? (
                      <span
                        className={`${styles.slaPill} ${getSlaPillClass(
                          selectedSla.state
                        )}`}
                        title={`${selectedSla.label} · Meta: ${selectedSla.targetMinutes} min`}
                      >
                        <span className={styles.slaDot} />
                        {selectedSla.label} · {selectedTicket.waitLabel}
                      </span>
                    ) : null}
                    <span className={styles.detailUnit}>
                      {selectedTicket.unit} · {selectedTicket.channel}
                    </span>
                  </div>
                  <h2>{selectedTicket.title}</h2>
                </div>
              </div>

              <div className={styles.detailHeaderActions}>
                <select
                  aria-label="Responsável pela demanda"
                  className={styles.assigneeSelect}
                  onChange={(e) =>
                    updateTicket(selectedTicket.id, {
                      assignee: e.target.value || null,
                    })
                  }
                  value={selectedTicket.assignee ?? ""}
                >
                  <option value="">Sem responsável</option>
                  <option value="JO · Coordenação">JO · Coordenação</option>
                  <option value="Equipe de Triagem">Equipe de Triagem</option>
                </select>

                <button
                  className={styles.secondaryBtn}
                  onClick={() =>
                    updateTicket(selectedTicket.id, {
                      status:
                        selectedTicket.status === "adiado"
                          ? "aguardando"
                          : "adiado",
                    })
                  }
                  type="button"
                >
                  {selectedTicket.status === "adiado" ? "Reabrir" : "Adiar"}
                </button>

                <button
                  className={styles.secondaryBtn}
                  onClick={() => onOpenBotChat(selectedTicket.suggestedBotId)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                  type="button"
                >
                  <BotAvatar
                    animated
                    size={20}
                    tone={
                      BOT_TONE_MAP[selectedTicket.suggestedBotId] ?? "purple"
                    }
                  />
                  <span>
                    Agente {BOT_NAME_MAP[selectedTicket.suggestedBotId]} →
                  </span>
                </button>
              </div>
            </div>

            {/* Detail Scroll Body */}
            <div className={styles.detailScroll}>
              <div className={styles.detailInner}>
                {/* Message Thread */}
                <div className={styles.threadList}>
                  {selectedTicket.messages.map((msg) => (
                    <article
                      className={`${styles.msgCard} ${
                        msg.role === "servidor"
                          ? styles.msgServidor
                          : msg.role === "bot"
                            ? styles.msgBot
                            : styles.msgRequester
                      }`}
                      key={msg.id}
                    >
                      <div className={styles.msgHeader}>
                        <strong
                          style={
                            msg.role === "bot"
                              ? {
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 6,
                                }
                              : undefined
                          }
                        >
                          {msg.role === "bot" ? (
                            <BotAvatar
                              animated
                              size={22}
                              tone={
                                BOT_TONE_MAP[selectedTicket.suggestedBotId] ??
                                "purple"
                              }
                            />
                          ) : null}
                          {msg.author}
                        </strong>
                        <span>{msg.time}</span>
                      </div>
                      <p>{msg.text}</p>
                    </article>
                  ))}
                </div>

                {/* Structured Triage & Editable Draft Card */}
                <section className={styles.triageCard}>
                  <div className={styles.triageCardHeader}>
                    <div>
                      <span className={styles.triageEyebrow}>
                        TRIAGEM ASSISTIDA · NÍVEL A0 (REVISÃO HUMANA OBRIGATÓRIA)
                      </span>
                      <h3>{selectedTicket.classification}</h3>
                    </div>
                    <span className={styles.queueBadge}>
                      Fila: {selectedTicket.suggestedQueue}
                    </span>
                  </div>

                  {selectedTicket.abstentionNote ? (
                    <div className={styles.warnBanner}>
                      {selectedTicket.abstentionNote}
                    </div>
                  ) : null}

                  <div className={styles.sourcesRow}>
                    {selectedTicket.sources.map((src) => (
                      <span className={styles.sourceChip} key={src.code}>
                        {src.code} · {src.section}
                      </span>
                    ))}
                  </div>

                  <label className={styles.draftLabel}>
                    Rascunho editável para encaminhamento manual
                    <textarea
                      onChange={(e) =>
                        updateTicket(selectedTicket.id, {
                          draftText: e.target.value,
                        })
                      }
                      rows={5}
                      value={selectedTicket.draftText}
                    />
                  </label>

                  <div className={styles.triageActions}>
                    <button
                      className={styles.whitePrimaryBtn}
                      onClick={() =>
                        updateTicket(selectedTicket.id, {
                          status: "aprovado",
                          assignee: selectedTicket.assignee ?? "JO · Coordenação",
                        })
                      }
                      type="button"
                    >
                      Aprovar para uso manual
                    </button>
                    <button
                      className={styles.secondaryBtn}
                      onClick={() =>
                        updateTicket(selectedTicket.id, {
                          status: "esclarecimento",
                        })
                      }
                      type="button"
                    >
                      Marcar p/ esclarecimento
                    </button>
                  </div>
                </section>
              </div>
            </div>

            {/* Bottom Floating Composer (SquadOS style) */}
            <div className={styles.composerWrap}>
              <form className={styles.composerBox} onSubmit={handleSendNote}>
                <textarea
                  aria-label="Adicionar nota interna ou despacho de revisão"
                  className={styles.composerTextarea}
                  onChange={(e) => setNoteText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleSendNote(e);
                    }
                  }}
                  placeholder="Adicionar nota interna ou registro de revisão humana..."
                  rows={2}
                  value={noteText}
                />
                <div className={styles.composerFooter}>
                  <span className={styles.composerHint}>
                    Registro local · sem envio externo automático
                  </span>
                  <button
                    className={styles.sendSquareBtn}
                    disabled={!noteText.trim()}
                    type="submit"
                  >
                    Enviar
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>

      {/* Modal: Nova Demanda */}
      {creatingTicket ? (
        <div
          aria-modal="true"
          className={styles.modalOverlay}
          onClick={() => setCreatingTicket(false)}
          role="dialog"
        >
          <form
            className={styles.modalCard}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreateTicket}
          >
            <div className={styles.modalHeader}>
              <h3>Nova demanda interna (simulação)</h3>
              <button
                aria-label="Fechar"
                className={styles.collapseBtn}
                onClick={() => setCreatingTicket(false)}
                type="button"
              >
                ✕
              </button>
            </div>

            <div className={styles.modalBody}>
              <label className={styles.modalField}>
                Assunto da solicitação *
                <input
                  autoFocus
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Ex.: Conferência de nota fiscal de manutenção"
                  required
                  type="text"
                  value={newTitle}
                />
              </label>

              <div className={styles.twoCol}>
                <label className={styles.modalField}>
                  Unidade solicitante
                  <input
                    onChange={(e) => setNewUnit(e.target.value)}
                    type="text"
                    value={newUnit}
                  />
                </label>

                <label className={styles.modalField}>
                  Prioridade inicial
                  <select
                    onChange={(e) =>
                      setNewPriority(e.target.value as TicketPriority)
                    }
                    value={newPriority}
                  >
                    <option value="Alta">Alta</option>
                    <option value="Média">Média</option>
                    <option value="Baixa">Baixa</option>
                  </select>
                </label>
              </div>

              <label className={styles.modalField}>
                Agente para triagem preliminar
                <select
                  onChange={(e) => setNewBotId(e.target.value as BotId)}
                  value={newBotId}
                >
                  {bots.map((b) => (
                    <option key={b.id} value={b.id}>
                      Agente {b.name} ({b.role})
                    </option>
                  ))}
                </select>
                {bots.length === 0 ? <small>Nenhum agente instalado ainda — instale em /bots</small> : null}
              </label>

              <label className={styles.modalField}>
                Descrição da demanda (sem dados pessoais)
                <textarea
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Descreva a solicitação para gerar triagem e rascunho..."
                  rows={4}
                  value={newDescription}
                />
              </label>
            </div>

            <div className={styles.modalFooter}>
              <button
                className={styles.secondaryBtn}
                onClick={() => setCreatingTicket(false)}
                type="button"
              >
                Cancelar
              </button>
              <button className={styles.whitePrimaryBtn} type="submit">
                Criar e triar
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </>
  );
}
