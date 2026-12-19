"use client";

import { FormEvent, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  BOTS,
  BotDefinition,
  BotId,
  BotStructuredResponse,
  BotTone,
  generateBotResponse,
} from "@/lib/bots-data";
import { BrainView } from "@/components/brain-view";
import { QueuesView } from "@/components/queues-view";
import { SettingsView } from "@/components/settings-view";
import { TeamView } from "@/components/team-view";
import styles from "./bots-workspace.module.css";

export type RailArea =
  | "bots"
  | "time"
  | "crm"
  | "cerebro"
  | "personalizar"
  | "config";
type SidebarView =
  | "chat"
  | "aguardando"
  | "rotinas"
  | "skills"
  | "conectores"
  | "todos";
type ReviewStatus = "pendente" | "aprovado" | "ajuste" | "descartado";
type FontScale = "normal" | "large";

interface ChatMessage {
  id: string;
  sender: "user" | "bot";
  text: string;
  timestamp: string;
  structured?: BotStructuredResponse;
  showChoices?: boolean;
}

interface PendingDraft {
  id: string;
  botId: BotId;
  botName: string;
  botTone: BotTone;
  title: string;
  targetQueue: string;
  body: string;
  status: ReviewStatus;
  createdAt: string;
  sources: BotStructuredResponse["sources"];
}

