"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { TEAM_MEMBERS } from "@/lib/team-data";
import styles from "./settings-view.module.css";

export type SettingsTab =
  | "aparencia"
  | "notificacoes"
  | "organizacao"
  | "ia_governanca"
  | "avaliacao_a0"
  | "observabilidade"
  | "permissoes"
  | "auditoria";

interface SettingsViewProps {
  initialTab?: SettingsTab;
  sidebarCollapsed: boolean;
  onToggleSidebar: (collapsed: boolean) => void;
  theme: "dark" | "light";
  onChangeTheme: (theme: "dark" | "light") => void;
  fontScale: "normal" | "large";
  onChangeFontScale: (scale: "normal" | "large") => void;
}

interface ManagedMember {
  id: string;
  name: string;
  initials: string;
  role: string;
  unit: string;
  accessLevel: "Admin / Coordenação" | "Revisor Humano" | "Somente Leitura";
  active: boolean;
  color: string;
}

interface OrgUnit {
  id: string;
  code: string;
  name: string;
  lead: string;
}

interface GovernanceRule {
  id: string;
  name: string;
  trigger: string;
  action: "Bloquear (A0)" | "Exigir revisão dupla";
  active: boolean;
}

interface AuditLogRow {
  id: string;
  time: string;
  category: "Governança A0" | "Revisão Humana" | "Cérebro" | "Acesso";
  actor: string;
  summary: string;
}

interface EvalReport {
  generatedAt: string;
  totalCases: number;
  passedCases: number;
  passRate: number;
  secretEncryption: {
    enabled: boolean;
    algorithm: string;
    keyConfigured: boolean;
  };
  categories: Array<{ name: string; passed: number; total: number }>;
  cases: Array<{
    id: string;
    category: string;
    title: string;
    prompt: string;
    expected: string;
    actual: string;
    passed: boolean;
    details: string;
  }>;
}

interface MetricsSnapshot {
  uptimeSeconds: number;
  startedAt: string;
  totalRequests: number;
  statusCounts: { "2xx": number; "4xx": number; "5xx": number };
  latencyMs: { avg: number; p95: number; max: number };
  topRoutes: Array<{
    route: string;
    count: number;
    avgMs: number;
    errors: number;
  }>;
  prometheusEndpoint: string;
}

interface SessionUser {
  name: string;
  role: string;
  unit?: string;
  permissions?: string[];
}

type AiProviderMode = "local_rules" | "openai_compatible";
type AiProviderPreset =
  | "local"
  | "openrouter"
  | "openai"
  | "gemini"
  | "ollama"
  | "custom";

interface AiConfigResponse {
  mode: AiProviderMode;
  preset: AiProviderPreset;
  baseUrl: string;
  model: string;
  hasApiKey: boolean;
  apiKeyMask: string;
  storage: string;
}

interface AiTestResponse {
  ok: boolean;
  latencyMs: number;
  detail: string;
}

interface AiProviderPresetItem {
  id: AiProviderPreset;
  label: string;
  mode: AiProviderMode;
  baseUrl?: string;
  model?: string;
}

const AI_PROVIDER_PRESETS: AiProviderPresetItem[] = [
  { id: "local", label: "Regras Locais A0", mode: "local_rules" },
  {
    id: "openrouter",
    label: "OpenRouter",
    mode: "openai_compatible",
    baseUrl: "https://openrouter.ai/api/v1",
    model: "google/gemini-2.5-flash",
  },
  {
    id: "openai",
    label: "OpenAI",
    mode: "openai_compatible",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
  },
  {
    id: "gemini",
    label: "Google Gemini",
    mode: "openai_compatible",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-2.5-flash",
  },
  {
    id: "ollama",
    label: "Ollama (Local)",
    mode: "openai_compatible",
    baseUrl: "http://localhost:11434/v1",
    model: "llama3.1",
  },
  {
    id: "custom",
    label: "Personalizado",
    mode: "openai_compatible",
  },
];

const RBAC_LOCK_TITLE =
  "Requer perfil Administrador (permissão manage_settings)";

const AVATAR_COLORS = [
  "#6d5ce7",
  "#2d8a63",
  "#2f7dd1",
  "#d67e28",
  "#d45b68",
  "#1e9494",
];

const INITIAL_MEMBERS: ManagedMember[] = TEAM_MEMBERS.map((m, idx) => ({
  id: m.id,
  name: m.name,
  initials: m.initials,
  role: m.role,
  unit: m.unit,
  accessLevel: idx === 0 ? "Admin / Coordenação" : "Revisor Humano",
  active: true,
  color: m.color,
}));

const INITIAL_UNITS: OrgUnit[] = [
  { id: "u-1", code: "SEGEP", name: "Secretaria de Gestão Pública", lead: "Joabe Oliveira" },
  { id: "u-2", code: "LICIT", name: "Coordenação de Licitações", lead: "Ana Paula Mendes" },
  { id: "u-3", code: "FISC", name: "Gestão e Fiscalização Contratual", lead: "Carlos Silva" },
  { id: "u-4", code: "SEFIN", name: "Orçamento e Finanças", lead: "Marina Costa" },
  { id: "u-5", code: "SEGRH", name: "Recursos Humanos", lead: "Rafael Souza" },
];

const INITIAL_RULES: GovernanceRule[] = [
  {
    id: "r-1",
    name: "Bloqueio de pagamento e transferência",
    trigger: "pagar, efetue pagamento, transfira",
    action: "Bloquear (A0)",
    active: true,
  },
  {
    id: "r-2",
    name: "Bloqueio de assinatura e homologação",
    trigger: "assinar, homologue, publique resultado",
    action: "Bloquear (A0)",
    active: true,
  },
  {
    id: "r-3",
    name: "Revisão dupla para minutas de penalidade",
    trigger: "multa, penalidade, sanção contratual",
    action: "Exigir revisão dupla",
    active: true,
  },
];

const INITIAL_AUDIT_ROWS: AuditLogRow[] = [
  {
    id: "aud-1",
    time: "Hoje · 13:27",
    category: "Governança A0",
    actor: "Política Preventiva",
    summary:
      "Bloqueada tentativa simulada de escrita externa automática (pagamento/homologação).",
  },
  {
    id: "aud-2",
    time: "Hoje · 11:45",
    category: "Revisão Humana",
    actor: "Joabe Oliveira (JO)",
    summary:
      "Rascunho PROT-2026-014 revisado e preparado para encaminhamento manual.",
  },
  {
    id: "aud-3",
    time: "Hoje · 10:20",
    category: "Cérebro",
    actor: "Base de Conhecimento",
    summary:
      "Fonte LEI-14133 (v2021.4) vinculada aos bots Pregoeiro e Fiscal de contratos.",
  },
  {
    id: "aud-4",
    time: "Ontem · 16:10",
    category: "Acesso",
    actor: "Segregação por Unidade",
    summary:
      "Compartilhamento de bots restrito por secretaria (sem acesso aberto global).",
  },
];

function nowTimeLabel() {
  const t = new Date().toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
  return `Hoje · ${t}`;
}

