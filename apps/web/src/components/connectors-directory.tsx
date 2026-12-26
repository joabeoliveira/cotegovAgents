"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  BotConnector,
  ConnectorAuthMethod,
  ConnectorCategory,
} from "@/lib/bots-data";
import { ConnectorBrandIcon } from "@/components/connector-brand-icon";
import styles from "./connectors-directory.module.css";

interface ConnectedAccount {
  id: string;
  connector_id: string;
  auth_type: string;
  account_label: string;
  base_url: string;
  secret_hint: string;
  extra_id: string;
  status: string;
  verification_note: string;
  verified_at: string;
}

interface CustomToolItem {
  id: string;
  kind: "http_api" | "mcp_server";
  name: string;
  method: "GET" | "POST";
  endpoint_url: string;
  auth_header: string;
  secret_hint: string;
  description: string;
  status: string;
  verified_at: string;
}

interface CustomToolTestResult {
  status: "connected" | "attention" | "unavailable";
  responseTimeMs?: number;
  preview?: string;
  message?: string;
}

interface SecretEncryptionStatus {
  enabled: boolean;
  algorithm: string;
  keyConfigured: boolean;
}

interface VaultSecret { name: string; description?: string }

function parseVaultSecrets(data: unknown): VaultSecret[] {
  const entries = Array.isArray(data)
    ? data
    : data && typeof data === "object" && "secrets" in data && Array.isArray(data.secrets)
      ? data.secrets
      : [];
  return entries.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const item = entry as Record<string, unknown>;
    const name = typeof item.name === "string" ? item.name : typeof item.key === "string" ? item.key : "";
    return name ? [{ name, description: typeof item.description === "string" ? item.description : undefined }] : [];
  });
}

interface ConnectorsApiState {
  storage: "postgres" | "memory" | "offline";
  secret_encryption?: SecretEncryptionStatus;
  oauth_configured: { google: boolean; microsoft: boolean };
  oauth_callback_url: string;
  accounts: ConnectedAccount[];
  custom_tools: CustomToolItem[];
}

type ConnectionStatusFilter = "Todos" | "Conectados" | "Não conectados";

const STATUS_FILTERS: ConnectionStatusFilter[] = [
  "Todos",
  "Conectados",
  "Não conectados",
];

const AUTH_LABELS: Record<ConnectorAuthMethod, string> = {
  oauth2: "Login seguro",
  api_key: "Chave de acesso",
  bot_token: "Token do agente",
  public_api: "Acesso público",
};

const CATEGORIES: Array<"Todos" | ConnectorCategory> = [
  "Todos",
  "Ecossistema Cotegov",
  "Google Workspace",
  "Microsoft 365",
  "Mensageria",
  "Portais Públicos",
  "Produtividade e Dados",
];