function nowTime() {
  return new Date().toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function BotAvatar({
  tone,
  size = 30,
}: {
  tone: BotTone;
  size?: number;
}) {
  const palette: Record<BotTone, { head: string; visor: string; accent: string }> = {
    green: { head: "#e6f8ef", visor: "#1e4d3b", accent: "#34d399" },
    purple: { head: "#f1ecff", visor: "#2f225a", accent: "#a78bfa" },
    blue: { head: "#e6f2ff", visor: "#1c3d66", accent: "#60a5fa" },
    orange: { head: "#fff1e2", visor: "#5c3410", accent: "#fb923c" },
    coral: { head: "#ffe9ec", visor: "#5e1f29", accent: "#fb7185" },
    teal: { head: "#e4f8f8", visor: "#154b4d", accent: "#2dd4bf" },
  };
  const c = palette[tone];

  return (
    <svg
      aria-hidden="true"
      className={styles.botAvatarSvg}
      fill="none"
      height={size}
      viewBox="0 0 36 36"
      width={size}
    >
      <rect fill={c.head} height="22" rx="9" width="24" x="6" y="5" />
      <rect fill={c.visor} height="11" rx="5.5" width="16" x="10" y="10" />
      <circle cx="15" cy="15.5" fill="#ffffff" r="1.8" />
      <circle cx="21" cy="15.5" fill="#ffffff" r="1.8" />
      <path
        d="M16 18.2c1.2 1 2.8 1 4 0"
        stroke={c.accent}
        strokeLinecap="round"
        strokeWidth="1.5"
      />
      <rect fill={c.head} height="6" rx="3" width="10" x="13" y="28" />
      <circle cx="18" cy="3.5" fill={c.accent} r="2" />
    </svg>
  );
}

function createInitialMessages(bot: BotDefinition): ChatMessage[] {
  const exampleResponse = generateBotResponse(bot, bot.initialPrompt);
  return [
    {
      id: `${bot.id}-welcome`,
      sender: "bot",
      text: `Olá! Sou o bot ${bot.name} (${bot.role.toLowerCase()}). ${bot.summary} O que você quer organizar primeiro?`,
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
  ];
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

export function BotsWorkspace({
  initialArea = "bots",
}: {
  initialArea?: RailArea;
} = {}) {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [railArea, setRailArea] = useState<RailArea>(initialArea);
  const [sidebarView, setSidebarView] = useState<SidebarView>("chat");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [selectedBotId, setSelectedBotId] = useState<BotId>("gestao");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [fontScale, setFontScale] = useState<FontScale>("normal");
  const [composerText, setComposerText] = useState("");
  const [drawerDraftId, setDrawerDraftId] = useState<string | null>(null);

  const [messagesByBot, setMessagesByBot] = useState<Record<BotId, ChatMessage[]>>(
    () => ({
      gestao: createInitialMessages(BOTS[0]),
      pregoeiro: createInitialMessages(BOTS[1]),
      fiscal: createInitialMessages(BOTS[2]),
      financeiro: createInitialMessages(BOTS[3]),
      rh: createInitialMessages(BOTS[4]),
      estoque: createInitialMessages(BOTS[5]),
    })
  );

  const [drafts, setDrafts] = useState<PendingDraft[]>(() => createInitialDrafts());
  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const idCounterRef = useRef(1);

  function nextId(prefix: string) {
    idCounterRef.current += 1;
    return `${prefix}-${idCounterRef.current}`;
  }

  const activeBot = useMemo(
    () => BOTS.find((b) => b.id === selectedBotId) ?? BOTS[0],
    [selectedBotId]
  );

  const activeMessages = messagesByBot[selectedBotId];

  const filteredBots = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return BOTS;
    return BOTS.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        b.role.toLowerCase().includes(q) ||
        b.summary.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  const pendingCount = useMemo(
    () => drafts.filter((d) => d.status === "pendente").length,
    [drafts]
  );

  const activeDrawerDraft = useMemo(
    () => drafts.find((d) => d.id === drawerDraftId) ?? null,
    [drafts, drawerDraftId]
  );

  function scrollToLatest() {
    feedEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }

  function sendPrompt(rawText: string) {
    const trimmed = rawText.trim();
    if (!trimmed) return;

    const time = nowTime();
    const structured = generateBotResponse(activeBot, trimmed);
    const newDraftId = nextId("draft");
    const userMsgId = nextId("u");
    const botMsgId = nextId("b");

    setMessagesByBot((prev) => ({
      ...prev,
      [selectedBotId]: [
        ...prev[selectedBotId],
        {
          id: userMsgId,
          sender: "user",
          text: trimmed,
          timestamp: time,
        },
        {
          id: botMsgId,
          sender: "bot",
          text: structured.reply,
          timestamp: time,
          structured,
        },
      ],
    }));

    setDrafts((prev) => [
      {
        id: newDraftId,
        botId: activeBot.id,
        botName: activeBot.name,
        botTone: activeBot.tone,
        title: structured.draftTitle,
        targetQueue: structured.targetQueue,
        body: structured.draftBody,
        status: "pendente",
        createdAt: time,
        sources: structured.sources,
      },
      ...prev,
    ]);

    setComposerText("");
    window.setTimeout(scrollToLatest, 60);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    sendPrompt(composerText);
  }

  function startNewConversation() {
    const freshId = nextId(`${activeBot.id}-fresh`);
    setMessagesByBot((prev) => ({
      ...prev,
      [selectedBotId]: [
        {
          id: freshId,
          sender: "bot",
          text: `Nova conversa iniciada com o bot ${activeBot.name}. Como posso ajudar na triagem ou preparação de rascunhos hoje?`,
          timestamp: nowTime(),
          showChoices: true,
        },
      ],
    }));
    setSidebarView("chat");
  }

  function openDraftForStructured(structured: BotStructuredResponse) {
    const existing = drafts.find(
      (d) => d.botId === activeBot.id && d.title === structured.draftTitle
    );
    if (existing) {
      setDrawerDraftId(existing.id);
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
        status: "pendente",
        createdAt: nowTime(),
        sources: structured.sources,
      },
      ...prev,
    ]);
    setDrawerDraftId(id);
  }

  function updateDraft(
    id: string,
    patch: Partial<Pick<PendingDraft, "title" | "targetQueue" | "body" | "status">>
  ) {
    setDrafts((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  }

  return (
    <div
      className={`${styles.appShell} ${
        theme === "light" ? styles.themeLight : styles.themeDark
      } ${fontScale === "large" ? styles.fontLarge : ""}`}
    >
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

          <button
            aria-label="Notificações"
            className={styles.topIconBtn}
            onClick={() => {
              setRailArea("bots");
              setSidebarView("aguardando");
            }}
            title="Rascunhos aguardando revisão"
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
            {pendingCount > 0 ? <span className={styles.notifDot} /> : null}
          </button>

          <div className={styles.userAvatar} title="Servidor responsável · Modo A0">
            JO
          </div>
        </div>
      </header>

      {/* Main App Body */}
      <div className={styles.body}>
        {/* 1. Far-Left Floating Icon Rail */}
        <nav aria-label="Áreas do HUB" className={styles.rail}>
          <div className={styles.railGroup}>
            <Link className={styles.railItem} href="/">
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
            </Link>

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
              <span>Bots</span>
            </button>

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
          </div>

          <div className={styles.railBottom}>
            <div className={styles.railDivider} />
            <button
              className={`${styles.railItem} ${
                railArea === "personalizar" ? styles.railItemActive : ""
              }`}
              onClick={() => setRailArea("personalizar")}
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
              <span>Ajustes</span>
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
        {railArea === "cerebro" ? (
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
              <aside aria-label="Navegação de Bots" className={styles.sidebar}>
            <div className={styles.sidebarHeader}>
              <div className={styles.sidebarTitleRow}>
                <h1>Bots</h1>
                <span
                  className={styles.infoIcon}
                  title="Ambiente A0: bots sugerem e preparam rascunhos com revisão humana obrigatória"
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

            <nav aria-label="Vistas dos bots" className={styles.viewNav}>
              <button
                className={`${styles.viewNavItem} ${
                  sidebarView === "aguardando" ? styles.viewNavItemActive : ""
                }`}
                onClick={() => {
                  setRailArea("bots");
                  setSidebarView("aguardando");
                }}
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
                  sidebarView === "rotinas" ? styles.viewNavItemActive : ""
                }`}
                onClick={() => {
                  setRailArea("bots");
                  setSidebarView("rotinas");
                }}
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
              </button>

              <button
                className={`${styles.viewNavItem} ${
                  sidebarView === "skills" ? styles.viewNavItemActive : ""
                }`}
                onClick={() => {
                  setRailArea("bots");
                  setSidebarView("skills");
                }}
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
              </button>

              <button
                className={`${styles.viewNavItem} ${
                  sidebarView === "conectores" ? styles.viewNavItemActive : ""
                }`}
                onClick={() => {
                  setRailArea("bots");
                  setSidebarView("conectores");
                }}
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
              </button>
            </nav>

            <div className={styles.sectionHeaderRow}>
              <span className={styles.sectionMicroTitle}>SEUS BOTS</span>
              <button
                aria-label="Buscar bot"
                className={styles.microIconBtn}
                onClick={() => setSearchOpen((prev) => !prev)}
                title="Buscar bot"
                type="button"
              >
                <svg aria-hidden="true" fill="none" height="13" viewBox="0 0 24 24" width="13">
                  <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="2" />
                  <path d="m16 16 4 4" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
                </svg>
              </button>
            </div>

            {searchOpen ? (
              <input
                aria-label="Filtrar bots"
                autoFocus
                className={styles.sidebarSearch}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar bot..."
                type="search"
                value={searchQuery}
              />
            ) : null}

            <div className={styles.botList}>
              {filteredBots.map((bot) => {
                const isActive =
                  railArea === "bots" &&
                  sidebarView === "chat" &&
                  selectedBotId === bot.id;
                return (
                  <button
                    className={`${styles.botRow} ${
                      isActive ? styles.botRowActive : ""
                    }`}
                    key={bot.id}
                    onClick={() => {
                      setRailArea("bots");
                      setSelectedBotId(bot.id);
                      setSidebarView("chat");
                    }}
                    type="button"
                  >
                    <BotAvatar size={30} tone={bot.tone} />
                    <div className={styles.botRowText}>
                      <strong>{bot.name}</strong>
                      <span>{bot.role}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            <button
              className={`${styles.viewAllBtn} ${
                sidebarView === "todos" ? styles.viewNavItemActive : ""
              }`}
              onClick={() => {
                setRailArea("bots");
                setSidebarView("todos");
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
          </aside>
        ) : null}

        {/* 3. Main Inset Workspace Canvas */}
        <main className={styles.canvas}>
          {railArea !== "bots" ? (
            <div className={styles.subViewWrap}>
              <div className={styles.subViewHeader}>
                <div>
                  <h2>Configurações da Organização</h2>
                  <p>
                    Área estrutural do hub Cotegov Agents. Na fase atual de protótipo,
                    a interação principal está ativa na área <strong>Bots</strong>.
                  </p>
                </div>
                <button
                  className={styles.outlineBtn}
                  onClick={() => {
                    setRailArea("bots");
                    setSidebarView("chat");
                  }}
                  type="button"
                >
                  Voltar para Bots
                </button>
              </div>
            </div>
          ) : sidebarView === "chat" ? (
            <>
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
                    <span className={styles.chatSubRole}>{activeBot.role}</span>
                    <span className={styles.onlineRow}>
                      <i /> online · {activeBot.autonomy}
                    </span>
                  </div>
                </div>

                <div className={styles.chatHeaderRight}>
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
                      setFontScale((prev) => (prev === "normal" ? "large" : "normal"))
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

              {/* Message Feed */}
              <div className={styles.feedScroll}>
                <div className={styles.feedInner}>
                  <div className={styles.dateDivider}>
                    <span>Hoje</span>
                  </div>

                  {activeMessages.map((msg) =>
                    msg.sender === "bot" ? (
                      <div className={styles.botMsgRow} key={msg.id}>
                        <div className={styles.botMsgAvatar}>
                          <BotAvatar size={30} tone={activeBot.tone} />
                        </div>

                        <div className={styles.botMsgCol}>
                          <div className={styles.msgMeta}>
                            <span className={styles.msgAuthor}>{activeBot.name}</span>
                            <span className={styles.msgTime}>{msg.timestamp}</span>
                          </div>

                          <div className={styles.botBubble}>
                            <p className={styles.msgParagraph}>{msg.text}</p>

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

                            {msg.structured ? (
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
                                    <span className={styles.sourceTag} key={src.code}>
                                      {src.code} · {src.section}
                                    </span>
                                  ))}
                                </div>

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
                        </div>
                      </div>
                    ) : (
                      <div className={styles.userMsgRow} key={msg.id}>
                        <span className={styles.userTime}>{msg.timestamp}</span>
                        <div className={styles.userBubble}>{msg.text}</div>
                      </div>
                    )
                  )}
                  <div ref={feedEndRef} />
                </div>
              </div>

              {/* Floating Bottom Composer */}
              <div className={styles.composerWrap}>
                <div className={styles.composerInner}>
                  <div aria-hidden="true" className={styles.composerMascot}>
                    <BotAvatar size={40} tone={activeBot.tone} />
                  </div>

                  <form className={styles.composerBox} onSubmit={handleSubmit}>
                    <textarea
                      aria-label={`Mensagem para ${activeBot.name}`}
                      className={styles.composerTextarea}
                      onChange={(e) => setComposerText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          sendPrompt(composerText);
                        }
                      }}
                      placeholder="Digite sua mensagem..."
                      rows={2}
                      value={composerText}
                    />

                    <div className={styles.composerToolbar}>
                      <div className={styles.composerToolsLeft}>
                        <button
                          aria-label="Incluir contexto ou arquivos"
                          className={styles.toolIconBtn}
                          onClick={() =>
                            setComposerText(
                              activeBot.quickPrompts[0]?.prompt ?? ""
                            )
                          }
                          title="Inserir exemplo de contexto"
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
                        disabled={!composerText.trim()}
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
            <div className={styles.subViewWrap}>
              <div className={styles.subViewHeader}>
                <div>
                  <h2>Aguardando você</h2>
                  <p>
                    Rascunhos preparados pelos bots que exigem conferência e decisão
                    humana antes de qualquer uso oficial.
                  </p>
                </div>
              </div>

              <div className={styles.cardsGrid}>
                {drafts.map((draft) => (
                  <article className={styles.hubCard} key={draft.id}>
                    <div className={styles.hubCardTop}>
                      <div className={styles.hubCardBot}>
                        <BotAvatar size={24} tone={draft.botTone} />
                        <span>{draft.botName}</span>
                      </div>
                      <span
                        className={`${styles.statusPill} ${
                          styles[`st_${draft.status}`]
                        }`}
                      >
                        {REVIEW_STATUS_LABELS[draft.status]}
                      </span>
                    </div>
                    <h3>{draft.title}</h3>
                    <p className={styles.hubCardMeta}>{draft.targetQueue}</p>
                    <div className={styles.hubCardActions}>
                      <button
                        className={styles.outlineBtn}
                        onClick={() => setDrawerDraftId(draft.id)}
                        type="button"
                      >
                        Revisar rascunho
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          ) : sidebarView === "todos" ? (
            <div className={styles.subViewWrap}>
              <div className={styles.subViewHeader}>
                <div>
                  <h2>Todos os bots</h2>
                  <p>
                    Equipe de seis bots especialistas em modo A0 (leitura, triagem e
                    preparação de rascunhos).
                  </p>
                </div>
              </div>

              <div className={styles.cardsGrid}>
                {BOTS.map((bot) => (
                  <article className={styles.hubCard} key={bot.id}>
                    <div className={styles.hubCardTop}>
                      <div className={styles.hubCardBot}>
                        <BotAvatar size={28} tone={bot.tone} />
                        <strong>{bot.name}</strong>
                      </div>
                      <span className={styles.onlinePill}>online</span>
                    </div>
                    <p className={styles.hubCardMeta}>{bot.role}</p>
                    <p className={styles.hubCardDesc}>{bot.summary}</p>
                    <div className={styles.hubCardActions}>
                      <button
                        className={styles.outlineBtn}
                        onClick={() => {
                          setSelectedBotId(bot.id);
                          setSidebarView("chat");
                        }}
                        type="button"
                      >
                        Abrir conversa
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          ) : (
            <div className={styles.subViewWrap}>
              <div className={styles.subViewHeader}>
                <div>
                  <h2>
                    {sidebarView === "rotinas"
                      ? "Rotinas"
                      : sidebarView === "skills"
                        ? "Skills"
                        : "Conectores"}
                  </h2>
                  <p>
                    {sidebarView === "rotinas"
                      ? "Nenhuma rotina automática ativa nesta fase — execuções seguem sob demanda e revisão humana."
                      : sidebarView === "skills"
                        ? "Procedimentos versionados para triagem, checklists e minutas serão catalogados na fase de MVP."
                        : "Integrações com portais públicos e sistemas legados permanecem desativadas no modo protótipo."}
                  </p>
                </div>
                <button
                  className={styles.outlineBtn}
                  onClick={() => setSidebarView("chat")}
                  type="button"
                >
                  Voltar à conversa
                </button>
              </div>
            </div>
          )}
        </main>
          </>
        )}
      </div>

      {/* Optional Slide-Over Drawer for Human Draft Review */}
      {activeDrawerDraft ? (
        <div
          aria-modal="true"
          className={styles.drawerOverlay}
          onClick={() => setDrawerDraftId(null)}
          role="dialog"
        >
          <div
            className={styles.drawerPanel}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.drawerHeader}>
              <div>
                <span className={styles.drawerEyebrow}>
                  REVISÃO HUMANA · BOT {activeDrawerDraft.botName.toUpperCase()}
                </span>
                <h3>{activeDrawerDraft.title}</h3>
              </div>
              <button
                aria-label="Fechar revisão"
                className={styles.headerIconBtn}
                onClick={() => setDrawerDraftId(null)}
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

              <label className={styles.drawerField}>
                Rascunho editável
                <textarea
                  onChange={(e) =>
                    updateDraft(activeDrawerDraft.id, { body: e.target.value })
                  }
                  rows={10}
                  value={activeDrawerDraft.body}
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

            <div className={styles.drawerFooter}>
              <button
                className={styles.primaryDrawerBtn}
                onClick={() =>
                  updateDraft(activeDrawerDraft.id, { status: "aprovado" })
                }
                type="button"
              >
                Aprovar para uso manual
              </button>
              <button
                className={styles.outlineBtn}
                onClick={() =>
                  updateDraft(activeDrawerDraft.id, { status: "ajuste" })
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
      ) : null}
    </div>
  );
}