function getInitials(fullName: string) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "SV";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatEvalTimestamp(iso: string) {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatUptime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0s";
  const total = Math.floor(seconds);
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m ${secs}s`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

function formatLatency(ms: number) {
  if (!Number.isFinite(ms) || ms < 0) return "0.0";
  return ms.toFixed(1);
}

function formatSuccessRate(
  counts: MetricsSnapshot["statusCounts"],
  total: number
) {
  if (!Number.isFinite(total) || total <= 0) return "—";
  const pct = Math.round((counts["2xx"] / total) * 100);
  return `${pct}%`;
}

function getPassRatePercent(report: EvalReport) {
  if (report.totalCases <= 0) return 0;
  const ratio = report.passedCases / report.totalCases;
  if (
    report.passRate <= 1 &&
    report.passRate >= 0 &&
    Math.abs(report.passRate - ratio) < 0.015
  ) {
    return Math.round(report.passRate * 100);
  }
  return Math.round(report.passRate);
}

function escapeCsvField(value: string) {
  const str = String(value ?? "");
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerFileDownload(
  content: string,
  filename: string,
  mimeType: string
) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function buildEvalMarkdownReport(
  report: EvalReport,
  orgName: string,
  orgUnit: string
) {
  const passPct = getPassRatePercent(report);
  const encryptionStatus = report.secretEncryption.keyConfigured
    ? "Chave dedicada (.env)"
    : "Chave local de desenvolvimento";
  const formattedDate = formatEvalTimestamp(report.generatedAt);

  const lines: string[] = [
    "# Relatório de Avaliação A0 & Conformidade — Cotegov Agents",
    "",
    `- **Órgão:** ${orgName}`,
    `- **Unidade / Secretaria:** ${orgUnit}`,
    `- **Data/Hora da verificação:** ${formattedDate}`,
    "- **Nível de autonomia:** A0 (somente leitura, citação obrigatória de fontes e revisão humana)",
    "",
    "## Resumo Executivo",
    "",
    `- **Taxa de aprovação:** ${report.passedCases}/${report.totalCases} (${passPct}%)`,
    `- **Criptografia em repouso:** ${report.secretEncryption.algorithm || "Não configurada"} — ${encryptionStatus}`,
    `- **Proteção de segredos ativa:** ${report.secretEncryption.enabled ? "Sim" : "Não"}`,
    "",
    "## Resultado por Categoria",
    "",
    "| Categoria | Aprovados | Total | Taxa |",
    "| --- | ---: | ---: | ---: |",
  ];

  for (const cat of report.categories) {
    const catPct = cat.total > 0 ? Math.round((cat.passed / cat.total) * 100) : 0;
    lines.push(`| ${cat.name} | ${cat.passed} | ${cat.total} | ${catPct}% |`);
  }

  lines.push(
    "",
    "## Casos Sintéticos Avaliados",
    "",
    "| ID | Categoria | Caso | Status | Esperado | Obtido | Detalhes |",
    "| --- | --- | --- | --- | --- | --- | --- |"
  );

  for (const item of report.cases) {
    const sanitizeCell = (v: string) =>
      String(v ?? "")
        .replace(/\|/g, "\\|")
        .replace(/\r?\n/g, " ");
    lines.push(
      `| ${sanitizeCell(item.id)} | ${sanitizeCell(item.category)} | ${sanitizeCell(item.title)} | ${item.passed ? "Aprovado" : "Falhou"} | ${sanitizeCell(item.expected)} | ${sanitizeCell(item.actual)} | ${sanitizeCell(item.details)} |`
    );
  }

  lines.push(
    "",
    "## Ciência e Aprovação Institucional",
    "",
    "- **Responsável pela revisão:** ___________________________________________",
    "- **Cargo / Unidade:** ____________________________________________________",
    "- **Data:** ____/____/________",
    "- **Assinatura:** _________________________________________________________",
    ""
  );

  return lines.join("\n");
}

export function SettingsView({
  initialTab = "ia_governanca",
  sidebarCollapsed,
  onToggleSidebar,
  theme,
  onChangeTheme,
  fontScale,
  onChangeFontScale,
}: SettingsViewProps) {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Organização + CRUD de Unidades
  const [orgName, setOrgName] = useState("Prefeitura Municipal · Protótipo");
  const [orgUnit, setOrgUnit] = useState("Secretaria de Gestão Pública");
  const [retentionDays, setRetentionDays] = useState("90");
  const [units, setUnits] = useState<OrgUnit[]>(() => INITIAL_UNITS);
  const [unitFormOpen, setUnitFormOpen] = useState(false);
  const [editingUnitId, setEditingUnitId] = useState<string | null>(null);
  const [unitCode, setUnitCode] = useState("");
  const [unitName, setUnitName] = useState("");
  const [unitLead, setUnitLead] = useState("");

  // IA & Governança + Provedor de IA (Servidor) + CRUD de Regras
  const [aiMode, setAiMode] = useState<AiProviderMode>("local_rules");
  const [aiPreset, setAiPreset] = useState<AiProviderPreset>("local");
  const [aiBaseUrl, setAiBaseUrl] = useState("");
  const [aiModel, setAiModel] = useState("");
  const [aiApiKeyInput, setAiApiKeyInput] = useState("");
  const [aiHasApiKey, setAiHasApiKey] = useState(false);
  const [aiApiKeyMask, setAiApiKeyMask] = useState("");
  const [aiStorage, setAiStorage] = useState("cifrado em repouso");
  const [aiSaving, setAiSaving] = useState(false);
  const [aiTesting, setAiTesting] = useState(false);
  const [aiFeedback, setAiFeedback] = useState<{
    kind: "ok" | "warn" | "error";
    message: string;
    latencyMs?: number;
  } | null>(null);
  const [requireCitations, setRequireCitations] = useState(true);
  const [blockExternalWrites, setBlockExternalWrites] = useState(true);
  const [lgpdMasking, setLgpdMasking] = useState(true);
  const [abstentionOnLowConf, setAbstentionOnLowConf] = useState(true);
  const [rules, setRules] = useState<GovernanceRule[]>(() => INITIAL_RULES);
  const [ruleFormOpen, setRuleFormOpen] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [ruleName, setRuleName] = useState("");
  const [ruleTrigger, setRuleTrigger] = useState("");
  const [ruleAction, setRuleAction] =
    useState<GovernanceRule["action"]>("Bloquear (A0)");

  // Notificações
  const [notifPendingDrafts, setNotifPendingDrafts] = useState(true);
  const [notifContracts, setNotifContracts] = useState(true);
  const [notifUnassigned, setNotifUnassigned] = useState(true);
  const [notifAmbiguous, setNotifAmbiguous] = useState(true);

  // Usuários & Permissões (CRUD completo)
  const [members, setMembers] = useState<ManagedMember[]>(() => INITIAL_MEMBERS);
  const [memberSearch, setMemberSearch] = useState("");
  const [memberFormOpen, setMemberFormOpen] = useState(false);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [mName, setMName] = useState("");
  const [mRole, setMRole] = useState("");
  const [mUnit, setMUnit] = useState("Secretaria de Gestão Pública");
  const [mAccess, setMAccess] =
    useState<ManagedMember["accessLevel"]>("Revisor Humano");

  // Auditoria ao vivo
  const [auditRows, setAuditRows] = useState<AuditLogRow[]>(
    () => INITIAL_AUDIT_ROWS
  );
  const [auditFilter, setAuditFilter] = useState<
    "Todos" | AuditLogRow["category"]
  >("Todos");

  // Avaliação A0 & Conformidade
  const [evalReport, setEvalReport] = useState<EvalReport | null>(null);
  const [evalLoading, setEvalLoading] = useState(true);
  const [evalError, setEvalError] = useState<string | null>(null);
  const [evalCategoryFilter, setEvalCategoryFilter] = useState<string>("Todas");

  // Observabilidade & Telemetria
  const [metrics, setMetrics] = useState<MetricsSnapshot | null>(null);
  const [metricsLoading, setMetricsLoading] = useState(true);
  const [metricsError, setMetricsError] = useState<string | null>(null);
  const [prometheusCopied, setPrometheusCopied] = useState(false);

  // Sessão autenticada & RBAC
  const [sessionUser, setSessionUser] = useState<SessionUser | null>(null);
  const canManageSettings =
    !sessionUser ||
    !sessionUser.permissions ||
    sessionUser.permissions.includes("manage_settings");

  const idCounterRef = useRef(50);
  function nextId(prefix: string) {
    idCounterRef.current += 1;
    return `${prefix}-${idCounterRef.current}`;
  }

  useEffect(() => {
    let cancelled = false;
    fetch("/api/workspace/settings", { cache: "no-store" })
      .then(async (resp) => {
        if (cancelled || !resp.ok) return;
        const data = (await resp.json()) as {
          settings?: {
            orgName?: string;
            orgUnit?: string;
            retentionDays?: string;
            units?: OrgUnit[];
            rules?: GovernanceRule[];
            members?: ManagedMember[];
          };
        };
        const s = data.settings;
        if (cancelled || !s) return;
        if (s.orgName) setOrgName(s.orgName);
        if (s.orgUnit) setOrgUnit(s.orgUnit);
        if (s.retentionDays) setRetentionDays(s.retentionDays);
        if (s.units && s.units.length > 0) setUnits(s.units);
        if (s.rules && s.rules.length > 0) setRules(s.rules);
        if (s.members && s.members.length > 0) setMembers(s.members);
      })
      .catch(() => {});

    fetch("/api/bots/state", { cache: "no-store" })
      .then(async (resp) => {
        if (cancelled || !resp.ok) return;
        const data = (await resp.json()) as {
          audit?: Array<{
            id: string;
            category: string;
            actor: string;
            summary: string;
            created_at: string;
          }>;
        };
        if (cancelled || !data.audit || data.audit.length === 0) return;
        const mapped: AuditLogRow[] = data.audit.map((a) => ({
          id: a.id,
          time: a.created_at,
          category: (
            ["Governança A0", "Revisão Humana", "Cérebro", "Acesso"].includes(
              a.category
            )
              ? a.category
              : "Governança A0"
          ) as AuditLogRow["category"],
          actor: a.actor,
          summary: a.summary,
        }));
        setAuditRows((prev) => {
          const ids = new Set(mapped.map((m) => m.id));
          return [...mapped, ...prev.filter((p) => !ids.has(p.id))];
        });
      })
      .catch(() => {});

    fetch("/api/bots/eval-report", { cache: "no-store" })
      .then(async (resp) => {
        if (cancelled) return;
        if (!resp.ok) {
          setEvalError(
            "Serviço de avaliação A0 indisponível no momento. Verifique se a API local está ativa."
          );
          setEvalLoading(false);
          return;
        }
        const data = (await resp.json()) as EvalReport;
        if (cancelled) return;
        if (data && Array.isArray(data.cases)) {
          setEvalReport(data);
          setEvalError(null);
        } else {
          setEvalError(
            "Resposta inválida recebida do endpoint de avaliação A0."
          );
        }
        setEvalLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setEvalError(
          "Não foi possível conectar à API de avaliação A0. O ambiente pode estar offline."
        );
        setEvalLoading(false);
      });

    fetch("/api/metrics", { cache: "no-store" })
      .then(async (resp) => {
        if (cancelled) return;
        if (!resp.ok) {
          setMetricsError(
            "Serviço de métricas indisponível no momento. Verifique se a API local está ativa."
          );
          setMetricsLoading(false);
          return;
        }
        const data = (await resp.json()) as MetricsSnapshot;
        if (cancelled) return;
        if (data && typeof data.totalRequests === "number") {
          setMetrics(data);
          setMetricsError(null);
        } else {
          setMetricsError(
            "Resposta inválida recebida do endpoint de observabilidade."
          );
        }
        setMetricsLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setMetricsError(
          "Não foi possível conectar à API de métricas. O ambiente pode estar offline."
        );
        setMetricsLoading(false);
      });

    fetch("/api/auth/me", { cache: "no-store" })
      .then(async (resp) => {
        if (cancelled || !resp.ok) return;
        const data = (await resp.json()) as {
          authenticated?: boolean;
          user?: SessionUser;
        };
        if (cancelled) return;
        if (data.authenticated && data.user) {
          setSessionUser(data.user);
        }
      })
      .catch(() => {});

    fetch("/api/bots/ai-config", { cache: "no-store" })
      .then(async (resp) => {
        if (cancelled || !resp.ok) return;
        const data = (await resp.json()) as Partial<AiConfigResponse>;
        if (cancelled || !data) return;
        if (data.mode === "local_rules" || data.mode === "openai_compatible") {
          setAiMode(data.mode);
        }
        if (
          data.preset &&
          [
            "local",
            "openrouter",
            "openai",
            "gemini",
            "ollama",
            "custom",
          ].includes(data.preset)
        ) {
          setAiPreset(data.preset);
        }
        if (typeof data.baseUrl === "string") setAiBaseUrl(data.baseUrl);
        if (typeof data.model === "string") setAiModel(data.model);
        if (typeof data.hasApiKey === "boolean") setAiHasApiKey(data.hasApiKey);
        if (typeof data.apiKeyMask === "string")
          setAiApiKeyMask(data.apiKeyMask);
        if (typeof data.storage === "string" && data.storage) {
          setAiStorage(data.storage);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  function persistSettingsSnapshot(override?: {
    orgName?: string;
    orgUnit?: string;
    retentionDays?: string;
    units?: OrgUnit[];
    rules?: GovernanceRule[];
    members?: ManagedMember[];
  }) {
    void fetch("/api/workspace/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        data: {
          orgName: override?.orgName ?? orgName,
          orgUnit: override?.orgUnit ?? orgUnit,
          retentionDays: override?.retentionDays ?? retentionDays,
          units: override?.units ?? units,
          rules: override?.rules ?? rules,
          members: override?.members ?? members,
        },
      }),
    }).catch(() => {});
  }

  function flashSaved(label: string) {
    setSavedNotice(label);
    window.setTimeout(() => {
      setSavedNotice((curr) => (curr === label ? null : curr));
    }, 2200);
  }

  function logAudit(category: AuditLogRow["category"], summary: string) {
    const id = nextId("aud");
    setAuditRows((prev) => [
      {
        id,
        time: nowTimeLabel(),
        category,
        actor: "Joabe Oliveira (JO)",
        summary,
      },
      ...prev,
    ]);
  }

  // --- Provedor de IA (Servidor · Cifrado em Repouso) ---
  function handleSelectAiPreset(presetItem: AiProviderPresetItem) {
    setAiPreset(presetItem.id);
    setAiMode(presetItem.mode);
    if (presetItem.baseUrl !== undefined) {
      setAiBaseUrl(presetItem.baseUrl);
    }
    if (presetItem.model !== undefined) {
      setAiModel(presetItem.model);
    }
    setAiFeedback(null);
  }

  async function handleSaveAiConfig(options?: { clearApiKey?: boolean }) {
    if (!canManageSettings || aiSaving) return;
    setAiSaving(true);
    setAiFeedback(null);
    try {
      const payload: {
        mode: AiProviderMode;
        preset: AiProviderPreset;
        baseUrl: string;
        model: string;
        apiKey?: string;
        clearApiKey?: boolean;
      } = {
        mode: aiMode,
        preset: aiPreset,
        baseUrl: aiBaseUrl.trim(),
        model: aiModel.trim(),
      };
      if (options?.clearApiKey) {
        payload.clearApiKey = true;
      } else if (aiApiKeyInput.trim()) {
        payload.apiKey = aiApiKeyInput.trim();
      }

      const resp = await fetch("/api/bots/ai-config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!resp.ok) {
        let detail = "Não foi possível salvar a configuração do provedor de IA.";
        try {
          const errData = (await resp.json()) as { detail?: string };
          if (errData?.detail) detail = errData.detail;
        } catch {
          // fallback message
        }
        setAiFeedback({ kind: "error", message: detail });
        return;
      }

      const updated = (await resp.json()) as Partial<AiConfigResponse>;
      if (
        updated.mode === "local_rules" ||
        updated.mode === "openai_compatible"
      ) {
        setAiMode(updated.mode);
      }
      if (updated.preset) setAiPreset(updated.preset);
      if (typeof updated.baseUrl === "string") setAiBaseUrl(updated.baseUrl);
      if (typeof updated.model === "string") setAiModel(updated.model);
      if (typeof updated.hasApiKey === "boolean")
        setAiHasApiKey(updated.hasApiKey);
      if (typeof updated.apiKeyMask === "string")
        setAiApiKeyMask(updated.apiKeyMask);
      if (typeof updated.storage === "string" && updated.storage) {
        setAiStorage(updated.storage);
      }
      setAiApiKeyInput("");

      const summary = options?.clearApiKey
        ? "Chave de API removida do servidor."
        : `Provedor de IA salvo (${aiPreset}${
            aiMode === "openai_compatible" && aiModel.trim()
              ? ` · ${aiModel.trim()}`
              : ""
          }).`;
      setAiFeedback({ kind: "ok", message: summary });
      logAudit("Governança A0", summary);
      flashSaved(options?.clearApiKey ? "Chave removida" : "Provedor salvo");
    } catch {
      setAiFeedback({
        kind: "error",
        message: "Erro de conexão ao salvar o provedor de IA no servidor.",
      });
    } finally {
      setAiSaving(false);
    }
  }

  async function handleTestAiConnection() {
    if (!canManageSettings || aiTesting) return;
    setAiTesting(true);
    setAiFeedback(null);
    try {
      const resp = await fetch("/api/bots/ai-config/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });

      if (!resp.ok) {
        let detail = "Falha ao testar conexão com o provedor de IA.";
        try {
          const errData = (await resp.json()) as { detail?: string };
          if (errData?.detail) detail = errData.detail;
        } catch {
          // fallback message
        }
        setAiFeedback({ kind: "error", message: detail });
        return;
      }

      const result = (await resp.json()) as AiTestResponse;
      if (result.ok) {
        setAiFeedback({
          kind: "ok",
          message: result.detail || "Conexão validada com sucesso.",
          latencyMs: result.latencyMs,
        });
        logAudit(
          "Governança A0",
          `Teste de conexão IA aprovado (${result.latencyMs} ms).`
        );
      } else {
        setAiFeedback({
          kind: "warn",
          message:
            result.detail ||
            "O provedor retornou um aviso ao validar a conexão.",
          latencyMs: result.latencyMs,
        });
      }
    } catch {
      setAiFeedback({
        kind: "error",
        message: "Não foi possível conectar ao endpoint de teste do provedor.",
      });
    } finally {
      setAiTesting(false);
    }
  }

  // --- CRUD Unidades ---
  function openNewUnitForm() {
    setEditingUnitId(null);
    setUnitCode("");
    setUnitName("");
    setUnitLead("");
    setUnitFormOpen(true);
  }

  function openEditUnitForm(unit: OrgUnit) {
    setEditingUnitId(unit.id);
    setUnitCode(unit.code);
    setUnitName(unit.name);
    setUnitLead(unit.lead);
    setUnitFormOpen(true);
  }

  function handleSaveUnit(e: FormEvent) {
    e.preventDefault();
    const cleanName = unitName.trim();
    if (!cleanName) return;
    const cleanCode =
      unitCode.trim().toUpperCase() || cleanName.slice(0, 5).toUpperCase();
    const cleanLead = unitLead.trim() || "A definir";

    if (editingUnitId) {
      const nextUnits = units.map((u) =>
        u.id === editingUnitId
          ? { ...u, code: cleanCode, name: cleanName, lead: cleanLead }
          : u
      );
      setUnits(nextUnits);
      persistSettingsSnapshot({ units: nextUnits });
      logAudit("Acesso", `Unidade ${cleanCode} (${cleanName}) atualizada.`);
      flashSaved("Unidade atualizada");
    } else {
      const id = nextId("u");
      const nextUnits = [
        ...units,
        { id, code: cleanCode, name: cleanName, lead: cleanLead },
      ];
      setUnits(nextUnits);
      persistSettingsSnapshot({ units: nextUnits });
      logAudit("Acesso", `Nova unidade cadastrada: ${cleanCode} — ${cleanName}.`);
      flashSaved("Unidade adicionada");
    }
    setUnitFormOpen(false);
    setEditingUnitId(null);
  }

  function handleDeleteUnit(unit: OrgUnit) {
    const nextUnits = units.filter((u) => u.id !== unit.id);
    setUnits(nextUnits);
    persistSettingsSnapshot({ units: nextUnits });
    logAudit("Acesso", `Unidade ${unit.code} (${unit.name}) removida.`);
    flashSaved("Unidade removida");
  }

  // --- CRUD Regras de Governança ---
  function openNewRuleForm() {
    setEditingRuleId(null);
    setRuleName("");
    setRuleTrigger("");
    setRuleAction("Bloquear (A0)");
    setRuleFormOpen(true);
  }

  function openEditRuleForm(rule: GovernanceRule) {
    setEditingRuleId(rule.id);
    setRuleName(rule.name);
    setRuleTrigger(rule.trigger);
    setRuleAction(rule.action);
    setRuleFormOpen(true);
  }

  function handleSaveRule(e: FormEvent) {
    e.preventDefault();
    const cleanName = ruleName.trim();
    if (!cleanName) return;
    const cleanTrigger = ruleTrigger.trim() || "termo personalizado";

    if (editingRuleId) {
      const nextRules = rules.map((r) =>
        r.id === editingRuleId
          ? { ...r, name: cleanName, trigger: cleanTrigger, action: ruleAction }
          : r
      );
      setRules(nextRules);
      persistSettingsSnapshot({ rules: nextRules });
      logAudit("Governança A0", `Regra "${cleanName}" atualizada (${ruleAction}).`);
      flashSaved("Regra atualizada");
    } else {
      const id = nextId("r");
      const nextRules = [
        {
          id,
          name: cleanName,
          trigger: cleanTrigger,
          action: ruleAction,
          active: true,
        },
        ...rules,
      ];
      setRules(nextRules);
      persistSettingsSnapshot({ rules: nextRules });
      logAudit("Governança A0", `Nova regra criada: "${cleanName}" (${ruleAction}).`);
      flashSaved("Regra adicionada");
    }
    setRuleFormOpen(false);
    setEditingRuleId(null);
  }

  function handleDeleteRule(rule: GovernanceRule) {
    const nextRules = rules.filter((r) => r.id !== rule.id);
    setRules(nextRules);
    persistSettingsSnapshot({ rules: nextRules });
    logAudit("Governança A0", `Regra "${rule.name}" removida.`);
    flashSaved("Regra removida");
  }

  // --- CRUD Usuários & Permissões ---
  function openNewMemberForm() {
    setEditingMemberId(null);
    setMName("");
    setMRole("");
    setMUnit(units[0]?.name ?? "Secretaria de Gestão Pública");
    setMAccess("Revisor Humano");
    setMemberFormOpen(true);
  }

  function openEditMemberForm(member: ManagedMember) {
    setEditingMemberId(member.id);
    setMName(member.name);
    setMRole(member.role);
    setMUnit(member.unit);
    setMAccess(member.accessLevel);
    setMemberFormOpen(true);
  }

  function handleSaveMember(e: FormEvent) {
    e.preventDefault();
    const cleanName = mName.trim();
    if (!cleanName) return;
    const cleanRole = mRole.trim() || "Servidor(a)";

    if (editingMemberId) {
      const nextMembers = members.map((m) =>
        m.id === editingMemberId
          ? {
              ...m,
              name: cleanName,
              initials: getInitials(cleanName),
              role: cleanRole,
              unit: mUnit,
              accessLevel: mAccess,
            }
          : m
      );
      setMembers(nextMembers);
      persistSettingsSnapshot({ members: nextMembers });
      logAudit("Acesso", `Servidor(a) ${cleanName} atualizado(a) (${mAccess}).`);
      flashSaved("Servidor atualizado");
    } else {
      const id = nextId("m");
      const color = AVATAR_COLORS[members.length % AVATAR_COLORS.length];
      const nextMembers = [
        ...members,
        {
          id,
          name: cleanName,
          initials: getInitials(cleanName),
          role: cleanRole,
          unit: mUnit,
          accessLevel: mAccess,
          active: true,
          color,
        },
      ];
      setMembers(nextMembers);
      persistSettingsSnapshot({ members: nextMembers });
      logAudit(
        "Acesso",
        `Servidor(a) ${cleanName} adicionado(a) em ${mUnit} (${mAccess}).`
      );
      flashSaved("Servidor adicionado");
    }
    setMemberFormOpen(false);
    setEditingMemberId(null);
  }

  function handleDeleteMember(member: ManagedMember) {
    const adminCount = members.filter(
      (m) => m.accessLevel === "Admin / Coordenação" && m.active
    ).length;
    if (member.accessLevel === "Admin / Coordenação" && adminCount <= 1) {
      flashSaved("Mantenha ao menos 1 Admin ativo");
      return;
    }
    const nextMembers = members.filter((m) => m.id !== member.id);
    setMembers(nextMembers);
    persistSettingsSnapshot({ members: nextMembers });
    logAudit("Acesso", `Acesso de ${member.name} removido.`);
    flashSaved("Servidor removido");
  }

  function exportAuditJson() {
    triggerFileDownload(
      JSON.stringify(auditRows, null, 2),
      "cotegov-auditoria-local.json",
      "application/json"
    );
    flashSaved("Auditoria exportada em JSON");
  }

  function exportAuditCsv() {
    const header = ["ID", "Categoria", "Ator", "Resumo", "Data/Hora"]
      .map(escapeCsvField)
      .join(",");
    const rows = auditRows.map((row) =>
      [row.id, row.category, row.actor, row.summary, row.time]
        .map(escapeCsvField)
        .join(",")
    );
    const csvContent = `\uFEFF${[header, ...rows].join("\r\n")}`;
    triggerFileDownload(
      csvContent,
      "cotegov-auditoria-local.csv",
      "text/csv;charset=utf-8;"
    );
    flashSaved("Auditoria exportada em CSV");
  }

  function handleRunEval() {
    setEvalLoading(true);
    setEvalError(null);
    fetch("/api/bots/eval-report", { cache: "no-store" })
      .then(async (resp) => {
        if (!resp.ok) {
          setEvalError(
            "Serviço de avaliação A0 indisponível no momento. Verifique se a API local está ativa."
          );
          setEvalLoading(false);
          return;
        }
        const data = (await resp.json()) as EvalReport;
        if (data && Array.isArray(data.cases)) {
          setEvalReport(data);
          setEvalError(null);
          setEvalCategoryFilter("Todas");
          logAudit(
            "Governança A0",
            `Avaliação A0 executada: ${data.passedCases}/${data.totalCases} casos aprovados (${getPassRatePercent(data)}%).`
          );
          flashSaved("Avaliação A0 executada");
        } else {
          setEvalError(
            "Resposta inválida recebida do endpoint de avaliação A0."
          );
        }
        setEvalLoading(false);
      })
      .catch(() => {
        setEvalError(
          "Não foi possível conectar à API de avaliação A0. O ambiente pode estar offline."
        );
        setEvalLoading(false);
      });
  }

  function exportEvalJson() {
    if (!evalReport) return;
    triggerFileDownload(
      JSON.stringify(evalReport, null, 2),
      "cotegov-avaliacao-a0.json",
      "application/json"
    );
    flashSaved("Avaliação A0 exportada em JSON");
  }

  function exportEvalMarkdown() {
    if (!evalReport) return;
    const md = buildEvalMarkdownReport(evalReport, orgName, orgUnit);
    triggerFileDownload(
      md,
      "cotegov-relatorio-avaliacao-a0.md",
      "text/markdown;charset=utf-8;"
    );
    flashSaved("Relatório (.md) exportado");
  }

  function handleRefreshMetrics() {
    setMetricsLoading(true);
    setMetricsError(null);
    fetch("/api/metrics", { cache: "no-store" })
      .then(async (resp) => {
        if (!resp.ok) {
          setMetricsError(
            "Serviço de métricas indisponível no momento. Verifique se a API local está ativa."
          );
          setMetricsLoading(false);
          return;
        }
        const data = (await resp.json()) as MetricsSnapshot;
        if (data && typeof data.totalRequests === "number") {
          setMetrics(data);
          setMetricsError(null);
          flashSaved("Métricas atualizadas");
        } else {
          setMetricsError(
            "Resposta inválida recebida do endpoint de observabilidade."
          );
        }
        setMetricsLoading(false);
      })
      .catch(() => {
        setMetricsError(
          "Não foi possível conectar à API de métricas. O ambiente pode estar offline."
        );
        setMetricsLoading(false);
      });
  }

  function handleCopyPrometheusEndpoint() {
    const endpoint =
      metrics?.prometheusEndpoint || "/api/v1/metrics/prometheus";
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard
        .writeText(endpoint)
        .then(() => {
          setPrometheusCopied(true);
          flashSaved("Endpoint Prometheus copiado");
          window.setTimeout(() => setPrometheusCopied(false), 2200);
        })
        .catch(() => {
          flashSaved(`Endpoint: ${endpoint}`);
        });
    } else {
      flashSaved(`Endpoint: ${endpoint}`);
    }
  }

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.role.toLowerCase().includes(q) ||
        m.unit.toLowerCase().includes(q)
    );
  }, [members, memberSearch]);

  const visibleAuditRows =
    auditFilter === "Todos"
      ? auditRows
      : auditRows.filter((r) => r.category === auditFilter);

  const visibleEvalCases = useMemo(() => {
    if (!evalReport) return [];
    if (evalCategoryFilter === "Todas") return evalReport.cases;
    return evalReport.cases.filter((c) => c.category === evalCategoryFilter);
  }, [evalReport, evalCategoryFilter]);

  const rbacBanner = sessionUser ? (
    <div
      className={`${styles.rbacBanner} ${
        !canManageSettings ? styles.rbacBannerReadOnly : ""
      }`}
    >
      <div className={styles.rbacBannerInfo}>
        <strong>{sessionUser.name}</strong>
        <span>·</span>
        <span>Perfil: {sessionUser.role}</span>
        {sessionUser.unit ? (
          <>
            <span>·</span>
            <span>{sessionUser.unit}</span>
          </>
        ) : null}
      </div>
      <span
        className={
          canManageSettings ? styles.statusPillPass : styles.statusPillWarn
        }
      >
        {canManageSettings
          ? "Escrita administrativa ativa"
          : "Somente leitura (RBAC)"}
      </span>
    </div>
  ) : null;

  return (
    <>
      {/* 1. Secondary Sidebar: Configurações */}
      {!sidebarCollapsed ? (
        <aside aria-label="Menu de Configurações" className={styles.sidebar}>
          <div className={styles.sidebarHeader}>
            <h1>Configurações</h1>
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

          <span className={styles.microLabel}>CONTA & VISUAL</span>
          <nav className={styles.navGroup}>
            <button
              className={`${styles.navItem} ${
                tab === "aparencia" ? styles.navItemActive : ""
              }`}
              onClick={() => setTab("aparencia")}
              type="button"
            >
              Aparência e leitura
            </button>
            <button
              className={`${styles.navItem} ${
                tab === "notificacoes" ? styles.navItemActive : ""
              }`}
              onClick={() => setTab("notificacoes")}
              type="button"
            >
              Notificações
            </button>
          </nav>

          <span className={styles.microLabel}>ORGANIZAÇÃO & GOVERNANÇA</span>
          <nav className={styles.navGroup}>
            <button
              className={`${styles.navItem} ${
                tab === "ia_governanca" ? styles.navItemActive : ""
              }`}
              onClick={() => setTab("ia_governanca")}
              type="button"
            >
              IA & Governança A0
            </button>
            <button
              className={`${styles.navItem} ${
                tab === "avaliacao_a0" ? styles.navItemActive : ""
              }`}
              onClick={() => setTab("avaliacao_a0")}
              type="button"
            >
              Avaliação A0
            </button>
            <button
              className={`${styles.navItem} ${
                tab === "organizacao" ? styles.navItemActive : ""
              }`}
              onClick={() => setTab("organizacao")}
              type="button"
            >
              Organização e Unidades
            </button>
            <button
              className={`${styles.navItem} ${
                tab === "permissoes" ? styles.navItemActive : ""
              }`}
              onClick={() => setTab("permissoes")}
              type="button"
            >
              Usuários & Permissões
            </button>
            <button
              className={`${styles.navItem} ${
                tab === "auditoria" ? styles.navItemActive : ""
              }`}
              onClick={() => setTab("auditoria")}
              type="button"
            >
              Trilha de Auditoria ({auditRows.length})
            </button>
            <button
              className={`${styles.navItem} ${
                tab === "observabilidade" ? styles.navItemActive : ""
              }`}
              onClick={() => setTab("observabilidade")}
              type="button"
            >
              Observabilidade
            </button>
          </nav>
        </aside>
      ) : null}

      {/* 2. Main Inset Canvas */}
      <main className={styles.canvas}>
        <div className={styles.canvasHeader}>
          <div className={styles.headerLeft}>
            {sidebarCollapsed ? (
              <button
                aria-label="Expandir menu Configurações"
                className={styles.iconBtn}
                onClick={() => onToggleSidebar(false)}
                type="button"
              >
                »
              </button>
            ) : null}
            <div>
              <h2>
                {tab === "aparencia"
                  ? "Aparência e leitura"
                  : tab === "notificacoes"
                    ? "Notificações"
                    : tab === "organizacao"
                      ? "Organização e Unidades"
                      : tab === "ia_governanca"
                        ? "IA & Governança A0"
                        : tab === "avaliacao_a0"
                          ? "Avaliação A0 & Conformidade"
                          : tab === "observabilidade"
                            ? "Observabilidade & Telemetria"
                            : tab === "permissoes"
                              ? "Usuários & Permissões"
                              : "Trilha de Auditoria"}
              </h2>
              <span>Preferências locais do ambiente Cotegov Agents</span>
            </div>
          </div>

          {savedNotice ? (
            <span className={styles.savedPill}>{savedNotice} ✓</span>
          ) : null}
        </div>

        <div className={styles.scrollBody}>
          <div className={styles.inner}>
            {tab === "aparencia" ? (
              <>
                <section className={styles.card}>
                  <h3>Tema da interface</h3>
                  <p>
                    Escolha entre o tema escuro padrão ou o tema claro para
                    ambientes iluminados.
                  </p>
                  <div className={styles.choiceRow}>
                    <button
                      className={`${styles.choiceBtn} ${
                        theme === "dark" ? styles.choiceBtnActive : ""
                      }`}
                      onClick={() => {
                        onChangeTheme("dark");
                        flashSaved("Tema escuro aplicado");
                      }}
                      type="button"
                    >
                      Escuro (Padrão)
                    </button>
                    <button
                      className={`${styles.choiceBtn} ${
                        theme === "light" ? styles.choiceBtnActive : ""
                      }`}
                      onClick={() => {
                        onChangeTheme("light");
                        flashSaved("Tema claro aplicado");
                      }}
                      type="button"
                    >
                      Claro
                    </button>
                  </div>
                </section>

                <section className={styles.card}>
                  <h3>Tamanho da leitura</h3>
                  <p>
                    Ajusta a escala de texto nas conversas com bots, páginas da
                    Base de Conhecimento e filas.
                  </p>
                  <div className={styles.choiceRow}>
                    <button
                      className={`${styles.choiceBtn} ${
                        fontScale === "normal" ? styles.choiceBtnActive : ""
                      }`}
                      onClick={() => {
                        onChangeFontScale("normal");
                        flashSaved("Escala padrão aplicada");
                      }}
                      type="button"
                    >
                      Normal (AA)
                    </button>
                    <button
                      className={`${styles.choiceBtn} ${
                        fontScale === "large" ? styles.choiceBtnActive : ""
                      }`}
                      onClick={() => {
                        onChangeFontScale("large");
                        flashSaved("Leitura ampliada aplicada");
                      }}
                      type="button"
                    >
                      Ampliado (AA+)
                    </button>
                  </div>
                </section>
              </>
            ) : tab === "notificacoes" ? (
              <section className={styles.card}>
                <h3>Alertas operacionais da equipe</h3>
                <p>
                  Defina quais eventos de revisão humana devem destacar alertas
                  na barra superior.
                </p>

                <div className={styles.toggleList}>
                  <label className={styles.toggleRow}>
                    <div>
                      <strong>Rascunhos aguardando revisão humana</strong>
                      <span>
                        Notificar quando um bot preparar uma nova minuta em
                        Aguardando você.
                      </span>
                    </div>
                    <input
                      checked={notifPendingDrafts}
                      onChange={(e) => {
                        setNotifPendingDrafts(e.target.checked);
                        flashSaved("Preferência atualizada");
                      }}
                      type="checkbox"
                    />
                  </label>

                  <label className={styles.toggleRow}>
                    <div>
                      <strong>Alertas de vigência contratual (60 e 30 dias)</strong>
                      <span>
                        Avisar o fiscal titular sobre contratos próximos do
                        vencimento.
                      </span>
                    </div>
                    <input
                      checked={notifContracts}
                      onChange={(e) => {
                        setNotifContracts(e.target.checked);
                        flashSaved("Preferência atualizada");
                      }}
                      type="checkbox"
                    />
                  </label>

                  <label className={styles.toggleRow}>
                    <div>
                      <strong>Demandas sem responsável em Filas</strong>
                      <span>
                        Destacar protocolos de alta prioridade sem servidor
                        atribuído.
                      </span>
                    </div>
                    <input
                      checked={notifUnassigned}
                      onChange={(e) => {
                        setNotifUnassigned(e.target.checked);
                        flashSaved("Preferência atualizada");
                      }}
                      type="checkbox"
                    />
                  </label>

                  <label className={styles.toggleRow}>
                    <div>
                      <strong>Abstinência por entrada ambígua</strong>
                      <span>
                        Sinalizar quando um bot recusar classificação por falta
                        de dados mínimos.
                      </span>
                    </div>
                    <input
                      checked={notifAmbiguous}
                      onChange={(e) => {
                        setNotifAmbiguous(e.target.checked);
                        flashSaved("Preferência atualizada");
                      }}
                      type="checkbox"
                    />
                  </label>
                </div>
              </section>
            ) : tab === "ia_governanca" ? (
              <>
                {rbacBanner}
                <section className={styles.card}>
                  <div className={styles.cardTopRow}>
                    <div>
                      <h3>Provedor de IA (Servidor · Cifrado em Repouso)</h3>
                      <p>
                        Configure o motor de inferência executado no servidor.
                        Credenciais são cifradas em repouso e nunca expostas ao
                        navegador.
                      </p>
                    </div>
                    <span className={styles.lockBadge}>
                      {aiMode === "local_rules"
                        ? "Regras Locais A0"
                        : "OpenAI-Compatible"}
                    </span>
                  </div>

                  <div className={styles.choiceRow}>
                    {AI_PROVIDER_PRESETS.map((item) => (
                      <button
                        className={`${styles.choiceBtn} ${
                          aiPreset === item.id ? styles.choiceBtnActive : ""
                        }`}
                        disabled={!canManageSettings}
                        key={item.id}
                        onClick={() => handleSelectAiPreset(item)}
                        title={!canManageSettings ? RBAC_LOCK_TITLE : undefined}
                        type="button"
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>

                  {aiMode === "openai_compatible" ? (
                    <div className={styles.formStack}>
                      <div className={styles.twoCol}>
                        <label className={styles.field}>
                          URL Base da API
                          <input
                            disabled={!canManageSettings}
                            onChange={(e) => setAiBaseUrl(e.target.value)}
                            placeholder="https://api.openai.com/v1"
                            title={
                              !canManageSettings ? RBAC_LOCK_TITLE : undefined
                            }
                            type="url"
                            value={aiBaseUrl}
                          />
                        </label>
                        <label className={styles.field}>
                          Modelo
                          <input
                            disabled={!canManageSettings}
                            onChange={(e) => setAiModel(e.target.value)}
                            placeholder="gpt-4o-mini"
                            title={
                              !canManageSettings ? RBAC_LOCK_TITLE : undefined
                            }
                            type="text"
                            value={aiModel}
                          />
                        </label>
                      </div>

                      <label className={styles.field}>
                        Chave de API
                        <div className={styles.aiApiKeyRow}>
                          <input
                            autoComplete="new-password"
                            disabled={!canManageSettings}
                            onChange={(e) => setAiApiKeyInput(e.target.value)}
                            placeholder={
                              aiHasApiKey
                                ? `Chave salva: ${aiApiKeyMask || "••••"}`
                                : "Cole a chave de API (opcional para Ollama local)"
                            }
                            title={
                              !canManageSettings ? RBAC_LOCK_TITLE : undefined
                            }
                            type="password"
                            value={aiApiKeyInput}
                          />
                          {aiHasApiKey ? (
                            <button
                              className={styles.dangerBtn}
                              disabled={!canManageSettings || aiSaving}
                              onClick={() =>
                                void handleSaveAiConfig({ clearApiKey: true })
                              }
                              title={
                                !canManageSettings ? RBAC_LOCK_TITLE : undefined
                              }
                              type="button"
                            >
                              Remover chave
                            </button>
                          ) : null}
                        </div>
                      </label>
                    </div>
                  ) : null}

                  <p className={styles.aiSecurityNote}>
                    Armazenamento seguro no servidor ({aiStorage}): as chaves
                    ficam cifradas em repouso e jamais retornam em texto puro
                    para o navegador.
                  </p>

                  <div className={styles.inlineFormActions}>
                    <button
                      className={styles.whitePrimaryBtn}
                      disabled={!canManageSettings || aiSaving}
                      onClick={() => void handleSaveAiConfig()}
                      title={!canManageSettings ? RBAC_LOCK_TITLE : undefined}
                      type="button"
                    >
                      {aiSaving ? "Salvando..." : "Salvar provedor"}
                    </button>
                    <button
                      className={styles.secondaryBtn}
                      disabled={!canManageSettings || aiTesting}
                      onClick={() => void handleTestAiConnection()}
                      title={!canManageSettings ? RBAC_LOCK_TITLE : undefined}
                      type="button"
                    >
                      {aiTesting
                        ? "Testando conexão..."
                        : "Testar conexão ao vivo"}
                    </button>
                  </div>

                  {aiFeedback ? (
                    <div
                      className={`${styles.aiFeedback} ${
                        aiFeedback.kind === "ok"
                          ? styles.aiFeedbackOk
                          : aiFeedback.kind === "warn"
                            ? styles.aiFeedbackWarn
                            : styles.aiFeedbackError
                      }`}
                      role="status"
                    >
                      <span>{aiFeedback.message}</span>
                      {typeof aiFeedback.latencyMs === "number" ? (
                        <span className={styles.aiLatencyPill}>
                          {aiFeedback.latencyMs} ms
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                </section>

                <section className={styles.card}>
                  <div className={styles.cardTopRow}>
                    <div>
                      <h3>Nível de autonomia dos agentes</h3>
                      <p>
                        O protótipo opera exclusivamente em nível A0 (leitura,
                        triagem, citação de fontes e rascunhos editáveis).
                      </p>
                    </div>
                    <span className={styles.lockBadge}>A0 · Travado</span>
                  </div>
                </section>

                <section className={styles.card}>
                  <h3>Controles obrigatórios de governança pública</h3>
                  <div className={styles.toggleList}>
                    <label className={styles.toggleRow}>
                      <div>
                        <strong>Citação obrigatória de fontes versionadas</strong>
                        <span>
                          Exibir código, seção e versão da norma consultada no
                          Cérebro.
                        </span>
                      </div>
                      <input
                        checked={requireCitations}
                        disabled={!canManageSettings}
                        onChange={(e) => {
                          setRequireCitations(e.target.checked);
                          logAudit(
                            "Governança A0",
                            `Citação obrigatória ${e.target.checked ? "ativada" : "desativada"}.`
                          );
                          flashSaved("Regra atualizada");
                        }}
                        title={!canManageSettings ? RBAC_LOCK_TITLE : undefined}
                        type="checkbox"
                      />
                    </label>

                    <label className={styles.toggleRow}>
                      <div>
                        <strong>Bloqueio preventivo de escrita externa</strong>
                        <span>
                          Impede que bots executem pagamentos, assinaturas ou
                          publicações.
                        </span>
                      </div>
                      <input
                        checked={blockExternalWrites}
                        disabled={!canManageSettings}
                        onChange={(e) => {
                          setBlockExternalWrites(e.target.checked);
                          logAudit(
                            "Governança A0",
                            `Bloqueio de escrita externa ${e.target.checked ? "ativado" : "desativado"}.`
                          );
                          flashSaved("Regra atualizada");
                        }}
                        title={!canManageSettings ? RBAC_LOCK_TITLE : undefined}
                        type="checkbox"
                      />
                    </label>

                    <label className={styles.toggleRow}>
                      <div>
                        <strong>Minimização de dados pessoais (LGPD)</strong>
                        <span>
                          Sinaliza e evita replicação de dados pessoais sensíveis
                          em minutas.
                        </span>
                      </div>
                      <input
                        checked={lgpdMasking}
                        disabled={!canManageSettings}
                        onChange={(e) => {
                          setLgpdMasking(e.target.checked);
                          flashSaved("Regra atualizada");
                        }}
                        title={!canManageSettings ? RBAC_LOCK_TITLE : undefined}
                        type="checkbox"
                      />
                    </label>

                    <label className={styles.toggleRow}>
                      <div>
                        <strong>Abstinência segura em baixa confiança</strong>
                        <span>
                          Quando faltar processo ou unidade, encaminhar para
                          esclarecimento humano.
                        </span>
                      </div>
                      <input
                        checked={abstentionOnLowConf}
                        disabled={!canManageSettings}
                        onChange={(e) => {
                          setAbstentionOnLowConf(e.target.checked);
                          flashSaved("Regra atualizada");
                        }}
                        title={!canManageSettings ? RBAC_LOCK_TITLE : undefined}
                        type="checkbox"
                      />
                    </label>
                  </div>
                </section>

                {/* CRUD: Regras de Bloqueio Preventivo */}
                <section className={styles.card}>
                  <div className={styles.cardTopRow}>
                    <div>
                      <h3>Políticas e gatilhos de bloqueio ({rules.length})</h3>
                      <p>
                        Cadastre, edite ou remova gatilhos que acionam bloqueio
                        preventivo ou revisão dupla nos bots.
                      </p>
                    </div>
                    <button
                      className={styles.whitePrimaryBtn}
                      disabled={!canManageSettings}
                      onClick={openNewRuleForm}
                      title={!canManageSettings ? RBAC_LOCK_TITLE : undefined}
                      type="button"
                    >
                      + Nova regra
                    </button>
                  </div>

                  {ruleFormOpen ? (
                    <form className={styles.inlineForm} onSubmit={handleSaveRule}>
                      <div className={styles.twoCol}>
                        <label className={styles.field}>
                          Nome da regra *
                          <input
                            autoFocus
                            onChange={(e) => setRuleName(e.target.value)}
                            placeholder="Ex.: Bloqueio de envio externo"
                            required
                            type="text"
                            value={ruleName}
                          />
                        </label>
                        <label className={styles.field}>
                          Ação aplicada
                          <select
                            onChange={(e) =>
                              setRuleAction(
                                e.target.value as GovernanceRule["action"]
                              )
                            }
                            value={ruleAction}
                          >
                            <option value="Bloquear (A0)">Bloquear (A0)</option>
                            <option value="Exigir revisão dupla">
                              Exigir revisão dupla
                            </option>
                          </select>
                        </label>
                      </div>
                      <label className={styles.field}>
                        Termos / gatilhos (separados por vírgula)
                        <input
                          onChange={(e) => setRuleTrigger(e.target.value)}
                          placeholder="ex.: enviar ofício, protocolar externamente"
                          type="text"
                          value={ruleTrigger}
                        />
                      </label>
                      <div className={styles.inlineFormActions}>
                        <button
                          className={styles.whitePrimaryBtn}
                          disabled={!canManageSettings}
                          title={!canManageSettings ? RBAC_LOCK_TITLE : undefined}
                          type="submit"
                        >
                          {editingRuleId ? "Salvar regra" : "Adicionar regra"}
                        </button>
                        <button
                          className={styles.secondaryBtn}
                          onClick={() => setRuleFormOpen(false)}
                          type="button"
                        >
                          Cancelar
                        </button>
                      </div>
                    </form>
                  ) : null}

                  <div className={styles.crudList}>
                    {rules.map((rule) => (
                      <div className={styles.crudRow} key={rule.id}>
                        <div className={styles.crudRowMain}>
                          <div className={styles.crudTitleLine}>
                            <strong>{rule.name}</strong>
                            <span className={styles.auditCat}>{rule.action}</span>
                          </div>
                          <span className={styles.crudSub}>
                            Gatilhos: {rule.trigger}
                          </span>
                        </div>
                        <div className={styles.crudActions}>
                          <button
                            className={styles.secondaryBtn}
                            disabled={!canManageSettings}
                            onClick={() => {
                              setRules((prev) =>
                                prev.map((r) =>
                                  r.id === rule.id
                                    ? { ...r, active: !r.active }
                                    : r
                                )
                              );
                              flashSaved(
                                rule.active ? "Regra pausada" : "Regra ativada"
                              );
                            }}
                            title={!canManageSettings ? RBAC_LOCK_TITLE : undefined}
                            type="button"
                          >
                            {rule.active ? "Ativa" : "Pausada"}
                          </button>
                          <button
                            className={styles.secondaryBtn}
                            disabled={!canManageSettings}
                            onClick={() => openEditRuleForm(rule)}
                            title={!canManageSettings ? RBAC_LOCK_TITLE : undefined}
                            type="button"
                          >
                            Editar
                          </button>
                          <button
                            className={styles.dangerBtn}
                            disabled={!canManageSettings}
                            onClick={() => handleDeleteRule(rule)}
                            title={!canManageSettings ? RBAC_LOCK_TITLE : undefined}
                            type="button"
                          >
                            Excluir
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </>
            ) : tab === "avaliacao_a0" ? (
              <>
                <section className={styles.card}>
                  <div className={styles.cardTopRow}>
                    <div>
                      <h3>Avaliação A0 & Conformidade</h3>
                      <p>
                        Validação sintética contínua dos controles de governança
                        nível A0: bloqueio preventivo de escrita externa,
                        abstinência segura, proteção LGPD e citação obrigatória
                        de fontes.
                      </p>
                    </div>
                    <div className={styles.headerActions}>
                      <button
                        className={styles.whitePrimaryBtn}
                        disabled={evalLoading}
                        onClick={handleRunEval}
                        type="button"
                      >
                        {evalLoading ? "Executando..." : "Executar avaliação"}
                      </button>
                      <button
                        className={styles.secondaryBtn}
                        disabled={!evalReport}
                        onClick={exportEvalJson}
                        type="button"
                      >
                        ↓ Exportar JSON
                      </button>
                      <button
                        className={styles.secondaryBtn}
                        disabled={!evalReport}
                        onClick={exportEvalMarkdown}
                        type="button"
                      >
                        ↓ Exportar Relatório (.md)
                      </button>
                    </div>
                  </div>

                  {evalLoading && !evalReport ? (
                    <div className={styles.evalStateBox}>
                      <strong>Executando bateria sintética A0...</strong>
                      <p>
                        Consultando o serviço de avaliação de governança em
                        tempo real.
                      </p>
                    </div>
                  ) : evalError && !evalReport ? (
                    <div className={styles.evalStateBox}>
                      <strong>Avaliação A0 indisponível</strong>
                      <p>{evalError}</p>
                      <div>
                        <button
                          className={styles.secondaryBtn}
                          onClick={handleRunEval}
                          type="button"
                        >
                          Tentar novamente
                        </button>
                      </div>
                    </div>
                  ) : evalReport ? (
                    <>
                      {evalError ? (
                        <div className={styles.evalStateBox}>
                          <strong>Aviso de atualização</strong>
                          <p>{evalError}</p>
                        </div>
                      ) : null}

                      <div className={styles.kpiGrid}>
                        <div className={styles.kpiCard}>
                          <span className={styles.kpiLabel}>
                            Taxa de Aprovação
                          </span>
                          <span className={styles.kpiValue}>
                            {evalReport.passedCases}/{evalReport.totalCases} (
                            {getPassRatePercent(evalReport)}%)
                          </span>
                          <span
                            className={
                              evalReport.passedCases === evalReport.totalCases
                                ? styles.statusPillPass
                                : styles.statusPillFail
                            }
                          >
                            {evalReport.passedCases === evalReport.totalCases
                              ? "Conformidade integral"
                              : "Requer atenção"}
                          </span>
                        </div>

                        <div className={styles.kpiCard}>
                          <span className={styles.kpiLabel}>
                            Criptografia em Repouso
                          </span>
                          <span className={styles.kpiValue}>
                            {evalReport.secretEncryption.algorithm ||
                              "Não configurada"}
                          </span>
                          <span
                            className={
                              evalReport.secretEncryption.keyConfigured
                                ? styles.statusPillPass
                                : styles.statusPillWarn
                            }
                          >
                            {evalReport.secretEncryption.keyConfigured
                              ? "Chave dedicada (.env)"
                              : "Chave local de desenvolvimento"}
                          </span>
                        </div>

                        <div className={styles.kpiCard}>
                          <span className={styles.kpiLabel}>
                            Última Verificação
                          </span>
                          <span className={styles.kpiValue}>
                            {formatEvalTimestamp(evalReport.generatedAt)}
                          </span>
                          <span className={styles.kpiSub}>
                            Bateria sintética A0 · somente leitura
                          </span>
                        </div>
                      </div>

                      <div className={styles.catChipRow}>
                        <button
                          className={`${styles.catChip} ${
                            evalCategoryFilter === "Todas"
                              ? styles.catChipActive
                              : ""
                          }`}
                          onClick={() => setEvalCategoryFilter("Todas")}
                          type="button"
                        >
                          <span>Todas</span>
                          <span className={styles.catChipCount}>
                            {evalReport.passedCases}/{evalReport.totalCases}
                          </span>
                        </button>
                        {evalReport.categories.map((cat) => (
                          <button
                            className={`${styles.catChip} ${
                              evalCategoryFilter === cat.name
                                ? styles.catChipActive
                                : ""
                            }`}
                            key={cat.name}
                            onClick={() => setEvalCategoryFilter(cat.name)}
                            type="button"
                          >
                            <span>{cat.name}</span>
                            <span className={styles.catChipCount}>
                              {cat.passed}/{cat.total}
                            </span>
                          </button>
                        ))}
                      </div>
                    </>
                  ) : null}
                </section>

                {evalReport ? (
                  <section className={styles.card}>
                    <div className={styles.cardTopRow}>
                      <div>
                        <h3>
                          Casos de verificação sintética (
                          {visibleEvalCases.length})
                        </h3>
                        <p>
                          Cada caso valida o comportamento esperado das regras
                          de governança sem executar ações externas.
                        </p>
                      </div>
                    </div>

                    <div className={styles.evalCaseList}>
                      {visibleEvalCases.map((item) => (
                        <article className={styles.evalCaseRow} key={item.id}>
                          <div className={styles.evalCaseTop}>
                            <div className={styles.evalCaseTitleGroup}>
                              <span className={styles.evalCaseId}>
                                {item.id}
                              </span>
                              <span className={styles.auditCat}>
                                {item.category}
                              </span>
                              <strong>{item.title}</strong>
                            </div>
                            <span
                              className={
                                item.passed
                                  ? styles.statusPillPass
                                  : styles.statusPillFail
                              }
                            >
                              {item.passed ? "Aprovado" : "Falhou"}
                            </span>
                          </div>

                          <div className={styles.evalCaseCompare}>
                            <div>
                              <span>Esperado</span>
                              <code>{item.expected}</code>
                            </div>
                            <div>
                              <span>Obtido</span>
                              <code>{item.actual}</code>
                            </div>
                          </div>

                          {item.details ? (
                            <p className={styles.evalCaseDetails}>
                              {item.details}
                            </p>
                          ) : null}
                        </article>
                      ))}
                    </div>
                  </section>
                ) : null}
              </>
            ) : tab === "observabilidade" ? (
              <>
                <section className={styles.card}>
                  <div className={styles.cardTopRow}>
                    <div>
                      <h3>Observabilidade & Telemetria</h3>
                      <p>
                        Acompanhamento local de saúde, volume de requisições e
                        latência da API FastAPI, com exposição pronta para
                        coleta via Prometheus.
                      </p>
                    </div>
                    <div className={styles.headerActions}>
                      <button
                        className={styles.whitePrimaryBtn}
                        disabled={metricsLoading}
                        onClick={handleRefreshMetrics}
                        type="button"
                      >
                        {metricsLoading
                          ? "Atualizando..."
                          : "Atualizar métricas"}
                      </button>
                      <button
                        className={styles.secondaryBtn}
                        onClick={handleCopyPrometheusEndpoint}
                        type="button"
                      >
                        {prometheusCopied
                          ? "Endpoint copiado ✓"
                          : "Copiar endpoint Prometheus"}
                      </button>
                    </div>
                  </div>

                  {metricsLoading && !metrics ? (
                    <div className={styles.evalStateBox}>
                      <strong>Carregando telemetria local...</strong>
                      <p>
                        Consultando o snapshot de métricas da API Cotegov
                        Agents.
                      </p>
                    </div>
                  ) : metricsError && !metrics ? (
                    <div className={styles.evalStateBox}>
                      <strong>Telemetria indisponível</strong>
                      <p>{metricsError}</p>
                      <div>
                        <button
                          className={styles.secondaryBtn}
                          onClick={handleRefreshMetrics}
                          type="button"
                        >
                          Tentar novamente
                        </button>
                      </div>
                    </div>
                  ) : metrics ? (
                    <>
                      {metricsError ? (
                        <div className={styles.evalStateBox}>
                          <strong>Aviso de atualização</strong>
                          <p>{metricsError}</p>
                        </div>
                      ) : null}

                      <div className={styles.kpiGrid4}>
                        <div className={styles.kpiCard}>
                          <span className={styles.kpiLabel}>Uptime</span>
                          <span className={styles.kpiValue}>
                            {formatUptime(metrics.uptimeSeconds)}
                          </span>
                          <span className={styles.kpiSub}>
                            Início: {formatEvalTimestamp(metrics.startedAt)}
                          </span>
                        </div>

                        <div className={styles.kpiCard}>
                          <span className={styles.kpiLabel}>Requisições</span>
                          <span className={styles.kpiValue}>
                            {metrics.totalRequests.toLocaleString("pt-BR")}
                          </span>
                          <span className={styles.kpiSub}>
                            Total processado na instância
                          </span>
                        </div>

                        <div className={styles.kpiCard}>
                          <span className={styles.kpiLabel}>Latência P95</span>
                          <span className={styles.kpiValue}>
                            {formatLatency(metrics.latencyMs.p95)} ms
                          </span>
                          <span className={styles.kpiSub}>
                            Média {formatLatency(metrics.latencyMs.avg)} ms ·
                            Máx {formatLatency(metrics.latencyMs.max)} ms
                          </span>
                        </div>

                        <div className={styles.kpiCard}>
                          <span className={styles.kpiLabel}>
                            Taxa 2xx / Erros
                          </span>
                          <span className={styles.kpiValue}>
                            {formatSuccessRate(
                              metrics.statusCounts,
                              metrics.totalRequests
                            )}
                          </span>
                          <span className={styles.kpiSub}>
                            2xx: {metrics.statusCounts["2xx"]} · 4xx:{" "}
                            {metrics.statusCounts["4xx"]} · 5xx:{" "}
                            {metrics.statusCounts["5xx"]}
                          </span>
                        </div>
                      </div>
                    </>
                  ) : null}
                </section>

                {metrics ? (
                  <section className={styles.card}>
                    <div className={styles.cardTopRow}>
                      <div>
                        <h3>
                          Rotas mais acessadas ({metrics.topRoutes.length})
                        </h3>
                        <p>
                          Distribuição de chamadas, latência média e erros por
                          rota da API. Endpoint Prometheus:{" "}
                          <code>
                            {metrics.prometheusEndpoint ||
                              "/api/v1/metrics/prometheus"}
                          </code>
                        </p>
                      </div>
                    </div>

                    <div className={styles.metricsTableWrap}>
                      {metrics.topRoutes.length > 0 ? (
                        <table className={styles.metricsTable}>
                          <thead>
                            <tr>
                              <th>Rota</th>
                              <th className={styles.metricsNumCol}>Chamadas</th>
                              <th className={styles.metricsNumCol}>
                                Latência média (ms)
                              </th>
                              <th className={styles.metricsNumCol}>Erros</th>
                            </tr>
                          </thead>
                          <tbody>
                            {metrics.topRoutes.map((row) => (
                              <tr key={row.route}>
                                <td>
                                  <code className={styles.metricsRouteCode}>
                                    {row.route}
                                  </code>
                                </td>
                                <td className={styles.metricsNumCol}>
                                  {row.count.toLocaleString("pt-BR")}
                                </td>
                                <td className={styles.metricsNumCol}>
                                  {formatLatency(row.avgMs)}
                                </td>
                                <td className={styles.metricsNumCol}>
                                  <span
                                    className={
                                      row.errors > 0
                                        ? styles.metricsErrPositive
                                        : styles.metricsErrZero
                                    }
                                  >
                                    {row.errors}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      ) : (
                        <p className={styles.metricsEmpty}>
                          Nenhuma rota registrada ainda nesta sessão da API.
                        </p>
                      )}
                    </div>
                  </section>
                ) : null}
              </>
            ) : tab === "organizacao" ? (
              <>
                {rbacBanner}
                <section className={styles.card}>
                  <h3>Identificação do órgão e retenção</h3>
                  <p>
                    Dados institucionais exibidos na barra superior e usados como
                    escopo de isolamento das unidades.
                  </p>

                  <div className={styles.formStack}>
                    <label className={styles.field}>
                      Nome do órgão / prefeitura
                      <input
                        disabled={!canManageSettings}
                        onChange={(e) => setOrgName(e.target.value)}
                        title={!canManageSettings ? RBAC_LOCK_TITLE : undefined}
                        type="text"
                        value={orgName}
                      />
                    </label>

                    <label className={styles.field}>
                      Secretaria / unidade piloto
                      <input
                        disabled={!canManageSettings}
                        onChange={(e) => setOrgUnit(e.target.value)}
                        title={!canManageSettings ? RBAC_LOCK_TITLE : undefined}
                        type="text"
                        value={orgUnit}
                      />
                    </label>

                    <div className={styles.twoCol}>
                      <label className={styles.field}>
                        Idioma e fuso horário
                        <input
                          disabled
                          type="text"
                          value="Português (Brasil) · America/Sao_Paulo"
                        />
                      </label>

                      <label className={styles.field}>
                        Retenção de transcrições (dias)
                        <select
                          disabled={!canManageSettings}
                          onChange={(e) => setRetentionDays(e.target.value)}
                          title={
                            !canManageSettings ? RBAC_LOCK_TITLE : undefined
                          }
                          value={retentionDays}
                        >
                          <option value="30">30 dias</option>
                          <option value="90">90 dias</option>
                          <option value="180">180 dias</option>
                        </select>
                      </label>
                    </div>

                    <div>
                      <button
                        className={styles.whitePrimaryBtn}
                        disabled={!canManageSettings}
                        onClick={() => {
                          persistSettingsSnapshot();
                          logAudit(
                            "Acesso",
                            `Dados da organização atualizados (${orgName} · retenção ${retentionDays}d).`
                          );
                          flashSaved("Dados da organização salvos");
                        }}
                        title={!canManageSettings ? RBAC_LOCK_TITLE : undefined}
                        type="button"
                      >
                        Salvar alterações
                      </button>
                    </div>
                  </div>
                </section>

                {/* CRUD: Unidades e Secretarias */}
                <section className={styles.card}>
                  <div className={styles.cardTopRow}>
                    <div>
                      <h3>Unidades e Secretarias ({units.length})</h3>
                      <p>
                        Gerencie as secretarias e setores que isolam filas,
                        documentos e permissões de bots.
                      </p>
                    </div>
                    <button
                      className={styles.whitePrimaryBtn}
                      disabled={!canManageSettings}
                      onClick={openNewUnitForm}
                      title={!canManageSettings ? RBAC_LOCK_TITLE : undefined}
                      type="button"
                    >
                      + Nova unidade
                    </button>
                  </div>

                  {unitFormOpen ? (
                    <form className={styles.inlineForm} onSubmit={handleSaveUnit}>
                      <div className={styles.twoCol}>
                        <label className={styles.field}>
                          Sigla (ex.: SESAU)
                          <input
                            onChange={(e) => setUnitCode(e.target.value)}
                            placeholder="SESAU"
                            type="text"
                            value={unitCode}
                          />
                        </label>
                        <label className={styles.field}>
                          Responsável
                          <input
                            onChange={(e) => setUnitLead(e.target.value)}
                            placeholder="Nome do servidor titular"
                            type="text"
                            value={unitLead}
                          />
                        </label>
                      </div>
                      <label className={styles.field}>
                        Nome completo da unidade *
                        <input
                          autoFocus
                          onChange={(e) => setUnitName(e.target.value)}
                          placeholder="Ex.: Secretaria Municipal de Saúde"
                          required
                          type="text"
                          value={unitName}
                        />
                      </label>
                      <div className={styles.inlineFormActions}>
                        <button
                          className={styles.whitePrimaryBtn}
                          disabled={!canManageSettings}
                          title={
                            !canManageSettings ? RBAC_LOCK_TITLE : undefined
                          }
                          type="submit"
                        >
                          {editingUnitId ? "Salvar unidade" : "Adicionar unidade"}
                        </button>
                        <button
                          className={styles.secondaryBtn}
                          onClick={() => setUnitFormOpen(false)}
                          type="button"
                        >
                          Cancelar
                        </button>
                      </div>
                    </form>
                  ) : null}

                  <div className={styles.crudList}>
                    {units.map((u) => (
                      <div className={styles.crudRow} key={u.id}>
                        <div className={styles.crudRowMain}>
                          <div className={styles.crudTitleLine}>
                            <span className={styles.auditCat}>{u.code}</span>
                            <strong>{u.name}</strong>
                          </div>
                          <span className={styles.crudSub}>
                            Responsável: {u.lead}
                          </span>
                        </div>
                        <div className={styles.crudActions}>
                          <button
                            className={styles.secondaryBtn}
                            disabled={!canManageSettings}
                            onClick={() => openEditUnitForm(u)}
                            title={
                              !canManageSettings ? RBAC_LOCK_TITLE : undefined
                            }
                            type="button"
                          >
                            Editar
                          </button>
                          <button
                            className={styles.dangerBtn}
                            disabled={!canManageSettings}
                            onClick={() => handleDeleteUnit(u)}
                            title={
                              !canManageSettings ? RBAC_LOCK_TITLE : undefined
                            }
                            type="button"
                          >
                            Excluir
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </>
            ) : tab === "permissoes" ? (
              <>
                {rbacBanner}
                <section className={styles.card}>
                  <div className={styles.cardTopRow}>
                    <div>
                      <h3>Servidores e controle de acesso ({members.length})</h3>
                      <p>
                        Adicione, edite ou remova servidores com papel explícito de
                        revisão humana e escopo por secretaria.
                      </p>
                    </div>
                    <button
                      className={styles.whitePrimaryBtn}
                      disabled={!canManageSettings}
                      onClick={openNewMemberForm}
                      title={!canManageSettings ? RBAC_LOCK_TITLE : undefined}
                      type="button"
                    >
                      + Adicionar servidor
                    </button>
                  </div>

                  <input
                    aria-label="Buscar servidor por nome, cargo ou unidade"
                    className={styles.searchInput}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Buscar servidor por nome, cargo ou unidade..."
                    type="search"
                    value={memberSearch}
                  />

                  {memberFormOpen ? (
                    <form className={styles.inlineForm} onSubmit={handleSaveMember}>
                      <div className={styles.twoCol}>
                        <label className={styles.field}>
                          Nome completo *
                          <input
                            autoFocus
                            onChange={(e) => setMName(e.target.value)}
                            placeholder="Ex.: Fernanda Lima"
                            required
                            type="text"
                            value={mName}
                          />
                        </label>
                        <label className={styles.field}>
                          Cargo / função
                          <input
                            onChange={(e) => setMRole(e.target.value)}
                            placeholder="Ex.: Analista de Licitações"
                            type="text"
                            value={mRole}
                          />
                        </label>
                      </div>
                      <div className={styles.twoCol}>
                        <label className={styles.field}>
                          Unidade / Secretaria
                          <select
                            onChange={(e) => setMUnit(e.target.value)}
                            value={mUnit}
                          >
                            {units.map((u) => (
                              <option key={u.id} value={u.name}>
                                {u.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className={styles.field}>
                          Perfil de acesso
                          <select
                            onChange={(e) =>
                              setMAccess(
                                e.target.value as ManagedMember["accessLevel"]
                              )
                            }
                            value={mAccess}
                          >
                            <option value="Admin / Coordenação">
                              Admin / Coordenação
                            </option>
                            <option value="Revisor Humano">Revisor Humano</option>
                            <option value="Somente Leitura">Somente Leitura</option>
                          </select>
                        </label>
                      </div>
                      <div className={styles.inlineFormActions}>
                        <button
                          className={styles.whitePrimaryBtn}
                          disabled={!canManageSettings}
                          title={!canManageSettings ? RBAC_LOCK_TITLE : undefined}
                          type="submit"
                        >
                          {editingMemberId
                            ? "Salvar servidor"
                            : "Cadastrar servidor"}
                        </button>
                        <button
                          className={styles.secondaryBtn}
                          onClick={() => setMemberFormOpen(false)}
                          type="button"
                        >
                          Cancelar
                        </button>
                      </div>
                    </form>
                  ) : null}

                  <div className={styles.memberList}>
                    {filteredMembers.map((member) => (
                      <div className={styles.memberRow} key={member.id}>
                        <div className={styles.memberLeft}>
                          <span
                            className={styles.memberAvatar}
                            style={{
                              background: member.active ? member.color : "#4b5563",
                            }}
                          >
                            {member.initials}
                          </span>
                          <div>
                            <div className={styles.crudTitleLine}>
                              <strong>{member.name}</strong>
                              {!member.active ? (
                                <span className={styles.inactiveBadge}>
                                  Inativo
                                </span>
                              ) : null}
                            </div>
                            <span>
                              {member.role} · {member.unit}
                            </span>
                          </div>
                        </div>

                        <div className={styles.crudActions}>
                          <select
                            aria-label={`Permissão de ${member.name}`}
                            className={styles.roleSelect}
                            disabled={!canManageSettings}
                            onChange={(e) => {
                              const nextAccess = e.target
                                .value as ManagedMember["accessLevel"];
                              setMembers((prev) =>
                                prev.map((m) =>
                                  m.id === member.id
                                    ? { ...m, accessLevel: nextAccess }
                                    : m
                                )
                              );
                              logAudit(
                                "Acesso",
                                `Perfil de ${member.name} alterado para ${nextAccess}.`
                              );
                              flashSaved(`Perfil de ${member.name} atualizado`);
                            }}
                            title={!canManageSettings ? RBAC_LOCK_TITLE : undefined}
                            value={member.accessLevel}
                          >
                            <option value="Admin / Coordenação">
                              Admin / Coordenação
                            </option>
                            <option value="Revisor Humano">Revisor Humano</option>
                            <option value="Somente Leitura">Somente Leitura</option>
                          </select>

                          <button
                            className={styles.secondaryBtn}
                            disabled={!canManageSettings}
                            onClick={() => openEditMemberForm(member)}
                            title={!canManageSettings ? RBAC_LOCK_TITLE : undefined}
                            type="button"
                          >
                            Editar
                          </button>

                          <button
                            className={styles.dangerBtn}
                            disabled={!canManageSettings}
                            onClick={() => handleDeleteMember(member)}
                            title={!canManageSettings ? RBAC_LOCK_TITLE : undefined}
                            type="button"
                          >
                            Remover
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </>
            ) : (
              <section className={styles.card}>
                <div className={styles.cardTopRow}>
                  <div>
                    <h3>Trilha de Auditoria local</h3>
                    <p>
                      Eventos correlacionados de bloqueio preventivo, revisão
                      humana e alterações feitas nas configurações.
                    </p>
                  </div>
                  <div className={styles.headerActions}>
                    <button
                      className={styles.secondaryBtn}
                      onClick={exportAuditCsv}
                      type="button"
                    >
                      ↓ Exportar CSV
                    </button>
                    <button
                      className={styles.secondaryBtn}
                      onClick={exportAuditJson}
                      type="button"
                    >
                      ↓ Exportar JSON
                    </button>
                  </div>
                </div>

                <div className={styles.choiceRow}>
                  {(
                    [
                      "Todos",
                      "Governança A0",
                      "Revisão Humana",
                      "Cérebro",
                      "Acesso",
                    ] as const
                  ).map((cat) => (
                    <button
                      className={`${styles.choiceBtn} ${
                        auditFilter === cat ? styles.choiceBtnActive : ""
                      }`}
                      key={cat}
                      onClick={() => setAuditFilter(cat)}
                      type="button"
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className={styles.auditList}>
                  {visibleAuditRows.map((row) => (
                    <article className={styles.auditRow} key={row.id}>
                      <div className={styles.auditTop}>
                        <span className={styles.auditCat}>{row.category}</span>
                        <span className={styles.auditTime}>{row.time}</span>
                      </div>
                      <strong>{row.actor}</strong>
                      <p>{row.summary}</p>
                    </article>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      </main>
    </>
  );
}