export function ConnectorsDirectory({
  connectors,
  onSyncConnectedIds,
}: {
  connectors: BotConnector[];
  onSyncConnectedIds?: (connectedIds: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<"Todos" | ConnectorCategory>("Todos");
  const [statusFilter, setStatusFilter] =
    useState<ConnectionStatusFilter>("Todos");
  const [apiState, setApiState] = useState<ConnectorsApiState>({
    storage: "offline",
    oauth_configured: { google: false, microsoft: false },
    oauth_callback_url: "http://localhost:8000/api/v1/connectors/oauth/callback",
    accounts: [],
    custom_tools: [],
  });
  const [apiOffline, setApiOffline] = useState(false);
  const [checkingApi, setCheckingApi] = useState(false);
  const [statusCheckMessage, setStatusCheckMessage] = useState<string | null>(
    null
  );

  // Configurar conector drawer
  const [selectedConnector, setSelectedConnector] =
    useState<BotConnector | null>(null);
  const [selectedAuth, setSelectedAuth] =
    useState<ConnectorAuthMethod>("oauth2");
  const [accountLabel, setAccountLabel] = useState("");
  const [secretInput, setSecretInput] = useState("");
  const [baseUrlInput, setBaseUrlInput] = useState("");
  const [extraIdInput, setExtraIdInput] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "ok" | "error" | "info";
    text: string;
    callbackUrl?: string;
    requiredEnv?: string[];
  } | null>(null);

  // Nova Ferramenta drawer
  const [newToolOpen, setNewToolOpen] = useState(false);
  const [newToolKind, setNewToolKind] = useState<
    null | "http_api" | "mcp_server"
  >(null);
  const [toolName, setToolName] = useState("");
  const [toolMethod, setToolMethod] = useState<"GET" | "POST">("GET");
  const [toolUrl, setToolUrl] = useState("");
  const [toolAuthHeader, setToolAuthHeader] = useState("Authorization");
  const [toolSecret, setToolSecret] = useState("");
  const [toolDesc, setToolDesc] = useState("");
  const [vaultSecrets, setVaultSecrets] = useState<VaultSecret[]>([]);
  const [vaultCreateOpen, setVaultCreateOpen] = useState(false);
  const [vaultName, setVaultName] = useState("");
  const [vaultValue, setVaultValue] = useState("");
  const [vaultDescription, setVaultDescription] = useState("");
  const [vaultSaving, setVaultSaving] = useState(false);
  const [savingTool, setSavingTool] = useState(false);
  const [testingToolId, setTestingToolId] = useState<string | null>(null);
  const [toolTestResults, setToolTestResults] = useState<Record<string, CustomToolTestResult>>({});

  useEffect(() => {
    if (!newToolOpen || newToolKind !== "http_api") return;
    let active = true;
    fetch("/api/secrets", { cache: "no-store" })
      .then((response) => response.ok ? response.json() : [])
      .then((data: unknown) => { if (active) setVaultSecrets(parseVaultSecrets(data)); })
      .catch(() => { if (active) setVaultSecrets([]); });
    return () => { active = false; };
  }, [newToolOpen, newToolKind]);

  async function handleCreateVaultSecret(e: FormEvent) {
    e.preventDefault();
    if (!vaultName.trim() || !vaultValue) return;
    setVaultSaving(true);
    try {
      const response = await fetch("/api/secrets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: vaultName.trim(), value: vaultValue, description: vaultDescription.trim() }),
      });
      if (!response.ok) return;
      const created = await response.json().catch(() => null);
      const secret = parseVaultSecrets(created)[0] ?? { name: vaultName.trim(), description: vaultDescription.trim() };
      setVaultSecrets((current) => [secret, ...current.filter((item) => item.name !== secret.name)]);
      setVaultName("");
      setVaultValue("");
      setVaultDescription("");
      setVaultCreateOpen(false);
    } finally {
      setVaultSaving(false);
    }
  }

  function safePreview(value: unknown): string {
    const sensitiveKey = /(token|secret|password|authorization|api[_-]?key|credential)/i;
    const redact = (item: unknown): unknown => {
      if (Array.isArray(item)) return item.map(redact);
      if (item && typeof item === "object") {
        return Object.fromEntries(
          Object.entries(item).map(([key, nested]) => [
            key,
            sensitiveKey.test(key) ? "[oculto]" : redact(nested),
          ])
        );
      }
      if (typeof item === "string") {
        return item
          .replace(/\b(Bearer|Basic)\s+[^\s"']+/gi, "$1 [oculto]")
          .replace(/([?&](?:token|secret|key|password)=)[^&#\s]+/gi, "$1[oculto]");
      }
      return item;
    };
    const text = typeof value === "string" ? value : JSON.stringify(value, null, 2);
    try {
      return JSON.stringify(redact(JSON.parse(text)), null, 2).slice(0, 4000);
    } catch {
      return String(redact(text)).slice(0, 4000);
    }
  }

  async function handleTestCustomTool(tool: CustomToolItem) {
    setTestingToolId(tool.id);
    const startedAt = performance.now();
    try {
      const resp = await fetch(`/api/connectors/custom-tools/${encodeURIComponent(tool.id)}/test`, {
        method: "POST",
        cache: "no-store",
      });
      const elapsed = Math.round(performance.now() - startedAt);
      const contentType = resp.headers.get("content-type") || "";
      const body: unknown = contentType.includes("application/json")
        ? await resp.json()
        : await resp.text();
      const data = body && typeof body === "object" ? body as Record<string, unknown> : {};
      const returnedMs = typeof data.response_time_ms === "number"
        ? data.response_time_ms
        : typeof data.responseTimeMs === "number" ? data.responseTimeMs : elapsed;
      setToolTestResults((current) => ({
        ...current,
        [tool.id]: {
          status: resp.ok && data.status !== "warning" ? "connected" : resp.status >= 500 ? "unavailable" : "attention",
          responseTimeMs: returnedMs,
          preview: safePreview(data.preview ?? data.response ?? body),
          message: typeof data.message === "string" ? data.message : undefined,
        },
      }));
    } catch {
      setToolTestResults((current) => ({
        ...current,
        [tool.id]: { status: "unavailable", message: "Não foi possível concluir o teste." },
      }));
    } finally {
      setTestingToolId(null);
    }
  }

  async function handleCopyPreview(value: string) {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // Clipboard can be unavailable when the page is not served securely.
    }
  }

  const loadState = useCallback(async (): Promise<boolean> => {
    try {
      const resp = await fetch("/api/connectors", { cache: "no-store" });
      if (!resp.ok) {
        setApiOffline(true);
        return false;
      }
      const data = (await resp.json()) as ConnectorsApiState;
      setApiState(data);
      setApiOffline(false);
      if (onSyncConnectedIds) {
        const ids = Array.from(
          new Set(data.accounts.map((a) => a.connector_id))
        );
        onSyncConnectedIds(ids);
      }
      return true;
    } catch {
      setApiOffline(true);
      return false;
    }
  }, [onSyncConnectedIds]);

  async function handleRefreshApiStatus() {
    setCheckingApi(true);
    setStatusCheckMessage(null);
    const ok = await loadState();
    setStatusCheckMessage(ok ? "Conectado" : "Servidor offline");
    setCheckingApi(false);
  }

  useEffect(() => {
    let cancelled = false;
    fetch("/api/connectors", { cache: "no-store" })
      .then(async (resp) => {
        if (cancelled) return;
        if (!resp.ok) {
          setApiOffline(true);
          return;
        }
        const data = (await resp.json()) as ConnectorsApiState;
        if (cancelled) return;
        setApiState(data);
        setApiOffline(false);
        if (onSyncConnectedIds) {
          const ids = Array.from(
            new Set(data.accounts.map((a) => a.connector_id))
          );
          onSyncConnectedIds(ids);
        }
      })
      .catch(() => {
        if (!cancelled) setApiOffline(true);
      });
    return () => {
      cancelled = true;
    };
  }, [onSyncConnectedIds]);

  const connectedSet = useMemo(
    () => new Set(apiState.accounts.map((a) => a.connector_id)),
    [apiState.accounts]
  );

  const connectedCatalogCount = useMemo(
    () => connectors.filter((c) => connectedSet.has(c.id)).length,
    [connectors, connectedSet]
  );

  const disconnectedCatalogCount = connectors.length - connectedCatalogCount;

  const visibleConnectors = useMemo(() => {
    const q = search.trim().toLowerCase();
    return connectors.filter((c) => {
      const isConnected = connectedSet.has(c.id);
      if (statusFilter === "Conectados" && !isConnected) return false;
      if (statusFilter === "Não conectados" && isConnected) return false;
      if (category !== "Todos" && c.category !== category) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q)
      );
    });
  }, [connectors, connectedSet, statusFilter, search, category]);

  function openConnectorDrawer(conn: BotConnector) {
    setSelectedConnector(conn);
    setSelectedAuth(conn.authMethods[0] ?? "api_key");
    setAccountLabel("");
    setSecretInput("");
    setBaseUrlInput(conn.defaultBaseUrl ?? "");
    setExtraIdInput("");
    setFeedback(null);
  }

  async function handleStartOAuth(conn: BotConnector) {
    setConnecting(true);
    setFeedback(null);
    try {
      const resp = await fetch(`/api/connectors/${conn.id}/oauth/start`);
      const data = await resp.json();
      if (!resp.ok) {
        setFeedback({
          kind: "error",
          text: data.detail || "Não foi possível iniciar a conexão segura.",
        });
        return;
      }
      if (data.needs_env_config) {
        setFeedback({
          kind: "info",
          text: data.message,
          callbackUrl: data.callback_url,
          requiredEnv: data.required_env,
        });
        return;
      }
      if (data.authorization_url) {
        window.location.href = data.authorization_url;
      }
    } catch {
      setFeedback({
        kind: "error",
        text: "Servidor indisponível no momento. Verifique se o serviço local está ativo para conectar.",
      });
    } finally {
      setConnecting(false);
    }
  }

  async function handleConnectCredentials(e: FormEvent) {
    e.preventDefault();
    if (!selectedConnector) return;
    setConnecting(true);
    setFeedback(null);
    try {
      const resp = await fetch(
        `/api/connectors/${selectedConnector.id}/connect`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            auth_type:
              selectedAuth === "oauth2" ? "api_key" : selectedAuth,
            account_label: accountLabel,
            secret: secretInput,
            base_url: baseUrlInput,
            extra_id: extraIdInput,
          }),
        }
      );
      const data = await resp.json();
      if (!resp.ok) {
        setFeedback({
          kind: "error",
          text: data.detail || "Falha na validação das credenciais.",
        });
        return;
      }
      setSecretInput("");
      setFeedback({
        kind: "ok",
        text: data.verification_note || "Conta conectada e validada com sucesso.",
      });
      await loadState();
    } catch {
      setFeedback({
        kind: "error",
        text: "Servidor indisponível no momento. Tente novamente quando o serviço estiver ativo.",
      });
    } finally {
      setConnecting(false);
    }
  }

  async function handleDisconnect(accountId: string) {
    await fetch(`/api/connectors/accounts/${accountId}`, { method: "DELETE" });
    await loadState();
  }

  async function handleCreateCustomTool(e: FormEvent) {
    e.preventDefault();
    if (!newToolKind || !toolName.trim() || !toolUrl.trim()) return;
    setSavingTool(true);
    try {
      const resp = await fetch("/api/connectors/custom-tools", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: newToolKind,
          name: toolName.trim(),
          method: toolMethod,
          endpoint_url: toolUrl.trim(),
          auth_header: toolAuthHeader.trim(),
          secret: toolSecret.trim(),
          description: toolDesc.trim(),
        }),
      });
      if (resp.ok) {
        setNewToolOpen(false);
        setNewToolKind(null);
        setToolName("");
        setToolUrl("");
        setToolSecret("");
        setToolDesc("");
        await loadState();
      }
    } finally {
      setSavingTool(false);
    }
  }

  async function handleDeleteCustomTool(toolId: string) {
    await fetch(`/api/connectors/custom-tools/${toolId}`, { method: "DELETE" });
    await loadState();
  }

  const drawerAccounts = useMemo(() => {
    if (!selectedConnector) return [];
    return apiState.accounts.filter(
      (a) => a.connector_id === selectedConnector.id
    );
  }, [apiState.accounts, selectedConnector]);

  return (
    <div className={styles.scrollArea}>
      <div className={styles.wrap}>
        {/* Header */}
        <div className={styles.header}>
          <div>
            <h1>Conectores</h1>
            <p>
              Conecte sistemas públicos, Google Workspace, mensageria e
              integrações em modo somente leitura para seus agentes consultarem com
              segurança.
            </p>
          </div>

          <button
            className={styles.whiteBtn}
            onClick={() => {
              setNewToolKind(null);
              setNewToolOpen(true);
            }}
            type="button"
          >
            + Nova ferramenta
          </button>
        </div>

        {/* Status dos Conectores e Segurança Summary Strip */}
        <section
          aria-label="Status dos Conectores e Segurança"
          className={styles.healthStrip}
        >
          <div className={styles.healthTopRow}>
            <div className={styles.healthTitleGroup}>
              <span
                className={
                  apiOffline ? styles.offlineDot : styles.liveDot
                }
              />
              <strong className={styles.healthTitle}>
                Status dos Conectores e Segurança
              </strong>
              <span
                className={`${styles.apiStatusBadge} ${
                  apiOffline ? styles.apiStatusOffline : styles.apiStatusOnline
                }`}
              >
                {statusCheckMessage ??
                  (apiOffline ? "Servidor offline" : "Conectado")}
              </span>
            </div>

            <button
              className={styles.refreshApiBtn}
              disabled={checkingApi}
              onClick={() => void handleRefreshApiStatus()}
              type="button"
            >
              {checkingApi ? "Verificando..." : "Verificar conexão"}
            </button>
          </div>

          <div className={styles.healthMetricsRow}>
            <div className={styles.healthMetricChip}>
              <span className={styles.healthMetricLabel}>Integrações</span>
              <strong className={styles.healthMetricValue}>
                {connectedCatalogCount} conectados de {connectors.length}{" "}
                disponíveis
              </strong>
            </div>

            <div className={styles.healthMetricChip}>
              <span className={styles.healthMetricLabel}>
                Ferramentas personalizadas
              </span>
              <strong className={styles.healthMetricValue}>
                {apiState.custom_tools.length}{" "}
                {apiState.custom_tools.length === 1
                  ? "ferramenta"
                  : "ferramentas"}
              </strong>
            </div>

            <div className={styles.healthMetricChip}>
              <span className={styles.healthMetricLabel}>Armazenamento</span>
              <strong className={styles.healthMetricValue}>
                {apiOffline
                  ? "Offline"
                  : apiState.storage === "postgres"
                    ? "PostgreSQL"
                    : "Memória local"}
              </strong>
            </div>

            <div className={styles.healthMetricChip}>
              <span className={styles.healthMetricLabel}>
                Criptografia em repouso
              </span>
              {!apiOffline && apiState.secret_encryption ? (
                <div className={styles.encryptionBadgeRow}>
                  <code className={styles.algoCode}>
                    {apiState.secret_encryption.algorithm}
                  </code>
                  <span
                    className={`${styles.keyOriginBadge} ${
                      apiState.secret_encryption.keyConfigured
                        ? styles.keyOriginEnv
                        : styles.keyOriginDev
                    }`}
                  >
                    {apiState.secret_encryption.keyConfigured
                      ? "Chave exclusiva configurada"
                      : "Proteção padrão do servidor"}
                  </span>
                </div>
              ) : (
                <span className={styles.encryptionOfflineText}>
                  {apiOffline
                    ? "Indisponível (servidor offline)"
                    : "Verificando proteção..."}
                </span>
              )}
            </div>
          </div>

          {apiOffline ? (
            <div className={styles.offlineBanner}>
              <strong>Servidor local desconectado</strong> — solicite à equipe
              de TI a ativação do serviço para validar conexões e salvar
              credenciais protegidas.
            </div>
          ) : null}
        </section>

        {/* Search Input with / hint */}
        <div className={styles.searchWrap}>
          <input
            aria-label="Buscar por app ou ação"
            className={styles.searchInput}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por app ou ação (ex.: Gmail, Telegram, WhatsApp, Cotegov, PNCP...)"
            type="search"
            value={search}
          />
          <span className={styles.slashHint}>/</span>
        </div>

        {/* Status & Category Filter Pills */}
        <div className={styles.filtersBar}>
          <div
            aria-label="Filtrar por status de conexão"
            className={styles.statusFilterGroup}
            role="group"
          >
            {STATUS_FILTERS.map((st) => {
              const count =
                st === "Todos"
                  ? connectors.length
                  : st === "Conectados"
                    ? connectedCatalogCount
                    : disconnectedCatalogCount;
              return (
                <button
                  aria-pressed={statusFilter === st}
                  className={`${styles.statusPill} ${
                    statusFilter === st ? styles.statusPillActive : ""
                  }`}
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  type="button"
                >
                  <span>{st}</span>
                  <span className={styles.pillCount}>{count}</span>
                </button>
              );
            })}
          </div>

          <span aria-hidden="true" className={styles.filterDivider} />

          <div
            aria-label="Filtrar por categoria"
            className={styles.catRow}
            role="group"
          >
            {CATEGORIES.map((cat) => (
              <button
                aria-pressed={category === cat}
                className={`${styles.catPill} ${
                  category === cat ? styles.catPillActive : ""
                }`}
                key={cat}
                onClick={() => setCategory(cat)}
                type="button"
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Custom HTTP / MCP Tools Section (when created) */}
        {apiState.custom_tools.length > 0 ? (
          <div className={styles.customToolsBlock}>
            <div className={styles.dirSectionRow}>
              <h3>Ferramentas personalizadas</h3>
              <span className={styles.countPill}>
                {apiState.custom_tools.length}
              </span>
            </div>
            <div className={styles.dirGrid}>
              {apiState.custom_tools.map((tool) => {
                const result = toolTestResults[tool.id];
                const readOnly = tool.method === "GET";
                return (
                  <div className={styles.customToolCard} key={tool.id}>
                    <div className={styles.customToolHeader}>
                      <ConnectorBrandIcon id={tool.kind} size={38} />
                      <div className={styles.dirText}>
                        <strong>{tool.name}</strong>
                        <p>{tool.description || tool.endpoint_url}</p>
                        <span className={`${styles.toolModeBadge} ${readOnly ? styles.toolReadOnly : styles.toolApproval}`}>
                          {readOnly ? "GET · Consulta segura no chat" : "Requer confirmação manual"}
                        </span>
                      </div>
                      <button
                        aria-label={`Remover ${tool.name}`}
                        className={styles.circleBtn}
                        onClick={() => void handleDeleteCustomTool(tool.id)}
                        title="Remover ferramenta"
                        type="button"
                      >
                        ✕
                      </button>
                    </div>
                    <button
                      aria-expanded={Boolean(result)}
                      className={styles.testToolBtn}
                      disabled={testingToolId === tool.id}
                      onClick={() => void handleTestCustomTool(tool)}
                      type="button"
                    >
                      {testingToolId === tool.id ? "Testando…" : "Testar agora"}
                    </button>
                    {result ? (
                      <section aria-label={`Resultado do teste de ${tool.name}`} className={styles.testResultPanel}>
                        <div className={styles.testResultSummary}>
                          <span className={`${styles.testStatusBadge} ${styles[`testStatus${result.status === "connected" ? "Connected" : result.status === "attention" ? "Attention" : "Unavailable"}`]}`}>
                            {result.status === "connected" ? "Conectado" : result.status === "attention" ? "Atenção" : "Indisponível"}
                          </span>
                          {result.responseTimeMs !== undefined ? <span className={styles.testResponseTime}>{result.responseTimeMs} ms</span> : null}
                          {result.message ? <span className={styles.testMessage}>{result.message}</span> : null}
                        </div>
                        {result.preview ? (
                          <div className={styles.previewWrap}>
                            <button className={styles.copyPreviewBtn} onClick={() => void handleCopyPreview(result.preview!)} type="button">Copiar</button>
                            <pre className={styles.responsePreview}>{result.preview}</pre>
                          </div>
                        ) : null}
                      </section>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* Available Catalog */}
        <div className={styles.dirSectionRow}>
          <h3>Disponíveis</h3>
          <span className={styles.countPill}>{visibleConnectors.length}</span>
        </div>

        {/* 3-Column Borderless Directory */}
        {visibleConnectors.length === 0 ? (
          <div className={styles.emptyFilterState}>
            <p>
              Nenhum conector encontrado para os filtros atuais
              {statusFilter !== "Todos" ? ` (${statusFilter})` : ""}.
            </p>
            <button
              className={styles.clearFiltersBtn}
              onClick={() => {
                setSearch("");
                setCategory("Todos");
                setStatusFilter("Todos");
              }}
              type="button"
            >
              Limpar filtros
            </button>
          </div>
        ) : (
          <div className={styles.dirGrid}>
            {visibleConnectors.map((conn) => {
              const isConnected = connectedSet.has(conn.id);
              return (
                <div
                  className={styles.dirRow}
                  key={conn.id}
                  onClick={() => openConnectorDrawer(conn)}
                >
                  <ConnectorBrandIcon id={conn.id} size={38} />

                  <div className={styles.dirText}>
                    <strong>{conn.name}</strong>
                    <p>{conn.description}</p>
                  </div>

                  <button
                    aria-label={`Configurar ${conn.name}`}
                    className={`${styles.circleBtn} ${
                      isConnected ? styles.circleBtnConnected : ""
                    }`}
                    onClick={(e) => {
                      e.stopPropagation();
                      openConnectorDrawer(conn);
                    }}
                    title={
                      isConnected
                        ? "Conectado — clique para gerenciar contas"
                        : "Conectar serviço"
                    }
                    type="button"
                  >
                    {isConnected ? "✓" : "+"}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Right Slide-Over Drawer: Configurar conector */}
      {selectedConnector ? (
        <div
          aria-modal="true"
          className={styles.drawerOverlay}
          onClick={() => setSelectedConnector(null)}
          role="dialog"
        >
          <div
            className={styles.drawerPanel}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.drawerHeader}>
              <div className={styles.drawerHeaderTitle}>
                <span>❖</span>
                <strong>Configurar conector</strong>
              </div>
              <button
                aria-label="Fechar"
                className={styles.closeBtn}
                onClick={() => setSelectedConnector(null)}
                type="button"
              >
                ✕
              </button>
            </div>

            <div className={styles.drawerBody}>
              {/* Identity */}
              <div className={styles.identityBlock}>
                <ConnectorBrandIcon id={selectedConnector.id} size={44} />
                <div>
                  <h3>{selectedConnector.name}</h3>
                  <p>{selectedConnector.description}</p>
                </div>
              </div>

              {/* Auth Method Pills */}
              <div className={styles.authRow}>
                <span>Conectar via:</span>
                {selectedConnector.authMethods.map((method) => (
                  <button
                    className={`${styles.authPill} ${
                      selectedAuth === method ? styles.authPillActive : ""
                    }`}
                    key={method}
                    onClick={() => {
                      setSelectedAuth(method);
                      setFeedback(null);
                    }}
                    type="button"
                  >
                    {AUTH_LABELS[method]}
                  </button>
                ))}
              </div>

              {/* Connection Action / Credentials Form */}
              {selectedAuth === "oauth2" ? (
                <div className={styles.connectBox}>
                  <button
                    className={styles.whiteBtn}
                    disabled={connecting}
                    onClick={() => void handleStartOAuth(selectedConnector)}
                    type="button"
                  >
                    {connecting
                      ? "Iniciando conexão..."
                      : `🔌 Conectar com ${selectedConnector.developer}`}
                  </button>
                </div>
              ) : (
                <form
                  className={styles.credForm}
                  onSubmit={(e) => void handleConnectCredentials(e)}
                >
                  {selectedConnector.requiresBaseUrl ? (
                    <label className={styles.field}>
                      URL da API / Endpoint
                      <input
                        onChange={(e) => setBaseUrlInput(e.target.value)}
                        placeholder={
                          selectedConnector.defaultBaseUrl ??
                          "https://api.exemplo.gov.br"
                        }
                        required
                        type="url"
                        value={baseUrlInput}
                      />
                    </label>
                  ) : null}

                  {selectedConnector.requiresExtraId ? (
                    <label className={styles.field}>
                      {selectedConnector.extraIdLabel ?? "ID da Conta"} *
                      <input
                        onChange={(e) => setExtraIdInput(e.target.value)}
                        placeholder={selectedConnector.extraIdPlaceholder}
                        required
                        type="text"
                        value={extraIdInput}
                      />
                    </label>
                  ) : null}

                  {selectedAuth !== "public_api" ? (
                    <label className={styles.field}>
                      {selectedConnector.secretLabel ?? "API Key / Token"} *
                      <input
                        autoComplete="off"
                        onChange={(e) => setSecretInput(e.target.value)}
                        placeholder={
                          selectedConnector.secretPlaceholder ?? "Cole a chave aqui"
                        }
                        required
                        type="password"
                        value={secretInput}
                      />
                    </label>
                  ) : null}

                  <label className={styles.field}>
                    Rótulo da conta (opcional)
                    <input
                      onChange={(e) => setAccountLabel(e.target.value)}
                      placeholder="Ex.: Secretaria de Gestão · Produção"
                      type="text"
                      value={accountLabel}
                    />
                  </label>

                  <button
                    className={styles.whiteBtn}
                    disabled={connecting}
                    type="submit"
                  >
                    {connecting
                      ? "Validando conexão..."
                      : "🔌 Conectar e verificar"}
                  </button>
                </form>
              )}

              {/* Live Feedback / OAuth Setup Instructions */}
              {feedback ? (
                <div
                  className={`${styles.feedbackBox} ${
                    styles[`fb_${feedback.kind}`]
                  }`}
                >
                  <p>{feedback.text}</p>
                  {feedback.requiredEnv ? (
                    <div className={styles.envGuide}>
                      <span>Variáveis no `.env`:</span>
                      <code>{feedback.requiredEnv.join(" · ")}</code>
                      {feedback.callbackUrl ? (
                        <>
                          <span>Callback OAuth:</span>
                          <code>{feedback.callbackUrl}</code>
                        </>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* Contas conectadas */}
              <div className={styles.drawerSection}>
                <h4>Contas</h4>
                {drawerAccounts.length === 0 ? (
                  <p className={styles.mutedLine}>Nenhuma conta conectada.</p>
                ) : (
                  <div className={styles.accountsList}>
                    {drawerAccounts.map((acc) => (
                      <div className={styles.accountRow} key={acc.id}>
                        <div>
                          <strong>{acc.account_label}</strong>
                          <span>
                            {acc.secret_hint ? `${acc.secret_hint} · ` : ""}
                            {acc.verified_at}
                          </span>
                          <small>{acc.verification_note}</small>
                        </div>
                        <button
                          className={styles.dangerBtn}
                          onClick={() => void handleDisconnect(acc.id)}
                          type="button"
                        >
                          Desconectar
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Detalhes */}
              <div className={styles.drawerSection}>
                <h4>Detalhes</h4>
                <ul className={styles.capList}>
                  {selectedConnector.capabilities.map((cap, idx) => (
                    <li key={idx}>{cap}</li>
                  ))}
                </ul>

                <div className={styles.metaTable}>
                  <div className={styles.metaRow}>
                    <span>Categoria</span>
                    <strong>{selectedConnector.category}</strong>
                  </div>
                  <div className={styles.metaRow}>
                    <span>Desenvolvedor</span>
                    <strong>{selectedConnector.developer}</strong>
                  </div>
                  <div className={styles.metaRow}>
                    <span>Autenticação suportada</span>
                    <strong>
                      {selectedConnector.authMethods
                        .map((m) => AUTH_LABELS[m])
                        .join(", ")}
                    </strong>
                  </div>
                  <div className={styles.metaRow}>
                    <span>Modo de acesso</span>
                    <strong>
                      {selectedConnector.mode.replace(/\s*\(A0\)/gi, "")}
                    </strong>
                  </div>
                </div>

                {selectedConnector.docsUrl ? (
                  <a
                    className={styles.docsLink}
                    href={selectedConnector.docsUrl}
                    rel="noreferrer"
                    target="_blank"
                  >
                    Documentação oficial ↗
                  </a>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Right Slide-Over Drawer: Nova Ferramenta (HTTP / API & Servidor MCP) */}
      {newToolOpen ? (
        <div
          aria-modal="true"
          className={styles.drawerOverlay}
          onClick={() => setNewToolOpen(false)}
          role="dialog"
        >
          <div
            className={styles.drawerPanel}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.drawerHeader}>
              <div>
                <strong>Nova Ferramenta</strong>
                <span className={styles.drawerSubHeader}>
                  Escolha o tipo de ferramenta que deseja criar.
                </span>
              </div>
              <button
                aria-label="Fechar"
                className={styles.closeBtn}
                onClick={() => setNewToolOpen(false)}
                type="button"
              >
                ✕
              </button>
            </div>

            <div className={styles.drawerBody}>
              <div className={styles.toolTypeGrid}>
                <button
                  className={`${styles.toolTypeCard} ${
                    newToolKind === "http_api" ? styles.toolTypeCardActive : ""
                  }`}
                  onClick={() => setNewToolKind("http_api")}
                  type="button"
                >
                  <span
                    className={styles.toolTypeIcon}
                    style={{ background: "#ea580c" }}
                  >
                    🌐
                  </span>
                  <strong>Integração Web (API)</strong>
                  <p>
                    Conecte um sistema externo por endereço web. A equipe
                    técnica define endereço, autenticação e parâmetros.
                  </p>
                </button>

                <button
                  className={`${styles.toolTypeCard} ${
                    newToolKind === "mcp_server" ? styles.toolTypeCardActive : ""
                  }`}
                  onClick={() => setNewToolKind("mcp_server")}
                  type="button"
                >
                  <span
                    className={styles.toolTypeIcon}
                    style={{ background: "#7c3aed" }}
                  >
                    🔌
                  </span>
                  <strong>Servidor de Ferramentas</strong>
                  <p>
                    Conecte um servidor institucional de ferramentas com
                    descoberta automática de recursos.
                  </p>
                </button>
              </div>

              {newToolKind ? (
                <form
                  className={styles.credForm}
                  onSubmit={(e) => void handleCreateCustomTool(e)}
                >
                  <label className={styles.field}>
                    Nome da ferramenta *
                    <input
                      autoFocus
                      onChange={(e) => setToolName(e.target.value)}
                      placeholder={
                        newToolKind === "http_api"
                          ? "Ex.: API Portal da Transparência"
                          : "Ex.: MCP Licitações Interno"
                      }
                      required
                      type="text"
                      value={toolName}
                    />
                  </label>

                  <div className={styles.twoCol}>
                    {newToolKind === "http_api" ? (
                      <label className={styles.field}>
                        Método HTTP
                        <select
                          onChange={(e) =>
                            setToolMethod(e.target.value as "GET" | "POST")
                          }
                          value={toolMethod}
                        >
                          <option value="GET">GET (Leitura)</option>
                          <option value="POST">POST (Consulta)</option>
                        </select>
                      </label>
                    ) : null}

                    <label className={styles.field}>
                      URL do endpoint *
                      <input
                        onChange={(e) => setToolUrl(e.target.value)}
                        placeholder="https://api.orgao.gov.br/v1/..."
                        required
                        type="url"
                        value={toolUrl}
                      />
                    </label>
                  </div>

                  <div className={styles.twoCol}>
                    <label className={styles.field}>
                      Header de autenticação
                      <input
                        onChange={(e) => setToolAuthHeader(e.target.value)}
                        type="text"
                        value={toolAuthHeader}
                      />
                    </label>
                    <label className={styles.field}>
                      Token / Chave (opcional)
                      <input
                        onChange={(e) => setToolSecret(e.target.value)}
                        placeholder="Bearer ..."
                        type="password"
                        value={toolSecret}
                      />
                    </label>
                  </div>

                  {newToolKind === "http_api" ? <div className={styles.vaultPicker}>
                    <span className={styles.vaultNote}>O token real é resolvido com segurança no servidor; esta tela trabalha apenas com a referência do Cofre.</span>
                    {vaultSecrets.length ? <div className={styles.vaultChips}>
                      {vaultSecrets.map((secret) => <button className={styles.vaultChip} key={secret.name} onClick={() => setToolSecret(`Bearer {{secret:${secret.name}}}`)} title="Usar este segredo" type="button">🔑 {secret.name}</button>)}
                    </div> : <span className={styles.vaultNote}>Nenhum segredo disponível no Cofre.</span>}
                    <button className={styles.vaultCreateToggle} onClick={() => setVaultCreateOpen((open) => !open)} type="button">+ Novo segredo</button>
                    {vaultCreateOpen ? <form className={styles.vaultCreateForm} onSubmit={(e) => void handleCreateVaultSecret(e)}>
                      <input aria-label="Nome do segredo" onChange={(e) => setVaultName(e.target.value)} placeholder="Nome (ex.: MEU_SISTEMA_TOKEN)" required value={vaultName} />
                      <input aria-label="Valor do segredo" onChange={(e) => setVaultValue(e.target.value)} placeholder="Valor do token" required type="password" value={vaultValue} />
                      <input aria-label="Descrição do segredo" onChange={(e) => setVaultDescription(e.target.value)} placeholder="Descrição (opcional)" value={vaultDescription} />
                      <button disabled={vaultSaving} type="submit">{vaultSaving ? "Salvando…" : "Salvar segredo"}</button>
                    </form> : null}
                  </div> : null}

                  <label className={styles.field}>
                    Descrição
                    <input
                      onChange={(e) => setToolDesc(e.target.value)}
                      placeholder="O que esta integração consulta em modo somente leitura..."
                      type="text"
                      value={toolDesc}
                    />
                  </label>

                  <button
                    className={styles.whiteBtn}
                    disabled={savingTool}
                    type="submit"
                  >
                    {savingTool
                      ? "Testando e salvando..."
                      : "Salvar e testar ferramenta"}
                  </button>
                </form>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
