"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "./global-search-modal.module.css";

interface WorkspaceSearchItem {
  id: string;
  kind: "wiki" | "queue" | "room";
  title: string;
  subtitle: string;
  href: string;
}

interface WorkspaceSearchResponse {
  query: string;
  results: WorkspaceSearchItem[];
}

type BuiltInGroup = "Áreas do HUB" | "Agentes & Atalhos" | "Governança";

interface CommandItem {
  id: string;
  group: BuiltInGroup | "Resultados do Workspace";
  title: string;
  subtitle: string;
  href: string;
  keywords?: string;
  kind?: "wiki" | "queue" | "room" | "area" | "bot" | "gov";
}

const BUILTIN_ITEMS: CommandItem[] = [
  // Áreas do HUB
  {
    id: "hub-inicio",
    group: "Áreas do HUB",
    title: "Início",
    subtitle: "Visão geral e apresentação do Cotegov Agents",
    href: "/",
    keywords: "home landing inicio pagina inicial",
    kind: "area",
  },
  {
    id: "hub-bots",
    group: "Áreas do HUB",
    title: "Agentes",
    subtitle: "Workspace de agentes assistidos, rascunhos e rotinas",
    href: "/bots",
    keywords: "agentes chat assistentes ia bots",
    kind: "area",
  },
  {
    id: "hub-cerebro",
    group: "Áreas do HUB",
    title: "Cérebro / Wiki",
    subtitle: "Base de conhecimento, normas e documentos citáveis",
    href: "/cerebro",
    keywords: "wiki conhecimento documentos normas base cerebro",
    kind: "area",
  },
  {
    id: "hub-filas",
    group: "Áreas do HUB",
    title: "Filas de Triagem",
    subtitle: "Demandas em triagem, prioridades e encaminhamentos",
    href: "/filas",
    keywords: "triagem demandas fila protocolos chamados",
    kind: "area",
  },
  {
    id: "hub-time",
    group: "Áreas do HUB",
    title: "Time & Salas",
    subtitle: "Colaboração entre servidores e salas de revisão",
    href: "/time",
    keywords: "equipe servidores salas chat interno time",
    kind: "area",
  },
  {
    id: "hub-configuracoes",
    group: "Áreas do HUB",
    title: "Configurações & Governança",
    subtitle: "Controles A0, auditoria, telemetria e políticas",
    href: "/configuracoes",
    keywords: "config governanca seguranca auditoria politicas",
    kind: "area",
  },
  {
    id: "hub-login",
    group: "Áreas do HUB",
    title: "Trocar Servidor / Login",
    subtitle: "Alternar sessão local para assinatura de revisões",
    href: "/login",
    keywords: "entrar conta sessao autenticacao login servidor",
    kind: "area",
  },

  // Agentes & Atalhos
  {
    id: "bot-gestao",
    group: "Agentes & Atalhos",
    title: "Gestão (Coordenação)",
    subtitle: "Coordenação executiva, pautas e priorização interna",
    href: "/bots",
    keywords: "gestao coordenacao gabinete diretoria bot",
    kind: "bot",
  },
  {
    id: "bot-pregoeiro",
    group: "Agentes & Atalhos",
    title: "Pregoeiro (Licitações)",
    subtitle: "Apoio à Lei 14.133/2021, editais e checklists de pregão",
    href: "/bots",
    keywords: "pregoeiro licitacoes edital pregao 14133 bot",
    kind: "bot",
  },
  {
    id: "bot-contratos",
    group: "Agentes & Atalhos",
    title: "Fiscal de contratos",
    subtitle: "Acompanhamento de vigência e aditivos",
    href: "/bots",
    keywords: "contratos aditivo fiscalizacao bot",
    kind: "bot",
  },
  {
    id: "bot-compras",
    group: "Agentes & Atalhos",
    title: "Compras & Estoque",
    subtitle: "Requisições, almoxarifado e conferência de pedidos",
    href: "/bots",
    keywords: "compras estoque almoxarifado materiais bot",
    kind: "bot",
  },
  {
    id: "bot-rh",
    group: "Agentes & Atalhos",
    title: "Recursos Humanos",
    subtitle: "Dúvidas funcionais, escalas e normas de gestão de pessoas",
    href: "/bots",
    keywords: "rh recursos humanos pessoas servidores folha bot",
    kind: "bot",
  },
  {
    id: "bot-atendimento",
    group: "Agentes & Atalhos",
    title: "Atendimento ao Cidadão",
    subtitle: "Triagem de protocolos, ouvidoria e respostas assistidas",
    href: "/bots",
    keywords: "atendimento cidadao ouvidoria protocolo sac bot",
    kind: "bot",
  },

  // Governança
  {
    id: "gov-avaliacao-a0",
    group: "Governança",
    title: "Avaliação A0 & Conformidade",
    subtitle: "Modo leitura, citações obrigatórias e revisão humana",
    href: "/configuracoes",
    keywords: "a0 conformidade avaliacao governanca leitura",
    kind: "gov",
  },
  {
    id: "gov-observabilidade",
    group: "Governança",
    title: "Observabilidade & Telemetria",
    subtitle: "Métricas operacionais, latência e uso dos agentes",
    href: "/configuracoes",
    keywords: "observabilidade telemetria metricas monitoramento",
    kind: "gov",
  },
  {
    id: "gov-auditoria",
    group: "Governança",
    title: "Trilha de Auditoria",
    subtitle: "Registro rastreável de revisões, aprovações e eventos",
    href: "/configuracoes",
    keywords: "auditoria trilha logs rastreabilidade historico",
    kind: "gov",
  },
];

