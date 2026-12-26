"use client";

import { ChangeEvent, FormEvent, ReactNode, useEffect, useMemo, useRef, useState } from "react";
import {
  BotConnector,
  BotDefinition,
  BotId,
  BotRoutine,
  BotSkill,
  BotTone,
} from "@/lib/bots-data";
import { BotAvatar } from "@/components/bot-avatar";
import { AGENT_GALLERY, AgentGalleryItem } from "@/lib/agent-gallery";
import { SkillEditorModal } from "@/components/skill-editor-modal";
import styles from "./bots-management-views.module.css";

/* ===========================
   1. ROTINAS (AGENDA + MINI CALENDÁRIO + LISTA)
   =========================== */
const WEEK_DAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"];
const MONTH_DAYS_DEC_2026: Array<{ day: number; muted?: boolean }> = [
  { day: 29, muted: true },
  { day: 30, muted: true },
  ...Array.from({ length: 31 }, (_, i) => ({ day: i + 1 })),
  { day: 1, muted: true },
  { day: 2, muted: true },
];

type SchedulerStatus = {
  running: boolean;
  intervalSeconds: number;
  lastTickAt: string;
  nextTickAt: string;
  totalRuns: number;
  skippedByKillSwitch: number;
  lastSummary: string;
};

export function RoutinesView({
  bots,
  routines,
  onSaveRoutine,
  onToggleRoutine,
  onDeleteRoutine,
  onRunRoutine,
}: {
  bots: BotDefinition[];
  routines: BotRoutine[];
  onSaveRoutine: (
    data: Omit<BotRoutine, "id" | "lastRun" | "active">,
    editingId: string | null
  ) => void;
  onToggleRoutine: (id: string) => void;
  onDeleteRoutine: (id: string) => void;
  onRunRoutine: (routine: BotRoutine) => void;
}) {
  const [viewMode, setViewMode] = useState<"agenda" | "lista">("agenda");
  const [search, setSearch] = useState("");
  const [onlyActive, setOnlyActive] = useState(false);
  const [selectedDay, setSelectedDay] = useState(19);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [botId, setBotId] = useState<BotId>(bots[0]?.id ?? "gestao");
  const [schedule, setSchedule] = useState("Toda segunda-feira · 08:30");
  const [description, setDescription] = useState("");
  const [ranNotice, setRanNotice] = useState<string | null>(null);
  const [schedulerStatus, setSchedulerStatus] = useState<SchedulerStatus | null>(null);
  const [schedulerBusy, setSchedulerBusy] = useState(false);
  const [schedulerMessage, setSchedulerMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/bots/scheduler/status", { cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error("Não foi possível carregar o status do agendador.");
        return response.json() as Promise<SchedulerStatus>;
      })
      .then((status) => {
        if (!cancelled) {
          setSchedulerStatus(status);
          setSchedulerMessage(null);
        }
      })
      .catch(() => {
        if (!cancelled) setSchedulerMessage("Não foi possível conectar ao serviço do agendador. Verifique a conexão e tente atualizar.");
      });
    return () => { cancelled = true; };
  }, []);

  async function refreshSchedulerStatus() {
    setSchedulerBusy(true);
    setSchedulerMessage(null);
    try {
      const response = await fetch("/api/bots/scheduler/status", { cache: "no-store" });
      if (!response.ok) throw new Error("Não foi possível carregar o status do agendador.");
      setSchedulerStatus((await response.json()) as SchedulerStatus);
    } catch {
      setSchedulerMessage("Não foi possível conectar ao serviço do agendador. Verifique a conexão e tente atualizar.");
    } finally {
      setSchedulerBusy(false);
    }
  }

  async function runSchedulerTick() {
    setSchedulerBusy(true);
    setSchedulerMessage(null);
    try {
      const response = await fetch("/api/bots/scheduler/tick", { method: "POST" });
      if (response.status === 403) {
        setSchedulerMessage("Você não tem permissão para executar um ciclo do agendador.");
        return;
      }
      if (!response.ok) throw new Error("Não foi possível executar o ciclo.");
      await response.json();
      const statusResponse = await fetch("/api/bots/scheduler/status", { cache: "no-store" });
      if (!statusResponse.ok) throw new Error("Ciclo executado, mas não foi possível atualizar o status.");
      setSchedulerStatus((await statusResponse.json()) as SchedulerStatus);
      setSchedulerMessage("Ciclo executado; status atualizado.");
    } catch {
      setSchedulerMessage("Não foi possível conectar ao serviço ou concluir o ciclo. Verifique a conexão e tente novamente.");
    } finally {
      setSchedulerBusy(false);
    }
  }

  const botNameMap = useMemo(
    () => Object.fromEntries(bots.map((b) => [b.id, b.name])),
    [bots]
  );

  const botToneMap = useMemo(
    () => Object.fromEntries(bots.map((b) => [b.id, b.tone])),
    [bots]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return routines.filter((r) => {
      if (onlyActive && !r.active) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        (botNameMap[r.botId] ?? "").toLowerCase().includes(q)
      );
    });
  }, [routines, search, onlyActive, botNameMap]);

  function openNew() {
    setEditingId(null);
    setName("");
    setBotId(bots[0]?.id ?? "gestao");
    setSchedule("Dias úteis · 08:30");
    setDescription("");
    setFormOpen(true);
  }

  function openEdit(r: BotRoutine) {
    setEditingId(r.id);
    setName(r.name);
    setBotId(r.botId);
    setSchedule(r.schedule);
    setDescription(r.description);
    setFormOpen(true);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    onSaveRoutine(
      {
        name: name.trim(),
        botId,
        schedule: schedule.trim() || "Sob demanda",
        description:
          description.trim() || "Rotina assistida com revisão humana obrigatória.",
      },
      editingId
    );
    setFormOpen(false);
    setEditingId(null);
  }

  function handleRun(r: BotRoutine) {
    onRunRoutine(r);
    setRanNotice(`"${r.name}" executada — rascunho enviado para Aguardando você.`);
    window.setTimeout(() => setRanNotice(null), 3200);
  }

  return (
    <div className={styles.fullPane}>
      {/* Top Bar (matches reference: Title + Agenda/Lista toggle | Search + Filtros + + Nova rotina) */}
      <div className={styles.topHeaderBar}>
        <div className={styles.topBarLeft}>
          <h2>Rotinas</h2>
          <div className={styles.segmentedTrack}>
            <button
              className={`${styles.segBtn} ${
                viewMode === "agenda" ? styles.segBtnActive : ""
              }`}
              onClick={() => setViewMode("agenda")}
              type="button"
            >
              Agenda
            </button>
            <button
              className={`${styles.segBtn} ${
                viewMode === "lista" ? styles.segBtnActive : ""
              }`}
              onClick={() => setViewMode("lista")}
              type="button"
            >
              Lista
            </button>
          </div>
        </div>

        <div className={styles.topBarRight}>
          <div className={styles.searchBoxWrap}>
            <input
              aria-label="Buscar rotina ou agente"
              className={styles.topSearchInput}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rotina ou agente"
              type="search"
              value={search}
            />
            <span className={styles.slashHint}>/</span>
          </div>

          <button
            className={`${styles.outlineBtn} ${
              onlyActive ? styles.outlineBtnActive : ""
            }`}
            onClick={() => setOnlyActive((prev) => !prev)}
            type="button"
          >
            {onlyActive ? "Somente ativas ✓" : "Filtros"}
          </button>

          <button className={styles.whiteBtn} onClick={openNew} type="button">
            + Nova rotina
          </button>
        </div>
      </div>

      <div className={styles.scrollArea}>
        <div
          className={
            viewMode === "agenda" ? styles.routinesGrid : styles.singleWrap
          }
        >
          {/* Left: Agenda / List */}
          <div className={styles.routinesMainCol}>
            <section aria-label="Status do agendador automático" className={styles.schedulerStrip}>
              <div className={styles.schedulerHeader}>
                <strong>Agendador Automático de Rotinas</strong>
                <span className={schedulerStatus?.running ? styles.schedulerBadgeActive : styles.schedulerBadgeMuted}>
                  {schedulerStatus ? (schedulerStatus.running ? "Ativo" : "Desativado") : "Carregando"}
                </span>
                {schedulerStatus ? <span className={styles.schedulerInterval}>a cada {schedulerStatus.intervalSeconds >= 60 && schedulerStatus.intervalSeconds % 60 === 0 ? `${schedulerStatus.intervalSeconds / 60} min` : `${schedulerStatus.intervalSeconds}s`}</span> : null}
              </div>
              <div className={styles.schedulerDetails}>
                <span>Execuções: {schedulerStatus?.totalRuns ?? "—"}</span>
                <span>Pausas de emergência: {schedulerStatus?.skippedByKillSwitch ?? "—"}</span>
                <span>Último ciclo: {schedulerStatus?.lastTickAt || "Ainda não executado"}</span>
              </div>
              {schedulerStatus?.lastSummary ? <p className={styles.schedulerSummary}>{schedulerStatus.lastSummary}</p> : null}
              {schedulerMessage ? <p aria-live="polite" className={styles.schedulerMessage}>{schedulerMessage}</p> : null}
              <div className={styles.schedulerActions}>
                <button className={styles.outlineBtn} disabled={schedulerBusy} onClick={refreshSchedulerStatus} type="button">Atualizar status</button>
                <button className={styles.outlineBtn} disabled={schedulerBusy} onClick={runSchedulerTick} type="button">▶ Executar ciclo agora</button>
              </div>
            </section>
            {viewMode === "agenda" ? (
              <div className={styles.dayHeading}>
                <span aria-hidden="true">☀</span>
                <strong>Hoje</strong>
                <span className={styles.mutedDate}>
                  {selectedDay} de dezembro
                </span>
              </div>
            ) : null}

            {ranNotice ? <div className={styles.noticeBar}>{ranNotice}</div> : null}

            {formOpen ? (
              <form className={styles.inlineForm} onSubmit={handleSubmit}>
                <div className={styles.twoCol}>
                  <label className={styles.field}>
                    Nome da rotina *
                    <input
                      autoFocus
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Ex.: Conferência semanal de contratos"
                      required
                      type="text"
                      value={name}
                    />
                  </label>
                  <label className={styles.field}>
                    Agente responsável
                    <select
                      onChange={(e) => setBotId(e.target.value)}
                      value={botId}
                    >
                      {bots.map((b) => (
                        <option key={b.id} value={b.id}>
                          Agente {b.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <label className={styles.field}>
                  Frequência / agenda
                  <input
                    onChange={(e) => setSchedule(e.target.value)}
                    placeholder="Ex.: Toda segunda-feira · 08:00"
                    type="text"
                    value={schedule}
                  />
                </label>

                <label className={styles.field}>
                  O que o agente deve preparar
                  <textarea
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Descreva o resumo ou alerta que o agente deve entregar para revisão..."
                    rows={3}
                    value={description}
                  />
                </label>

                <div className={styles.formActions}>
                  <button className={styles.whiteBtn} type="submit">
                    {editingId ? "Salvar rotina" : "Criar rotina"}
                  </button>
                  <button
                    className={styles.outlineBtn}
                    onClick={() => setFormOpen(false)}
                    type="button"
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            ) : null}

            {filtered.length === 0 ? (
              <div className={styles.dashedEmptyBox}>
                <div className={styles.emptyCircleIcon}>📅</div>
                <strong>Nenhuma rotina encontrada</strong>
                <p>Crie uma rotina para começar a repetir tarefas com um agente.</p>
              </div>
            ) : (
              <div className={styles.stackedList}>
                {filtered.map((r) => (
                  <article className={styles.stackedItem} key={r.id}>
                    <div className={styles.rowMain}>
                      <div className={styles.rowTop}>
                        <strong>{r.name}</strong>
                        <span
                          className={
                            r.active ? styles.badgeGreen : styles.badgeMuted
                          }
                        >
                          {r.active ? "Ativa" : "Pausada"}
                        </span>
                        <span
                          className={styles.badgeViolet}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                          }}
                        >
                          <BotAvatar
                            animated
                            size={20}
                            tone={botToneMap[r.botId] ?? "purple"}
                          />
                          Agente {botNameMap[r.botId] ?? r.botId}
                        </span>
                      </div>
                      <p className={styles.rowDesc}>{r.description}</p>
                      <span className={styles.rowMeta}>
                        {r.schedule} · Última execução: {r.lastRun}
                      </span>
                    </div>

                    <div className={styles.rowActions}>
                      <button
                        className={styles.outlineBtn}
                        onClick={() => handleRun(r)}
                        type="button"
                      >
                        ▶ Executar
                      </button>
                      <button
                        className={styles.outlineBtn}
                        onClick={() => onToggleRoutine(r.id)}
                        type="button"
                      >
                        {r.active ? "Pausar" : "Ativar"}
                      </button>
                      <button
                        className={styles.outlineBtn}
                        onClick={() => openEdit(r)}
                        type="button"
                      >
                        Editar
                      </button>
                      <button
                        className={styles.dangerBtn}
                        onClick={() => onDeleteRoutine(r.id)}
                        type="button"
                      >
                        Excluir
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>

          {/* Right: Mini Calendar Widget */}
          {viewMode === "agenda" ? (
            <aside aria-label="Calendário de rotinas" className={styles.calendarCard}>
              <div className={styles.calendarBanner}>
                <span>✦ Agenda de Rotinas</span>
              </div>
              <div className={styles.calendarBody}>
                <div className={styles.calendarMonthRow}>
                  <strong>Dezembro 2026</strong>
                  <span className={styles.calendarArrows}>‹ ›</span>
                </div>
                <div className={styles.calendarWeekRow}>
                  {WEEK_DAYS.map((d) => (
                    <span key={d}>{d}</span>
                  ))}
                </div>
                <div className={styles.calendarDaysGrid}>
                  {MONTH_DAYS_DEC_2026.map((cell, idx) => {
                    const isSelected = !cell.muted && cell.day === selectedDay;
                    return (
                      <button
                        className={`${styles.calendarDay} ${
                          cell.muted ? styles.calendarDayMuted : ""
                        } ${isSelected ? styles.calendarDayToday : ""}`}
                        disabled={cell.muted}
                        key={idx}
                        onClick={() => setSelectedDay(cell.day)}
                        type="button"
                      >
                        {cell.day}
                      </button>
                    );
                  })}
                </div>
              </div>
            </aside>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/* ===========================
   2. SKILLS (CLEAN HAIRLINE LIST + + NOVA SKILL DROPDOWN + FLOATING DETAIL DRAWER)
   =========================== */
function toSkillSlug(name: string) {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function SkillsView({
  bots,
  skills,
  trashedSkills,
  onSaveSkill,
  onTrashSkill,
  onRestoreSkill,
  onDeletePermanentSkill,
}: {
  bots: BotDefinition[];
  skills: BotSkill[];
  trashedSkills: BotSkill[];
  onSaveSkill: (
    data: Omit<BotSkill, "id" | "code" | "version">,
    editingId: string | null
  ) => void;
  onTrashSkill: (id: string) => void;
  onRestoreSkill: (id: string) => void;
  onDeletePermanentSkill: (id: string) => void;
}) {
  const [showTrash, setShowTrash] = useState(false);
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [botFilter, setBotFilter] = useState<"all" | BotId>("all");
  const [sortBy, setSortBy] = useState<"recent" | "alpha">("recent");
  const activeBotsWithSkills = useMemo(
    () => bots.filter((bot) => bot.status === "ativo" && skills.some((skill) => skill.linkedBotIds.includes(bot.id))),
    [bots, skills]
  );

  // Floating Right Detail Drawer + Centered Skill Editor Modal
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedSkillId, setSelectedSkillId] = useState<string | null>(null);
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const [editorModalOpen, setEditorModalOpen] = useState(false);
  const [editorTarget, setEditorTarget] = useState<BotSkill | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const botNameMap = useMemo(
    () => Object.fromEntries(bots.map((b) => [b.id, b.name])),
    [bots]
  );

  const botToneMap = useMemo(
    () => Object.fromEntries(bots.map((b) => [b.id, b.tone])),
    [bots]
  );

  const visibleSkills = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = skills.filter((sk) => {
      if (botFilter !== "all" && !sk.linkedBotIds.includes(botFilter)) {
        return false;
      }
      if (!q) return true;
      return (
        sk.name.toLowerCase().includes(q) ||
        sk.description.toLowerCase().includes(q) ||
        sk.code.toLowerCase().includes(q)
      );
    });
    if (sortBy === "alpha") {
      return [...filtered].sort((a, b) => a.name.localeCompare(b.name));
    }
    return filtered;
  }, [skills, search, botFilter, sortBy]);

  const selectedIndex = useMemo(
    () => visibleSkills.findIndex((s) => s.id === selectedSkillId),
    [visibleSkills, selectedSkillId]
  );

  const selectedSkill =
    selectedIndex >= 0 ? visibleSkills[selectedIndex] : null;

  function openCreateDrawer() {
    setNewMenuOpen(false);
    setShowTrash(false);
    setEditorTarget(null);
    setEditorModalOpen(true);
  }

  function openSkillDrawer(sk: BotSkill) {
    setSelectedSkillId(sk.id);
    setDetailsExpanded(false);
    setDrawerOpen(true);
  }

  function duplicateSkill(skill: BotSkill) {
    setShowTrash(false);
    setDrawerOpen(false);
    setEditorTarget({ ...skill, id: `sk-${crypto.randomUUID()}`, name: `${skill.name} (cópia)` });
    setEditorModalOpen(true);
  }

  function startEditSelected() {
    if (!selectedSkill) return;
    setEditorTarget(selectedSkill);
    setEditorModalOpen(true);
  }

  function handleUploadSkillFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const raw = typeof reader.result === "string" ? reader.result : "";
      const fallbackTitle = file.name.replace(/\.(md|txt)$/i, "");
      let parsedName = fallbackTitle;
      let parsedDesc = `Importada do arquivo ${file.name}`;
      let body = raw.trim();

      const fmMatch = raw.match(/^---\s*\r?\n([\s\S]*?)\r?\n---\s*\r?\n?([\s\S]*)$/);
      if (fmMatch) {
        const fmBlock = fmMatch[1];
        body = fmMatch[2].trim();
        const nameMatch = fmBlock.match(/^name:\s*(.+)$/m);
        const descMatch = fmBlock.match(/^description:\s*(.+)$/m);
        if (nameMatch?.[1]) {
          parsedName = nameMatch[1].trim().replace(/^["']|["']$/g, "");
        }
        if (descMatch?.[1]) {
          parsedDesc = descMatch[1].trim().replace(/^["']|["']$/g, "");
        }
      } else {
        const h1Match = body.match(/^#\s+(.+)$/m);
        if (h1Match?.[1]) {
          parsedName = h1Match[1].trim();
        }
      }

      onSaveSkill(
        {
          name: parsedName,
          description: parsedDesc,
          procedure: body || "Instruções carregadas do arquivo.",
          linkedBotIds: [],
        },
        null
      );
      setShowTrash(false);
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  function stepSelected(delta: -1 | 1) {
    if (selectedIndex < 0) return;
    const nextIdx = selectedIndex + delta;
    if (nextIdx >= 0 && nextIdx < visibleSkills.length) {
      setSelectedSkillId(visibleSkills[nextIdx].id);
    }
  }

  return (
    <div className={styles.fullPane}>
      <input
        accept=".md,.txt"
        className={styles.hiddenInput}
        onChange={handleUploadSkillFile}
        ref={fileInputRef}
        type="file"
      />

      {/* Top Bar */}
      <div className={styles.topHeaderBar}>
        <div className={styles.topBarTitleStack}>
          <h2>{showTrash ? "Skills · Lixeira" : "Skills"}</h2>
          <span>
            Instruções e arquivos que os agentes da organização podem usar para
            executar tarefas específicas.
          </span>
        </div>

        <div className={styles.topBarRight}>
          <button
            className={`${styles.outlineBtn} ${
              showTrash ? styles.outlineBtnActive : ""
            }`}
            onClick={() => setShowTrash((prev) => !prev)}
            type="button"
          >
            🗑 Lixeira{trashedSkills.length > 0 ? ` (${trashedSkills.length})` : ""}
          </button>

          <div className={styles.splitBtnWrap}>
            <button
              className={styles.whiteBtn}
              onClick={() => setNewMenuOpen((prev) => !prev)}
              type="button"
            >
              + Nova skill ▾
            </button>
            {newMenuOpen ? (
              <div className={styles.skillDropdown}>
                <button onClick={openCreateDrawer} type="button">
                  ✎ Escrever
                </button>
                <button
                  onClick={() => {
                    setNewMenuOpen(false);
                    fileInputRef.current?.click();
                  }}
                  type="button"
                >
                  ↑ Enviar arquivo
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Centered Body */}
      <div className={styles.scrollArea}>
        <div className={styles.skillsCentered}>
          {showTrash ? (
            trashedSkills.length === 0 ? (
              <div className={styles.dashedEmptyBox}>
                <div className={styles.emptyCircleIcon}>🗑</div>
                <strong>Lixeira vazia</strong>
                <p>Skills removidas aparecem aqui para restauração.</p>
              </div>
            ) : (
              <div className={styles.skillHairlineList}>
                {trashedSkills.map((sk) => (
                  <div className={styles.skillRowStatic} key={sk.id}>
                    <div className={styles.skillRowLeft}>
                      <span className={styles.skillCircleIcon}>✎</span>
                      <div>
                        <strong>{sk.name}</strong>
                        <p>{sk.description}</p>
                      </div>
                    </div>
                    <div className={styles.rowActions}>
                      <button
                        className={styles.outlineBtn}
                        onClick={() => onRestoreSkill(sk.id)}
                        type="button"
                      >
                        Restaurar
                      </button>
                      <button
                        className={styles.dangerBtn}
                        onClick={() => onDeletePermanentSkill(sk.id)}
                        type="button"
                      >
                        Excluir
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : (
            <>
              {/* Compact Filter Row */}
              <div className={styles.skillsFilterBar}>
                <input
                  aria-label="Buscar por nome ou descrição"
                  className={styles.skillsSearchInput}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar por nome ou descrição"
                  type="search"
                  value={search}
                />

                <select
                  aria-label="Ordenar skills"
                  className={styles.skillsSelect}
                  onChange={(e) =>
                    setSortBy(e.target.value as "recent" | "alpha")
                  }
                  value={sortBy}
                >
                  <option value="recent">Mais recentes</option>
                  <option value="alpha">Nome (A–Z)</option>
                </select>
              </div>

              <div aria-label="Filtrar por agente" className={styles.skillAgentFilters} role="group">
                <button className={`${styles.skillAgentChip} ${botFilter === "all" ? styles.skillAgentChipActive : ""}`} onClick={() => setBotFilter("all")} type="button">Todos</button>
                {activeBotsWithSkills.map((bot) => (
                  <button className={`${styles.skillAgentChip} ${botFilter === bot.id ? styles.skillAgentChipActive : ""}`} key={bot.id} onClick={() => setBotFilter(bot.id)} type="button">{bot.name}</button>
                ))}
              </div>

              <div className={styles.skillsResultCount}>
                {visibleSkills.length} de {skills.length} habilidades ·{" "}
                {visibleSkills.length === 1 ? "resultado" : "resultados"}
              </div>

              {visibleSkills.length === 0 ? (
                <div className={styles.dashedEmptyBox}>
                  <div className={styles.emptyCircleIcon}>✦</div>
                  <strong>Nenhuma habilidade encontrada</strong>
                  <p>
                    Uma habilidade é um conjunto de instruções, com arquivos de apoio
                    opcionais, que ensina um agente a fazer uma tarefa no padrão
                    da organização.
                  </p>
                  <button
                    className={styles.whiteBtn}
                    onClick={openCreateDrawer}
                    type="button"
                  >
                    + Nova habilidade
                  </button>
                </div>
              ) : (
                <div className={styles.skillHairlineList}>
                  {visibleSkills.map((sk) => (
                    <div
                      className={styles.skillRow}
                      key={sk.id}
                    >
                      <button className={styles.skillRowMain} onClick={() => openSkillDrawer(sk)} type="button">
                      <div className={styles.skillRowLeft}>
                        <span
                          aria-hidden="true"
                          className={styles.skillCircleIcon}
                          style={
                            sk.iconColor
                              ? { background: sk.iconColor }
                              : undefined
                          }
                        >
                          {sk.iconSymbol ? (
                            <span>{sk.iconSymbol}</span>
                          ) : (
                            <svg fill="none" height="16" viewBox="0 0 24 24" width="16">
                              <path
                                d="M14 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6M18.5 3.5a2.1 2.1 0 0 1 3 3L12 16l-4 1 1-4 9.5-9.5Z"
                                stroke="currentColor"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth="1.7"
                              />
                            </svg>
                          )}
                        </span>
                        <div className={styles.skillRowText}>
                          <strong>{sk.name}</strong>
                          <p>{sk.description}</p>
                        </div>
                      </div>

                      <div className={styles.skillRowRight}>
                        <span
                          className={styles.skillMetaMuted}
                          style={
                            sk.linkedBotIds.length === 1
                              ? {
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 5,
                                }
                              : undefined
                          }
                        >
                          {sk.linkedBotIds.length === 0 ? (
                            "Sem agentes visíveis"
                          ) : sk.linkedBotIds.length === 1 ? (
                            <>
                              <BotAvatar
                                animated
                                size={20}
                                tone={
                                  botToneMap[sk.linkedBotIds[0]] ?? "purple"
                                }
                              />
                              <span>
                                Agente{" "}
                                {botNameMap[sk.linkedBotIds[0]] ??
                                  sk.linkedBotIds[0]}
                              </span>
                            </>
                          ) : (
                            `${sk.linkedBotIds.length} agentes`
                          )}
                        </span>
                        <span className={styles.skillMetaMuted}>
                          {sk.version}
                        </span>
                      </div>
                      </button>
                      <button className={styles.skillDuplicateBtn} onClick={() => duplicateSkill(sk)} type="button">Duplicar</button>
                      <span aria-hidden="true" className={styles.skillChevron}>›</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Floating Right-Hand Skill Detail Drawer */}
      {drawerOpen && selectedSkill ? (
        <div
          aria-modal="true"
          className={styles.floatingDrawerOverlay}
          onClick={() => setDrawerOpen(false)}
          role="dialog"
        >
          <div
            className={styles.floatingSkillDrawer}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className={styles.skillDrawerHeader}>
              <strong>{selectedSkill.name}</strong>

              <div className={styles.skillDrawerActions}>
                <div className={styles.skillPager}>
                  <button
                    aria-label="Skill anterior"
                    disabled={selectedIndex <= 0}
                    onClick={() => stepSelected(-1)}
                    type="button"
                  >
                    ‹
                  </button>
                  <span>
                    {selectedIndex + 1} de {visibleSkills.length}
                  </span>
                  <button
                    aria-label="Próxima skill"
                    disabled={selectedIndex >= visibleSkills.length - 1}
                    onClick={() => stepSelected(1)}
                    type="button"
                  >
                    ›
                  </button>
                </div>
                <button
                  aria-label="Editar skill"
                  className={styles.closeBtn}
                  onClick={startEditSelected}
                  title="Editar skill"
                  type="button"
                >
                  ✎
                </button>
                <button
                  aria-label="Mover para lixeira"
                  className={styles.closeBtn}
                  onClick={() => {
                    onTrashSkill(selectedSkill.id);
                    setDrawerOpen(false);
                  }}
                  title="Mover para lixeira"
                  type="button"
                >
                  🗑
                </button>
                <button
                  aria-label="Fechar skill"
                  className={styles.closeBtn}
                  onClick={() => setDrawerOpen(false)}
                  type="button"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Inner Elevated Document Card */}
            <div className={styles.skillDrawerDocCard}>
              <div className={styles.skillDocTitleRow}>
                <span
                  className={styles.skillCircleIcon}
                  style={
                    selectedSkill.iconColor
                      ? { background: selectedSkill.iconColor }
                      : undefined
                  }
                >
                  {selectedSkill.iconSymbol ? (
                    <span>{selectedSkill.iconSymbol}</span>
                  ) : (
                    <svg fill="none" height="16" viewBox="0 0 24 24" width="16">
                      <path
                        d="M14 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6M18.5 3.5a2.1 2.1 0 0 1 3 3L12 16l-4 1 1-4 9.5-9.5Z"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="1.7"
                      />
                    </svg>
                  )}
                </span>
                <h2>{toSkillSlug(selectedSkill.name)}</h2>
              </div>

              <p className={styles.skillDocMeta}>
                {selectedSkill.version} · Escrita na tela · {selectedSkill.code}
              </p>

              <p className={styles.skillDocDesc}>
                {selectedSkill.description}
              </p>

              <div className={styles.skillDetailsDisclosure}>
                <button
                  onClick={() => setDetailsExpanded((prev) => !prev)}
                  type="button"
                >
                  {detailsExpanded ? "▾" : "›"} Detalhes da skill
                </button>
                {detailsExpanded ? (
                  <div className={styles.skillDetailsBody}>
                    <span>
                      Agentes com acesso:{" "}
                      {selectedSkill.linkedBotIds.length > 0
                        ? selectedSkill.linkedBotIds
                            .map((id) => botNameMap[id] ?? id)
                            .join(", ")
                        : "Nenhum agente vinculado"}
                    </span>
                    {selectedSkill.files && selectedSkill.files.length > 0 ? (
                      <div style={{ marginTop: 6 }}>
                        Arquivos de apoio:{" "}
                        {selectedSkill.files
                          .map((f) => `${f.name} (${f.sizeLabel})`)
                          .join(", ")}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <div className={styles.skillDocBody}>
                {selectedSkill.procedure}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Centered Rich Markdown Editor Modal (Escrever / Editar skill) */}
      {editorModalOpen ? (
        <SkillEditorModal
          bots={bots}
          editingSkill={editorTarget}
          isCopy={editorTarget?.name.endsWith(" (cópia)")}
          onClose={() => {
            setEditorModalOpen(false);
            setEditorTarget(null);
          }}
          onSave={(data, editingId) => {
            onSaveSkill(data, editingId);
            setEditorModalOpen(false);
            setEditorTarget(null);
          }}
        />
      ) : null}
    </div>
  );
}

/* ===========================
   3. BOT EDITOR / CREATE DRAWER
   =========================== */
export interface SuggestedSkillProposal {
  id: string;
  name: string;
  description: string;
  instructions: string;
  trigger?: string;
}

interface CustomHttpTool {
  id: string;
  name: string;
  method: string;
  kind?: string;
}

export function BotEditorDrawer({
  bots,
  editingBot,
  skills,
  connectors,
  onClose,
  onSave,
  onDuplicate,
  onDelete,
  openGalleryOnMount = false,
}: {
  bots: BotDefinition[];
  editingBot: BotDefinition | null;
  skills: BotSkill[];
  connectors: BotConnector[];
  onClose: () => void;
  onSave: (data: {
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
  }) => void;
  openGalleryOnMount?: boolean;
  onDuplicate: (bot: BotDefinition) => void;
  onDelete?: (botId: BotId) => void;
}) {
  const [name, setName] = useState(editingBot?.name ?? "");
  const [role, setRole] = useState(editingBot?.role ?? "TRIAGEM INTERNA");
  const [tone, setTone] = useState<BotTone>(editingBot?.tone ?? "purple");
  const [unitScope, setUnitScope] = useState(
    editingBot?.unitScope ?? "Secretaria de Gestão Pública"
  );
  const [summary, setSummary] = useState(editingBot?.summary ?? "");
  const [instructions, setInstructions] = useState(
    editingBot?.instructions ?? ""
  );
  const [guardrail, setGuardrail] = useState(
    editingBot?.guardrail ??
      "Opera em modo assistido (somente leitura): não executa atos externos nem substitui assinatura humana."
  );
  const [status, setStatus] = useState<"ativo" | "pausado">(
    editingBot?.status ?? "ativo"
  );
  const [aiProviderPreset, setAiProviderPreset] = useState<string>(
    editingBot?.aiProviderPreset ?? "default"
  );
  const [aiModelOverride, setAiModelOverride] = useState<string>(
    editingBot?.aiModelOverride ?? ""
  );
  const [skillIds, setSkillIds] = useState<string[]>(
    editingBot?.skillIds ?? []
  );
  const [connectorIds, setConnectorIds] = useState<string[]>(
    editingBot?.connectorIds ?? ["conn-cerebro"]
  );
  const [allowedConnectorIds, setAllowedConnectorIds] = useState<string[]>(
    editingBot?.allowedConnectorIds ?? []
  );
  const [customHttpTools, setCustomHttpTools] = useState<CustomHttpTool[]>([]);
  const [knowledgeScopes, setKnowledgeScopes] = useState<string[]>(
    editingBot?.knowledgeScopes ?? []
  );
  const [newScope, setNewScope] = useState("");
  const [quickPrompts, setQuickPrompts] = useState<BotDefinition["quickPrompts"]>(editingBot?.quickPrompts ?? []);
  const [proposalPrompt, setProposalPrompt] = useState("");
  const [proposalLoading, setProposalLoading] = useState(false);
  const [proposalMessage, setProposalMessage] = useState("");
  const [suggestedSkills, setSuggestedSkills] = useState<SuggestedSkillProposal[]>([]);
  const [selectedSuggestedSkillIds, setSelectedSuggestedSkillIds] = useState<string[]>([]);
  const [importMessage, setImportMessage] = useState("");
  const [galleryOpen, setGalleryOpen] = useState(openGalleryOnMount);
  const [gallerySearch, setGallerySearch] = useState("");
  const [galleryCategory, setGalleryCategory] = useState("Todas as áreas");
  const [avatarColorOpen, setAvatarColorOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"general" | "instructions" | "portability">("general");
  const [expandedSection, setExpandedSection] = useState<"identity" | "unit" | "ai" | "skills" | "brain" | "connectors" | null>(editingBot ? null : "identity");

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
                  (!(
                    "kind" in tool
                  ) || tool.kind === "http_api")
              )
          )
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const galleryCategories = ["Todas as áreas", ...new Set(AGENT_GALLERY.map((item) => item.category))];
  const visibleGallery = AGENT_GALLERY.filter((item) => {
    const query = gallerySearch.trim().toLocaleLowerCase("pt-BR");
    const matchesQuery = !query || `${item.name} ${item.category} ${item.description}`.toLocaleLowerCase("pt-BR").includes(query);
    return matchesQuery && (galleryCategory === "Todas as áreas" || item.category === galleryCategory);
  });
  const isGalleryInstalled = (item: AgentGalleryItem) => bots.some((bot) =>
    bot.id === item.id || bot.name.trim().toLocaleLowerCase("pt-BR") === item.name.toLocaleLowerCase("pt-BR")
  );

  function installGalleryAgent(item: AgentGalleryItem) {
    if (isGalleryInstalled(item)) return;
    onSave({
      name: item.name,
      role: item.category.toLocaleUpperCase("pt-BR"),
      tone: item.tone,
      unitScope: "Secretaria de Gestão Pública",
      summary: item.description,
      instructions: item.instructions,
      guardrail: "Prepara organização e minutas para revisão humana. Não executa atos externos nem substitui decisões de pessoas responsáveis.",
      status: "ativo",
      aiProviderPreset: item.aiProviderPreset,
      skillIds: [],
      connectorIds: ["conn-cerebro"],
      knowledgeScopes: item.knowledgeScopes,
      allowedConnectorIds: [],
      quickPrompts: item.quickPrompts,
    });
    closeGallery();
  }

  function closeGallery() {
    if (openGalleryOnMount) {
      onClose();
      return;
    }
    setGalleryOpen(false);
  }

  function toggleItem(list: string[], id: string, setter: (v: string[]) => void) {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    onSave({
      name: name.trim(),
      role: role.trim().toUpperCase() || "ESPECIALISTA",
      tone,
      unitScope: unitScope.trim() || "Secretaria de Gestão Pública",
      summary:
        summary.trim() ||
        "Agente especialista em triagem e preparação de rascunhos com fontes visíveis.",
      instructions:
        instructions.trim() ||
        "Seguir as normas da Base de Conhecimento e sinalizar incertezas.",
      guardrail:
        guardrail.trim() ||
        "Não executa escrita externa nem substitui decisão humana.",
      status,
      aiProviderPreset:
        aiProviderPreset === "default" ? undefined : aiProviderPreset,
      aiModelOverride: aiModelOverride.trim() || undefined,
      skillIds,
      connectorIds,
      knowledgeScopes,
      allowedConnectorIds,
      quickPrompts,
      suggestedSkills: suggestedSkills.filter((skill) => selectedSuggestedSkillIds.includes(skill.id)),
    });
  }

  async function generateAgentProposal() {
    const prompt = proposalPrompt.trim();
    if (!prompt || proposalLoading) return;
    setProposalLoading(true);
    setProposalMessage("");
    try {
      const response = await fetch("/api/bots/propose-agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
      });
      const payload: unknown = await response.json();
      if (!response.ok || !payload || typeof payload !== "object") throw new Error("Não foi possível gerar a proposta. Tente novamente.");
      const proposedAgents = (payload as { proposedAgents?: unknown }).proposedAgents;
      const proposed = Array.isArray(proposedAgents) ? proposedAgents[0] : null;
      if (!proposed || typeof proposed !== "object") throw new Error("A IA não retornou uma proposta de agente válida.");
      const agent = proposed as Partial<BotDefinition> & { suggestedSkills?: SuggestedSkillProposal[] };
      setName(typeof agent.name === "string" ? agent.name : "");
      setRole(typeof agent.role === "string" ? agent.role : "ESPECIALISTA");
      setTone(agent.tone ?? "purple");
      setUnitScope(typeof agent.unitScope === "string" ? agent.unitScope : "Secretaria de Gestão Pública");
      setSummary(typeof agent.summary === "string" ? agent.summary : "");
      setInstructions(typeof agent.instructions === "string" ? agent.instructions : "");
      setGuardrail(typeof agent.guardrail === "string" ? agent.guardrail : "Não executa atos externos nem substitui decisões humanas.");
      setKnowledgeScopes(Array.isArray(agent.knowledgeScopes) ? agent.knowledgeScopes : []);
      setQuickPrompts(Array.isArray(agent.quickPrompts) ? agent.quickPrompts : []);
      const skillsProposal = Array.isArray(agent.suggestedSkills) ? agent.suggestedSkills.filter((skill): skill is SuggestedSkillProposal =>
        Boolean(skill && typeof skill.id === "string" && typeof skill.name === "string" && typeof skill.description === "string" && typeof skill.instructions === "string")
      ) : [];
      setSuggestedSkills(skillsProposal);
      setSelectedSuggestedSkillIds(skillsProposal.map((skill) => skill.id));
      setProposalMessage("Proposta gerada. Revise os campos e as habilidades antes de criar o agente.");
    } catch (error) {
      setProposalMessage(error instanceof Error ? error.message : "Não foi possível gerar a proposta. Tente novamente.");
    } finally {
      setProposalLoading(false);
    }
  }

  function exportBot() {
    if (!editingBot) {
      setImportMessage("Salve o agente antes de exportá-lo.");
      return;
    }
    const file = new Blob([JSON.stringify(editingBot, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${editingBot.id}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function exportCatalog() {
    const file = new Blob([JSON.stringify(bots, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = "catalogo-agentes.json";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function importBot(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const imported: unknown = JSON.parse(await file.text());
      if (!imported || typeof imported !== "object") throw new Error();
      const bot = imported as Partial<BotDefinition>;
      const required = ["name", "role", "tone", "unitScope", "summary", "instructions", "guardrail", "status"] as const;
      if (required.some((key) => typeof bot[key] !== "string") ||
          !["green", "purple", "blue", "orange", "coral", "teal"].includes(bot.tone as string) ||
          !["ativo", "pausado"].includes(bot.status as string)) {
        throw new Error();
      }
      setName(bot.name!);
      setRole(bot.role!);
      setTone(bot.tone!);
      setUnitScope(bot.unitScope!);
      setSummary(bot.summary!);
      setInstructions(bot.instructions!);
      setGuardrail(bot.guardrail!);
      setStatus(bot.status!);
      setSkillIds(Array.isArray(bot.skillIds) ? bot.skillIds : []);
      setConnectorIds(Array.isArray(bot.connectorIds) ? bot.connectorIds : []);
      setKnowledgeScopes(Array.isArray(bot.knowledgeScopes) ? bot.knowledgeScopes : []);
      setAllowedConnectorIds(Array.isArray(bot.allowedConnectorIds) ? bot.allowedConnectorIds : []);
      setImportMessage("Agente carregado. Revise as informações e salve para adicioná-lo ao catálogo.");
    } catch {
      setImportMessage("Não foi possível importar. Confira se o arquivo contém nome, área, cor, unidade, resumo, instruções, regras e status válidos.");
    }
  }

  function addKnowledgeScope() {
    const value = newScope.trim();
    if (value && !knowledgeScopes.some((scope) => scope.toLocaleLowerCase() === value.toLocaleLowerCase())) {
      setKnowledgeScopes([...knowledgeScopes, value]);
    }
    setNewScope("");
  }

  const providerNames: Record<string, string> = { default: "Padrão da organização", local: "Modo local LGPD", deepseek: "DeepSeek", gemini: "Gemini", openai: "OpenAI", openrouter: "OpenRouter", omniroute: "OmniRoute (Gateway de Modelos)", ollama: "Ollama", custom: "Personalizado" };
  const toggleSection = (section: NonNullable<typeof expandedSection>) => setExpandedSection((current) => current === section ? null : section);
  const shortPreview = summary.trim() || "Adicionar um resumo de atuação";
  const renderSection = (section: NonNullable<typeof expandedSection>, label: string, value: string, children: ReactNode) => (
    <div className={styles.editorAccordion}>
      <button aria-expanded={expandedSection === section} className={styles.editorRow} onClick={() => toggleSection(section)} type="button">
        <span>{label}</span><strong>{value}</strong><span aria-hidden="true" className={styles.editorChevron}>›</span>
      </button>
      {expandedSection === section ? <div className={styles.editorDetails}>{children}</div> : null}
    </div>
  );

  return (
    <div aria-modal="true" className={styles.drawerOverlay} onClick={onClose} role="dialog">
      {!openGalleryOnMount ? (
        <form className={`${styles.drawerPanel} ${styles.botEditorPanel}`} onClick={(e) => e.stopPropagation()} onSubmit={handleSubmit}>
          <header className={`${styles.drawerHeader} ${styles.botEditorHeader}`}>
            <div className={styles.botEditorIdentity}>
              <div className={styles.botEditorAvatar}><BotAvatar animated size={44} tone={tone} /><button aria-expanded={avatarColorOpen} aria-label="Editar cor do avatar" className={styles.avatarEditBtn} onClick={() => setAvatarColorOpen((open) => !open)} type="button">✎</button>{avatarColorOpen ? <select aria-label="Cor do avatar" className={styles.avatarToneSelect} onChange={(e) => setTone(e.target.value as BotTone)} value={tone}><option value="green">Verde</option><option value="purple">Violeta</option><option value="blue">Azul</option><option value="orange">Âmbar</option><option value="coral">Coral</option><option value="teal">Turquesa</option></select> : null}</div>
              <div className={styles.botEditorTitle}><h3>{name.trim() || (editingBot ? "Agente" : "Novo agente")}</h3><span>{role.trim() || "COORDENAÇÃO"}</span></div>
            </div>
            <button aria-label="Fechar" className={styles.closeBtn} onClick={onClose} type="button">✕</button>
          </header>
          <nav aria-label="Seções do agente" className={styles.editorTabs}>
            {[{ id: "general", label: "Geral" }, { id: "instructions", label: "Instruções" }, { id: "portability", label: "Portabilidade" }].map((tab) => <button aria-current={activeTab === tab.id ? "page" : undefined} className={activeTab === tab.id ? styles.editorTabActive : styles.editorTab} key={tab.id} onClick={() => setActiveTab(tab.id as typeof activeTab)} type="button">{tab.label}</button>)}
          </nav>
          <div className={styles.drawerBody}>
            {activeTab === "general" ? <div className={styles.editorContent}>
              {!editingBot ? <>
                <section aria-label="Gerar agente com IA" className={styles.aiProposalCard}>
                  <label className={styles.field}>Descreva o agente em uma frase
                    <input onChange={(event) => setProposalPrompt(event.target.value)} placeholder="Ex.: Auditor de projetos no GitHub com foco em segurança e testes" value={proposalPrompt} />
                  </label>
                  <button className={styles.aiProposalButton} disabled={proposalLoading || !proposalPrompt.trim()} onClick={generateAgentProposal} type="button">
                    {proposalLoading ? "Gerando especialista e habilidades..." : "✨ Gerar com IA"}
                  </button>
                  {proposalMessage ? <p aria-live="polite" className={styles.aiProposalMessage} role="status">{proposalMessage}</p> : null}
                </section>
                {suggestedSkills.length > 0 ? <section aria-label="Habilidades sugeridas pela IA" className={styles.suggestedSkillsCard}>
                  <h4>Habilidades sugeridas pela IA — serão criadas junto com o agente</h4>
                  <div className={styles.suggestedSkillsList}>{suggestedSkills.map((skill) => <label className={styles.suggestedSkill} key={skill.id}>
                    <input checked={selectedSuggestedSkillIds.includes(skill.id)} onChange={() => toggleItem(selectedSuggestedSkillIds, skill.id, setSelectedSuggestedSkillIds)} type="checkbox" />
                    <span><strong>{skill.name}</strong><small>{skill.description}</small></span>
                  </label>)}</div>
                </section> : null}
              </> : null}
              <section className={styles.editorCard}><h4>Identidade</h4>
                {renderSection("identity", "Nome", name || "Definir nome", <div className={styles.editorFields}><label className={styles.field}>Nome<input autoFocus={!editingBot} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Analista de Editais" required value={name} /></label><label className={styles.field}>Área / papel<input onChange={(e) => setRole(e.target.value)} placeholder="Ex.: LICITAÇÕES" value={role} /></label><label className={styles.field}>Cor do avatar<select onChange={(e) => setTone(e.target.value as BotTone)} value={tone}><option value="green">Verde</option><option value="purple">Violeta</option><option value="blue">Azul</option><option value="orange">Âmbar</option><option value="coral">Coral</option><option value="teal">Turquesa</option></select></label></div>)}
                {renderSection("unit", "Unidade / compartilhamento", unitScope || "Definir unidade", <label className={styles.field}>Unidade<input onChange={(e) => setUnitScope(e.target.value)} value={unitScope} /></label>)}
              </section>
              <section className={styles.editorCard}><h4>Modelo de IA</h4>{renderSection("ai", "Modelo da conversa", providerNames[aiProviderPreset] ?? "Padrão da organização", <div className={styles.editorFields}><label className={styles.field}>Provedor de IA<select onChange={(e) => setAiProviderPreset(e.target.value)} value={aiProviderPreset}><option value="default">Padrão da organização</option><option value="local">Modo local LGPD</option><option value="deepseek">DeepSeek</option><option value="gemini">Gemini</option><option value="openai">OpenAI</option><option value="openrouter">OpenRouter</option><option value="omniroute">OmniRoute (Gateway de Modelos)</option><option value="ollama">Ollama</option><option value="custom">Personalizado</option></select></label><label className={styles.field}>Modelo específico (opcional)<input onChange={(e) => setAiModelOverride(e.target.value)} placeholder="Nome do modelo" value={aiModelOverride} /></label></div>)}</section>
              <section className={styles.editorCard}><h4>Recursos e acesso</h4>
                {renderSection("skills", "Habilidades", `${skillIds.length} selecionadas`, <div className={styles.chipGroup}>{skills.map((sk) => <button aria-pressed={skillIds.includes(sk.id)} className={`${styles.editorChip} ${skillIds.includes(sk.id) ? styles.editorChipSelected : ""}`} key={sk.id} onClick={() => toggleItem(skillIds, sk.id, setSkillIds)} type="button">{sk.code} · {sk.name}</button>)}</div>)}
                {renderSection("brain", "Fontes do Cérebro", `${knowledgeScopes.length} pastas`, <><div className={styles.chipGroup}>{["Licitações", "RH", "Normas Internas", "Contratos", ...knowledgeScopes].filter((scope, index, all) => all.indexOf(scope) === index).map((scope) => <button aria-pressed={knowledgeScopes.includes(scope)} className={`${styles.editorChip} ${knowledgeScopes.includes(scope) ? styles.editorChipSelected : ""}`} key={scope} onClick={() => toggleItem(knowledgeScopes, scope, setKnowledgeScopes)} type="button">{scope}</button>)}</div><div className={styles.scopeAddRow}><input aria-label="Nova pasta ou tema" onChange={(e) => setNewScope(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addKnowledgeScope(); } }} placeholder="Adicionar pasta" value={newScope} /><button className={styles.editorSecondaryBtn} onClick={addKnowledgeScope} type="button">Adicionar</button></div></>)}
                {renderSection("connectors", "Conectores", `${allowedConnectorIds.length} conectores`, <><div className={styles.chipGroup}>{connectors.map((connector) => <button aria-pressed={allowedConnectorIds.includes(connector.id)} className={`${styles.editorChip} ${allowedConnectorIds.includes(connector.id) ? styles.editorChipSelected : ""}`} key={connector.id} onClick={() => toggleItem(allowedConnectorIds, connector.id, setAllowedConnectorIds)} type="button">{connector.name}</button>)}</div>{customHttpTools.length > 0 ? <div className={styles.editorExtraAccess}><span>Ferramentas Customizadas HTTP (GET)</span><div className={styles.chipGroup}>{customHttpTools.map((tool) => <button aria-pressed={allowedConnectorIds.includes(tool.id)} className={`${styles.editorChip} ${allowedConnectorIds.includes(tool.id) ? styles.editorChipSelected : ""}`} key={tool.id} onClick={() => toggleItem(allowedConnectorIds, tool.id, setAllowedConnectorIds)} type="button">{tool.name}</button>)}</div></div> : null}<div className={styles.editorExtraAccess}><span>Conectores de leitura</span><div className={styles.chipGroup}>{connectors.map((connector) => <button aria-pressed={connectorIds.includes(connector.id)} className={`${styles.editorChip} ${connectorIds.includes(connector.id) ? styles.editorChipSelected : ""}`} key={connector.id} onClick={() => toggleItem(connectorIds, connector.id, setConnectorIds)} type="button">{connector.name}</button>)}</div></div></>)}
                <button className={styles.editorRow} onClick={() => setActiveTab("instructions")} type="button"><span>Resumo de atuação</span><strong className={styles.editorPreview}>{shortPreview}</strong><span aria-hidden="true" className={styles.editorChevron}>›</span></button>
              </section>
              {importMessage ? <p aria-live="polite" className={styles.importFeedback} role="status">{importMessage}</p> : null}
            </div> : null}
            {activeTab === "instructions" ? <div className={styles.editorContent}><label className={styles.field}>Resumo de atuação<input onChange={(e) => setSummary(e.target.value)} placeholder="O que este agente organiza para a equipe" value={summary} /></label><label className={styles.field}>Instruções principais do agente<textarea onChange={(e) => setInstructions(e.target.value)} rows={6} value={instructions} /></label><label className={styles.field}>Regras e limites de atuação<textarea onChange={(e) => setGuardrail(e.target.value)} rows={4} value={guardrail} /></label>{quickPrompts.length > 0 ? <section className={styles.quickPromptEditor}><h4>Prompts rápidos</h4>{quickPrompts.map((quickPrompt, index) => <div className={styles.quickPromptFields} key={`${index}-${quickPrompt.label}`}><label className={styles.field}>Nome<input onChange={(event) => setQuickPrompts(quickPrompts.map((item, itemIndex) => itemIndex === index ? { ...item, label: event.target.value } : item))} value={quickPrompt.label} /></label><label className={styles.field}>Prompt<textarea onChange={(event) => setQuickPrompts(quickPrompts.map((item, itemIndex) => itemIndex === index ? { ...item, prompt: event.target.value } : item))} rows={2} value={quickPrompt.prompt} /></label></div>)}</section> : null}</div> : null}
            {activeTab === "portability" ? <div className={styles.editorContent}><section className={styles.editorCard}><h4>Portabilidade</h4>{editingBot ? <button className={styles.editorActionRow} onClick={() => onDuplicate(editingBot)} type="button"><span><strong>Duplicar agente</strong><small>Crie uma cópia para adaptar.</small></span><b>›</b></button> : null}<button className={styles.editorActionRow} onClick={exportBot} type="button"><span><strong>Exportar agente (.json)</strong><small>Salve este agente em um arquivo.</small></span><b>›</b></button><label className={styles.editorActionRow}><span><strong>Importar agente (.json)</strong><small>Carregue um agente de um arquivo.</small></span><b>›</b><input accept=".json,application/json" className={styles.hiddenInput} onChange={importBot} type="file" /></label><button className={styles.editorActionRow} onClick={exportCatalog} type="button"><span><strong>Exportar catálogo completo (.json)</strong><small>Salve todos os agentes em um arquivo.</small></span><b>›</b></button></section>{importMessage ? <p aria-live="polite" className={styles.importFeedback} role="status">{importMessage}</p> : null}</div> : null}
          </div>
          <footer className={styles.editorFooter}><button aria-checked={status === "ativo"} className={styles.statusSwitch} onClick={() => setStatus(status === "ativo" ? "pausado" : "ativo")} role="switch" type="button"><span className={status === "ativo" ? styles.statusSwitchOn : styles.statusSwitchOff} /><span>{status === "ativo" ? "Ativo" : "Pausado"}</span></button><div className={styles.editorFooterActions}>{editingBot && onDelete ? <button aria-label="Excluir agente" className={styles.editorDeleteBtn} onClick={() => onDelete(editingBot.id)} type="button">Excluir</button> : null}<button className={styles.editorSaveBtn} type="submit">{editingBot ? "Salvar alterações" : "Criar agente"}</button></div></footer>
        </form>
      ) : null}
      {galleryOpen ? (
        <div aria-label="Galeria de agentes prontos" aria-modal="true" className={styles.agentGalleryOverlay} onClick={closeGallery} role="dialog">
          <section className={styles.agentGalleryPanel} onClick={(event) => event.stopPropagation()}>
            <header className={styles.agentGalleryHeader}>
              <div><h2>Galeria de agentes</h2><p>Escolha um agente pronto para adicionar ao catálogo.</p></div>
              <button aria-label="Fechar galeria" className={styles.closeBtn} onClick={closeGallery} type="button">✕</button>
            </header>
            <div className={styles.agentGalleryFilters}>
              <label className={styles.field}>Buscar por nome ou área
                <input onChange={(event) => setGallerySearch(event.target.value)} placeholder="Ex.: atendimento" value={gallerySearch} />
              </label>
              <label className={styles.field}>Área
                <select onChange={(event) => setGalleryCategory(event.target.value)} value={galleryCategory}>
                  {galleryCategories.map((category) => <option key={category} value={category}>{category}</option>)}
                </select>
              </label>
            </div>
            <div className={styles.agentGalleryGrid}>
              {visibleGallery.map((item) => {
                const installed = isGalleryInstalled(item);
                return <article className={styles.agentGalleryCard} key={item.id}>
                  <div className={styles.agentGalleryCardTitle}><BotAvatar size={34} tone={item.tone} /><div><h3>{item.name}</h3><span>{item.category}</span></div></div>
                  <p>{item.description}</p>
                  {installed ? <span className={styles.agentGalleryInstalled}>Já instalado</span> : <button className={styles.whiteBtn} onClick={() => installGalleryAgent(item)} type="button">Instalar agente</button>}
                </article>;
              })}
              {visibleGallery.length === 0 ? <p className={styles.agentGalleryEmpty}>Nenhum agente encontrado. Tente outro nome ou área.</p> : null}
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
