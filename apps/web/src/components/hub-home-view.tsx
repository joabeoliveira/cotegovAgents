"use client";

import { ChangeEvent, FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import { BotDefinition, BotId } from "@/lib/bots-data";
import { BotAvatar } from "@/components/bot-avatar";
import { TemplatesModal } from "@/components/templates-modal";
import { PublicCalculatorsModal } from "@/components/public-calculators-modal";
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
  "Preparar checklist de repactuação contratual e revisão de custos para análise",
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
  onSendFromHome,
}: HubHomeViewProps) {
  const [sceneIndex, setSceneIndex] = useState(0);
  const [greeting, setGreeting] = useState("Bom dia");
  const [composerText, setComposerText] = useState("");
  const [botPickerOpen, setBotPickerOpen] = useState(false);
  const [attachedFile, setAttachedFile] = useState<{
    name: string;
    snippet: string;
  } | null>(null);
  const [micHint, setMicHint] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [calculatorsOpen, setCalculatorsOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeBots = bots.filter((b) => b.status === "ativo");
  const currentBot =
    activeBots.find((b) => b.id === selectedBotId) ?? activeBots[0] ?? bots[0];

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

  const suggestions =
    currentBot.quickPrompts && currentBot.quickPrompts.length >= 3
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
    onSendFromHome(currentBot.id, trimmed, attachedFile);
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

          <button
            className={styles.templatesSidebarBtn}
            onClick={() => setTemplatesOpen(true)}
            type="button"
          >
            <span className={styles.waitingIcon} aria-hidden="true">
              📄
            </span>
            <span className={styles.templatesSidebarLabel}>
              Modelos Oficiais (Lei 14.133)
            </span>
          </button>

          <button
            className={styles.templatesSidebarBtn}
            onClick={() => setCalculatorsOpen(true)}
            type="button"
          >
            <span className={styles.waitingIcon} aria-hidden="true">
              🧮
            </span>
            <span className={styles.templatesSidebarLabel}>
              Calculadoras Públicas
            </span>
          </button>

          <div className={styles.sectionLabel}>BOTS</div>

          <div className={styles.botList}>
            {activeBots.slice(0, 6).map((bot) => (
              <button
                className={`${styles.botRow} ${
                  bot.id === currentBot.id ? styles.botRowActive : ""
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
              <span>Ver todos os bots</span>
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
              <BotAvatar
                animated
                excited={composerText.trim().length > 0}
                showArms
                size={84}
                tone={currentBot.tone}
              />
            </div>
          </div>

          <h2 className={styles.greeting}>
            {greeting}, {firstName}
          </h2>
          <p className={styles.subGreeting}>Como posso te ajudar hoje?</p>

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
              aria-label={`Peça algo ao ${currentBot.name}`}
              className={styles.composerInput}
              onChange={(e) => setComposerText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={`Peça algo ao ${currentBot.name}`}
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
                  aria-label="Entrada por voz"
                  className={styles.toolIconBtn}
                  onClick={() => {
                    setMicHint(true);
                    window.setTimeout(() => setMicHint(false), 2600);
                  }}
                  title="Ditado de voz (disponível em navegador com microfone)"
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

                {micHint ? (
                  <span className={styles.micHintText}>
                    Digite sua solicitação ou escolha uma sugestão abaixo
                  </span>
                ) : null}
              </div>

              <div className={styles.toolbarRight}>
                <div className={styles.botPickerWrap}>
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
                </div>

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
                Experimente pedir ao {currentBot.name}
              </h3>

              <div className={styles.suggestionsPills}>
                <button
                  className={styles.templatesTriggerPill}
                  onClick={() => setTemplatesOpen(true)}
                  type="button"
                >
                  <span aria-hidden="true">📄</span>
                  <span>Modelos Oficiais (Lei 14.133)</span>
                </button>

                <button
                  className={styles.templatesTriggerPill}
                  onClick={() => setCalculatorsOpen(true)}
                  type="button"
                >
                  <span aria-hidden="true">🧮</span>
                  <span>Calculadoras Públicas</span>
                </button>
              </div>
            </div>

            <div className={styles.suggestionsList}>
              {suggestions.map((item) => (
                <button
                  className={styles.suggestionRow}
                  key={item.label}
                  onClick={() => onSendFromHome(currentBot.id, item.prompt)}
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
        </div>

        {/* Floating Quick Bot Launcher (bottom-right) */}
        <button
          aria-label={`Abrir conversa completa com ${currentBot.name}`}
          className={styles.floatingBotBtn}
          onClick={() => onOpenBotChat(currentBot.id)}
          title={`Abrir conversa com ${currentBot.name}`}
          type="button"
        >
          <BotAvatar size={26} tone={currentBot.tone} />
        </button>
      </main>

      <TemplatesModal
        onClose={() => setTemplatesOpen(false)}
        onSubmitTemplate={(botId, prompt) => {
          onSendFromHome(botId, prompt);
        }}
        open={templatesOpen}
      />

      <PublicCalculatorsModal
        onClose={() => setCalculatorsOpen(false)}
        onOpenBotChat={onOpenBotChat}
        onSendToBot={(botId, prompt) => {
          onSendFromHome(botId, prompt);
        }}
        open={calculatorsOpen}
      />
    </>
  );
}