const KIND_LABELS: Record<"wiki" | "queue" | "room", string> = {
  wiki: "Wiki",
  queue: "Fila",
  room: "Sala",
};

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function ItemIcon({ kind }: { kind: CommandItem["kind"] }) {
  if (kind === "wiki") {
    return (
      <svg aria-hidden="true" fill="none" height="15" viewBox="0 0 24 24" width="15">
        <path
          d="M5 4.5h9.5L19 9v10.5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-14a1 1 0 0 1 1-1Z"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.8"
        />
        <path
          d="M14 4.5V9h5M8 13h8M8 16.5h5"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.8"
        />
      </svg>
    );
  }
  if (kind === "queue") {
    return (
      <svg aria-hidden="true" fill="none" height="15" viewBox="0 0 24 24" width="15">
        <path
          d="M4 7h16M4 12h12M4 17h8"
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth="1.8"
        />
        <circle cx="18" cy="16.5" r="2.5" stroke="currentColor" strokeWidth="1.8" />
      </svg>
    );
  }
  if (kind === "room") {
    return (
      <svg aria-hidden="true" fill="none" height="15" viewBox="0 0 24 24" width="15">
        <path
          d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v7A2.5 2.5 0 0 1 16.5 16H10l-4 3.5V16H7.5A2.5 2.5 0 0 1 5 13.5v-7Z"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.8"
        />
      </svg>
    );
  }
  if (kind === "bot") {
    return (
      <svg aria-hidden="true" fill="none" height="15" viewBox="0 0 24 24" width="15">
        <rect
          height="12"
          rx="3.5"
          stroke="currentColor"
          strokeWidth="1.8"
          width="16"
          x="4"
          y="7"
        />
        <path
          d="M12 4v3M9 12.5h.01M15 12.5h.01M9.5 15.5c1.3.9 3.7.9 5 0"
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth="1.8"
        />
      </svg>
    );
  }
  if (kind === "gov") {
    return (
      <svg aria-hidden="true" fill="none" height="15" viewBox="0 0 24 24" width="15">
        <path
          d="M12 3 5 6v5.5c0 4.4 2.9 8.2 7 9.5 4.1-1.3 7-5.1 7-9.5V6l-7-3Z"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.8"
        />
        <path
          d="m9.2 12 2 2 3.8-4"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.8"
        />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" fill="none" height="15" viewBox="0 0 24 24" width="15">
      <path
        d="M5 12h14M13 6l6 6-6 6"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
    </svg>
  );
}

export function GlobalSearchModal() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [liveResults, setLiveResults] = useState<WorkspaceSearchItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const closeModal = useCallback(() => {
    setOpen(false);
    setQuery("");
    setActiveIndex(0);
    setLiveResults([]);
    setIsSearching(false);
  }, []);

  const openModal = useCallback(() => {
    setOpen(true);
    setActiveIndex(0);
  }, []);

  // Global keyboard shortcut (Ctrl+K / Cmd+K) and custom event listener
  useEffect(() => {
    function handleGlobalKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((prev) => {
          if (prev) {
            setQuery("");
            setLiveResults([]);
            setIsSearching(false);
          }
          setActiveIndex(0);
          return !prev;
        });
        return;
      }

      if (event.key === "Escape") {
        setOpen((prev) => {
          if (!prev) return prev;
          setQuery("");
          setLiveResults([]);
          setIsSearching(false);
          setActiveIndex(0);
          return false;
        });
      }
    }

    function handleCustomOpen() {
      openModal();
    }

    window.addEventListener("keydown", handleGlobalKeyDown);
    window.addEventListener("cotegov:open-search", handleCustomOpen);
    return () => {
      window.removeEventListener("keydown", handleGlobalKeyDown);
      window.removeEventListener("cotegov:open-search", handleCustomOpen);
    };
  }, [openModal]);

  // Focus input whenever modal opens
  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  const trimmedQuery = query.trim();

  // Debounced live workspace search when query has >= 2 chars
  useEffect(() => {
    if (!open || trimmedQuery.length < 2) {
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    const timer = window.setTimeout(() => {
      if (cancelled) return;
      setIsSearching(true);

      fetch(`/api/workspace/search?q=${encodeURIComponent(trimmedQuery)}`, {
        signal: controller.signal,
      })
        .then((res) => (res.ok ? (res.json() as Promise<WorkspaceSearchResponse>) : null))
        .then((data) => {
          if (cancelled) return;
          const items = Array.isArray(data?.results) ? data.results : [];
          setLiveResults(items);
          setIsSearching(false);
        })
        .catch(() => {
          if (cancelled) return;
          setLiveResults([]);
          setIsSearching(false);
        });
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, trimmedQuery]);

  const effectiveLiveResults = useMemo(
    () => (trimmedQuery.length >= 2 ? liveResults : []),
    [trimmedQuery, liveResults]
  );

  const effectiveIsSearching = trimmedQuery.length >= 2 ? isSearching : false;

  const groupedSections = useMemo(() => {
    const normalizedQuery = normalizeText(trimmedQuery);

    const filteredBuiltIn = normalizedQuery
      ? BUILTIN_ITEMS.filter((item) => {
          const haystack = normalizeText(
            `${item.title} ${item.subtitle} ${item.group} ${item.keywords ?? ""}`
          );
          return haystack.includes(normalizedQuery);
        })
      : BUILTIN_ITEMS;

    const sections: Array<{
      title: CommandItem["group"];
      items: CommandItem[];
      loading?: boolean;
    }> = [];

    if (trimmedQuery.length >= 2 && (effectiveIsSearching || effectiveLiveResults.length > 0)) {
      sections.push({
        title: "Resultados do Workspace",
        loading: effectiveIsSearching,
        items: effectiveLiveResults.map((item) => ({
          id: `live-${item.kind}-${item.id}`,
          group: "Resultados do Workspace",
          title: item.title,
          subtitle: item.subtitle,
          href: item.href,
          kind: item.kind,
        })),
      });
    }

    const builtInOrder: BuiltInGroup[] = [
      "Áreas do HUB",
      "Agentes & Atalhos",
      "Governança",
    ];

    for (const groupName of builtInOrder) {
      const items = filteredBuiltIn.filter((item) => item.group === groupName);
      if (items.length > 0) {
        sections.push({ title: groupName, items });
      }
    }

    return sections;
  }, [trimmedQuery, effectiveLiveResults, effectiveIsSearching]);

  const flatItems = useMemo(
    () => groupedSections.flatMap((section) => section.items),
    [groupedSections]
  );

  const safeActiveIndex =
    flatItems.length === 0 ? -1 : Math.min(activeIndex, flatItems.length - 1);

  const activeItemId =
    safeActiveIndex >= 0 ? flatItems[safeActiveIndex]?.id : undefined;

  // Keep keyboard-selected item scrolled into view
  useEffect(() => {
    if (!open || !activeItemId) return;
    const node = itemRefs.current[activeItemId];
    node?.scrollIntoView({ block: "nearest" });
  }, [open, activeItemId]);

  function handleSelectItem(item: CommandItem) {
    closeModal();
    router.push(item.href);
  }

  function handleModalKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (flatItems.length === 0) return;
      setActiveIndex((prev) => (prev + 1) % flatItems.length);
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (flatItems.length === 0) return;
      setActiveIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length);
      return;
    }

    if (event.key === "Enter") {
      if (safeActiveIndex >= 0 && flatItems[safeActiveIndex]) {
        event.preventDefault();
        handleSelectItem(flatItems[safeActiveIndex]);
      }
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      closeModal();
    }
  }

  if (!open) {
    return null;
  }

  let runningIndex = -1;

  return (
    <div
      className={styles.backdrop}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          closeModal();
        }
      }}
    >
      <div
        aria-label="Busca global e comandos"
        aria-modal="true"
        className={styles.modal}
        onKeyDown={handleModalKeyDown}
        role="dialog"
      >
        <div className={styles.searchHeader}>
          <svg
            aria-hidden="true"
            className={styles.searchIcon}
            fill="none"
            height="17"
            viewBox="0 0 24 24"
            width="17"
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

          <input
            aria-activedescendant={activeItemId ? `cmd-opt-${activeItemId}` : undefined}
            aria-autocomplete="list"
            aria-controls="cotegov-command-listbox"
            aria-expanded="true"
            aria-label="Buscar áreas, agentes, documentos, filas e salas"
            autoComplete="off"
            className={styles.searchInput}
            onChange={(event) => {
              const nextValue = event.target.value;
              setQuery(nextValue);
              setActiveIndex(0);
              if (nextValue.trim().length < 2) {
                setLiveResults([]);
                setIsSearching(false);
              }
            }}
            placeholder="Buscar áreas, agentes, wiki, filas ou salas..."
            ref={inputRef}
            role="combobox"
            spellCheck={false}
            type="text"
            value={query}
          />

          {query ? (
            <button
              className={styles.clearBtn}
              onClick={() => {
                setQuery("");
                setActiveIndex(0);
                setLiveResults([]);
                setIsSearching(false);
                inputRef.current?.focus();
              }}
              type="button"
            >
              Limpar
            </button>
          ) : null}

          <button
            aria-label="Fechar busca"
            className={styles.escBadge}
            onClick={closeModal}
            type="button"
          >
            Esc
          </button>
        </div>

        <div
          className={styles.resultsBody}
          id="cotegov-command-listbox"
          role="listbox"
        >
          {groupedSections.length === 0 ? (
            <div className={styles.emptyState}>
              <p className={styles.emptyTitle}>
                Nenhum resultado para &ldquo;{trimmedQuery}&rdquo;
              </p>
              <p className={styles.emptyHint}>
                Tente buscar por &ldquo;Agentes&rdquo;, &ldquo;Wiki&rdquo;,
                &ldquo;Filas&rdquo;, &ldquo;Pregoeiro&rdquo; ou
                &ldquo;Auditoria&rdquo;.
              </p>
            </div>
          ) : (
            groupedSections.map((section) => (
              <div className={styles.group} key={section.title}>
                <div className={styles.groupHeader}>
                  <span>{section.title}</span>
                  {section.loading ? (
                    <span className={styles.loadingLabel}>Buscando...</span>
                  ) : null}
                </div>

                {section.items.length > 0 ? (
                  <ul className={styles.itemList}>
                    {section.items.map((item) => {
                      runningIndex += 1;
                      const currentIndex = runningIndex;
                      const isActive = currentIndex === safeActiveIndex;
                      const liveKind =
                        item.kind === "wiki" ||
                        item.kind === "queue" ||
                        item.kind === "room"
                          ? item.kind
                          : null;

                      return (
                        <li key={item.id} role="presentation">
                          <button
                            aria-selected={isActive}
                            className={`${styles.itemBtn} ${
                              isActive ? styles.itemActive : ""
                            }`}
                            id={`cmd-opt-${item.id}`}
                            onClick={() => handleSelectItem(item)}
                            onMouseEnter={() => setActiveIndex(currentIndex)}
                            ref={(el) => {
                              itemRefs.current[item.id] = el;
                            }}
                            role="option"
                            type="button"
                          >
                            <span className={styles.itemMain}>
                              <span className={styles.itemIcon}>
                                <ItemIcon kind={item.kind} />
                              </span>
                              <span className={styles.itemText}>
                                <span className={styles.itemTitle}>
                                  {item.title}
                                </span>
                                <span className={styles.itemSubtitle}>
                                  {item.subtitle}
                                </span>
                              </span>
                            </span>

                            <span className={styles.itemMeta}>
                              {liveKind ? (
                                <span
                                  className={`${styles.kindBadge} ${
                                    liveKind === "wiki"
                                      ? styles.kindWiki
                                      : liveKind === "queue"
                                        ? styles.kindQueue
                                        : styles.kindRoom
                                  }`}
                                >
                                  {KIND_LABELS[liveKind]}
                                </span>
                              ) : null}
                              <span aria-hidden="true" className={styles.enterHint}>
                                ↵
                              </span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </div>
            ))
          )}
        </div>

        <div className={styles.footer}>
          <div className={styles.footerHints}>
            <span className={styles.hintItem}>
              <kbd className={styles.kbd}>↑↓</kbd>
              <span>navegar</span>
            </span>
            <span className={styles.hintItem}>
              <kbd className={styles.kbd}>Enter</kbd>
              <span>abrir</span>
            </span>
            <span className={styles.hintItem}>
              <kbd className={styles.kbd}>Esc</kbd>
              <span>fechar</span>
            </span>
            <span className={styles.hintItem}>
              <kbd className={styles.kbd}>Ctrl+K</kbd>
              <span>atalho</span>
            </span>
          </div>
          <span className={styles.govNote}>Governança A0 · Cotegov Agents</span>
        </div>
      </div>
    </div>
  );
}
