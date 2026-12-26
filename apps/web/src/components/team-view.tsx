"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { BotAvatar } from "@/components/bot-avatar";
import { BOTS, BotDefinition, BotId } from "@/lib/bots-data";
import {
  detectMentionedBot,
  DirectThread,
  INITIAL_DM_THREADS,
  INITIAL_MEETINGS,
  INITIAL_ROOMS,
  RoomMessage,
  TEAM_MEMBERS,
  TeamMeeting,
  TeamRoom,
} from "@/lib/team-data";
import styles from "./team-view.module.css";

type TimeSection = "salas" | "dm" | "reunioes";

interface TeamViewProps {
  bots?: BotDefinition[];
  sidebarCollapsed: boolean;
  onToggleSidebar: (collapsed: boolean) => void;
  onOpenBotChat: (botId: BotId) => void;
}

const MEMBER_MAP = Object.fromEntries(TEAM_MEMBERS.map((m) => [m.id, m]));
const BOT_MAP = Object.fromEntries(BOTS.map((b) => [b.id, b]));

function nowTime() {
  return new Date().toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function nowDateTimePtBr() {
  return new Date().toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

const GOVERNANCE_A0_FOOTER =
  "Documento preparatório gerado no Cotegov Agents — validação humana obrigatória.";

function downloadMarkdownFile(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function buildRoomMinutesMarkdown(room: TeamRoom): string {
  const exportedAt = nowDateTimePtBr();
  const peopleLines = room.memberIds
    .map((id) => MEMBER_MAP[id])
    .filter((m): m is NonNullable<typeof m> => Boolean(m))
    .map((m) => `- **${m.name}** — ${m.role} (${m.unit})`);

  const botLines = room.botIds
    .map((id) => BOT_MAP[id])
    .filter((b): b is NonNullable<typeof b> => Boolean(b))
    .map((b) => `- **Agente ${b.name}** — ${b.role}`);

  const completedItems: string[] = [];
  const pendingItems: string[] = [];

  for (const msg of room.messages) {
    if (!msg.checklist || msg.checklist.length === 0) continue;
    const groupPrefix = msg.checklistTitle ? `[${msg.checklistTitle}] ` : "";
    for (const item of msg.checklist) {
      const line = `${groupPrefix}${item.label} — Responsável: ${item.owner} | Prazo: ${item.due}`;
      if (item.done) {
        completedItems.push(`- [x] ${line}`);
      } else {
        pendingItems.push(`- [ ] ${line}`);
      }
    }
  }

  const messageLines =
    room.messages.length > 0
      ? room.messages.map((msg) => {
          const roleTag = msg.botId ? " (Agente IA)" : "";
          const checklistNote = msg.checklistTitle
            ? `\n  - _Checklist vinculado:_ ${msg.checklistTitle}`
            : "";
          return `- **[${msg.time}] ${msg.authorName}${roleTag}:** ${msg.text}${checklistNote}`;
        })
      : ["_Nenhuma mensagem registrada nesta sala._"];

  const sections: string[] = [
    `# Ata e Resumo da Sala — #${room.name}`,
    "",
    `**Data/hora de exportação:** ${exportedAt}  `,
    `**Identificador da sala:** \`${room.id}\`  `,
    `**Objetivo / Descrição:** ${room.description}`,
    "",
    "## Participantes",
    "",
    `### Pessoas (${peopleLines.length})`,
    ...(peopleLines.length > 0 ? peopleLines : ["_Nenhum servidor vinculado._"]),
    "",
    `### Agentes IA (${botLines.length})`,
    ...(botLines.length > 0 ? botLines : ["_Nenhum agente IA vinculado._"]),
    "",
    "## Checklist e Encaminhamentos",
    "",
    `### Concluídos (${completedItems.length})`,
    ...(completedItems.length > 0
      ? completedItems
      : ["_Nenhum encaminhamento concluído até o momento._"]),
    "",
    `### Pendentes (${pendingItems.length})`,
    ...(pendingItems.length > 0
      ? pendingItems
      : ["_Nenhum encaminhamento pendente._"]),
    "",
    "## Resumo Cronológico das Mensagens",
    "",
    ...messageLines,
    "",
    "---",
    "",
    `> **Governança Nível A0:** ${GOVERNANCE_A0_FOOTER}`,
    "",
  ];

  return sections.join("\n");
}

function buildMeetingMinutesMarkdown(meeting: TeamMeeting): string {
  const exportedAt = nowDateTimePtBr();
  const agendaLines =
    meeting.agenda.length > 0
      ? meeting.agenda.map((item, index) => `${index + 1}. ${item}`)
      : ["_Nenhum item de pauta registrado._"];

  const sections: string[] = [
    `# Ata de Reunião — ${meeting.title}`,
    "",
    `**Data/hora de exportação:** ${exportedAt}  `,
    `**Identificador da reunião:** \`${meeting.id}\`  `,
    `**Data e horário previsto:** ${meeting.schedule}  `,
    `**Unidade / Secretaria:** ${meeting.unit}  `,
    `**Participantes previstos:** ${meeting.participants} servidores`,
    "",
    "## Pauta e Tópicos",
    "",
    ...agendaLines,
    "",
    "## Anotações e Encaminhamentos (Revisão Humana)",
    "",
    "- [ ] Confirmar lista nominal de participantes presentes",
    "- [ ] Registrar deliberações finais e responsáveis antes do protocolo oficial",
    "",
    "---",
    "",
    `> **Governança Nível A0:** ${GOVERNANCE_A0_FOOTER}`,
    "",
  ];

  return sections.join("\n");
}

export function TeamView({
  bots = BOTS,
  sidebarCollapsed,
  onToggleSidebar,
  onOpenBotChat,
}: TeamViewProps) {
  const [section, setSection] = useState<TimeSection>("salas");
  const [search, setSearch] = useState("");
  const [roomFilter, setRoomFilter] = useState("");
  const [showParticipants, setShowParticipants] = useState(true);
  const [exportedKey, setExportedKey] = useState<string | null>(null);
  const exportTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [rooms, setRooms] = useState<TeamRoom[]>(() => INITIAL_ROOMS);
  const [selectedRoomId, setSelectedRoomId] = useState<string>(INITIAL_ROOMS[0].id);
  const [roomInput, setRoomInput] = useState("");
  const [roomBotBusy, setRoomBotBusy] = useState(false);
  const [roomBotError, setRoomBotError] = useState("");

  const [dmThreads, setDmThreads] = useState<DirectThread[]>(
    () => INITIAL_DM_THREADS
  );
  const [selectedDmMemberId, setSelectedDmMemberId] = useState<string>("m-ana");
  const [dmInput, setDmInput] = useState("");

  const [meetings, setMeetings] = useState<TeamMeeting[]>(() => INITIAL_MEETINGS);

  const [creatingRoom, setCreatingRoom] = useState(false);
  const [newRoomName, setNewRoomName] = useState("");
  const [newRoomDesc, setNewRoomDesc] = useState("");

  const idCounterRef = useRef(50);
  function nextId(prefix: string) {
    idCounterRef.current += 1;
    return `${prefix}-${idCounterRef.current}`;
  }

  useEffect(() => {
    let cancelled = false;
    fetch("/api/workspace/rooms", { cache: "no-store" })
      .then(async (resp) => {
        if (cancelled || !resp.ok) return;
        const data = (await resp.json()) as { rooms?: TeamRoom[] };
        if (cancelled || !data.rooms || data.rooms.length === 0) return;
        setRooms((prev) => {
          const map = new Map(prev.map((r) => [r.id, r]));
          for (const remote of data.rooms!) {
            map.set(remote.id, remote);
          }
          return Array.from(map.values());
        });
      })
      .catch(() => {});

    fetch("/api/workspace/dms", { cache: "no-store" })
      .then(async (resp) => {
        if (cancelled || !resp.ok) return;
        const data = (await resp.json()) as { threads?: DirectThread[] };
        if (cancelled || !data.threads || data.threads.length === 0) return;
        setDmThreads((prev) => {
          const map = new Map(prev.map((t) => [t.memberId, t]));
          for (const remote of data.threads!) {
            map.set(remote.memberId, remote);
          }
          return Array.from(map.values());
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (exportTimerRef.current) {
        clearTimeout(exportTimerRef.current);
      }
    };
  }, []);

  function markExported(key: string) {
    setExportedKey(key);
    if (exportTimerRef.current) {
      clearTimeout(exportTimerRef.current);
    }
    exportTimerRef.current = setTimeout(() => {
      setExportedKey(null);
      exportTimerRef.current = null;
    }, 2200);
  }

  function handleExportRoomMinutes(room: TeamRoom) {
    const markdown = buildRoomMinutesMarkdown(room);
    downloadMarkdownFile(`ata-sala-${room.id}.md`, markdown);
    markExported(`room:${room.id}`);
  }

  function handleExportMeetingMinutes(meeting: TeamMeeting) {
    const markdown = buildMeetingMinutesMarkdown(meeting);
    downloadMarkdownFile(`ata-reuniao-${meeting.id}.md`, markdown);
    markExported(`meet:${meeting.id}`);
  }

  function persistRoom(room: TeamRoom) {
    void fetch(`/api/workspace/rooms/${room.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: room }),
    }).catch(() => {});
  }

  function persistDmThread(thread: DirectThread) {
    void fetch(`/api/workspace/dms/${thread.memberId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: thread }),
    }).catch(() => {});
  }

  const activeRoom = useMemo(
    () => rooms.find((r) => r.id === selectedRoomId) ?? rooms[0],
    [rooms, selectedRoomId]
  );

  const activeDmThread = useMemo(
    () =>
      dmThreads.find((t) => t.memberId === selectedDmMemberId) ?? dmThreads[0],
    [dmThreads, selectedDmMemberId]
  );

  const activeDmMember = MEMBER_MAP[activeDmThread.memberId];

  const filteredRooms = useMemo(() => {
    const globalQ = search.trim().toLowerCase();
    const localQ = roomFilter.trim().toLowerCase();
    if (!globalQ && !localQ) return rooms;
    return rooms.filter((r) => {
      const name = r.name.toLowerCase();
      const desc = r.description.toLowerCase();
      const matchesGlobal =
        !globalQ || name.includes(globalQ) || desc.includes(globalQ);
      const matchesLocal =
        !localQ || name.includes(localQ) || desc.includes(localQ);
      return matchesGlobal && matchesLocal;
    });
  }, [rooms, search, roomFilter]);

  const filteredDmThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return dmThreads;
    return dmThreads.filter((t) => {
      const m = MEMBER_MAP[t.memberId];
      return (
        m?.name.toLowerCase().includes(q) || m?.role.toLowerCase().includes(q)
      );
    });
  }, [dmThreads, search]);

  async function handleSendRoomMessage(e: FormEvent) {
    e.preventDefault();
    if (roomBotBusy) return;
    const text = roomInput.trim();
    if (!text) return;

    const time = nowTime();
    const userMsg: RoomMessage = {
      id: nextId("rm"),
      authorName: "Joabe Oliveira",
      authorInitials: "JO",
      authorColor: "#6d5ce7",
      time,
      text,
    };

    const mentionedBotId = detectMentionedBot(text);
    const bot = mentionedBotId ? BOT_MAP[mentionedBotId] : undefined;

    setRooms((prev) =>
      prev.map((r) => {
        if (r.id !== activeRoom.id) return r;
        const updated = {
          ...r,
          messages: [...r.messages, userMsg],
        };
        persistRoom(updated);
        return updated;
      })
    );
    setRoomInput("");
    setRoomBotError("");
    if (bot && bot.status === "ativo") {
      setRoomBotBusy(true);
      try {
        const response = await fetch(`/api/bots/${encodeURIComponent(bot.id)}/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            bot_name: bot.name,
            bot_role: bot.role,
            bot_tone: bot.tone,
            prompt: `${text}\n\nContexto da sala: #${activeRoom.name} — ${activeRoom.description}`,
            room_context: `Sala #${activeRoom.name}: ${activeRoom.description}`,
            provider_preset: bot.aiProviderPreset && bot.aiProviderPreset !== "default" ? bot.aiProviderPreset : undefined,
            model_override: bot.aiModelOverride?.trim() || undefined,
            knowledge_scopes: bot.knowledgeScopes ?? [],
            allowed_connector_ids: bot.allowedConnectorIds ?? [],
          }),
        });
        if (!response.ok) throw new Error("Não foi possível obter a resposta do agente.");
        const result = (await response.json()) as { structured?: { reply?: string; sources?: Array<{ code?: string; title?: string }> } };
        const reply = result.structured?.reply?.trim();
        if (!reply) throw new Error("O agente não retornou uma resposta.");
        const sourceNames = result.structured?.sources?.map((source) => source.code || source.title).filter(Boolean) ?? [];
        const botMessage: RoomMessage = {
          id: nextId("rm-bot"), authorName: bot.name, botId: bot.id, time: nowTime(), text: reply,
          ...(sourceNames.length ? { checklistBadge: `Fontes: ${sourceNames.join(", ")}` } : {}),
        };
        setRooms((prev) => prev.map((room) => {
          if (room.id !== activeRoom.id) return room;
          const updated = { ...room, messages: [...room.messages, botMessage] };
          persistRoom(updated);
          return updated;
        }));
      } catch (error) {
        setRoomBotError(error instanceof Error ? error.message : "O agente está indisponível no momento.");
      } finally {
        setRoomBotBusy(false);
      }
    }
  }

  const mentionQuery = roomInput.match(/(?:^|\s)@([^\s@]*)$/)?.[1];
  const mentionSuggestions = mentionQuery === undefined ? [] : bots.filter((bot) => bot.status === "ativo" && bot.name.toLocaleLowerCase().includes(mentionQuery.toLocaleLowerCase())).slice(0, 6);
  function insertRoomMention(bot: (typeof BOTS)[number]) {
    setRoomInput((value) => {
      const mentionAtEnd = /(?:^|\s)@[^\s@]*$/.test(value);
      return mentionAtEnd
        ? value.replace(/(?:^|\s)@[^\s@]*$/, (match) => `${match.startsWith(" ") ? " " : ""}@${bot.name} `)
        : `${value}${value && !/\s$/.test(value) ? " " : ""}@${bot.name} `;
    });
  }

  function toggleChecklistItem(messageId: string, itemId: string) {
    setRooms((prev) =>
      prev.map((room) => {
        if (room.id !== activeRoom.id) return room;
        const updated = {
          ...room,
          messages: room.messages.map((msg) =>
            msg.id === messageId && msg.checklist
              ? {
                  ...msg,
                  checklist: msg.checklist.map((item) =>
                    item.id === itemId
                      ? { ...item, done: !item.done }
                      : item
                  ),
                }
              : msg
          ),
        };
        persistRoom(updated);
        return updated;
      })
    );
  }

  function handleSelectDm(memberId: string) {
    setSelectedDmMemberId(memberId);
    setSection("dm");
    setDmThreads((prev) =>
      prev.map((t) => (t.memberId === memberId ? { ...t, unread: 0 } : t))
    );
  }

  function handleSendDm(e: FormEvent) {
    e.preventDefault();
    const text = dmInput.trim();
    if (!text) return;
    const msgId = nextId("dm");
    setDmThreads((prev) =>
      prev.map((t) => {
        if (t.memberId !== activeDmThread.memberId) return t;
        const updated = {
          ...t,
          messages: [
            ...t.messages,
            { id: msgId, fromMe: true, time: nowTime(), text },
          ],
        };
        persistDmThread(updated);
        return updated;
      })
    );
    setDmInput("");
  }

  function handleCreateRoom(e: FormEvent) {
    e.preventDefault();
    const slug = newRoomName
      .trim()
      .toLowerCase()
      .replace(/\s+/g, "-")
      .replace(/[^a-z0-9-]/g, "");
    if (!slug) return;
    const id = nextId("room");
    const created: TeamRoom = {
      id,
      name: slug,
      description:
      newRoomDesc.trim() || "Sala de colaboração entre servidores e agentes.",
      memberIds: ["m-jo", "m-ana"],
      botIds: ["gestao"],
      messages: [
        {
          id: nextId("rm"),
          authorName: "Agente Gestão",
          botId: "gestao",
          time: nowTime(),
          text: `Sala #${slug} criada! Mencione @Gestão ou outro agente a qualquer momento para organizar checklists e minutas.`,
        },
      ],
    };
    setRooms((prev) => [created, ...prev]);
    persistRoom(created);
    setSelectedRoomId(id);
    setSection("salas");
    setCreatingRoom(false);
    setNewRoomName("");
    setNewRoomDesc("");
  }

  function handleAddSampleMeeting() {
    const id = nextId("meet");
    setMeetings((prev) => [
      {
        id,
        title: `Comitê de Triagem e Governança #${prev.length + 1}`,
        schedule: "Sexta-feira · 10:00 – 10:45",
        unit: "Sec. de Gestão Pública",
        participants: 5,
        agenda: [
          "Revisar demandas pendentes em Filas",
          "Validar atualizações das fontes públicas no Cérebro",
        ],
      },
      ...prev,
    ]);
  }

  const totalUnreadDm = useMemo(
    () => dmThreads.reduce((sum, t) => sum + t.unread, 0),
    [dmThreads]
  );

  return (
    <>
      {/* 1. Secondary Sidebar: Time (244px — SquadOS layout) */}
      {!sidebarCollapsed ? (
        <aside aria-label="Navegação do Time" className={styles.sidebar}>
          <div className={styles.sidebarHeader}>
            <h1>Time</h1>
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

          <span className={styles.microLabel}>TIME</span>

          <nav aria-label="Áreas do Time" className={styles.viewNav}>
            <button
              className={`${styles.viewNavItem} ${
                section === "salas" ? styles.viewNavItemActive : ""
              }`}
              onClick={() => setSection("salas")}
              type="button"
            >
              <svg aria-hidden="true" fill="none" height="15" viewBox="0 0 24 24" width="15">
                <path
                  d="M16 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 17.5V19M10 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM20 19v-1.2a3 3 0 0 0-2.3-2.9"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeWidth="1.7"
                />
              </svg>
              <span>Salas</span>
            </button>

            <button
              className={`${styles.viewNavItem} ${
                section === "dm" ? styles.viewNavItemActive : ""
              }`}
              onClick={() => setSection("dm")}
              type="button"
            >
              <svg aria-hidden="true" fill="none" height="15" viewBox="0 0 24 24" width="15">
                <path
                  d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v7A2.5 2.5 0 0 1 16.5 16H10l-4.5 3.5V16A2.5 2.5 0 0 1 5 13.5v-7Z"
                  stroke="currentColor"
                  strokeLinejoin="round"
                  strokeWidth="1.7"
                />
              </svg>
              <span>Mensagens Diretas</span>
              {totalUnreadDm > 0 ? (
                <span className={styles.unreadPill}>{totalUnreadDm}</span>
              ) : null}
            </button>

            <button
              className={`${styles.viewNavItem} ${
                section === "reunioes" ? styles.viewNavItemActive : ""
              }`}
              onClick={() => setSection("reunioes")}
              type="button"
            >
              <svg aria-hidden="true" fill="none" height="15" viewBox="0 0 24 24" width="15">
                <rect
                  height="12"
                  rx="2.5"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  width="13"
                  x="3"
                  y="6"
                />
                <path
                  d="m16 10 5-2.8v9.6L16 14"
                  stroke="currentColor"
                  strokeLinejoin="round"
                  strokeWidth="1.7"
                />
              </svg>
              <span>Reuniões</span>
            </button>
          </nav>

          {/* Search Box with Ctrl K hint */}
          <div className={styles.searchWrap}>
            <input
              aria-label="Buscar salas ou pessoas"
              className={styles.searchInput}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar"
              type="search"
              value={search}
            />
            <span className={styles.kbdHint}>Ctrl K</span>
          </div>

          {/* Contextual List */}
          {section === "salas" ? (
            <div className={styles.contextBlock}>
              <div className={styles.contextHeader}>
                <span className={styles.microLabel}>SALAS ATIVAS</span>
                <button
                  aria-label="Nova sala"
                  className={styles.microAddBtn}
                  onClick={() => setCreatingRoom(true)}
                  title="Criar nova sala"
                  type="button"
                >
                  +
                </button>
              </div>
              <div className={styles.roomFilterWrap}>
                <input
                  aria-label="Filtrar salas por nome ou assunto"
                  className={styles.roomFilterInput}
                  onChange={(e) => setRoomFilter(e.target.value)}
                  placeholder="Filtrar salas por nome ou tema..."
                  type="search"
                  value={roomFilter}
                />
                {roomFilter ? (
                  <button
                    aria-label="Limpar filtro de salas"
                    className={styles.roomFilterClear}
                    onClick={() => setRoomFilter("")}
                    title="Limpar filtro"
                    type="button"
                  >
                    ×
                  </button>
                ) : null}
              </div>
              <div className={styles.contextList}>
                {filteredRooms.length > 0 ? (
                  filteredRooms.map((room) => (
                    <button
                      className={`${styles.roomRow} ${
                        activeRoom.id === room.id ? styles.roomRowActive : ""
                      }`}
                      key={room.id}
                      onClick={() => setSelectedRoomId(room.id)}
                      type="button"
                    >
                      <span className={styles.hash}>#</span>
                      <span className={styles.roomName}>{room.name}</span>
                    </button>
                  ))
                ) : (
                  <p className={styles.emptyFilterHint}>
                    Nenhuma sala encontrada.
                  </p>
                )}
              </div>
            </div>
          ) : section === "dm" ? (
            <div className={styles.contextBlock}>
              <span className={styles.microLabel}>SERVIDORES</span>
              <div className={styles.contextList}>
                {filteredDmThreads.map((thread) => {
                  const member = MEMBER_MAP[thread.memberId];
                  if (!member) return null;
                  const lastMsg = thread.messages[thread.messages.length - 1];
                  return (
                    <button
                      className={`${styles.dmRow} ${
                        activeDmThread.memberId === member.id
                          ? styles.roomRowActive
                          : ""
                      }`}
                      key={member.id}
                      onClick={() => handleSelectDm(member.id)}
                      type="button"
                    >
                      <div className={styles.avatarWrap}>
                        <span
                          className={styles.memberAvatar}
                          style={{ background: member.color }}
                        >
                          {member.initials}
                        </span>
                        {member.online ? <i className={styles.onlineDot} /> : null}
                      </div>
                      <div className={styles.dmRowText}>
                        <strong>{member.name}</strong>
                        <span>{lastMsg?.text ?? member.role}</span>
                      </div>
                      {thread.unread > 0 ? (
                        <span className={styles.unreadPill}>{thread.unread}</span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className={styles.contextBlock}>
              <span className={styles.microLabel}>PRÓXIMAS PAUTAS</span>
              <div className={styles.contextList}>
                {meetings.map((m) => (
                  <div className={styles.meetingMiniRow} key={m.id}>
                    <strong>{m.title}</strong>
                    <span>{m.schedule}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      ) : null}

      {/* 2. Main Inset Canvas */}
      <main className={styles.canvas}>
        {section === "salas" ? (
          <div className={styles.roomSplit}>
            <div className={styles.roomMain}>
              {/* Room Header */}
              <div className={styles.roomHeader}>
                <div className={styles.roomHeaderLeft}>
                  {sidebarCollapsed ? (
                    <button
                      aria-label="Expandir menu Time"
                      className={styles.iconBtn}
                      onClick={() => onToggleSidebar(false)}
                      type="button"
                    >
                      »
                    </button>
                  ) : null}
                  <div>
                    <h2># {activeRoom.name}</h2>
                    <span>{activeRoom.description}</span>
                  </div>
                </div>

                <div className={styles.roomHeaderActions}>
                  <button
                    className={styles.exportBtn}
                    onClick={() => handleExportRoomMinutes(activeRoom)}
                    title={`Exportar ata e resumo da sala #${activeRoom.name} em Markdown (.md)`}
                    type="button"
                  >
                    {exportedKey === `room:${activeRoom.id}`
                      ? "✓ Ata exportada"
                      : "↓ Exportar Ata (.md)"}
                  </button>
                  <button
                    className={styles.secondaryBtn}
                    onClick={() => setShowParticipants((prev) => !prev)}
                    type="button"
                  >
                    {showParticipants ? "Ocultar participantes" : "Participantes"}
                  </button>
                </div>
              </div>

              {/* Room Messages Feed */}
              <div className={styles.feedScroll}>
                <div className={styles.feedInner}>
                  {activeRoom.messages.map((msg) => (
                    <article className={styles.roomMsgRow} key={msg.id}>
                      {msg.botId ? (
                        <BotAvatar
                          animated
                          size={28}
                          tone={BOT_MAP[msg.botId]?.tone ?? "purple"}
                        />
                      ) : (
                        <span
                          className={styles.memberAvatar}
                          style={{ background: msg.authorColor ?? "#6d5ce7" }}
                        >
                          {msg.authorInitials ?? "JO"}
                        </span>
                      )}

                      <div className={styles.roomMsgBody}>
                        <div className={styles.roomMsgMeta}>
                          <strong>{msg.authorName}</strong>
                          <span>{msg.time}</span>
                          {msg.checklistBadge && !msg.checklist ? <span className={styles.sourceBadge}>{msg.checklistBadge}</span> : null}
                        </div>
                        <p className={styles.roomMsgText}>{msg.text}</p>

                        {msg.checklist && msg.checklist.length > 0 ? (
                          <div className={styles.checklistCard}>
                            <div className={styles.checklistHeader}>
                              <strong>{msg.checklistTitle}</strong>
                              {msg.checklistBadge ? (
                                <span className={styles.checklistBadge}>
                                  {msg.checklistBadge}
                                </span>
                              ) : null}
                            </div>

                            <div className={styles.checklistRows}>
                              {msg.checklist.map((item) => (
                                <button
                                  className={styles.checklistItem}
                                  key={item.id}
                                  onClick={() =>
                                    toggleChecklistItem(msg.id, item.id)
                                  }
                                  type="button"
                                >
                                  <span
                                    className={`${styles.checkCircle} ${
                                      item.done ? styles.checkCircleDone : ""
                                    }`}
                                  >
                                    {item.done ? "✓" : ""}
                                  </span>
                                  <span
                                    className={`${styles.checkLabel} ${
                                      item.done ? styles.checkLabelDone : ""
                                    }`}
                                  >
                                    {item.label}
                                  </span>
                                  <span className={styles.checkOwner}>
                                    {item.owner}
                                  </span>
                                  <span className={styles.checkDue}>
                                    {item.due}
                                  </span>
                                </button>
                              ))}
                            </div>
                          </div>
                        ) : null}

                        {msg.reactions && msg.reactions.length > 0 ? (
                          <div className={styles.reactionsRow}>
                            {msg.reactions.map((rx) => (
                              <span className={styles.reactionPill} key={rx.emoji}>
                                {rx.emoji} {rx.count}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    </article>
                  ))}
                </div>
              </div>

              {/* Room Composer with @Bot quick mentions */}
              <div className={styles.composerWrap}>
                <div className={styles.composerCol}>
                  <div className={styles.mentionBar}>
                    <span>Mencionar agente na sala:</span>
                    {bots.filter((bot) => bot.status === "ativo").map((bot) => {
                      return (
                        <button
                          className={styles.mentionChip}
                          key={bot.id}
                          onClick={() => insertRoomMention(bot)}
                          type="button"
                        >
                          @{bot.name}
                        </button>
                      );
                    })}
                    {bots.length === 0 ? <small>Nenhum agente instalado ainda — instale em /bots</small> : null}
                  </div>

                  <form
                    className={styles.composerBox}
                    onSubmit={handleSendRoomMessage}
                  >
                    {mentionSuggestions.length > 0 ? (
                      <div aria-label="Sugestões de agentes" className={styles.mentionSuggestions} role="listbox">
                        {mentionSuggestions.map((bot) => (
                          <button className={styles.mentionSuggestion} key={bot.id} onClick={() => insertRoomMention(bot)} type="button">
                            <BotAvatar size={20} tone={bot.tone} /> @{bot.name}
                          </button>
                        ))}
                      </div>
                    ) : null}
                    <textarea
                      aria-label={`Mensagem em #${activeRoom.name}`}
                      className={styles.composerTextarea}
                      onChange={(e) => setRoomInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          handleSendRoomMessage(e);
                        }
                      }}
                      placeholder={`Mensagem em #${activeRoom.name} (digite @ para mencionar um agente)...`}
                      rows={2}
                      value={roomInput}
                    />
                    <div className={styles.composerFooter}>
                      <span className={styles.composerHint}>
                        Pessoas e agentes colaboram na mesma sala · Nível A0
                      </span>
                      <button
                        className={styles.sendBtn}
                        disabled={!roomInput.trim() || roomBotBusy}
                        type="submit"
                      >
                        Enviar
                      </button>
                    </div>
                    {roomBotBusy ? <p aria-live="polite" className={styles.roomBotStatus}>Agente redigindo resposta…</p> : null}
                    {roomBotError ? <p aria-live="assertive" className={styles.roomBotError}>{roomBotError}</p> : null}
                  </form>
                </div>
              </div>
            </div>

            {/* Right Participants Sidebar (PESSOAS & AGENTES — SquadOS Salas layout) */}
            {showParticipants ? (
              <aside
                aria-label="Participantes da sala"
                className={styles.participantsPane}
              >
                <div className={styles.partGroup}>
                  <span className={styles.microLabel}>
                    PESSOAS ({activeRoom.memberIds.length})
                  </span>
                  {activeRoom.memberIds.map((mId) => {
                    const m = MEMBER_MAP[mId];
                    if (!m) return null;
                    return (
                      <div className={styles.partRow} key={m.id}>
                        <div className={styles.avatarWrap}>
                          <span
                            className={styles.memberAvatarSm}
                            style={{ background: m.color }}
                          >
                            {m.initials}
                          </span>
                          {m.online ? <i className={styles.onlineDot} /> : null}
                        </div>
                        <div className={styles.partText}>
                          <strong>{m.name}</strong>
                          <span>{m.role}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className={styles.partGroup}>
                  <span className={styles.microLabel}>
                    AGENTES ({activeRoom.botIds.length})
                  </span>
                  {activeRoom.botIds.map((botId) => {
                    const b = BOT_MAP[botId];
                    if (!b) return null;
                    return (
                      <button
                        className={styles.partBotRow}
                        key={b.id}
                        onClick={() => onOpenBotChat(b.id)}
                        title={`Abrir conversa individual com Agente ${b.name}`}
                        type="button"
                      >
                        <BotAvatar animated size={26} tone={b.tone} />
                        <div className={styles.partText}>
                          <strong>{b.name}</strong>
                          <span>{b.role}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </aside>
            ) : null}
          </div>
        ) : section === "dm" && activeDmMember ? (
          <div className={styles.dmMain}>
            <div className={styles.roomHeader}>
              <div className={styles.roomHeaderLeft}>
                {sidebarCollapsed ? (
                  <button
                    aria-label="Expandir menu Time"
                    className={styles.iconBtn}
                    onClick={() => onToggleSidebar(false)}
                    type="button"
                  >
                    »
                  </button>
                ) : null}
                <div className={styles.avatarWrap}>
                  <span
                    className={styles.memberAvatar}
                    style={{ background: activeDmMember.color }}
                  >
                    {activeDmMember.initials}
                  </span>
                  {activeDmMember.online ? (
                    <i className={styles.onlineDot} />
                  ) : null}
                </div>
                <div>
                  <h2>{activeDmMember.name}</h2>
                  <span>
                    {activeDmMember.role} · {activeDmMember.unit} ·{" "}
                    {activeDmMember.online ? "online" : "ausente"}
                  </span>
                </div>
              </div>
            </div>

            <div className={styles.feedScroll}>
              <div className={styles.feedInner}>
                {activeDmThread.messages.map((m) => (
                  <div
                    className={`${styles.dmBubbleRow} ${
                      m.fromMe ? styles.dmBubbleMe : styles.dmBubbleOther
                    }`}
                    key={m.id}
                  >
                    <div className={styles.dmBubble}>
                      <p>{m.text}</p>
                      <span className={styles.dmTime}>
                        {m.time} {m.fromMe ? "✓✓" : ""}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className={styles.composerWrap}>
              <form className={styles.composerBox} onSubmit={handleSendDm}>
                <textarea
                  aria-label={`Mensagem para ${activeDmMember.name}`}
                  className={styles.composerTextarea}
                  onChange={(e) => setDmInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleSendDm(e);
                    }
                  }}
                  placeholder={`Mensagem para ${activeDmMember.name}...`}
                  rows={2}
                  value={dmInput}
                />
                <div className={styles.composerFooter}>
                  <span className={styles.composerHint}>
                    Conversa direta interna (simulação local)
                  </span>
                  <button
                    className={styles.sendBtn}
                    disabled={!dmInput.trim()}
                    type="submit"
                  >
                    Enviar
                  </button>
                </div>
              </form>
            </div>
          </div>
        ) : (
          <div className={styles.meetingsWrap}>
            <div className={styles.meetingsHeroCard}>
              <div className={styles.meetingsIcon}>
                <svg aria-hidden="true" fill="none" height="22" viewBox="0 0 24 24" width="22">
                  <rect
                    height="12"
                    rx="2.5"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    width="13"
                    x="3"
                    y="6"
                  />
                  <path
                    d="m16 10 5-2.8v9.6L16 14"
                    stroke="currentColor"
                    strokeLinejoin="round"
                    strokeWidth="1.8"
                  />
                </svg>
              </div>
              <h2>Calls / Reuniões Assistidas</h2>
              <p>
                Organize pautas de alinhamento entre secretarias com apoio dos
                agentes para preparar checklists e atas revisáveis por humanos.
              </p>
              <div className={styles.meetingsHeroActions}>
                <button
                  className={styles.whitePrimaryBtn}
                  onClick={handleAddSampleMeeting}
                  type="button"
                >
                  + Agendar pauta de exemplo
                </button>
                <button
                  className={styles.secondaryBtn}
                  onClick={() => onOpenBotChat("gestao")}
                  type="button"
                >
                  Preparar pauta com Agente Gestão →
                </button>
              </div>
            </div>

            <div className={styles.meetingsGrid}>
              {meetings.map((meet) => (
                <article className={styles.meetingCard} key={meet.id}>
                  <div className={styles.meetingCardTop}>
                    <span className={styles.meetingSchedule}>
                      {meet.schedule}
                    </span>
                    <span className={styles.meetingCount}>
                      {meet.participants} servidores
                    </span>
                  </div>
                  <h3>{meet.title}</h3>
                  <p className={styles.meetingUnit}>{meet.unit}</p>
                  <ul className={styles.meetingAgenda}>
                    {meet.agenda.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                  <div className={styles.meetingCardFooter}>
                    <button
                      className={styles.exportBtn}
                      onClick={() => handleExportMeetingMinutes(meet)}
                      title={`Exportar ata da reunião ${meet.title} em Markdown (.md)`}
                      type="button"
                    >
                      {exportedKey === `meet:${meet.id}`
                        ? "✓ Ata exportada"
                        : "↓ Exportar Ata (.md)"}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Modal: Nova Sala */}
      {creatingRoom ? (
        <div
          aria-modal="true"
          className={styles.modalOverlay}
          onClick={() => setCreatingRoom(false)}
          role="dialog"
        >
          <form
            className={styles.modalCard}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreateRoom}
          >
            <div className={styles.modalHeader}>
              <h3>Criar nova sala do time</h3>
              <button
                aria-label="Fechar"
                className={styles.collapseBtn}
                onClick={() => setCreatingRoom(false)}
                type="button"
              >
                ✕
              </button>
            </div>
            <div className={styles.modalBody}>
              <label className={styles.modalField}>
                Nome da sala *
                <input
                  autoFocus
                  onChange={(e) => setNewRoomName(e.target.value)}
                  placeholder="Ex.: revisao-edital-saude"
                  required
                  type="text"
                  value={newRoomName}
                />
              </label>
              <label className={styles.modalField}>
                Objetivo da sala
                <input
                  onChange={(e) => setNewRoomDesc(e.target.value)}
                  placeholder="Ex.: Conferência conjunta entre gestão e licitações"
                  type="text"
                  value={newRoomDesc}
                />
              </label>
            </div>
            <div className={styles.modalFooter}>
              <button
                className={styles.secondaryBtn}
                onClick={() => setCreatingRoom(false)}
                type="button"
              >
                Cancelar
              </button>
              <button className={styles.whitePrimaryBtn} type="submit">
                Criar sala
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </>
  );
}
