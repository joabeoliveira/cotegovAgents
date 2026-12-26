"use client";

import { ChangeEvent, FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { BotDefinition, BotId } from "@/lib/bots-data";
import { BotAvatar } from "@/components/bot-avatar";
import { useSpeechInput } from "@/hooks/use-speech-input";
import styles from "./hub-home-view.module.css";

interface HeroScene {
  id: string;
  src: string;
  label: string;
}

const HERO_SCENES: HeroScene[] = [
  {
    id: "morning",
    src: "/images/hub-hero-morning.jpg",
    label: "Gabinete Público · Manhã",
  },
  {
    id: "sunset",
    src: "/images/hub-hero-sunset.jpg",
    label: "Sala de Licitações · Entardecer",
  },
  {
    id: "night",
    src: "/images/hub-hero-night.jpg",
    label: "Coordenação · Turno Noturno",
  },
];

const DEFAULT_PUBLIC_PROMPTS = [
  "Triar solicitação urgente da Secretaria de Saúde e montar minuta de despacho",
  "Consultar referências de pregão no PNCP e listar riscos da Lei 14.133/2021",
  "Criar um novo agente para acompanhar prazos da Ouvidoria e pedidos da LAI",
];

const FIRST_BOT_PROMPTS = [
  "Criar um agente para Ouvidoria e LAI",
  "Criar um agente para Licitações e Contratos",
  "Montar uma equipe de 3 agentes para minha secretaria",
];

interface HubHomeViewProps {
  bots: BotDefinition[];
  pendingCount: number;
  selectedBotId: BotId;
  sidebarCollapsed: boolean;
  userName?: string | null;
  onToggleSidebar: (collapsed: boolean) => void;
  onSelectBot: (botId: BotId) => void;
  onOpenBotChat: (botId: BotId) => void;
  onOpenWaiting: () => void;
  onOpenAllBots: () => void;
  onOpenGallery?: () => void;
  onOpenCreateBot?: () => void;
  onSendFromHome: (
    botId: BotId,
    prompt: string,
    attachment?: { name: string; snippet: string } | null
  ) => void;
}

export function HubHomeView({
  bots,
  pendingCount,
  selectedBotId,
  sidebarCollapsed,
  userName,
  onToggleSidebar,
  onSelectBot,
  onOpenBotChat,
  onOpenWaiting,
  onOpenAllBots,
  onOpenGallery,
  onOpenCreateBot,
  onSendFromHome,
}: HubHomeViewProps) {
  const [sceneIndex, setSceneIndex] = useState(0);
  const [greeting, setGreeting] = useState("Bom dia");
  const [composerText, setComposerText] = useState("");
  const [botPickerOpen, setBotPickerOpen] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [emptyBotTipDismissed, setEmptyBotTipDismissed] = useState(false);
  const [attachedFile, setAttachedFile] = useState<{
    name: string;
    snippet: string;
  } | null>(null);
  const speech = useSpeechInput((text) =>
    setComposerText((current) => `${current}${current ? " " : ""}${text}`)
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeBots = bots.filter((b) => b.status === "ativo");
  const currentBot =
    activeBots.find((b) => b.id === selectedBotId) ?? activeBots[0] ?? bots[0] ?? null;

  const firstName = userName
    ? userName.trim().split(/\s+/)[0]
    : "servidor(a)";

  // Time-of-day greeting (client-only after hydration)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const hour = new Date().getHours();
      if (hour >= 18) setGreeting("Boa noite");
      else if (hour >= 12) setGreeting("Boa tarde");
      else setGreeting("Bom dia");
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // Read onboarding preference only in the browser to keep server and client HTML in sync.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setShowOnboarding(window.localStorage.getItem("cotegov_onboarding_dismissed") !== "1");
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  function dismissOnboarding() {
    window.localStorage.setItem("cotegov_onboarding_dismissed", "1");
    setShowOnboarding(false);
  }

  // Rotating hero banner scenes (respects prefers-reduced-motion)
  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;

    const interval = window.setInterval(() => {
      setSceneIndex((prev) => (prev + 1) % HERO_SCENES.length);
    }, 9000);
    return () => window.clearInterval(interval);
  }, []);

  const suggestions = !currentBot
    ? FIRST_BOT_PROMPTS.map((text) => ({ label: text, prompt: text }))
    : currentBot.quickPrompts && currentBot.quickPrompts.length >= 3
      ? currentBot.quickPrompts.slice(0, 3).map((q) => ({
          label: q.label,
          prompt: q.prompt,
        }))
      : DEFAULT_PUBLIC_PROMPTS.map((text) => ({ label: text, prompt: text }));

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      setAttachedFile({
        name: file.name,
        snippet: content.slice(0, 600),
      });
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  function submitCurrentPrompt() {
    const trimmed = composerText.trim();
    if (!trimmed && !attachedFile) return;
    onSendFromHome(currentBot?.id ?? "gestao", trimmed, attachedFile);
    setComposerText("");
    setAttachedFile(null);
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    submitCurrentPrompt();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submitCurrentPrompt();
    }
  }

  return (
    <>
      {/* Secondary Sidebar — Início */}
      {!sidebarCollapsed ? (
        <aside aria-label="Navegação inicial do HUB" className={styles.sidebar}>
          <div className={styles.sidebarHeader}>
            <h1>Início</h1>
            <button
              aria-label="Recolher barra lateral"
              className={styles.collapseBtn}
              onClick={() => onToggleSidebar(true)}
              title="Recolher barra lateral"
              type="button"
            >
              «
            </button>
          </div>

          <button
            className={styles.waitingBtn}
            onClick={onOpenWaiting}
            type="button"
          >
            <span className={styles.waitingIcon} aria-hidden="true">
              ⏳
            </span>
            <span>Aguardando você</span>
            {pendingCount > 0 ? (
              <span className={styles.countBadge}>{pendingCount}</span>
            ) : null}
          </button>

          <div className={styles.sectionLabel}>AGENTES</div>

          <div className={styles.botList}>
            {activeBots.length === 0 ? (
              <div className={styles.emptyBotSidebar}>
                <p>Nenhum agente instalado ainda</p>
                <button onClick={onOpenGallery ?? onOpenAllBots} type="button">
                  Abrir Galeria
                </button>
                <button onClick={onOpenCreateBot ?? onOpenAllBots} type="button">
                  + Criar agente
                </button>
              </div>
            ) : null}
            {activeBots.slice(0, 6).map((bot) => (
              <button
                className={`${styles.botRow} ${
                  bot.id === currentBot?.id ? styles.botRowActive : ""
                }`}
                key={bot.id}
                onClick={() => onOpenBotChat(bot.id)}
                type="button"
              >
                <BotAvatar size={22} tone={bot.tone} />
                <span className={styles.botRowName}>{bot.name}</span>
              </button>
            ))}

            <button
              className={styles.allBotsBtn}
              onClick={onOpenAllBots}
              type="button"
            >
              <span aria-hidden="true">•••</span>
              <span>Ver todos os agentes</span>
            </button>
          </div>
        </aside>
      ) : null}

      {/* Main Inset Canvas */}
      <main className={styles.canvas}>
        {sidebarCollapsed ? (
          <button
            aria-label="Expandir barra lateral"
            className={styles.expandSidebarBtn}
            onClick={() => onToggleSidebar(false)}
            title="Expandir barra lateral"
            type="button"
          >
            »
          </button>
        ) : null}

        {/* Top Rotating 3D Public-Sector Banner */}
        <div aria-hidden="true" className={styles.heroBanner}>
          {HERO_SCENES.map((scene, idx) => (
            <div
              className={`${styles.heroSlide} ${
                idx === sceneIndex ? styles.heroSlideActive : ""
              }`}
              key={scene.id}
              style={{ backgroundImage: `url(${scene.src})` }}
            />
          ))}
          <div className={styles.heroFadeOverlay} />
        </div>

        {/* Scene Switcher Controls */}
        <div
          aria-label="Alternar cena do cabeçalho"
          className={styles.sceneControls}
          role="group"
        >
          <span className={styles.sceneCaption}>
            {HERO_SCENES[sceneIndex].label}
          </span>
          <div className={styles.sceneDots}>
            {HERO_SCENES.map((scene, idx) => (
              <button
                aria-label={`Mostrar cena: ${scene.label}`}
                aria-pressed={idx === sceneIndex}
                className={`${styles.sceneDot} ${
                  idx === sceneIndex ? styles.sceneDotActive : ""
                }`}
                key={scene.id}
                onClick={() => setSceneIndex(idx)}
                type="button"
              />
            ))}
          </div>
        </div>

        {/* Centered Greeting + Chat Composer + Prompt Suggestions */}
        <div className={styles.centerContent}>
          <div className={styles.mascotWrap}>
            <div className={styles.mascotFloat}>
              {currentBot ? (
                <BotAvatar
                  animated
                  excited={composerText.trim().length > 0}
                  showArms
                  size={84}
                  tone={currentBot.tone}
                />
              ) : (
                <BotAvatar animated size={44} tone="purple" />
              )}
            </div>
          </div>

          <h2 className={styles.greeting}>
            {greeting}, {firstName}
          </h2>
          <p className={styles.subGreeting}>
            {currentBot
              ? "Como posso te ajudar hoje?"
              : "Vamos começar criando um agente para apoiar sua equipe."}
          </p>

          {/* Rounded Chat Composer */}
          <form className={styles.composerCard} onSubmit={handleFormSubmit}>
            {attachedFile ? (
              <div className={styles.attachChip}>
                <span>📎 {attachedFile.name}</span>
                <button
                  aria-label="Remover anexo"
                  onClick={() => setAttachedFile(null)}
                  type="button"
                >
                  ×
                </button>
              </div>
            ) : null}

            <textarea
              aria-label={currentBot ? `Peça algo ao ${currentBot.name}` : "Descreva o agente que deseja criar"}
              className={styles.composerInput}
              onChange={(e) => setComposerText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                currentBot
                  ? `Peça algo ao ${currentBot.name}`
                  : "Peça para criar seu primeiro agente (ex.: Crie um agente para Ouvidoria e LAI)..."
              }
              rows={2}
              value={composerText}
            />

            <input
              accept=".txt,.md,.csv,.json,.pdf,.docx"
              className={styles.hiddenFile}
              onChange={handleFileChange}
              ref={fileInputRef}
              type="file"
            />

            <div className={styles.composerToolbar}>
              <div className={styles.toolbarLeft}>
                <button
                  aria-label="Anexar documento"
                  className={styles.toolIconBtn}
                  onClick={() => fileInputRef.current?.click()}
                  title="Anexar documento (.md, .txt, .csv)"
                  type="button"
                >
                  <svg
                    aria-hidden="true"
                    fill="none"
                    height="17"
                    viewBox="0 0 24 24"
                    width="17"
                  >
                    <path
                      d="m21.4 11.1-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 1 1-2.8-2.8l8.5-8.5"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="1.7"
                    />
                  </svg>
                </button>

                <button
                  aria-label={speech.listening ? "Parar ditado por voz" : "Iniciar ditado por voz"}
                  aria-pressed={speech.listening}
                  className={styles.toolIconBtn}
                  onClick={speech.toggle}
                  title={speech.error ?? "Ditado de voz em português"}
                  type="button"
                >
                  <svg
                    aria-hidden="true"
                    fill="none"
                    height="17"
                    viewBox="0 0 24 24"
                    width="17"
                  >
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
                      d="M5 11a7 7 0 0 0 14 0M12 18v3"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeWidth="1.7"
                    />
                  </svg>
                </button>

                {speech.listening || speech.error ? (
                  <span className={styles.micHintText}>
                    {speech.listening ? "Ouvindo…" : speech.error}
                  </span>
                ) : null}
              </div>

              <div className={styles.toolbarRight}>
                {currentBot ? <div className={styles.botPickerWrap}>
                  <button
                    aria-expanded={botPickerOpen}
                    className={styles.botPickerBtn}
                    onClick={() => setBotPickerOpen((prev) => !prev)}
                    type="button"
                  >
                    <BotAvatar size={18} tone={currentBot.tone} />
                    <strong>{currentBot.name}</strong>
                    <span className={styles.botPickerSep}>·</span>
                    <span className={styles.botPickerRole}>
                      {currentBot.role}
                    </span>
                    <span aria-hidden="true" className={styles.botPickerCaret}>
                      ⌄
                    </span>
                  </button>

                  {botPickerOpen ? (
                    <div className={styles.botPickerMenu}>
                      {activeBots.map((bot) => (
                        <button
                          className={`${styles.botPickerItem} ${
                            bot.id === currentBot.id
                              ? styles.botPickerItemActive
                              : ""
                          }`}
                          key={bot.id}
                          onClick={() => {
                            onSelectBot(bot.id);
                            setBotPickerOpen(false);
                          }}
                          type="button"
                        >
                          <BotAvatar size={20} tone={bot.tone} />
                          <div>
                            <strong>{bot.name}</strong>
                            <small>{bot.role}</small>
                          </div>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div> : null}

                <button
                  aria-label="Enviar mensagem"
                  className={styles.sendBtn}
                  disabled={!composerText.trim() && !attachedFile}
                  type="submit"
                >
                  <svg
                    aria-hidden="true"
                    fill="none"
                    height="16"
                    viewBox="0 0 24 24"
                    width="16"
                  >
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
            </div>
          </form>

          {/* Prompt Suggestions */}
          <section
            aria-label="Sugestões rápidas"
            className={styles.suggestionsBlock}
          >
            <div className={styles.suggestionsHeader}>
              <h3 className={styles.suggestionsTitle}>
                {currentBot ? `Experimente pedir ao ${currentBot.name}` : "Ideias para seu primeiro agente ou equipe"}
              </h3>
            </div>

            <div className={styles.suggestionsList}>
              {suggestions.map((item) => (
                <button
                  className={styles.suggestionRow}
                  key={item.label}
                  onClick={() => onSendFromHome(currentBot?.id ?? "gestao", item.prompt)}
                  type="button"
                >
                  <span className={styles.suggestionLeft}>
                    <svg
                      aria-hidden="true"
                      className={styles.suggestionIcon}
                      fill="none"
                      height="15"
                      viewBox="0 0 24 24"
                      width="15"
                    >
                      <rect
                        height="16"
                        rx="3"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        width="16"
                        x="4"
                        y="4"
                      />
                      <path
                        d="M9 12h6M12 9v6"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeWidth="1.6"
                      />
                    </svg>
                    <span>{item.label}</span>
                  </span>
                  <span aria-hidden="true" className={styles.suggestionArrow}>
                    ↗
                  </span>
                </button>
              ))}
            </div>
          </section>

          {bots.length === 0 && !emptyBotTipDismissed ? (
            <aside aria-label="Dica para começar" className={styles.emptyBotTip}>
              <p>Dica: comece instalando agentes prontos na Galeria (14 especialistas públicos) ou descreva no chat o agente que sua equipe precisa.</p>
              <div className={styles.emptyBotTipActions}>
                <button onClick={onOpenGallery ?? onOpenAllBots} type="button">Explorar Galeria</button>
                <button onClick={onOpenCreateBot ?? onOpenAllBots} type="button">Criar manualmente</button>
                <button aria-label="Ocultar dica" className={styles.emptyBotTipDismiss} onClick={() => setEmptyBotTipDismissed(true)} type="button">×</button>
              </div>
            </aside>
          ) : null}

          {showOnboarding ? (
            <section aria-labelledby="onboarding-title" className={styles.onboardingCard}>
              <div className={styles.onboardingHeader}>
                <h3 id="onboarding-title">Primeiros passos no Cotegov Agents</h3>
                <button className={styles.onboardingDismiss} onClick={dismissOnboarding} type="button">
                  Ocultar
                </button>
              </div>
              <ol className={styles.onboardingSteps}>
                <li>
                  <Link href="/configuracoes">
                    <strong>Conectar provedor de IA</strong>
                    <span>Configure DeepSeek, Gemini, OpenAI ou Ollama no cofre cifrado</span>
                  </Link>
                </li>
                <li>
                  <Link href="/cerebro">
                    <strong>Alimentar o Cérebro da unidade</strong>
                    <span>Envie normas, portarias, PDFs e planilhas de referência</span>
                  </Link>
                </li>
                <li>
                  <Link href="/bots">
                    <strong>Explorar ou criar agentes</strong>
                    <span>Instale agentes prontos na Galeria ou crie sob medida no chat</span>
                  </Link>
                </li>
              </ol>
            </section>
          ) : null}
        </div>

        {/* Floating Quick Bot Launcher (bottom-right) */}
        {currentBot ? <button
          aria-label={`Abrir conversa completa com ${currentBot.name}`}
          className={styles.floatingBotBtn}
          onClick={() => onOpenBotChat(currentBot.id)}
          title={`Abrir conversa com ${currentBot.name}`}
          type="button"
        >
          <BotAvatar size={26} tone={currentBot.tone} />
        </button> : null}
      </main>
    </>
  );
}
