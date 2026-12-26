"use client";

import Link from "next/link";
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

type SettingsSection =
  | "perfil"
  | "observabilidade"
  | "organizacao"
  | "usuarios"
  | "ia"
  | "auditoria";

type PerfilSubTab = "perfil" | "aparencia" | "notificacoes";
type OrgSubTab = "geral" | "governanca";
type IaSubTab = "provedores" | "avaliacao";
type AuditoriaSubTab = "trilha" | "api";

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
  correlation_id?: string;
}

interface KillSwitchState {
  paused: boolean;
  reason: string;
  updatedAt: string;
  updatedBy: string;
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

interface GovernanceMetrics {
  generatedAt: string;
  storage: "postgres" | "memory";
  environment_health: { database_connected: boolean; encryption_configured: boolean; ai_vault_count: number; ai_paused: boolean; today_ai_calls: number };
  drafts: { total: number; pendente: number; aprovado: number; ajuste: number; descartado: number; humanReviewRate: number };
  governance: { totalAuditEvents: number; a0Blocks: number; publicLookups: number; routineRuns: number; humanReviews: number };
  byUnit: Array<{ unit: string; drafts: number; approved: number; pending: number }>;
  byBot: Array<{ botName: string; drafts: number; approved: number }>;
  ai_usage: {
    totals: { calls: number; tokensEstimated: number };
    byProvider: Array<{ provider: string; calls: number; tokensEstimated: number }>;
    byAgent: Array<{ botId: string; calls: number; tokensEstimated: number }>;
  };
}

interface SessionUser {
  name: string;
  role: string;
  unit?: string;
  email?: string;
  permissions?: string[];
}

interface AccessUser { id: string; name: string; email: string; role: "servidor" | "revisor" | "gestor" | "admin"; org_unit: string; active: boolean }
const ACCESS_ROLE_LABELS: Record<AccessUser["role"], string> = { servidor: "Servidor", revisor: "Revisor", gestor: "Gestor", admin: "Administrador" };

type AiProviderMode = "local_rules" | "openai_compatible";
type AiProviderPreset =
  | "local"
  | "openrouter"
  | "omniroute"
  | "openai"
  | "gemini"
  | "deepseek"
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

interface AiVaultProvider {
  preset: string;
  baseUrl: string;
  model: string;
  hasApiKey: boolean;
  apiKeyMask: string;
  isDefault: boolean;
  updatedAt: string;
}

interface AiVaultResponse {
  defaultPreset: string;
  defaultMode: string;
  providers: AiVaultProvider[];
}

interface SecretEntry {
  id: string;
  name: string;
  secret_hint?: string;
  preview?: string;
  masked_preview?: string;
  description?: string;
  bot_ids?: string[];
  allowed_bot_ids?: string[];
}

interface SecretAgent { id: string; name: string }

interface AiProviderPresetItem {
  id: AiProviderPreset;
  label: string;
  mode: AiProviderMode;
  baseUrl?: string;
  model?: string;
  apiPortalUrl?: string;
  apiPortalLabel?: string;
}

const AI_PROVIDER_PRESETS: AiProviderPresetItem[] = [
  { id: "local", label: "Modo Local (sem IA externa)", mode: "local_rules" },
  {
    id: "deepseek",
    label: "DeepSeek",
    mode: "openai_compatible",
    baseUrl: "https://api.deepseek.com/v1",
    model: "deepseek-chat",
    apiPortalUrl: "https://platform.deepseek.com/api_keys",
    apiPortalLabel: "Abrir painel de chaves da DeepSeek",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    mode: "openai_compatible",
    baseUrl: "https://openrouter.ai/api/v1",
    model: "google/gemini-2.5-flash",
    apiPortalUrl: "https://openrouter.ai/keys",
    apiPortalLabel: "Abrir painel de chaves do OpenRouter",
  },
  {
    id: "omniroute",
    label: "OmniRoute (Gateway de Modelos)",
    mode: "openai_compatible",
    baseUrl: "",
    model: "",
  },
  {
    id: "openai",
    label: "OpenAI",
    mode: "openai_compatible",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    apiPortalUrl: "https://platform.openai.com/api-keys",
    apiPortalLabel: "Abrir painel de chaves da OpenAI",
  },
  {
    id: "gemini",
    label: "Google Gemini",
    mode: "openai_compatible",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-2.5-flash",
    apiPortalUrl: "https://aistudio.google.com/apikey",
    apiPortalLabel: "Abrir Google AI Studio (chaves Gemini)",
  },
  {
    id: "ollama",
    label: "Ollama (Local)",
    mode: "openai_compatible",
    baseUrl: "http://localhost:11434/v1",
    model: "llama3.1",
    apiPortalUrl: "https://ollama.com/download",
    apiPortalLabel: "Baixar Ollama para execução local",
  },
  {
    id: "custom",
    label: "Personalizado",
    mode: "openai_compatible",
  },
];

const RBAC_LOCK_TITLE = "Disponível apenas para o perfil Administrador";

function formatAuditCategoryLabel(cat: string): string {
  return cat === "Governança A0" ? "Segurança e Revisão" : cat;
}

function formatRuleActionLabel(action: GovernanceRule["action"]): string {
  return action === "Bloquear (A0)" ? "Bloquear automaticamente" : action;
}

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
  {
    id: "u-1",
    code: "SEGEP",
    name: "Secretaria de Gestão Pública",
    lead: "Joabe Oliveira",
  },
  {
    id: "u-2",
    code: "LICIT",
    name: "Coordenação de Licitações",
    lead: "Ana Paula Mendes",
  },
  {
    id: "u-3",
    code: "FISC",
    name: "Gestão e Fiscalização Contratual",
    lead: "Carlos Silva",
  },
  {
    id: "u-4",
    code: "SEFIN",
    name: "Orçamento e Finanças",
    lead: "Marina Costa",
  },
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
      "Fonte LEI-14133 (v2021.4) vinculada aos agentes Pregoeiro e Fiscal de contratos.",
  },
  {
    id: "aud-4",
    time: "Ontem · 16:10",
    category: "Acesso",
    actor: "Segregação por Unidade",
    summary:
      "Compartilhamento de agentes restrito por secretaria (sem acesso aberto global).",
  },
];

function mapInitialTab(initialTab?: SettingsTab): {
  section: SettingsSection;
  perfilSubTab: PerfilSubTab;
  orgSubTab: OrgSubTab;
  iaSubTab: IaSubTab;
  auditoriaSubTab: AuditoriaSubTab;
} {
  switch (initialTab) {
    case "aparencia":
      return {
        section: "perfil",
        perfilSubTab: "aparencia",
        orgSubTab: "geral",
        iaSubTab: "provedores",
        auditoriaSubTab: "trilha",
      };
    case "notificacoes":
      return {
        section: "perfil",
        perfilSubTab: "notificacoes",
        orgSubTab: "geral",
        iaSubTab: "provedores",
        auditoriaSubTab: "trilha",
      };
    case "observabilidade":
      return {
        section: "observabilidade",
        perfilSubTab: "perfil",
        orgSubTab: "geral",
        iaSubTab: "provedores",
        auditoriaSubTab: "trilha",
      };
    case "organizacao":
      return {
        section: "organizacao",
        perfilSubTab: "perfil",
        orgSubTab: "geral",
        iaSubTab: "provedores",
        auditoriaSubTab: "trilha",
      };
    case "permissoes":
      return {
        section: "usuarios",
        perfilSubTab: "perfil",
        orgSubTab: "geral",
        iaSubTab: "provedores",
        auditoriaSubTab: "trilha",
      };
    case "avaliacao_a0":
      return {
        section: "ia",
        perfilSubTab: "perfil",
        orgSubTab: "geral",
        iaSubTab: "avaliacao",
        auditoriaSubTab: "trilha",
      };
    case "auditoria":
      return {
        section: "auditoria",
        perfilSubTab: "perfil",
        orgSubTab: "geral",
        iaSubTab: "provedores",
        auditoriaSubTab: "trilha",
      };
    case "ia_governanca":
    default:
      return {
        section: "ia",
        perfilSubTab: "perfil",
        orgSubTab: "geral",
        iaSubTab: "provedores",
        auditoriaSubTab: "trilha",
      };
  }
}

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

function deriveInstitutionalEmail(fullName: string) {
  const normalized = fullName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s]/g, "")
    .split(/\s+/)
    .filter(Boolean);
  if (normalized.length === 0) return "servidor@prefeitura.gov.br";
  if (normalized.length === 1) return `${normalized[0]}@prefeitura.gov.br`;
  return `${normalized[0]}.${normalized[normalized.length - 1]}@prefeitura.gov.br`;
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

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

interface ExecutiveReportParams {
  orgName: string;
  selectedUnit: string;
  generatedAtDisplay: string;
  metrics: GovernanceMetrics;
  scopedSummary: {
    drafts: number;
    approved: number;
    pending: number;
    humanReviewRate: number;
    byUnit: GovernanceMetrics["byUnit"];
  };
  evalReport: EvalReport | null;
}

function buildExecutiveReportHtml({
  orgName,
  selectedUnit,
  generatedAtDisplay,
  metrics,
  scopedSummary,
  evalReport,
}: ExecutiveReportParams): string {
  const isFiltered = selectedUnit !== "Todas";
  const scopeLabel = isFiltered
    ? selectedUnit
    : "Todas as unidades organizacionais";
  const storageLabel =
    metrics.storage === "postgres"
      ? "Persistente (PostgreSQL)"
      : "Em memória";
  const snapshotTimestamp = formatEvalTimestamp(metrics.generatedAt);
  const reviewRateFormatted = scopedSummary.humanReviewRate.toLocaleString(
    "pt-BR",
    { minimumFractionDigits: 1, maximumFractionDigits: 1 }
  );

  const unitRowsHtml =
    scopedSummary.byUnit.length > 0
      ? scopedSummary.byUnit
          .map((row) => {
            const reviewed = Math.max(0, row.drafts - row.pending);
            const rate =
              row.drafts > 0
                ? ((reviewed / row.drafts) * 100).toLocaleString("pt-BR", {
                    minimumFractionDigits: 1,
                    maximumFractionDigits: 1,
                  })
                : "0,0";
            return `<tr>
              <td>${escapeHtml(row.unit)}</td>
              <td class="num">${escapeHtml(row.drafts.toLocaleString("pt-BR"))}</td>
              <td class="num">${escapeHtml(row.approved.toLocaleString("pt-BR"))}</td>
              <td class="num">${escapeHtml(row.pending.toLocaleString("pt-BR"))}</td>
              <td class="num">${escapeHtml(rate)}%</td>
            </tr>`;
          })
          .join("")
      : `<tr><td colspan="5" class="empty">Nenhum dado por unidade disponível para o escopo selecionado.</td></tr>`;

  const botRowsHtml =
    metrics.byBot.length > 0
      ? metrics.byBot
          .map(
            (row) => `<tr>
              <td>${escapeHtml(row.botName)}</td>
              <td class="num">${escapeHtml(row.drafts.toLocaleString("pt-BR"))}</td>
              <td class="num">${escapeHtml(row.approved.toLocaleString("pt-BR"))}</td>
            </tr>`
          )
          .join("")
      : `<tr><td colspan="3" class="empty">Nenhuma atividade por agente registrada.</td></tr>`;

  let evalSectionHtml = "";
  if (evalReport) {
    const passPct = getPassRatePercent(evalReport);
    const encStatus = evalReport.secretEncryption.keyConfigured
      ? "Chave dedicada (.env)"
      : "Chave local de desenvolvimento";
    const categoryRows = evalReport.categories
      .map((cat) => {
        const pct = cat.total > 0 ? Math.round((cat.passed / cat.total) * 100) : 0;
        return `<tr>
          <td>${escapeHtml(cat.name)}</td>
          <td class="num">${escapeHtml(cat.passed)}</td>
          <td class="num">${escapeHtml(cat.total)}</td>
          <td class="num">${escapeHtml(pct)}%</td>
        </tr>`;
      })
      .join("");

    evalSectionHtml = `
      <section class="section">
        <h2>Avaliação Contínua de Conformidade A0</h2>
        <div class="eval-grid">
          <div class="meta-box">
            <span class="meta-label">Taxa de Aprovação A0</span>
            <strong>${escapeHtml(evalReport.passedCases)}/${escapeHtml(evalReport.totalCases)} (${escapeHtml(passPct)}%)</strong>
          </div>
          <div class="meta-box">
            <span class="meta-label">Criptografia em Repouso</span>
            <strong>${escapeHtml(evalReport.secretEncryption.algorithm || "Não configurada")} · ${escapeHtml(encStatus)}</strong>
          </div>
          <div class="meta-box">
            <span class="meta-label">Última Verificação</span>
            <strong>${escapeHtml(formatEvalTimestamp(evalReport.generatedAt))}</strong>
          </div>
        </div>
        ${
          categoryRows
            ? `<table>
                <thead>
                  <tr>
                    <th>Categoria de Conformidade</th>
                    <th class="num">Aprovados</th>
                    <th class="num">Total</th>
                    <th class="num">Taxa</th>
                  </tr>
                </thead>
                <tbody>${categoryRows}</tbody>
              </table>`
            : ""
        }
      </section>`;
  }

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Cotegov Agents — Relatório Executivo de Governança A0</title>
  <style>
    @page {
      size: A4;
      margin: 16mm 15mm;
    }
    * {
      box-sizing: border-box;
    }
    body {
      margin: 0;
      padding: 24px;
      background: #ffffff;
      color: #111827;
      font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, Arial, sans-serif;
      font-size: 12px;
      line-height: 1.5;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .report {
      max-width: 860px;
      margin: 0 auto;
    }
    .header {
      border-bottom: 2px solid #0f2942;
      padding-bottom: 14px;
      margin-bottom: 18px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
    }
    .eyebrow {
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #0f2942;
      margin-bottom: 4px;
    }
    h1 {
      margin: 0;
      font-size: 18px;
      font-weight: 700;
      color: #0f172a;
      letter-spacing: -0.01em;
    }
    .subtitle {
      margin: 4px 0 0;
      font-size: 11px;
      color: #475569;
    }
    .badge {
      display: inline-block;
      padding: 4px 10px;
      border: 1px solid #0f2942;
      border-radius: 4px;
      background: #f1f5f9;
      color: #0f2942;
      font-size: 10px;
      font-weight: 700;
      white-space: nowrap;
    }
    .meta-grid,
    .eval-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
      margin-bottom: 18px;
    }
    .meta-box {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 8px 10px;
      background: #f8fafc;
    }
    .meta-label {
      display: block;
      font-size: 9.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #475569;
      margin-bottom: 2px;
    }
    .meta-box strong {
      font-size: 11.5px;
      color: #0f172a;
      word-break: break-word;
    }
    .section {
      margin-bottom: 20px;
      break-inside: avoid;
    }
    h2 {
      margin: 0 0 8px;
      font-size: 13px;
      font-weight: 700;
      color: #0f2942;
      border-left: 3px solid #0f2942;
      padding-left: 8px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 6px;
      font-size: 11.5px;
    }
    th,
    td {
      border: 1px solid #cbd5e1;
      padding: 7px 10px;
      text-align: left;
      vertical-align: top;
    }
    th {
      background: #f1f5f9;
      color: #1e293b;
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    td.num,
    th.num {
      text-align: right;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    td.empty {
      text-align: center;
      color: #64748b;
      font-style: italic;
    }
    .note {
      margin: 6px 0 0;
      font-size: 10.5px;
      color: #475569;
    }
    .signoff {
      margin-top: 26px;
      padding-top: 14px;
      border-top: 1px solid #cbd5e1;
      break-inside: avoid;
    }
    .signoff-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 24px;
      margin-top: 16px;
    }
    .sign-box {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 14px 14px 12px;
      background: #ffffff;
    }
    .sign-title {
      font-size: 11px;
      font-weight: 700;
      color: #0f2942;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      margin-bottom: 28px;
    }
    .sign-line {
      border-top: 1px solid #334155;
      padding-top: 6px;
      font-size: 10.5px;
      color: #334155;
    }
    .sign-field {
      margin-top: 6px;
      font-size: 10.5px;
      color: #475569;
    }
    .footer {
      margin-top: 20px;
      padding-top: 10px;
      border-top: 1px solid #e2e8f0;
      font-size: 10px;
      color: #64748b;
      display: flex;
      justify-content: space-between;
      gap: 12px;
    }
    @media print {
      body {
        padding: 0;
      }
    }
  </style>
</head>
<body>
  <div class="report">
    <header class="header">
      <div>
        <div class="eyebrow">Administração Pública · Supervisão Humana e Conformidade</div>
        <h1>Cotegov Agents — Relatório Executivo de Governança A0</h1>
        <p class="subtitle">${escapeHtml(orgName)} · Governança nível A0 (somente leitura, citação obrigatória de fontes e revisão humana)</p>
      </div>
      <span class="badge">NÍVEL A0 · AUDITORIA</span>
    </header>

    <section class="meta-grid">
      <div class="meta-box">
        <span class="meta-label">Escopo de Unidade</span>
        <strong>${escapeHtml(scopeLabel)}</strong>
      </div>
      <div class="meta-box">
        <span class="meta-label">Emitido em</span>
        <strong>${escapeHtml(generatedAtDisplay)}</strong>
      </div>
      <div class="meta-box">
        <span class="meta-label">Snapshot dos Indicadores</span>
        <strong>${escapeHtml(snapshotTimestamp)} · ${escapeHtml(storageLabel)}</strong>
      </div>
    </section>

    <section class="section">
      <h2>Resumo de Indicadores Executivos (KPIs)</h2>
      <table>
        <thead>
          <tr>
            <th>Indicador</th>
            <th>Escopo</th>
            <th class="num">Valor</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Rascunhos Gerados</td>
            <td>${escapeHtml(scopeLabel)}</td>
            <td class="num">${escapeHtml(scopedSummary.drafts.toLocaleString("pt-BR"))}</td>
          </tr>
          <tr>
            <td>Rascunhos Aprovados</td>
            <td>${escapeHtml(scopeLabel)}</td>
            <td class="num">${escapeHtml(scopedSummary.approved.toLocaleString("pt-BR"))}</td>
          </tr>
          <tr>
            <td>Rascunhos Pendentes de Revisão</td>
            <td>${escapeHtml(scopeLabel)}</td>
            <td class="num">${escapeHtml(scopedSummary.pending.toLocaleString("pt-BR"))}</td>
          </tr>
          <tr>
            <td>Taxa de Revisão Humana</td>
            <td>${escapeHtml(scopeLabel)}</td>
            <td class="num">${escapeHtml(reviewRateFormatted)}%</td>
          </tr>
          <tr>
            <td>Bloqueios de Salvaguarda A0</td>
            <td>Instância global</td>
            <td class="num">${escapeHtml(metrics.governance.a0Blocks.toLocaleString("pt-BR"))}</td>
          </tr>
          <tr>
            <td>Consultas Públicas / Execuções de Rotina</td>
            <td>Instância global</td>
            <td class="num">${escapeHtml(metrics.governance.publicLookups.toLocaleString("pt-BR"))} / ${escapeHtml(metrics.governance.routineRuns.toLocaleString("pt-BR"))}</td>
          </tr>
          <tr>
            <td>Eventos de Auditoria / Revisões Humanas</td>
            <td>Instância global</td>
            <td class="num">${escapeHtml(metrics.governance.totalAuditEvents.toLocaleString("pt-BR"))} / ${escapeHtml(metrics.governance.humanReviews.toLocaleString("pt-BR"))}</td>
          </tr>
        </tbody>
      </table>
      ${
        isFiltered
          ? `<p class="note">Nota: Os indicadores de rascunhos e revisão humana refletem o filtro da unidade "${escapeHtml(selectedUnit)}". Os contadores de salvaguarda A0, consultas públicas, rotinas e auditoria correspondem à instância global.</p>`
          : ""
      }
    </section>

    <section class="section">
      <h2>Volume por Unidade Organizacional</h2>
      <table>
        <thead>
          <tr>
            <th>Unidade</th>
            <th class="num">Rascunhos</th>
            <th class="num">Aprovados</th>
            <th class="num">Pendentes</th>
            <th class="num">Taxa de Revisão</th>
          </tr>
        </thead>
        <tbody>${unitRowsHtml}</tbody>
      </table>
    </section>

    <section class="section">
      <h2>Atividade por Agente</h2>
      <table>
        <thead>
          <tr>
            <th>Agente</th>
            <th class="num">Rascunhos</th>
            <th class="num">Aprovados</th>
          </tr>
        </thead>
        <tbody>${botRowsHtml}</tbody>
      </table>
    </section>

    ${evalSectionHtml}

    <section class="signoff">
      <h2>Ciência e Aprovação Institucional</h2>
      <div class="signoff-grid">
        <div class="sign-box">
          <div class="sign-title">Gestor da Unidade / Secretaria</div>
          <div class="sign-line">Assinatura</div>
          <div class="sign-field">Nome completo: ____________________________________</div>
          <div class="sign-field">Cargo / Matrícula: _________________________________</div>
          <div class="sign-field">Data: ____/____/________</div>
        </div>
        <div class="sign-box">
          <div class="sign-title">Controladoria / Governança de IA</div>
          <div class="sign-line">Assinatura</div>
          <div class="sign-field">Nome completo: ____________________________________</div>
          <div class="sign-field">Cargo / Matrícula: _________________________________</div>
          <div class="sign-field">Data: ____/____/________</div>
        </div>
      </div>
    </section>

    <footer class="footer">
      <span>Cotegov Agents · Relatório Executivo de Governança A0</span>
      <span>Operação somente leitura · Revisão humana obrigatória</span>
    </footer>
  </div>
</body>
</html>`;
}

/* 16px Outline Sidebar Icons */
function SidebarIcon({ id }: { id: SettingsSection }) {
  switch (id) {
    case "perfil":
      return (
        <svg
          aria-hidden="true"
          className={styles.navIcon}
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.75}
          viewBox="0 0 24 24"
        >
          <circle cx="12" cy="8" r="4" />
          <path d="M5 20a7 7 0 0 1 14 0" />
        </svg>
      );
    case "observabilidade":
      return (
        <svg
          aria-hidden="true"
          className={styles.navIcon}
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.75}
          viewBox="0 0 24 24"
        >
          <polyline points="22 12 18 12 15 20 9 4 6 12 2 12" />
        </svg>
      );
    case "organizacao":
      return (
        <svg
          aria-hidden="true"
          className={styles.navIcon}
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.75}
          viewBox="0 0 24 24"
        >
          <rect height="18" rx="2" width="14" x="5" y="3" />
          <path d="M9 7h1m4 0h1M9 11h1m4 0h1M9 15h1m4 0h1M10 21v-3h4v3" />
        </svg>
      );
    case "usuarios":
      return (
        <svg
          aria-hidden="true"
          className={styles.navIcon}
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.75}
          viewBox="0 0 24 24"
        >
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="3.5" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a3.5 3.5 0 0 1 0 6.75" />
        </svg>
      );
    case "ia":
      return (
        <svg
          aria-hidden="true"
          className={styles.navIcon}
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.75}
          viewBox="0 0 24 24"
        >
          <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
          <path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z" />
        </svg>
      );
    case "auditoria":
      return (
        <svg
          aria-hidden="true"
          className={styles.navIcon}
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.75}
          viewBox="0 0 24 24"
        >
          <path d="M12 3l7 3v5c0 4.5-3 8.4-7 10-4-1.6-7-5.5-7-10V6l7-3z" />
          <path d="M9.5 12l2 2 3.5-4" />
        </svg>
      );
  }
}

const SECTION_META: Record<
  SettingsSection,
  { title: string; subtitle: string; navLabel: string }
> = {
  perfil: {
    navLabel: "Meu Perfil",
    title: "Meu Perfil",
    subtitle:
      "Identidade institucional da sessão, aparência da interface e alertas de revisão humana.",
  },
  observabilidade: {
    navLabel: "Observabilidade",
    title: "Observabilidade",
    subtitle:
      "Indicadores de revisão humana, uso por unidade e desempenho do sistema.",
  },
  organizacao: {
    navLabel: "Organização",
    title: "Organização",
    subtitle:
      "Dados do órgão, secretarias/unidades organizacionais e regras obrigatórias de Segurança e Revisão.",
  },
  usuarios: {
    navLabel: "Usuários",
    title: "Usuários",
    subtitle:
      "Servidores cadastrados, lotação por secretaria e níveis de acesso.",
  },
  ia: {
    navLabel: "IA",
    title: "IA",
    subtitle:
      "Serviço de inteligência artificial protegido no servidor e testes contínuos de segurança.",
  },
  auditoria: {
    navLabel: "Auditoria",
    title: "Auditoria",
    subtitle:
      "Trilha de auditoria de revisões humanas e integrações técnicas para a equipe de TI.",
  },
};

const SIDEBAR_SECTIONS: SettingsSection[] = [
  "perfil",
  "observabilidade",
  "organizacao",
  "usuarios",
  "ia",
  "auditoria",
];

export function SettingsView({
  initialTab = "ia_governanca",
  sidebarCollapsed,
  onToggleSidebar,
  theme,
  onChangeTheme,
  fontScale,
  onChangeFontScale,
}: SettingsViewProps) {
  const initialNav = useMemo(() => mapInitialTab(initialTab), [initialTab]);

  const [section, setSection] = useState<SettingsSection>(initialNav.section);
  const [perfilSubTab, setPerfilSubTab] = useState<PerfilSubTab>(
    initialNav.perfilSubTab
  );
  const [orgSubTab, setOrgSubTab] = useState<OrgSubTab>(initialNav.orgSubTab);
  const [iaSubTab, setIaSubTab] = useState<IaSubTab>(initialNav.iaSubTab);
  const [auditoriaSubTab, setAuditoriaSubTab] = useState<AuditoriaSubTab>(
    initialNav.auditoriaSubTab
  );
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
  const [orgGuidelines, setOrgGuidelines] = useState("");
  const [orgGuidelinesSaving, setOrgGuidelinesSaving] = useState(false);
  const [orgGuidelinesFeedback, setOrgGuidelinesFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [aiVaultProviders, setAiVaultProviders] = useState<AiVaultProvider[]>(
    []
  );
  const [aiVaultBusyPreset, setAiVaultBusyPreset] = useState<string | null>(
    null
  );
  const [secrets, setSecrets] = useState<SecretEntry[]>([]);
  const [secretAgents, setSecretAgents] = useState<SecretAgent[]>([]);
  const [secretName, setSecretName] = useState("");
  const [secretValue, setSecretValue] = useState("");
  const [secretDescription, setSecretDescription] = useState("");
  const [secretAgentIds, setSecretAgentIds] = useState<string[]>([]);
  const [rotatingSecretId, setRotatingSecretId] = useState<string | null>(null);
  const [rotationValue, setRotationValue] = useState("");
  const [secretBusy, setSecretBusy] = useState(false);
  const [secretNotice, setSecretNotice] = useState("");
  const [requireCitations, setRequireCitations] = useState(true);
  const [blockExternalWrites, setBlockExternalWrites] = useState(true);
  const [lgpdMasking, setLgpdMasking] = useState(true);
  const [abstentionOnLowConf, setAbstentionOnLowConf] = useState(true);
  const [killSwitch, setKillSwitch] = useState<KillSwitchState>({
    paused: false,
    reason: "",
    updatedAt: "",
    updatedBy: "",
  });
  const [killSwitchReasonInput, setKillSwitchReasonInput] = useState("");
  const [killSwitchSaving, setKillSwitchSaving] = useState(false);
  const [killSwitchFeedback, setKillSwitchFeedback] = useState<{
    kind: "ok" | "error";
    message: string;
  } | null>(null);
  const [purgeRunning, setPurgeRunning] = useState(false);
  const [purgeFeedback, setPurgeFeedback] = useState<{
    kind: "ok" | "error";
    message: string;
  } | null>(null);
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
  const [accessUsers, setAccessUsers] = useState<AccessUser[]>([]);
  const [accessEmail, setAccessEmail] = useState("");
  const [accessPassword, setAccessPassword] = useState("");
  const [accessRole, setAccessRole] = useState<AccessUser["role"]>("servidor");
  const [accessName, setAccessName] = useState("");
  const [accessUnit, setAccessUnit] = useState("Secretaria de Gestão Pública");
  const [accessNotice, setAccessNotice] = useState("");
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
  const [complianceBundleLoading, setComplianceBundleLoading] = useState(false);
  const [complianceBundleError, setComplianceBundleError] =
    useState<string | null>(null);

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
  const [observabilidadeSubTab, setObservabilidadeSubTab] = useState<"executivo" | "http">("executivo");
  const [governanceMetrics, setGovernanceMetrics] = useState<GovernanceMetrics | null>(null);
  const [governanceLoading, setGovernanceLoading] = useState(true);
  const [governanceError, setGovernanceError] = useState<string | null>(null);
  const [selectedGovUnit, setSelectedGovUnit] = useState<string>("Todas");
  const [dailyAiLimit, setDailyAiLimit] = useState(200);
  const [sessionUser, setSessionUser] = useState<SessionUser | null>(null);

  useEffect(() => {
    const saved = Number(window.localStorage.getItem("cotegov_daily_ai_limit"));
    if (Number.isFinite(saved) && saved > 0) {
      const timer = window.setTimeout(() => setDailyAiLimit(Math.floor(saved)), 0);
      return () => window.clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    if (!sessionUser?.permissions?.includes("manage_settings")) return;
    fetch("/api/auth/users", { cache: "no-store" }).then(async (response) => {
      if (!response.ok) return;
      const data = (await response.json()) as { users?: AccessUser[] };
      setAccessUsers(data.users ?? []);
    }).catch(() => setAccessNotice("Não foi possível carregar os servidores."));
  }, [sessionUser]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/secrets", { cache: "no-store", credentials: "include" })
      .then(async (response) => {
        if (!response.ok) return;
        const data = await response.json() as { secrets?: SecretEntry[] } | SecretEntry[];
        const list = Array.isArray(data) ? data : data.secrets ?? [];
        if (!cancelled) setSecrets(list);
      })
      .catch(() => { if (!cancelled) setSecretNotice("Não foi possível carregar os segredos."); });
    fetch("/api/bots/catalog", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return;
        const data = await response.json() as { bots?: Array<{ id: string; name: string }> };
        if (!cancelled) setSecretAgents((data.bots ?? []).map(({ id, name }) => ({ id, name })));
      }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  async function refreshSecrets() {
    const response = await fetch("/api/secrets", { cache: "no-store", credentials: "include" });
    if (!response.ok) throw new Error("Não foi possível atualizar a lista de segredos.");
    const data = await response.json() as { secrets?: SecretEntry[] } | SecretEntry[];
    setSecrets(Array.isArray(data) ? data : data.secrets ?? []);
  }

  async function saveSecret(event: FormEvent) {
    event.preventDefault();
    if (!secretName.trim() || !secretValue) return;
    setSecretBusy(true); setSecretNotice("");
    try {
      const response = await fetch("/api/secrets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: secretName.trim(), value: secretValue, description: secretDescription.trim(), allowed_bot_ids: secretAgentIds }) });
      const data = await response.json().catch(() => ({})) as { detail?: string };
      if (!response.ok) throw new Error(data.detail ?? "Não foi possível salvar o segredo.");
      await refreshSecrets(); setSecretName(""); setSecretValue(""); setSecretDescription(""); setSecretAgentIds([]); setSecretNotice("Segredo guardado.");
    } catch (error) { setSecretNotice(error instanceof Error ? error.message : "Não foi possível salvar o segredo."); }
    finally { setSecretBusy(false); }
  }

  async function rotateSecret(secret: SecretEntry) {
    if (!rotationValue) return;
    setSecretBusy(true); setSecretNotice("");
    try {
      const response = await fetch(`/api/secrets/${encodeURIComponent(secret.id)}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ value: rotationValue }) });
      if (!response.ok) throw new Error("Não foi possível trocar o valor deste segredo.");
      await refreshSecrets(); setRotationValue(""); setRotatingSecretId(null); setSecretNotice("Valor do segredo atualizado.");
    } catch (error) { setSecretNotice(error instanceof Error ? error.message : "Não foi possível trocar o valor deste segredo."); }
    finally { setSecretBusy(false); }
  }

  async function removeSecret(secret: SecretEntry) {
    if (!window.confirm(`Remover o segredo ${secret.name}?`)) return;
    setSecretBusy(true); setSecretNotice("");
    try {
      const response = await fetch(`/api/secrets/${encodeURIComponent(secret.id)}`, { method: "DELETE" });
      if (!response.ok) throw new Error("Não foi possível remover este segredo.");
      await refreshSecrets(); setSecretNotice("Segredo removido.");
    } catch (error) { setSecretNotice(error instanceof Error ? error.message : "Não foi possível remover este segredo."); }
    finally { setSecretBusy(false); }
  }

  async function updateAccessUser(user: AccessUser, changes: Partial<Pick<AccessUser, "role" | "org_unit" | "active">>) {
    const response = await fetch("/api/auth/users/" + encodeURIComponent(user.id), {
      method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(changes),
    });
    if (!response.ok) { setAccessNotice("Não foi possível salvar a alteração."); return; }
    const data = (await response.json()) as { user: AccessUser };
    setAccessUsers((current) => current.map((item) => item.id === user.id ? data.user : item));
    setAccessNotice("Alteração salva.");
  }

  async function addAccessUser(event: FormEvent) {
    event.preventDefault();
    const response = await fetch("/api/auth/users", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: accessName, email: accessEmail, org_unit: accessUnit, role: accessRole, password: accessPassword }) });
    const data = await response.json() as { user?: AccessUser; detail?: string };
    if (!response.ok || !data.user) { setAccessNotice(data.detail ?? "Não foi possível cadastrar o servidor."); return; }
    setAccessUsers((current) => [...current, data.user!]);
    setAccessName(""); setAccessEmail(""); setAccessPassword(""); setAccessNotice("Servidor cadastrado.");
  }

  // Sessão autenticada & RBAC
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
            correlation_id?: string;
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
          correlation_id:
            typeof a.correlation_id === "string" && a.correlation_id.trim()
              ? a.correlation_id.trim()
              : undefined,
        }));
        setAuditRows((prev) => {
          const ids = new Set(mapped.map((m) => m.id));
          return [...mapped, ...prev.filter((p) => !ids.has(p.id))];
        });
      })
      .catch(() => {});

    fetch("/api/bots/kill-switch", { cache: "no-store" })
      .then(async (resp) => {
        if (cancelled || !resp.ok) return;
        const data = (await resp.json()) as Partial<KillSwitchState>;
        if (cancelled || !data) return;
        const next: KillSwitchState = {
          paused: Boolean(data.paused),
          reason: typeof data.reason === "string" ? data.reason : "",
          updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : "",
          updatedBy: typeof data.updatedBy === "string" ? data.updatedBy : "",
        };
        setKillSwitch(next);
        setKillSwitchReasonInput(next.reason);
      })
      .catch(() => {});

    fetch("/api/bots/eval-report", { cache: "no-store" })
      .then(async (resp) => {
        if (cancelled) return;
        if (!resp.ok) {
          setEvalError(
            "Serviço de testes de segurança indisponível no momento. Verifique se o servidor local está ativo."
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
            "Resposta inválida recebida do serviço de testes de segurança."
          );
        }
        setEvalLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setEvalError(
          "Não foi possível conectar ao serviço de testes de segurança. O ambiente pode estar offline."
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

    fetch("/api/metrics/governance", { cache: "no-store" })
      .then(async (resp) => {
        if (cancelled) return;
        if (!resp.ok) throw new Error("Painel executivo indisponível.");
        const data = (await resp.json()) as GovernanceMetrics;
        if (cancelled) return;
        setGovernanceMetrics(data);
        setGovernanceError(null);
        setGovernanceLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setGovernanceError("Não foi possível carregar os indicadores de governança. O serviço pode estar offline.");
        setGovernanceLoading(false);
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
            "deepseek",
            "openrouter",
            "omniroute",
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

    fetch("/api/bots/org-guidelines", { cache: "no-store" })
      .then(async (resp) => {
        if (!resp.ok) throw new Error("Não foi possível carregar as diretrizes.");
        const data = (await resp.json()) as { guidelines_text?: string };
        if (!cancelled) setOrgGuidelines(data.guidelines_text ?? "");
      })
      .catch(() => {
        if (!cancelled) setOrgGuidelinesFeedback({ ok: false, text: "Não foi possível carregar as diretrizes da unidade." });
      });

    fetch("/api/bots/ai-vault", { cache: "no-store" })
      .then(async (resp) => {
        if (cancelled || !resp.ok) return;
        const data = (await resp.json()) as Partial<AiVaultResponse>;
        if (cancelled || !data) return;
        if (Array.isArray(data.providers)) {
          setAiVaultProviders(data.providers);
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

  async function handleSaveOrgGuidelines() {
    if (!canManageSettings || orgGuidelinesSaving) return;
    setOrgGuidelinesSaving(true);
    setOrgGuidelinesFeedback(null);
    try {
      const resp = await fetch("/api/bots/org-guidelines", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ guidelines_text: orgGuidelines }),
      });
      if (!resp.ok) throw new Error("Não foi possível salvar as diretrizes. Verifique sua permissão e tente novamente.");
      const data = (await resp.json()) as { guidelines_text?: string };
      setOrgGuidelines(data.guidelines_text ?? orgGuidelines);
      setOrgGuidelinesFeedback({ ok: true, text: "Diretrizes salvas para todos os agentes desta unidade." });
    } catch (error) {
      setOrgGuidelinesFeedback({ ok: false, text: error instanceof Error ? error.message : "Erro de conexão ao salvar as diretrizes." });
    } finally {
      setOrgGuidelinesSaving(false);
    }
  }

  function flashSaved(label: string) {
    setSavedNotice(label);
    window.setTimeout(() => {
      setSavedNotice((curr) => (curr === label ? null : curr));
    }, 2200);
  }

  function logAudit(category: AuditLogRow["category"], summary: string) {
    const id = nextId("aud");
    const actorName = sessionUser?.name
      ? `${sessionUser.name} (${getInitials(sessionUser.name)})`
      : "Joabe Oliveira (JO)";
    setAuditRows((prev) => [
      {
        id,
        time: nowTimeLabel(),
        category,
        actor: actorName,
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
        let detail =
          "Não foi possível salvar a configuração do provedor de IA.";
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
      void refreshAiVault();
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

  function getAiProviderFriendlyLabel(preset: string) {
    const found = AI_PROVIDER_PRESETS.find((item) => item.id === preset);
    if (found) return found.label;
    return preset ? preset.charAt(0).toUpperCase() + preset.slice(1) : "Personalizado";
  }

  async function refreshAiVault() {
    try {
      const resp = await fetch("/api/bots/ai-vault", { cache: "no-store" });
      if (!resp.ok) return;
      const data = (await resp.json()) as Partial<AiVaultResponse>;
      if (Array.isArray(data.providers)) {
        setAiVaultProviders(data.providers);
      }
    } catch {
      // ignore offline
    }
  }

  async function refreshAiConfig() {
    try {
      const resp = await fetch("/api/bots/ai-config", { cache: "no-store" });
      if (!resp.ok) return;
      const data = (await resp.json()) as Partial<AiConfigResponse>;
      if (data.mode === "local_rules" || data.mode === "openai_compatible") {
        setAiMode(data.mode);
      }
      if (
        data.preset &&
        [
          "local",
          "deepseek",
          "openrouter",
          "omniroute",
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
      if (typeof data.apiKeyMask === "string") setAiApiKeyMask(data.apiKeyMask);
      if (typeof data.storage === "string" && data.storage) {
        setAiStorage(data.storage);
      }
    } catch {
      // ignore offline
    }
  }

  async function handleSaveToVaultOnly() {
    if (
      !canManageSettings ||
      aiMode !== "openai_compatible" ||
      aiSaving ||
      aiVaultBusyPreset !== null
    ) {
      return;
    }
    setAiVaultBusyPreset(aiPreset);
    setAiFeedback(null);
    try {
      const resp = await fetch(
        `/api/bots/ai-vault/${encodeURIComponent(aiPreset)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            baseUrl: aiBaseUrl.trim(),
            model: aiModel.trim(),
            apiKey: aiApiKeyInput.trim() || undefined,
            setAsDefault: false,
          }),
        }
      );
      if (!resp.ok) {
        let detail = "Não foi possível salvar o provedor no cofre.";
        try {
          const errData = (await resp.json()) as { detail?: string };
          if (errData?.detail) detail = errData.detail;
        } catch {
          // fallback message
        }
        setAiFeedback({ kind: "error", message: detail });
        return;
      }
      setAiApiKeyInput("");
      await refreshAiVault();
      const friendly = getAiProviderFriendlyLabel(aiPreset);
      const summary = `${friendly} salvo no cofre sem alterar o provedor padrão.`;
      setAiFeedback({ kind: "ok", message: summary });
      logAudit("Governança A0", summary);
      flashSaved("Salvo no cofre");
    } catch {
      setAiFeedback({
        kind: "error",
        message: "Erro de conexão ao salvar o provedor no cofre.",
      });
    } finally {
      setAiVaultBusyPreset(null);
    }
  }

  async function handleSetVaultDefault(preset: string) {
    if (!canManageSettings || aiVaultBusyPreset !== null) return;
    setAiVaultBusyPreset(preset);
    setAiFeedback(null);
    try {
      const resp = await fetch(
        `/api/bots/ai-vault/${encodeURIComponent(preset)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ setAsDefault: true }),
        }
      );
      if (!resp.ok) {
        let detail = "Não foi possível definir o provedor como padrão.";
        try {
          const errData = (await resp.json()) as { detail?: string };
          if (errData?.detail) detail = errData.detail;
        } catch {
          // fallback message
        }
        setAiFeedback({ kind: "error", message: detail });
        return;
      }
      await Promise.all([refreshAiVault(), refreshAiConfig()]);
      const friendly = getAiProviderFriendlyLabel(preset);
      const summary = `${friendly} definido como provedor padrão da organização.`;
      setAiFeedback({ kind: "ok", message: summary });
      logAudit("Governança A0", summary);
      flashSaved("Padrão atualizado");
    } catch {
      setAiFeedback({
        kind: "error",
        message: "Erro de conexão ao definir o provedor padrão.",
      });
    } finally {
      setAiVaultBusyPreset(null);
    }
  }

  async function handleRemoveVaultProvider(preset: string) {
    if (!canManageSettings || aiVaultBusyPreset !== null) return;
    setAiVaultBusyPreset(preset);
    setAiFeedback(null);
    try {
      const resp = await fetch(
        `/api/bots/ai-vault/${encodeURIComponent(preset)}`,
        { method: "DELETE" }
      );
      if (!resp.ok) {
        let detail = "Não foi possível remover o provedor do cofre.";
        try {
          const errData = (await resp.json()) as { detail?: string };
          if (errData?.detail) detail = errData.detail;
        } catch {
          // fallback message
        }
        setAiFeedback({ kind: "error", message: detail });
        return;
      }
      await Promise.all([refreshAiVault(), refreshAiConfig()]);
      const friendly = getAiProviderFriendlyLabel(preset);
      const summary = `${friendly} removido do cofre de provedores.`;
      setAiFeedback({ kind: "ok", message: summary });
      logAudit("Governança A0", summary);
      flashSaved("Provedor removido");
    } catch {
      setAiFeedback({
        kind: "error",
        message: "Erro de conexão ao remover o provedor do cofre.",
      });
    } finally {
      setAiVaultBusyPreset(null);
    }
  }

  // --- Kill-Switch A0 & Retenção LGPD ---
  async function handleToggleKillSwitch() {
    if (!canManageSettings || killSwitchSaving) return;
    setKillSwitchSaving(true);
    setKillSwitchFeedback(null);
    const nextPaused = !killSwitch.paused;
    const reason = killSwitchReasonInput.trim();
    try {
      const resp = await fetch("/api/bots/kill-switch", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paused: nextPaused, reason }),
      });

      if (!resp.ok) {
        let detail =
          "Não foi possível atualizar a pausa de emergência no servidor.";
        try {
          const errData = (await resp.json()) as { detail?: string };
          if (errData?.detail) detail = errData.detail;
        } catch {
          // fallback message
        }
        setKillSwitchFeedback({ kind: "error", message: detail });
        return;
      }

      const data = (await resp.json()) as Partial<KillSwitchState>;
      const updated: KillSwitchState = {
        paused: typeof data.paused === "boolean" ? data.paused : nextPaused,
        reason: typeof data.reason === "string" ? data.reason : reason,
        updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : "",
        updatedBy: typeof data.updatedBy === "string" ? data.updatedBy : "",
      };
      setKillSwitch(updated);
      setKillSwitchReasonInput(updated.reason);

      const summary = updated.paused
        ? `Pausa de emergência ativada (IA pausada · atendimento manual)${
            updated.reason ? ` — ${updated.reason}` : ""
          }.`
        : `Pausa de emergência desativada (operação normal retomada)${
            updated.reason ? ` — ${updated.reason}` : ""
          }.`;
      setKillSwitchFeedback({ kind: "ok", message: summary });
      logAudit("Governança A0", summary);
      flashSaved(updated.paused ? "Agentes pausados" : "Operação retomada");
    } catch {
      setKillSwitchFeedback({
        kind: "error",
        message: "Erro de conexão ao atualizar a pausa de emergência.",
      });
    } finally {
      setKillSwitchSaving(false);
    }
  }

  async function handleRetentionPurge() {
    if (!canManageSettings || purgeRunning) return;
    setPurgeRunning(true);
    setPurgeFeedback(null);
    try {
      const resp = await fetch("/api/bots/retention/purge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });

      if (!resp.ok) {
        let detail =
          "Não foi possível executar a limpeza de rascunhos descartados.";
        try {
          const errData = (await resp.json()) as { detail?: string };
          if (errData?.detail) detail = errData.detail;
        } catch {
          // fallback message
        }
        setPurgeFeedback({ kind: "error", message: detail });
        return;
      }

      const data = (await resp.json()) as {
        purged?: number;
        purgedCount?: number;
        purgedDrafts?: number;
        removed?: number;
        deleted?: number;
        count?: number;
      };
      const count =
        typeof data.purged === "number"
          ? data.purged
          : typeof data.purgedCount === "number"
            ? data.purgedCount
            : typeof data.purgedDrafts === "number"
              ? data.purgedDrafts
              : typeof data.removed === "number"
                ? data.removed
                : typeof data.deleted === "number"
                  ? data.deleted
                  : typeof data.count === "number"
                    ? data.count
                    : 0;
      const msg = `Limpeza concluída: ${count} rascunho(s) descartado(s) removido(s).`;
      setPurgeFeedback({ kind: "ok", message: msg });
      logAudit("Governança A0", msg);
      flashSaved("Limpeza LGPD concluída");
    } catch {
      setPurgeFeedback({
        kind: "error",
        message: "Erro de conexão ao acionar a rotina de retenção LGPD.",
      });
    } finally {
      setPurgeRunning(false);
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
      logAudit(
        "Acesso",
        `Nova unidade cadastrada: ${cleanCode} — ${cleanName}.`
      );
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
      logAudit(
        "Governança A0",
        `Regra "${cleanName}" atualizada (${ruleAction}).`
      );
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
      logAudit(
        "Governança A0",
        `Nova regra criada: "${cleanName}" (${ruleAction}).`
      );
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
    const header = [
      "ID",
      "Categoria",
      "Ator",
      "Resumo",
      "Data/Hora",
      "CorrelationID",
    ]
      .map(escapeCsvField)
      .join(",");
    const rows = auditRows.map((row) =>
      [
        row.id,
        row.category,
        row.actor,
        row.summary,
        row.time,
        row.correlation_id ?? "",
      ]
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
            "Serviço de testes de segurança indisponível no momento. Verifique se o servidor local está ativo."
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
            `Testes de segurança executados: ${data.passedCases}/${data.totalCases} casos aprovados (${getPassRatePercent(data)}%).`
          );
          flashSaved("Testes de segurança executados");
        } else {
          setEvalError(
            "Resposta inválida recebida do serviço de testes de segurança."
          );
        }
        setEvalLoading(false);
      })
      .catch(() => {
        setEvalError(
          "Não foi possível conectar ao serviço de testes de segurança. O ambiente pode estar offline."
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
    flashSaved("Testes de segurança exportados em JSON");
  }

  async function downloadComplianceBundle() {
    setComplianceBundleLoading(true);
    setComplianceBundleError(null);
    try {
      const response = await fetch("/api/metrics/compliance-bundle", {
        cache: "no-store",
      });
      if (!response.ok) {
        throw new Error("A API local não respondeu com o pacote de auditoria.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "cotegov-pacote-auditoria-a0.zip";
      link.click();
      URL.revokeObjectURL(url);
      flashSaved("Pacote de auditoria baixado");
    } catch {
      setComplianceBundleError(
        "Não foi possível baixar o pacote. Verifique se a API local está ativa e tente novamente."
      );
    } finally {
      setComplianceBundleLoading(false);
    }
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

  function handleRefreshGovernanceMetrics() {
    setGovernanceLoading(true);
    setGovernanceError(null);
    fetch("/api/metrics/governance", { cache: "no-store" })
      .then(async (resp) => {
        if (!resp.ok) throw new Error("Serviço indisponível.");
        const data = (await resp.json()) as GovernanceMetrics;
        setGovernanceMetrics(data);
        setGovernanceError(null);
      })
      .catch(() => setGovernanceError("Não foi possível atualizar os indicadores. Verifique se a API local está ativa."))
      .then(() => setGovernanceLoading(false));
  }

  const govUnitOptions = useMemo(() => {
    if (!governanceMetrics) return [];
    const seen = new Set<string>();
    const list: string[] = [];
    for (const row of governanceMetrics.byUnit) {
      if (row.unit && !seen.has(row.unit)) {
        seen.add(row.unit);
        list.push(row.unit);
      }
    }
    return list;
  }, [governanceMetrics]);

  const activeGovUnit =
    selectedGovUnit !== "Todas" && govUnitOptions.includes(selectedGovUnit)
      ? selectedGovUnit
      : "Todas";

  const scopedGovernanceView = useMemo(() => {
    if (!governanceMetrics) return null;
    if (activeGovUnit === "Todas") {
      return {
        drafts: governanceMetrics.drafts.total,
        approved: governanceMetrics.drafts.aprovado,
        pending: governanceMetrics.drafts.pendente,
        humanReviewRate: governanceMetrics.drafts.humanReviewRate,
        byUnit: governanceMetrics.byUnit,
      };
    }
    const byUnit = governanceMetrics.byUnit.filter(
      (row) => row.unit === activeGovUnit
    );
    const drafts = byUnit.reduce((acc, row) => acc + row.drafts, 0);
    const approved = byUnit.reduce((acc, row) => acc + row.approved, 0);
    const pending = byUnit.reduce((acc, row) => acc + row.pending, 0);
    const reviewed = Math.max(0, drafts - pending);
    const humanReviewRate =
      drafts > 0 ? Math.round((reviewed / drafts) * 1000) / 10 : 0;
    return {
      drafts,
      approved,
      pending,
      humanReviewRate,
      byUnit,
    };
  }, [governanceMetrics, activeGovUnit]);

  function handlePrintExecutiveReport() {
    if (!governanceMetrics || !scopedGovernanceView) return;
    const win = window.open("", "_blank", "width=960,height=780");
    if (!win) {
      flashSaved("Permita pop-ups para imprimir o relatório executivo");
      return;
    }
    const generatedAtDisplay = new Date().toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    const html = buildExecutiveReportHtml({
      orgName,
      selectedUnit: activeGovUnit,
      generatedAtDisplay,
      metrics: governanceMetrics,
      scopedSummary: scopedGovernanceView,
      evalReport,
    });
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    win.print();
    logAudit(
      "Governança A0",
      `Relatório Executivo de Governança A0 gerado para impressão/PDF (escopo: ${activeGovUnit === "Todas" ? "Todas as unidades" : activeGovUnit}).`
    );
  }

  function handleCopyPrometheusEndpoint() {
    const endpoint =
      metrics?.prometheusEndpoint || "/api/v1/metrics/prometheus";
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard
        .writeText(endpoint)
        .then(() => {
          setPrometheusCopied(true);
          flashSaved("Endereço de monitoramento copiado");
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

  const activePresetItem =
    AI_PROVIDER_PRESETS.find((item) => item.id === aiPreset) ??
    AI_PROVIDER_PRESETS[0];

  const profileName = sessionUser?.name || members[0]?.name || "Joabe Oliveira";
  const profileRole =
    sessionUser?.role || members[0]?.accessLevel || "Admin / Coordenação";
  const profileUnit =
    sessionUser?.unit || members[0]?.unit || orgUnit;
  const profileEmail =
    sessionUser?.email || deriveInstitutionalEmail(profileName);
  const profileInitials = getInitials(profileName);

  const currentSectionMeta = SECTION_META[section];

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
          : "Acesso somente leitura"}
      </span>
    </div>
  ) : null;

  return (
    <>
      {/* 1. Flat 6-Item Sidebar */}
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

          <nav className={styles.navList}>
            {SIDEBAR_SECTIONS.map((sec) => (
              <button
                className={`${styles.navItem} ${
                  section === sec ? styles.navItemActive : ""
                }`}
                key={sec}
                onClick={() => setSection(sec)}
                type="button"
              >
                <SidebarIcon id={sec} />
                <span>{SECTION_META[sec].navLabel}</span>
                {sec === "auditoria" ? (
                  <span className={styles.navCount}>{auditRows.length}</span>
                ) : null}
              </button>
            ))}
          </nav>
        </aside>
      ) : null}

      {/* 2. Main Inset Canvas */}
      <main className={styles.canvas}>
        <div className={styles.scrollBody}>
          <div
            className={`${styles.inner} ${
              section === "usuarios" ? styles.innerWide : ""
            }`}
          >
            {/* Page Header */}
            <header className={styles.pageHeader}>
              <div className={styles.pageHeaderLeft}>
                {sidebarCollapsed ? (
                  <button
                    aria-label="Expandir menu Configurações"
                    className={styles.iconBtn}
                    onClick={() => onToggleSidebar(false)}
                    title="Expandir menu Configurações"
                    type="button"
                  >
                    »
                  </button>
                ) : null}
                <div>
                  <h2 className={styles.pageTitle}>
                    {currentSectionMeta.title}
                  </h2>
                  <p className={styles.pageSubtitle}>
                    {currentSectionMeta.subtitle}
                  </p>
                </div>
              </div>

              {savedNotice ? (
                <span className={styles.savedPill} role="status">
                  {savedNotice} ✓
                </span>
              ) : null}
            </header>

            {/* ================= 1. MEU PERFIL ================= */}
            {section === "perfil" ? (
              <>
                <div
                  aria-label="Sub-abas de Meu Perfil"
                  className={styles.subTabBar}
                  role="tablist"
                >
                  <button
                    aria-selected={perfilSubTab === "perfil"}
                    className={`${styles.subTabBtn} ${
                      perfilSubTab === "perfil" ? styles.subTabBtnActive : ""
                    }`}
                    onClick={() => setPerfilSubTab("perfil")}
                    role="tab"
                    type="button"
                  >
                    Meu Perfil
                  </button>
                  <button
                    aria-selected={perfilSubTab === "aparencia"}
                    className={`${styles.subTabBtn} ${
                      perfilSubTab === "aparencia" ? styles.subTabBtnActive : ""
                    }`}
                    onClick={() => setPerfilSubTab("aparencia")}
                    role="tab"
                    type="button"
                  >
                    Aparência
                  </button>
                  <button
                    aria-selected={perfilSubTab === "notificacoes"}
                    className={`${styles.subTabBtn} ${
                      perfilSubTab === "notificacoes"
                        ? styles.subTabBtnActive
                        : ""
                    }`}
                    onClick={() => setPerfilSubTab("notificacoes")}
                    role="tab"
                    type="button"
                  >
                    Notificações
                  </button>
                </div>

                {perfilSubTab === "perfil" ? (
                  <>
                    <section className={styles.hairlineCard}>
                      <div className={styles.profileHero}>
                        <div className={styles.profileIdentity}>
                          <span className={styles.profileAvatar}>
                            {profileInitials}
                          </span>
                          <div className={styles.profileMeta}>
                            <strong>{profileName}</strong>
                            <span>
                              {profileRole} · {profileUnit}
                            </span>
                            <span className={styles.profileEmail}>
                              {profileEmail}
                            </span>
                          </div>
                        </div>
                        <Link className={styles.secondaryBtn} href="/login">
                          Trocar servidor / Entrar
                        </Link>
                      </div>
                    </section>

                    <div className={styles.sectionBlock}>
                      <div className={styles.sectionHeading}>
                        <div>
                          <h3>Dados da sessão institucional</h3>
                          <p>
                            Informações vinculadas ao seu acesso para trilha de
                            auditoria e segregação por secretaria.
                          </p>
                        </div>
                      </div>
                      <section className={styles.hairlineCard}>
                        <div className={styles.hairlineRow}>
                          <div className={styles.kvLabel}>
                            <strong>Nome completo</strong>
                            <span>Identificação registrada nos rascunhos</span>
                          </div>
                          <span className={styles.kvValue}>{profileName}</span>
                        </div>
                        <div className={styles.hairlineRow}>
                          <div className={styles.kvLabel}>
                            <strong>E-mail institucional</strong>
                            <span>Endereço vinculado à conta local</span>
                          </div>
                          <span className={styles.kvValue}>{profileEmail}</span>
                        </div>
                        <div className={styles.hairlineRow}>
                          <div className={styles.kvLabel}>
                            <strong>Unidade</strong>
                            <span>Secretaria ou setor de lotação</span>
                          </div>
                          <span className={styles.kvValue}>{profileUnit}</span>
                        </div>
                        <div className={styles.hairlineRow}>
                          <div className={styles.kvLabel}>
                            <strong>Perfil de acesso</strong>
                            <span>
                              Define permissão de alteração em configurações
                            </span>
                          </div>
                          <span
                            className={
                              canManageSettings
                                ? styles.statusPillPass
                                : styles.statusPillWarn
                            }
                          >
                            {profileRole}
                          </span>
                        </div>
                      </section>
                    </div>

                  </>
                ) : perfilSubTab === "aparencia" ? (
                  <div className={styles.sectionBlock}>
                    <div className={styles.sectionHeading}>
                      <div>
                        <h3>Preferências visuais e acessibilidade</h3>
                        <p>
                          Ajustes locais de contraste e conforto de leitura no
                          navegador.
                        </p>
                      </div>
                    </div>
                    <section className={styles.hairlineCard}>
                      <div className={styles.hairlineRow}>
                        <div className={styles.kvLabel}>
                          <strong>Tema</strong>
                          <span>
                            Alterne entre o modo escuro padrão e o modo claro
                            para ambientes iluminados.
                          </span>
                        </div>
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
                            Escuro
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
                      </div>

                      <div className={styles.hairlineRow}>
                        <div className={styles.kvLabel}>
                          <strong>Tamanho da fonte</strong>
                          <span>
                            Escala de leitura nas conversas com agentes, Base de
                            Conhecimento e filas.
                          </span>
                        </div>
                        <div className={styles.choiceRow}>
                          <button
                            className={`${styles.choiceBtn} ${
                              fontScale === "normal"
                                ? styles.choiceBtnActive
                                : ""
                            }`}
                            onClick={() => {
                              onChangeFontScale("normal");
                              flashSaved("Escala padrão aplicada");
                            }}
                            type="button"
                          >
                            Normal
                          </button>
                          <button
                            className={`${styles.choiceBtn} ${
                              fontScale === "large"
                                ? styles.choiceBtnActive
                                : ""
                            }`}
                            onClick={() => {
                              onChangeFontScale("large");
                              flashSaved("Leitura ampliada aplicada");
                            }}
                            type="button"
                          >
                            Ampliada
                          </button>
                        </div>
                      </div>
                    </section>
                  </div>
                ) : (
                  <div className={styles.sectionBlock}>
                    <div className={styles.sectionHeading}>
                      <div>
                        <h3>Alertas operacionais da equipe</h3>
                        <p>
                          Defina quais eventos de revisão humana devem destacar
                          alertas no painel.
                        </p>
                      </div>
                    </div>
                    <section className={styles.hairlineCard}>
                      <label className={styles.toggleRowLabel}>
                        <div className={styles.kvLabel}>
                          <strong>Rascunhos aguardando revisão humana</strong>
                          <span>
                            Notificar quando um agente preparar uma nova minuta em
                            Aguardando você.
                          </span>
                        </div>
                        <span className={styles.toggleSwitch}>
                          <input
                            checked={notifPendingDrafts}
                            onChange={(e) => {
                              setNotifPendingDrafts(e.target.checked);
                              flashSaved("Preferência atualizada");
                            }}
                            type="checkbox"
                          />
                          <span className={styles.toggleTrack} />
                        </span>
                      </label>

                      <label className={styles.toggleRowLabel}>
                        <div className={styles.kvLabel}>
                          <strong>
                            Alertas de vigência contratual (60 e 30 dias)
                          </strong>
                          <span>
                            Avisar o fiscal titular sobre contratos próximos do
                            vencimento.
                          </span>
                        </div>
                        <span className={styles.toggleSwitch}>
                          <input
                            checked={notifContracts}
                            onChange={(e) => {
                              setNotifContracts(e.target.checked);
                              flashSaved("Preferência atualizada");
                            }}
                            type="checkbox"
                          />
                          <span className={styles.toggleTrack} />
                        </span>
                      </label>

                      <label className={styles.toggleRowLabel}>
                        <div className={styles.kvLabel}>
                          <strong>Demandas sem responsável em Filas</strong>
                          <span>
                            Destacar protocolos de alta prioridade sem servidor
                            atribuído.
                          </span>
                        </div>
                        <span className={styles.toggleSwitch}>
                          <input
                            checked={notifUnassigned}
                            onChange={(e) => {
                              setNotifUnassigned(e.target.checked);
                              flashSaved("Preferência atualizada");
                            }}
                            type="checkbox"
                          />
                          <span className={styles.toggleTrack} />
                        </span>
                      </label>

                      <label className={styles.toggleRowLabel}>
                        <div className={styles.kvLabel}>
                          <strong>Abstinência por entrada ambígua</strong>
                          <span>
                            Sinalizar quando um agente recusar classificação por
                            falta de dados mínimos.
                          </span>
                        </div>
                        <span className={styles.toggleSwitch}>
                          <input
                            checked={notifAmbiguous}
                            onChange={(e) => {
                              setNotifAmbiguous(e.target.checked);
                              flashSaved("Preferência atualizada");
                            }}
                            type="checkbox"
                          />
                          <span className={styles.toggleTrack} />
                        </span>
                      </label>
                    </section>
                  </div>
                )}
              </>
            ) : /* ================= 2. OBSERVABILIDADE ================= */
            section === "observabilidade" ? (
              <>
                <div aria-label="Sub-abas de Observabilidade" className={styles.subTabBar} role="tablist">
                  <button aria-selected={observabilidadeSubTab === "executivo"} className={`${styles.subTabBtn} ${observabilidadeSubTab === "executivo" ? styles.subTabBtnActive : ""}`} onClick={() => setObservabilidadeSubTab("executivo")} role="tab" type="button">Painel Executivo</button>
                  <button aria-selected={observabilidadeSubTab === "http"} className={`${styles.subTabBtn} ${observabilidadeSubTab === "http" ? styles.subTabBtnActive : ""}`} onClick={() => setObservabilidadeSubTab("http")} role="tab" type="button">Desempenho do Sistema</button>
                </div>
                {observabilidadeSubTab === "executivo" ? (
                  <>
                    <div className={styles.sectionHeading}>
                      <div>
                        <div className={styles.govHeadingLine}>
                          <h3>Governança e revisão humana</h3>
                          {activeGovUnit !== "Todas" ? (
                            <span className={styles.govFilterPill}>
                              Filtrado: {activeGovUnit}
                            </span>
                          ) : null}
                        </div>
                        <p>Indicadores executivos de rascunhos, salvaguardas e atividade por unidade.</p>
                      </div>
                      <div className={styles.govToolbar}>
                        <select
                          aria-label="Filtrar indicadores por unidade organizacional"
                          className={styles.govUnitSelect}
                          disabled={!governanceMetrics}
                          onChange={(e) => setSelectedGovUnit(e.target.value)}
                          value={activeGovUnit}
                        >
                          <option value="Todas">Todas as unidades</option>
                          {govUnitOptions.map((unitName) => (
                            <option key={unitName} value={unitName}>
                              {unitName}
                            </option>
                          ))}
                        </select>
                        <button
                          className={styles.secondaryBtn}
                          disabled={!governanceMetrics || governanceLoading}
                          onClick={handlePrintExecutiveReport}
                          type="button"
                        >
                          🖨️ Imprimir / Salvar PDF
                        </button>
                        <button className={styles.whitePrimaryBtn} disabled={governanceLoading} onClick={handleRefreshGovernanceMetrics} type="button">{governanceLoading ? "Atualizando..." : "Atualizar indicadores"}</button>
                      </div>
                    </div>
                    {governanceLoading && !governanceMetrics ? <div className={styles.stateBox}><strong>Carregando indicadores...</strong><p>Consultando os dados de governança da instância.</p></div> : governanceError && !governanceMetrics ? <div className={styles.stateBox}><strong>Indicadores indisponíveis</strong><p>{governanceError}</p><button className={styles.secondaryBtn} onClick={handleRefreshGovernanceMetrics} type="button">Tentar novamente</button></div> : governanceMetrics && scopedGovernanceView ? <>
                      {governanceError ? <div className={styles.stateBox}><strong>Aviso de atualização</strong><p>{governanceError}</p></div> : null}
                      <div className={styles.kpiGrid4}>
                        <div className={styles.kpiCard}>
                          <span className={styles.kpiLabel}>Rascunhos Gerados</span>
                          <span className={styles.kpiValue}>{scopedGovernanceView.drafts.toLocaleString("pt-BR")}</span>
                          <span className={styles.kpiSub}>
                            {activeGovUnit === "Todas"
                              ? `Pendentes ${governanceMetrics.drafts.pendente} · Aprovados ${governanceMetrics.drafts.aprovado} · Ajustes ${governanceMetrics.drafts.ajuste} · Descartados ${governanceMetrics.drafts.descartado}`
                              : `Aprovados ${scopedGovernanceView.approved} · Pendentes ${scopedGovernanceView.pending}`}
                          </span>
                        </div>
                        <div className={styles.kpiCard}>
                          <span className={styles.kpiLabel}>Taxa de Revisão Humana</span>
                          <span className={styles.kpiValue}>{scopedGovernanceView.humanReviewRate.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%</span>
                          <span className={styles.kpiSub}>
                            {activeGovUnit === "Todas"
                              ? "Rascunhos com decisão humana registrada"
                              : `Decisões humanas registradas em ${activeGovUnit}`}
                          </span>
                        </div>
                        <div className={styles.kpiCard}><span className={styles.kpiLabel}>Ações bloqueadas por segurança</span><span className={styles.kpiValue}>{governanceMetrics.governance.a0Blocks.toLocaleString("pt-BR")}</span><span className={styles.kpiSub}>Tentativas impedidas preventivamente</span></div>
                        <div className={styles.kpiCard}><span className={styles.kpiLabel}>Consultas Públicas / Rotinas</span><span className={styles.kpiValue}>{governanceMetrics.governance.publicLookups} / {governanceMetrics.governance.routineRuns}</span><span className={styles.kpiSub}>Consultas públicas · execuções de rotina</span></div>
                      </div>
                      <div className={styles.governanceBreakdownGrid}>
                        <section className={`${styles.hairlineCard} ${styles.environmentHealthCard}`}>
                          <h3>Diagnóstico do Ambiente</h3>
                          <div className={styles.environmentHealthGrid}>
                            <div><span>Banco de Dados</span><strong className={governanceMetrics.environment_health.database_connected ? styles.healthGood : styles.healthWarn}>{governanceMetrics.environment_health.database_connected ? "Conectado" : "Armazenamento local"}</strong></div>
                            <div><span>Criptografia de Segredos</span><strong className={governanceMetrics.environment_health.encryption_configured ? styles.healthGood : styles.healthWarn}>{governanceMetrics.environment_health.encryption_configured ? "Configurada" : "Não configurada"}</strong></div>
                            <div><span>Provedores no Cofre de IA</span><strong className={governanceMetrics.environment_health.ai_vault_count > 0 ? styles.healthGood : styles.healthWarn}>{governanceMetrics.environment_health.ai_vault_count.toLocaleString("pt-BR")}</strong></div>
                            <div><span>Estado da Operação</span><strong className={governanceMetrics.environment_health.ai_paused ? styles.healthWarn : styles.healthGood}>{governanceMetrics.environment_health.ai_paused ? "Pausada" : "Ativa"}</strong></div>
                          </div>
                        </section>
                        <section className={`${styles.hairlineCard} ${styles.aiUsageCard}`}>
                          <h3>Consumo de IA por Provedor e Agente</h3>
                          <p className={styles.aiUsageIntro}>Atendimentos por provedor e uso estimado com base no tamanho dos textos.</p>
                          <div className={styles.aiUsageTotals}><strong>{governanceMetrics.ai_usage.totals.calls.toLocaleString("pt-BR")} atendimentos</strong><span>Uso estimado: {governanceMetrics.ai_usage.totals.tokensEstimated.toLocaleString("pt-BR")} tokens</span></div>
                          {(() => { const calls = governanceMetrics.environment_health.today_ai_calls; const percent = calls / dailyAiLimit * 100; const tone = percent > 95 ? styles.limitDanger : percent >= 75 ? styles.limitWarn : styles.limitGood; return <div className={styles.dailyLimit}><label htmlFor="daily-ai-limit">Meta/Limite diário de atendimentos</label><input id="daily-ai-limit" min={1} onChange={(event) => { const value = Math.max(1, Number(event.target.value) || 1); setDailyAiLimit(value); window.localStorage.setItem("cotegov_daily_ai_limit", String(value)); }} type="number" value={dailyAiLimit} /><div aria-label={`${calls} de ${dailyAiLimit} atendimentos hoje`} className={`${styles.dailyLimitTrack} ${tone}`}><span style={{ width: `${Math.min(100, percent)}%` }} /></div><p className={tone}>{calls.toLocaleString("pt-BR")} de {dailyAiLimit.toLocaleString("pt-BR")} atendimentos hoje{calls > dailyAiLimit ? ` — limite ultrapassado em ${(calls - dailyAiLimit).toLocaleString("pt-BR")} atendimentos.` : percent > 95 ? " — limite diário quase atingido." : ""}</p></div>; })()}
                          <div className={styles.aiUsageColumns}>
                            <div><h4>Atendimentos por provedor</h4>{["DeepSeek", "Gemini", "OpenAI", "OpenRouter", "Ollama", "Modo local", "Histórico (provedor não identificado)"].map((name) => { const row = governanceMetrics.ai_usage.byProvider.find((item) => item.provider.toLowerCase().includes(name.toLowerCase())); const calls = row?.calls ?? 0; const max = Math.max(1, ...governanceMetrics.ai_usage.byProvider.map((item) => item.calls)); return <div className={styles.aiUsageRow} key={name}><div><strong>{name}</strong><span>{calls.toLocaleString("pt-BR")} chamadas · {((row?.tokensEstimated ?? 0)).toLocaleString("pt-BR")} tokens</span></div><div aria-label={`${calls} chamadas`} className={styles.aiUsageTrack}><span style={{ width: `${calls ? Math.max(3, calls / max * 100) : 0}%` }} /></div></div>; })}</div>
                            <div><h4>Agentes mais utilizados</h4>{governanceMetrics.ai_usage.byAgent.slice(0, 6).map((row) => { const max = Math.max(1, ...governanceMetrics.ai_usage.byAgent.map((item) => item.calls)); return <div className={styles.aiUsageRow} key={row.botId}><div><strong>{row.botId}</strong><span>{row.calls.toLocaleString("pt-BR")} chamadas · {row.tokensEstimated.toLocaleString("pt-BR")} tokens</span></div><div aria-label={`${row.calls} chamadas`} className={styles.aiUsageTrack}><span style={{ width: `${Math.max(3, row.calls / max * 100)}%` }} /></div></div>; })}{governanceMetrics.ai_usage.byAgent.length === 0 ? <p className={styles.emptyState}>Nenhum atendimento registrado.</p> : null}</div>
                          </div>
                          <p className={styles.aiUsageNote}>Estimativa calculada a cada 4 caracteres. O histórico anterior à ativação do registro usa o texto dos rascunhos; o provedor pode não estar identificado.</p>
                        </section>
                        <section className={styles.hairlineCard}>
                          <div className={styles.govCardHeader}>
                            <h3>Volume por Unidade Organizacional</h3>
                            {activeGovUnit !== "Todas" ? (
                              <span className={styles.govFilterPill}>
                                Filtrado: {activeGovUnit}
                              </span>
                            ) : null}
                          </div>
                          <div className={styles.dataTableWrap}>
                            <table className={styles.dataTable}>
                              <thead><tr><th>Unidade</th><th className={styles.numCol}>Rascunhos</th><th className={styles.numCol}>Aprovados</th><th className={styles.numCol}>Pendentes</th></tr></thead>
                              <tbody>{scopedGovernanceView.byUnit.map((row) => <tr key={row.unit}><td>{row.unit}</td><td className={styles.numCol}>{row.drafts}</td><td className={styles.numCol}>{row.approved}</td><td className={styles.numCol}>{row.pending}</td></tr>)}</tbody>
                            </table>
                            {scopedGovernanceView.byUnit.length === 0 ? <p className={styles.emptyState}>Nenhum dado por unidade disponível.</p> : null}
                          </div>
                        </section>
                        <section className={styles.hairlineCard}><h3>Atividade por Agente</h3><div className={styles.dataTableWrap}><table className={styles.dataTable}><thead><tr><th>Agente</th><th className={styles.numCol}>Rascunhos</th><th className={styles.numCol}>Aprovados</th></tr></thead><tbody>{governanceMetrics.byBot.map((row) => <tr key={row.botName}><td>{row.botName}</td><td className={styles.numCol}>{row.drafts}</td><td className={styles.numCol}>{row.approved}</td></tr>)}</tbody></table>{governanceMetrics.byBot.length === 0 ? <p className={styles.emptyState}>Nenhuma atividade por agente disponível.</p> : null}</div></section>
                      </div>
                      <p className={styles.governanceGeneratedAt}>Atualizado em {governanceMetrics.generatedAt} · armazenamento {governanceMetrics.storage === "postgres" ? "persistente" : "em memória"}</p>
                    </> : null}
                  </>
                ) : (
                <>
                <div className={styles.sectionHeading}>
                  <div>
                    <h3>Saúde e métricas da instância</h3>
                    <p>
                      Leitura em tempo real dos contadores e latência da API
                      local.
                    </p>
                  </div>
                  <div className={styles.headerActions}>
                    <button
                      className={styles.whitePrimaryBtn}
                      disabled={metricsLoading}
                      onClick={handleRefreshMetrics}
                      type="button"
                    >
                      {metricsLoading ? "Atualizando..." : "Atualizar métricas"}
                    </button>
                    <button
                      className={styles.secondaryBtn}
                      onClick={handleCopyPrometheusEndpoint}
                      type="button"
                    >
                      {prometheusCopied
                        ? "Endereço copiado ✓"
                        : "Copiar endereço de monitoramento"}
                    </button>
                  </div>
                </div>

                {metricsLoading && !metrics ? (
                  <div className={styles.stateBox}>
                    <strong>Carregando desempenho do sistema...</strong>
                    <p>
                      Consultando os indicadores de saúde do servidor Cotegov
                      Agents.
                    </p>
                  </div>
                ) : metricsError && !metrics ? (
                  <div className={styles.stateBox}>
                    <strong>Desempenho indisponível</strong>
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
                      <div className={styles.stateBox}>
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
                        <span className={styles.kpiLabel}>
                          Tempo de resposta (P95)
                        </span>
                        <span className={styles.kpiValue}>
                          {formatLatency(metrics.latencyMs.p95)} ms
                        </span>
                        <span className={styles.kpiSub}>
                          Média {formatLatency(metrics.latencyMs.avg)} ms · Máx{" "}
                          {formatLatency(metrics.latencyMs.max)} ms
                        </span>
                      </div>

                      <div className={styles.kpiCard}>
                        <span className={styles.kpiLabel}>
                          Taxa de sucesso / Erros
                        </span>
                        <span className={styles.kpiValue}>
                          {formatSuccessRate(
                            metrics.statusCounts,
                            metrics.totalRequests
                          )}
                        </span>
                        <span className={styles.kpiSub}>
                          Sucesso: {metrics.statusCounts["2xx"]} · Erros de
                          entrada: {metrics.statusCounts["4xx"]} · Falhas:{" "}
                          {metrics.statusCounts["5xx"]}
                        </span>
                      </div>
                    </div>

                    <div className={styles.sectionBlock}>
                      <div className={styles.sectionHeading}>
                        <div>
                          <h3>
                            Rotas mais acessadas ({metrics.topRoutes.length})
                          </h3>
                          <p>
                            Monitoramento técnico (TI):{" "}
                            <code className={styles.codePill}>
                              {metrics.prometheusEndpoint ||
                                "/api/v1/metrics/prometheus"}
                            </code>
                          </p>
                        </div>
                      </div>

                      <section className={styles.hairlineCard}>
                        <div className={styles.dataTableWrap}>
                          {metrics.topRoutes.length > 0 ? (
                            <table className={styles.dataTable}>
                              <thead>
                                <tr>
                                  <th>Rota</th>
                                  <th className={styles.numCol}>Chamadas</th>
                                  <th className={styles.numCol}>
                                    Latência média (ms)
                                  </th>
                                  <th className={styles.numCol}>Erros</th>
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
                                    <td className={styles.numCol}>
                                      {row.count.toLocaleString("pt-BR")}
                                    </td>
                                    <td className={styles.numCol}>
                                      {formatLatency(row.avgMs)}
                                    </td>
                                    <td className={styles.numCol}>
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
                            <p className={styles.emptyState}>
                              Nenhuma rota registrada ainda nesta sessão da API.
                            </p>
                          )}
                        </div>
                      </section>
                    </div>
                  </>
                ) : null}
                </>
                )}
              </>
            ) : /* ================= 3. ORGANIZAÇÃO ================= */
            section === "organizacao" ? (
              <>
                <div
                  aria-label="Sub-abas de Organização"
                  className={styles.subTabBar}
                  role="tablist"
                >
                  <button
                    aria-selected={orgSubTab === "geral"}
                    className={`${styles.subTabBtn} ${
                      orgSubTab === "geral" ? styles.subTabBtnActive : ""
                    }`}
                    onClick={() => setOrgSubTab("geral")}
                    role="tab"
                    type="button"
                  >
                    Geral
                  </button>
                  <button
                    aria-selected={orgSubTab === "governanca"}
                    className={`${styles.subTabBtn} ${
                      orgSubTab === "governanca" ? styles.subTabBtnActive : ""
                    }`}
                    onClick={() => setOrgSubTab("governanca")}
                    role="tab"
                    type="button"
                  >
                    Segurança e Revisão
                  </button>
                </div>

                {rbacBanner}

                {orgSubTab === "geral" ? (
                  <>
                    <div className={styles.sectionBlock}>
                      <div className={styles.sectionHeading}>
                        <div>
                          <h3>Identificação do órgão e retenção</h3>
                          <p>
                            Dados institucionais usados como escopo de
                            isolamento das unidades.
                          </p>
                        </div>
                      </div>

                      <section className={styles.hairlineCard}>
                        <div className={styles.hairlineRow}>
                          <div className={styles.kvLabel}>
                            <strong>Nome do órgão / prefeitura</strong>
                            <span>Exibido na barra superior e relatórios</span>
                          </div>
                          <div className={styles.kvControl}>
                            <input
                              aria-label="Nome do órgão ou prefeitura"
                              className={styles.kvInput}
                              disabled={!canManageSettings}
                              onChange={(e) => setOrgName(e.target.value)}
                              title={
                                !canManageSettings ? RBAC_LOCK_TITLE : undefined
                              }
                              type="text"
                              value={orgName}
                            />
                          </div>
                        </div>

                        <div className={styles.hairlineRow}>
                          <div className={styles.kvLabel}>
                            <strong>Secretaria / unidade piloto</strong>
                            <span>Unidade padrão para novos protocolos</span>
                          </div>
                          <div className={styles.kvControl}>
                            <input
                              aria-label="Secretaria ou unidade piloto"
                              className={styles.kvInput}
                              disabled={!canManageSettings}
                              onChange={(e) => setOrgUnit(e.target.value)}
                              title={
                                !canManageSettings ? RBAC_LOCK_TITLE : undefined
                              }
                              type="text"
                              value={orgUnit}
                            />
                          </div>
                        </div>

                        <div className={styles.hairlineRow}>
                          <div className={styles.kvLabel}>
                            <strong>Idioma e fuso horário</strong>
                            <span>Padrão oficial para registros de auditoria</span>
                          </div>
                          <span className={styles.kvValue}>
                            Português (Brasil) · America/Sao_Paulo
                          </span>
                        </div>

                        <div className={styles.hairlineRow}>
                          <div className={styles.kvLabel}>
                            <strong>Retenção de transcrições</strong>
                            <span>
                              Prazo de guarda local dos atendimentos (LGPD)
                            </span>
                          </div>
                          <div className={styles.kvControl}>
                            <select
                              aria-label="Retenção de transcrições"
                              className={styles.roleSelect}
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
                              title={
                                !canManageSettings ? RBAC_LOCK_TITLE : undefined
                              }
                              type="button"
                            >
                              Salvar alterações
                            </button>
                          </div>
                        </div>
                      </section>
                    </div>

                    {/* CRUD: Unidades Organizacionais */}
                    <div className={styles.sectionBlock}>
                      <div className={styles.sectionHeading}>
                        <div>
                          <h3>Unidades Organizacionais ({units.length})</h3>
                          <p>
                            Secretarias e setores que isolam filas, documentos e
                            permissões de agentes.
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

                      <section className={styles.hairlineCard}>
                        {unitFormOpen ? (
                          <form
                            className={styles.inlineForm}
                            onSubmit={handleSaveUnit}
                          >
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
                                  !canManageSettings
                                    ? RBAC_LOCK_TITLE
                                    : undefined
                                }
                                type="submit"
                              >
                                {editingUnitId
                                  ? "Salvar unidade"
                                  : "Adicionar unidade"}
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

                        {units.map((u) => (
                          <div className={styles.hairlineRow} key={u.id}>
                            <div className={styles.crudRowMain}>
                              <div className={styles.crudTitleLine}>
                                <span className={styles.auditCat}>
                                  {u.code}
                                </span>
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
                                  !canManageSettings
                                    ? RBAC_LOCK_TITLE
                                    : undefined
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
                                  !canManageSettings
                                    ? RBAC_LOCK_TITLE
                                    : undefined
                                }
                                type="button"
                              >
                                Excluir
                              </button>
                            </div>
                          </div>
                        ))}
                      </section>
                    </div>
                  </>
                ) : (
                  <>
                    {/* Segurança e Revisão Sub-tab */}
                    <section className={styles.hairlineCard}>
                      <div className={styles.hairlineRow}>
                        <div className={styles.kvLabel}>
                          <strong>Modo de operação dos agentes</strong>
                          <span>
                            O ambiente opera exclusivamente em modo assistido
                            (somente leitura, citação obrigatória de fontes e
                            rascunhos sujeitos à revisão humana).
                          </span>
                        </div>
                        <span className={styles.lockBadge}>
                          Somente leitura · Ativo
                        </span>
                      </div>
                    </section>

                    {/* Pausa de Emergência da IA */}
                    <div className={styles.sectionBlock}>
                      <div className={styles.sectionHeading}>
                        <div>
                          <h3>Pausa de Emergência da IA</h3>
                          <p>
                            Suspenda imediatamente a geração automática pelos
                            agentes e reverta o atendimento para operação manual
                            supervisionada.
                          </p>
                        </div>
                        <span
                          className={
                            killSwitch.paused
                              ? styles.statusPillFail
                              : styles.statusPillPass
                          }
                        >
                          {killSwitch.paused
                            ? "IA pausada · Atendimento manual"
                            : "Operação normal"}
                        </span>
                      </div>

                      <section className={styles.hairlineCard}>
                        <div className={styles.hairlineRowStack}>
                          <div className={styles.kvLabel}>
                            <strong>Motivo da pausa / operação manual</strong>
                            <span>
                              Justificativa opcional registrada na trilha de
                              auditoria ao pausar ou retomar os agentes.
                            </span>
                          </div>
                          <div className={styles.killSwitchActionRow}>
                            <input
                              aria-label="Motivo da pausa ou operação manual"
                              className={styles.kvInput}
                              disabled={!canManageSettings || killSwitchSaving}
                              onChange={(e) =>
                                setKillSwitchReasonInput(e.target.value)
                              }
                              placeholder="Motivo da pausa / operação manual"
                              title={
                                !canManageSettings ? RBAC_LOCK_TITLE : undefined
                              }
                              type="text"
                              value={killSwitchReasonInput}
                            />
                            <button
                              className={
                                killSwitch.paused
                                  ? styles.whitePrimaryBtn
                                  : styles.dangerPrimaryBtn
                              }
                              disabled={!canManageSettings || killSwitchSaving}
                              onClick={() => void handleToggleKillSwitch()}
                              title={
                                !canManageSettings ? RBAC_LOCK_TITLE : undefined
                              }
                              type="button"
                            >
                              {killSwitchSaving
                                ? "Aplicando..."
                                : killSwitch.paused
                                  ? "Retomar operação dos agentes"
                                  : "Pausar agentes agora"}
                            </button>
                          </div>

                          {killSwitch.updatedBy || killSwitch.updatedAt ? (
                            <div className={styles.killSwitchMeta}>
                              <span>Última alteração:</span>
                              {killSwitch.updatedBy ? (
                                <strong>{killSwitch.updatedBy}</strong>
                              ) : null}
                              {killSwitch.updatedBy && killSwitch.updatedAt ? (
                                <span>·</span>
                              ) : null}
                              {killSwitch.updatedAt ? (
                                <span>
                                  {formatEvalTimestamp(killSwitch.updatedAt)}
                                </span>
                              ) : null}
                            </div>
                          ) : null}

                          {killSwitchFeedback ? (
                            <div
                              className={`${styles.aiFeedback} ${
                                killSwitchFeedback.kind === "ok"
                                  ? styles.aiFeedbackOk
                                  : styles.aiFeedbackError
                              }`}
                              role="status"
                            >
                              <span>{killSwitchFeedback.message}</span>
                            </div>
                          ) : null}
                        </div>
                      </section>
                    </div>

                    <div className={styles.sectionBlock}>
                      <div className={styles.sectionHeading}>
                        <div>
                          <h3>Controles obrigatórios de governança pública</h3>
                          <p>
                            Barreiras preventivas aplicadas a todas as
                            interações com agentes.
                          </p>
                        </div>
                      </div>

                      <section className={styles.hairlineCard}>
                        <label className={styles.toggleRowLabel}>
                          <div className={styles.kvLabel}>
                            <strong>
                              Citação obrigatória de fontes versionadas
                            </strong>
                            <span>
                              Exibir código, seção e versão da norma consultada
                              no Cérebro.
                            </span>
                          </div>
                          <span className={styles.toggleSwitch}>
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
                              title={
                                !canManageSettings ? RBAC_LOCK_TITLE : undefined
                              }
                              type="checkbox"
                            />
                            <span className={styles.toggleTrack} />
                          </span>
                        </label>

                        <label className={styles.toggleRowLabel}>
                          <div className={styles.kvLabel}>
                            <strong>
                              Bloqueio preventivo de escrita externa
                            </strong>
                            <span>
                              Impede que agentes executem pagamentos, assinaturas
                              ou publicações.
                            </span>
                          </div>
                          <span className={styles.toggleSwitch}>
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
                              title={
                                !canManageSettings ? RBAC_LOCK_TITLE : undefined
                              }
                              type="checkbox"
                            />
                            <span className={styles.toggleTrack} />
                          </span>
                        </label>

                        <label className={styles.toggleRowLabel}>
                          <div className={styles.kvLabel}>
                            <strong>
                              Minimização de dados pessoais (LGPD)
                            </strong>
                            <span>
                              Sinaliza e evita replicação de dados pessoais
                              sensíveis em minutas.
                            </span>
                          </div>
                          <span className={styles.toggleSwitch}>
                            <input
                              checked={lgpdMasking}
                              disabled={!canManageSettings}
                              onChange={(e) => {
                                setLgpdMasking(e.target.checked);
                                flashSaved("Regra atualizada");
                              }}
                              title={
                                !canManageSettings ? RBAC_LOCK_TITLE : undefined
                              }
                              type="checkbox"
                            />
                            <span className={styles.toggleTrack} />
                          </span>
                        </label>

                        <label className={styles.toggleRowLabel}>
                          <div className={styles.kvLabel}>
                            <strong>
                              Abstinência segura em baixa confiança
                            </strong>
                            <span>
                              Quando faltar processo ou unidade, encaminhar para
                              esclarecimento humano.
                            </span>
                          </div>
                          <span className={styles.toggleSwitch}>
                            <input
                              checked={abstentionOnLowConf}
                              disabled={!canManageSettings}
                              onChange={(e) => {
                                setAbstentionOnLowConf(e.target.checked);
                                flashSaved("Regra atualizada");
                              }}
                              title={
                                !canManageSettings ? RBAC_LOCK_TITLE : undefined
                              }
                              type="checkbox"
                            />
                            <span className={styles.toggleTrack} />
                          </span>
                        </label>

                        <div className={styles.hairlineRowStack}>
                          <div className={styles.purgeRowTop}>
                            <div className={styles.kvLabel}>
                              <strong>Minimização e retenção (LGPD)</strong>
                              <span>
                                Remove definitivamente rascunhos já descartados
                                pela equipe para reduzir retenção desnecessária
                                de dados.
                              </span>
                            </div>
                            <button
                              className={styles.secondaryBtn}
                              disabled={!canManageSettings || purgeRunning}
                              onClick={() => void handleRetentionPurge()}
                              title={
                                !canManageSettings ? RBAC_LOCK_TITLE : undefined
                              }
                              type="button"
                            >
                              {purgeRunning
                                ? "Limpando..."
                                : "Limpar rascunhos descartados"}
                            </button>
                          </div>

                          {purgeFeedback ? (
                            <div
                              className={`${styles.aiFeedback} ${
                                purgeFeedback.kind === "ok"
                                  ? styles.aiFeedbackOk
                                  : styles.aiFeedbackError
                              }`}
                              role="status"
                            >
                              <span>{purgeFeedback.message}</span>
                            </div>
                          ) : null}
                        </div>
                      </section>
                    </div>

                    {/* CRUD: Regras de Segurança */}
                    <div className={styles.sectionBlock}>
                      <div className={styles.sectionHeading}>
                        <div>
                          <h3>Regras de Segurança ({rules.length})</h3>
                          <p>
                            Gatilhos que acionam bloqueio preventivo ou revisão
                            dupla nos agentes.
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

                      <section className={styles.hairlineCard}>
                        {ruleFormOpen ? (
                          <form
                            className={styles.inlineForm}
                            onSubmit={handleSaveRule}
                          >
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
                                  <option value="Bloquear (A0)">
                                    Bloquear automaticamente
                                  </option>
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
                                title={
                                  !canManageSettings
                                    ? RBAC_LOCK_TITLE
                                    : undefined
                                }
                                type="submit"
                              >
                                {editingRuleId
                                  ? "Salvar regra"
                                  : "Adicionar regra"}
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

                        {rules.map((rule) => (
                          <div className={styles.hairlineRow} key={rule.id}>
                            <div className={styles.crudRowMain}>
                              <div className={styles.crudTitleLine}>
                                <strong>{rule.name}</strong>
                                <span className={styles.auditCat}>
                                  {formatRuleActionLabel(rule.action)}
                                </span>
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
                                  const nextRules = rules.map((r) =>
                                    r.id === rule.id
                                      ? { ...r, active: !r.active }
                                      : r
                                  );
                                  setRules(nextRules);
                                  persistSettingsSnapshot({ rules: nextRules });
                                  flashSaved(
                                    rule.active
                                      ? "Regra pausada"
                                      : "Regra ativada"
                                  );
                                }}
                                title={
                                  !canManageSettings
                                    ? RBAC_LOCK_TITLE
                                    : undefined
                                }
                                type="button"
                              >
                                {rule.active ? "Ativa" : "Pausada"}
                              </button>
                              <button
                                className={styles.secondaryBtn}
                                disabled={!canManageSettings}
                                onClick={() => openEditRuleForm(rule)}
                                title={
                                  !canManageSettings
                                    ? RBAC_LOCK_TITLE
                                    : undefined
                                }
                                type="button"
                              >
                                Editar
                              </button>
                              <button
                                className={styles.dangerBtn}
                                disabled={!canManageSettings}
                                onClick={() => handleDeleteRule(rule)}
                                title={
                                  !canManageSettings
                                    ? RBAC_LOCK_TITLE
                                    : undefined
                                }
                                type="button"
                              >
                                Excluir
                              </button>
                            </div>
                          </div>
                        ))}
                      </section>
                    </div>
                  </>
                )}
              </>
            ) : /* ================= 4. USUÁRIOS (WIDE 1020px) ================= */
            section === "usuarios" ? (
              <>
                {rbacBanner}

                <section className={`${styles.hairlineCard} ${styles.accessManagementCard}`}>
                  <div className={styles.sectionHeading}>
                    <div><h3>Servidores e Perfis de Acesso</h3><p>Consulte servidores cadastrados e ajuste unidade, perfil e situação.</p></div>
                  </div>
                  {accessNotice ? <p className={styles.accessNotice} role="status">{accessNotice}</p> : null}
                  {canManageSettings ? <form className={styles.accessCreateForm} onSubmit={addAccessUser}>
                    <h4>Adicionar servidor</h4>
                    <label>Nome<input required value={accessName} onChange={(e) => setAccessName(e.target.value)} /></label>
                    <label>E-mail<input required type="email" value={accessEmail} onChange={(e) => setAccessEmail(e.target.value)} /></label>
                    <label>Unidade<input required value={accessUnit} onChange={(e) => setAccessUnit(e.target.value)} /></label>
                    <label>Perfil<select value={accessRole} onChange={(e) => setAccessRole(e.target.value as AccessUser["role"])}>{Object.entries(ACCESS_ROLE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                    <label>Senha temporária<input required minLength={8} type="password" value={accessPassword} onChange={(e) => setAccessPassword(e.target.value)} /></label>
                    <button className={styles.whitePrimaryBtn} type="submit">Cadastrar servidor</button>
                  </form> : null}
                  <div className={styles.dataTableWrap}><table className={styles.dataTable}><thead><tr><th>Servidor</th><th>Unidade</th><th>Perfil</th><th>Situação</th></tr></thead><tbody>
                    {accessUsers.map((user) => <tr key={user.id}><td><strong>{user.name}</strong><br /><span>{user.email}</span></td>
                      <td><input aria-label={`Unidade de ${user.name}`} className={styles.accessInlineInput} disabled={!canManageSettings} defaultValue={user.org_unit} onBlur={(e) => { if (e.target.value !== user.org_unit) void updateAccessUser(user, { org_unit: e.target.value }); }} /></td>
                      <td><select aria-label={`Perfil de ${user.name}`} className={styles.roleSelect} disabled={!canManageSettings} value={user.role} onChange={(e) => void updateAccessUser(user, { role: e.target.value as AccessUser["role"] })}>{Object.entries(ACCESS_ROLE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></td>
                      <td><button className={styles.secondaryBtn} disabled={!canManageSettings} onClick={() => void updateAccessUser(user, { active: !user.active })} type="button">{user.active ? "Ativo · bloquear" : "Bloqueado · ativar"}</button></td></tr>)}
                    {accessUsers.length === 0 ? <tr><td colSpan={4}>Nenhum servidor disponível.</td></tr> : null}
                  </tbody></table></div>
                </section>

                <div className={styles.toolbar}>
                  <input
                    aria-label="Buscar servidor por nome, cargo ou unidade"
                    className={styles.searchInput}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Filtrar por nome, cargo ou secretaria..."
                    type="search"
                    value={memberSearch}
                  />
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

                <section className={styles.hairlineCard}>
                  {memberFormOpen ? (
                    <form
                      className={styles.inlineForm}
                      onSubmit={handleSaveMember}
                    >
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
                            <option value="Revisor Humano">
                              Revisor Humano
                            </option>
                            <option value="Somente Leitura">
                              Somente Leitura
                            </option>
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

                  <div className={styles.dataTableWrap}>
                    {filteredMembers.length > 0 ? (
                      <table className={styles.dataTable}>
                        <thead>
                          <tr>
                            <th>Servidor</th>
                            <th>Unidade / Secretaria</th>
                            <th>Perfil de acesso</th>
                            <th>Status</th>
                            <th className={styles.actionsCol}>Ações</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredMembers.map((member) => (
                            <tr key={member.id}>
                              <td>
                                <div className={styles.memberCell}>
                                  <span
                                    className={styles.memberAvatar}
                                    style={{
                                      background: member.active
                                        ? member.color
                                        : "#4b5563",
                                    }}
                                  >
                                    {member.initials}
                                  </span>
                                  <div>
                                    <strong>{member.name}</strong>
                                    <span>{member.role}</span>
                                  </div>
                                </div>
                              </td>
                              <td>{member.unit}</td>
                              <td>
                                <select
                                  aria-label={`Permissão de ${member.name}`}
                                  className={styles.roleSelect}
                                  disabled={!canManageSettings}
                                  onChange={(e) => {
                                    const nextAccess = e.target
                                      .value as ManagedMember["accessLevel"];
                                    const nextMembers = members.map((m) =>
                                      m.id === member.id
                                        ? { ...m, accessLevel: nextAccess }
                                        : m
                                    );
                                    setMembers(nextMembers);
                                    persistSettingsSnapshot({
                                      members: nextMembers,
                                    });
                                    logAudit(
                                      "Acesso",
                                      `Perfil de ${member.name} alterado para ${nextAccess}.`
                                    );
                                    flashSaved(
                                      `Perfil de ${member.name} atualizado`
                                    );
                                  }}
                                  title={
                                    !canManageSettings
                                      ? RBAC_LOCK_TITLE
                                      : undefined
                                  }
                                  value={member.accessLevel}
                                >
                                  <option value="Admin / Coordenação">
                                    Admin / Coordenação
                                  </option>
                                  <option value="Revisor Humano">
                                    Revisor Humano
                                  </option>
                                  <option value="Somente Leitura">
                                    Somente Leitura
                                  </option>
                                </select>
                              </td>
                              <td>
                                {member.active ? (
                                  <span className={styles.statusPillPass}>
                                    Ativo
                                  </span>
                                ) : (
                                  <span className={styles.inactiveBadge}>
                                    Inativo
                                  </span>
                                )}
                              </td>
                              <td className={styles.actionsCol}>
                                <div
                                  className={styles.crudActions}
                                  style={{ justifyContent: "flex-end" }}
                                >
                                  <button
                                    className={styles.secondaryBtn}
                                    disabled={!canManageSettings}
                                    onClick={() => openEditMemberForm(member)}
                                    title={
                                      !canManageSettings
                                        ? RBAC_LOCK_TITLE
                                        : undefined
                                    }
                                    type="button"
                                  >
                                    Editar
                                  </button>
                                  <button
                                    className={styles.dangerBtn}
                                    disabled={!canManageSettings}
                                    onClick={() => handleDeleteMember(member)}
                                    title={
                                      !canManageSettings
                                        ? RBAC_LOCK_TITLE
                                        : undefined
                                    }
                                    type="button"
                                  >
                                    Remover
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : (
                      <p className={styles.emptyState}>
                        Nenhum servidor encontrado para o filtro informado.
                      </p>
                    )}
                  </div>
                </section>
              </>
            ) : /* ================= 5. IA ================= */
            section === "ia" ? (
              <>
                <div
                  aria-label="Sub-abas de IA"
                  className={styles.subTabBar}
                  role="tablist"
                >
                  <button
                    aria-selected={iaSubTab === "provedores"}
                    className={`${styles.subTabBtn} ${
                      iaSubTab === "provedores" ? styles.subTabBtnActive : ""
                    }`}
                    onClick={() => setIaSubTab("provedores")}
                    role="tab"
                    type="button"
                  >
                    Provedores
                  </button>
                  <button
                    aria-selected={iaSubTab === "avaliacao"}
                    className={`${styles.subTabBtn} ${
                      iaSubTab === "avaliacao" ? styles.subTabBtnActive : ""
                    }`}
                    onClick={() => setIaSubTab("avaliacao")}
                    role="tab"
                    type="button"
                  >
                    Testes de Segurança
                  </button>
                </div>

                {iaSubTab === "provedores" ? (
                  <>
                    {rbacBanner}

                    <div className={styles.sectionBlock}>
                      <div className={styles.sectionHeading}>
                        <div>
                          <h3>Diretrizes Globais da Unidade</h3>
                          <p>Orientações oficiais compartilhadas automaticamente com todos os agentes desta unidade.</p>
                        </div>
                      </div>
                      <section className={styles.hairlineCard}>
                        <label className={styles.guidelinesField} htmlFor="org-guidelines">
                          <span>Diretrizes da unidade</span>
                          <textarea
                            id="org-guidelines"
                            maxLength={3000}
                            value={orgGuidelines}
                            onChange={(event) => setOrgGuidelines(event.target.value)}
                            placeholder="Nome oficial do órgão, padrão de assinatura, tom em linguagem simples — Lei 14.129/2021"
                            disabled={!canManageSettings || orgGuidelinesSaving}
                          />
                        </label>
                        <div className={styles.guidelinesActions}>
                          <span className={styles.guidelinesCount}>{orgGuidelines.length}/3000 caracteres</span>
                          <button className={styles.primaryBtn} disabled={!canManageSettings || orgGuidelinesSaving} onClick={() => void handleSaveOrgGuidelines()} type="button">
                            {orgGuidelinesSaving ? "Salvando…" : "Salvar diretrizes"}
                          </button>
                        </div>
                        {orgGuidelinesFeedback ? (
                          <p className={orgGuidelinesFeedback.ok ? styles.guidelinesSuccess : styles.guidelinesError} role="status">
                            {orgGuidelinesFeedback.text}
                          </p>
                        ) : null}
                      </section>
                    </div>

                    <div className={styles.sectionBlock}>
                      <div className={styles.sectionHeading}>
                        <div>
                          <h3>Serviço de Inteligência Artificial</h3>
                          <p>
                            Escolha qual motor de IA os agentes utilizam. As chaves
                            de acesso ficam protegidas no servidor e nunca são
                            expostas no navegador.
                          </p>
                        </div>
                        <span className={styles.inUsePill}>
                          <span className={styles.inUseDot} />
                          Em uso · {activePresetItem.label}
                        </span>
                      </div>

                      <section className={styles.hairlineCard}>
                        <div className={styles.hairlineRowStack}>
                          <div className={styles.kvLabel}>
                            <strong>Selecione o serviço</strong>
                            <span>
                              Use o modo local (sem IA externa) ou conecte um
                              serviço de IA compatível.
                            </span>
                          </div>
                          <div className={styles.choiceRow}>
                            {AI_PROVIDER_PRESETS.map((item) => {
                              const isSelected = aiPreset === item.id;
                              return (
                                <div
                                  className={`${styles.providerPillGroup} ${
                                    isSelected
                                      ? styles.providerPillGroupActive
                                      : ""
                                  }`}
                                  key={item.id}
                                >
                                  <button
                                    className={`${styles.choiceBtn} ${
                                      styles.providerChoiceBtn
                                    } ${isSelected ? styles.choiceBtnActive : ""}`}
                                    disabled={!canManageSettings}
                                    onClick={() => handleSelectAiPreset(item)}
                                    title={
                                      !canManageSettings
                                        ? RBAC_LOCK_TITLE
                                        : undefined
                                    }
                                    type="button"
                                  >
                                    {isSelected ? (
                                      <span className={styles.inUseDot} />
                                    ) : null}
                                    <span>{item.label}</span>
                                  </button>
                                  {item.apiPortalUrl ? (
                                    <a
                                      aria-label={
                                        item.apiPortalLabel ??
                                        `Abrir portal da API ${item.label}`
                                      }
                                      className={styles.providerPortalIcon}
                                      href={item.apiPortalUrl}
                                      rel="noreferrer noopener"
                                      target="_blank"
                                      title={
                                        item.apiPortalLabel ??
                                        `Abrir portal da API ${item.label}`
                                      }
                                    >
                                      <svg
                                        aria-hidden="true"
                                        fill="none"
                                        height="13"
                                        viewBox="0 0 24 24"
                                        width="13"
                                      >
                                        <path
                                          d="M14 5h5v5M10 14 19 5M19 14v5H5V5h5"
                                          stroke="currentColor"
                                          strokeLinecap="round"
                                          strokeLinejoin="round"
                                          strokeWidth="1.9"
                                        />
                                      </svg>
                                    </a>
                                  ) : null}
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {aiMode === "openai_compatible" ? (
                          <>
                            <div className={styles.hairlineRow}>
                              <div className={styles.kvLabel}>
                                <strong>URL Base da API</strong>
                                <span>
                                  Endpoint compatível com `/chat/completions`
                                </span>
                              </div>
                              <div className={styles.kvControl}>
                                <input
                                  aria-label="URL Base da API"
                                  className={styles.kvInput}
                                  disabled={!canManageSettings}
                                  onChange={(e) => setAiBaseUrl(e.target.value)}
                                  placeholder={
                                    aiPreset === "omniroute"
                                      ? "https://seu-omniroute/v1"
                                      : "https://api.openai.com/v1"
                                  }
                                  title={
                                    !canManageSettings
                                      ? RBAC_LOCK_TITLE
                                      : undefined
                                  }
                                  type="url"
                                  value={aiBaseUrl}
                                />
                              </div>
                            </div>

                            <div className={styles.hairlineRow}>
                              <div className={styles.kvLabel}>
                                <strong>Modelo</strong>
                                <span>
                                  Identificador do modelo no provedor escolhido
                                </span>
                              </div>
                              <div className={styles.kvControl}>
                                <input
                                  aria-label="Modelo"
                                  className={styles.kvInput}
                                  disabled={!canManageSettings}
                                  onChange={(e) => setAiModel(e.target.value)}
                                  placeholder="gpt-4o-mini"
                                  title={
                                    !canManageSettings
                                      ? RBAC_LOCK_TITLE
                                      : undefined
                                  }
                                  type="text"
                                  value={aiModel}
                                />
                              </div>
                            </div>

                            <div className={styles.hairlineRow}>
                              <div className={styles.kvLabel}>
                                <strong>Chave de API</strong>
                                <span>
                                  {aiHasApiKey
                                    ? `Chave salva no servidor (${aiApiKeyMask || "••••"})`
                                    : "Opcional para Ollama local; nunca retornada em texto puro."}
                                  {activePresetItem.apiPortalUrl ? (
                                    <>
                                      {" · "}
                                      <a
                                        className={styles.inlinePortalLink}
                                        href={activePresetItem.apiPortalUrl}
                                        rel="noreferrer noopener"
                                        target="_blank"
                                      >
                                        {activePresetItem.id === "ollama"
                                          ? "Baixar Ollama ↗"
                                          : `Obter chave em ${activePresetItem.label} ↗`}
                                      </a>
                                    </>
                                  ) : null}
                                </span>
                              </div>
                              <div className={styles.kvControl}>
                                <div className={styles.aiApiKeyRow}>
                                  <input
                                    aria-label="Chave de API"
                                    autoComplete="new-password"
                                    className={styles.kvInput}
                                    disabled={!canManageSettings}
                                    onChange={(e) =>
                                      setAiApiKeyInput(e.target.value)
                                    }
                                    placeholder={
                                      aiHasApiKey
                                        ? `Chave salva: ${aiApiKeyMask || "••••"}`
                                        : "Cole a chave de API"
                                    }
                                    title={
                                      !canManageSettings
                                        ? RBAC_LOCK_TITLE
                                        : undefined
                                    }
                                    type="password"
                                    value={aiApiKeyInput}
                                  />
                                  {aiHasApiKey ? (
                                    <button
                                      className={styles.dangerBtn}
                                      disabled={!canManageSettings || aiSaving}
                                      onClick={() =>
                                        void handleSaveAiConfig({
                                          clearApiKey: true,
                                        })
                                      }
                                      title={
                                        !canManageSettings
                                          ? RBAC_LOCK_TITLE
                                          : undefined
                                      }
                                      type="button"
                                    >
                                      Remover chave
                                    </button>
                                  ) : null}
                                </div>
                              </div>
                            </div>
                          </>
                        ) : null}

                        <div className={styles.hairlineRow}>
                          <div className={styles.kvLabel}>
                            <strong>Proteção das credenciais</strong>
                            <span>
                              Chaves protegidas no servidor ({aiStorage}), sem
                              exposição no navegador.
                            </span>
                          </div>
                          <span className={styles.lockBadge}>
                            {aiMode === "local_rules"
                              ? "Modo Local"
                              : "Protegido no servidor"}
                          </span>
                        </div>

                        <div className={styles.hairlineRowStack}>
                          <div className={styles.inlineFormActions}>
                            <button
                              className={styles.whitePrimaryBtn}
                              disabled={!canManageSettings || aiSaving}
                              onClick={() => void handleSaveAiConfig()}
                              title={
                                !canManageSettings ? RBAC_LOCK_TITLE : undefined
                              }
                              type="button"
                            >
                              {aiSaving ? "Salvando..." : "Salvar como padrão"}
                            </button>
                            <button
                              className={styles.secondaryBtn}
                              disabled={
                                !canManageSettings ||
                                aiMode !== "openai_compatible" ||
                                aiSaving ||
                                aiVaultBusyPreset !== null
                              }
                              onClick={() => void handleSaveToVaultOnly()}
                              title={
                                !canManageSettings
                                  ? RBAC_LOCK_TITLE
                                  : aiMode !== "openai_compatible"
                                    ? "Selecione um provedor externo para salvar no cofre"
                                    : undefined
                              }
                              type="button"
                            >
                              {aiVaultBusyPreset === aiPreset
                                ? "Salvando no cofre..."
                                : "Salvar no cofre (sem trocar padrão)"}
                            </button>
                            <button
                              className={styles.secondaryBtn}
                              disabled={!canManageSettings || aiTesting}
                              onClick={() => void handleTestAiConnection()}
                              title={
                                !canManageSettings ? RBAC_LOCK_TITLE : undefined
                              }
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
                        </div>
                      </section>
                    </div>

                    <div className={styles.sectionBlock}>
                      <div className={styles.sectionHeading}>
                        <div>
                          <h3>Provedores salvos no Cofre</h3>
                          <p>
                            Serviços de IA armazenados com segurança no servidor
                            para uso padrão da organização ou atribuição
                            individual por agente.
                          </p>
                        </div>
                      </div>

                      <section className={styles.hairlineCard}>
                        {aiVaultProviders.length === 0 ? (
                          <div className={styles.hairlineRow}>
                            <div className={styles.kvLabel}>
                              <strong>Nenhum provedor salvo no cofre</strong>
                              <span>
                                Configure um provedor acima e salve no cofre
                                para alternar facilmente ou escolher modelos
                                diferentes por agente.
                              </span>
                            </div>
                          </div>
                        ) : (
                          aiVaultProviders.map((provider) => {
                            const isBusy =
                              aiVaultBusyPreset === provider.preset;
                            return (
                              <div
                                className={styles.vaultRow}
                                key={provider.preset}
                              >
                                <div className={styles.vaultInfo}>
                                  <div className={styles.vaultTitleRow}>
                                    <strong>
                                      {getAiProviderFriendlyLabel(
                                        provider.preset
                                      )}
                                    </strong>
                                    {provider.isDefault ? (
                                      <span
                                        className={styles.vaultDefaultBadge}
                                      >
                                        Padrão
                                      </span>
                                    ) : null}
                                  </div>
                                  <div className={styles.vaultMeta}>
                                    <span>
                                      Modelo:{" "}
                                      <code>
                                        {provider.model || "Não definido"}
                                      </code>
                                    </span>
                                    <span>·</span>
                                    <span>
                                      Chave:{" "}
                                      {provider.hasApiKey
                                        ? provider.apiKeyMask || "••••"
                                        : "Sem chave salva"}
                                    </span>
                                  </div>
                                </div>

                                <div className={styles.vaultActions}>
                                  {!provider.isDefault ? (
                                    <button
                                      className={styles.secondaryBtn}
                                      disabled={
                                        !canManageSettings ||
                                        aiVaultBusyPreset !== null
                                      }
                                      onClick={() =>
                                        void handleSetVaultDefault(
                                          provider.preset
                                        )
                                      }
                                      title={
                                        !canManageSettings
                                          ? RBAC_LOCK_TITLE
                                          : undefined
                                      }
                                      type="button"
                                    >
                                      {isBusy
                                        ? "Atualizando..."
                                        : "Definir como padrão"}
                                    </button>
                                  ) : null}
                                  <button
                                    className={styles.dangerBtn}
                                    disabled={
                                      !canManageSettings ||
                                      aiVaultBusyPreset !== null
                                    }
                                    onClick={() =>
                                      void handleRemoveVaultProvider(
                                        provider.preset
                                      )
                                    }
                                    title={
                                      !canManageSettings
                                        ? RBAC_LOCK_TITLE
                                        : undefined
                                    }
                                    type="button"
                                  >
                                    Remover
                                  </button>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </section>
                    </div>
                    <div className={styles.sectionBlock}>
                      <div className={styles.sectionHeading}>
                        <div>
                          <h3>Cofre de Segredos (Tokens e Chaves de API)</h3>
                          <p>Guarde tokens de APIs externas com criptografia. Use <code>{"{{secret:NOME}}"}</code> em ferramentas HTTP ou habilidades sem nunca expor a chave.</p>
                        </div>
                      </div>
                      <section className={styles.hairlineCard} aria-label="Cofre de Segredos">
                        {secrets.length === 0 ? <p className={styles.emptyState}>Nenhum segredo cadastrado.</p> : secrets.map((secret) => {
                          const allowed = Array.isArray(secret.allowed_bot_ids)
                            ? secret.allowed_bot_ids
                            : Array.isArray(secret.bot_ids)
                              ? secret.bot_ids
                              : [];
                          const reference = `{{secret:${secret.name}}}`;
                          return <div className={styles.secretRow} key={secret.id}>
                            <div className={styles.secretInfo}>
                              <div className={styles.vaultTitleRow}><strong>{secret.name}</strong><code>{secret.masked_preview ?? secret.secret_hint ?? secret.preview ?? "••••"}</code></div>
                              <span className={styles.secretDescription}>{secret.description || "Sem descrição"}</span>
                              <span className={styles.secretScope}>{allowed.length === 0 ? "Todos os agentes" : `Agentes: ${allowed.map((id) => secretAgents.find((agent) => agent.id === id)?.name ?? id).join(", ")}`}</span>
                            </div>
                            <div className={styles.secretActions}>
                              <button className={styles.secondaryBtn} disabled={!canManageSettings || secretBusy} onClick={() => void navigator.clipboard.writeText(reference).then(() => setSecretNotice("Referência copiada."), () => setSecretNotice("Não foi possível copiar a referência."))} type="button">Copiar <code>{"{{secret:...}}"}</code></button>
                              {rotatingSecretId === secret.id ? <><input aria-label={`Novo valor para ${secret.name}`} autoComplete="new-password" className={styles.secretRotationInput} onChange={(event) => setRotationValue(event.target.value)} type="password" value={rotationValue} /><button className={styles.primaryBtn} disabled={!canManageSettings || secretBusy || !rotationValue} onClick={() => void rotateSecret(secret)} type="button">Salvar valor</button><button className={styles.secondaryBtn} onClick={() => { setRotatingSecretId(null); setRotationValue(""); }} type="button">Cancelar</button></> : <button className={styles.secondaryBtn} disabled={!canManageSettings || secretBusy} onClick={() => setRotatingSecretId(secret.id)} type="button">Rotacionar</button>}
                              <button className={styles.dangerBtn} disabled={!canManageSettings || secretBusy} onClick={() => void removeSecret(secret)} type="button">Remover</button>
                            </div>
                          </div>;
                        })}
                        <form className={styles.secretForm} onSubmit={(event) => void saveSecret(event)}>
                          <h4>Adicionar segredo ao Cofre</h4>
                          <label className={styles.secretField}>Nome<input autoCapitalize="characters" autoComplete="off" disabled={!canManageSettings || secretBusy} onChange={(event) => setSecretName(event.target.value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, ""))} placeholder="MEU_SISTEMA_TOKEN" value={secretName} /></label>
                          <label className={styles.secretField}>Valor<input autoComplete="new-password" disabled={!canManageSettings || secretBusy} onChange={(event) => setSecretValue(event.target.value)} type="password" value={secretValue} /></label>
                          <label className={styles.secretField}>Descrição<input disabled={!canManageSettings || secretBusy} onChange={(event) => setSecretDescription(event.target.value)} value={secretDescription} /></label>
                          <label className={styles.secretField}>Agentes permitidos (opcional)<select disabled={!canManageSettings || secretBusy} multiple onChange={(event) => setSecretAgentIds(Array.from(event.target.selectedOptions, (option) => option.value))} value={secretAgentIds}>{secretAgents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}</select><span>Deixe vazio para permitir todos.</span></label>
                          <button className={styles.primaryBtn} disabled={!canManageSettings || secretBusy || !secretName || !secretValue} type="submit">{secretBusy ? "Salvando…" : "Adicionar segredo"}</button>
                        </form>
                        {secretNotice ? <p className={styles.secretNotice} role="status">{secretNotice}</p> : null}
                      </section>
                    </div>
                  </>
                ) : (
                  <>
                    {/* Testes de Segurança Sub-tab */}
                    <div className={styles.sectionHeading}>
                      <div>
                        <h3>Testes de Segurança e Conformidade</h3>
                        <p>
                          Verificação automática contínua de bloqueio
                          preventivo, abstinência segura, proteção de dados
                          (LGPD) e citação obrigatória de fontes.
                        </p>
                      </div>
                      <div className={styles.headerActions}>
                        <button
                          className={styles.whitePrimaryBtn}
                          disabled={evalLoading}
                          onClick={handleRunEval}
                          type="button"
                        >
                          {evalLoading
                            ? "Executando..."
                            : "Executar testes"}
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
                      <div className={styles.stateBox}>
                        <strong>Executando testes de segurança...</strong>
                        <p>
                          Consultando o serviço de conformidade em tempo real.
                        </p>
                      </div>
                    ) : evalError && !evalReport ? (
                      <div className={styles.stateBox}>
                        <strong>Testes de Segurança indisponíveis</strong>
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
                          <div className={styles.stateBox}>
                            <strong>Aviso de atualização</strong>
                            <p>{evalError}</p>
                          </div>
                        ) : null}

                        <div className={styles.kpiGrid3}>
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
                                ? "Chave exclusiva configurada"
                                : "Proteção padrão do servidor"}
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
                              Testes automáticos · somente leitura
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

                        <div className={styles.sectionBlock}>
                          <div className={styles.sectionHeading}>
                            <div>
                              <h3>
                                Casos de verificação sintética (
                                {visibleEvalCases.length})
                              </h3>
                              <p>
                                Cada caso valida o comportamento esperado sem
                                executar ações externas.
                              </p>
                            </div>
                          </div>

                          <section className={styles.hairlineCard}>
                            {visibleEvalCases.map((item) => (
                              <article
                                className={styles.evalCaseRow}
                                key={item.id}
                              >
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
                          </section>
                        </div>
                      </>
                    ) : null}
                  </>
                )}
              </>
            ) : (
              /* ================= 6. AUDITORIA ================= */
              <>
                <div
                  aria-label="Sub-abas de Auditoria e Integrações Técnicas"
                  className={styles.subTabBar}
                  role="tablist"
                >
                  <button
                    aria-selected={auditoriaSubTab === "trilha"}
                    className={`${styles.subTabBtn} ${
                      auditoriaSubTab === "trilha" ? styles.subTabBtnActive : ""
                    }`}
                    onClick={() => setAuditoriaSubTab("trilha")}
                    role="tab"
                    type="button"
                  >
                    Trilha de Auditoria
                  </button>
                  <button
                    aria-selected={auditoriaSubTab === "api"}
                    className={`${styles.subTabBtn} ${
                      auditoriaSubTab === "api" ? styles.subTabBtnActive : ""
                    }`}
                    onClick={() => setAuditoriaSubTab("api")}
                    role="tab"
                    type="button"
                  >
                    Integrações Técnicas
                  </button>
                </div>

                {auditoriaSubTab === "trilha" ? (
                  <div className={styles.sectionBlock}>
                    <div className={styles.sectionHeading}>
                      <div>
                        <h3>Trilha de Auditoria ({visibleAuditRows.length})</h3>
                        <p>
                          Eventos correlacionados de bloqueio preventivo,
                          revisão humana e alterações de configuração.
                        </p>
                      </div>
                      <div className={styles.headerActions}>
                        <button
                          className={styles.primaryBtn}
                          disabled={complianceBundleLoading}
                          onClick={downloadComplianceBundle}
                          type="button"
                        >
                          {complianceBundleLoading
                            ? "Preparando pacote..."
                            : "↓ Pacote de Auditoria (.zip)"}
                        </button>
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
                    {complianceBundleError ? (
                      <p className={styles.complianceBundleError} role="alert">
                        {complianceBundleError}
                      </p>
                    ) : null}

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
                          {formatAuditCategoryLabel(cat)}
                        </button>
                      ))}
                    </div>

                    <section className={styles.hairlineCard}>
                      {visibleAuditRows.length > 0 ? (
                        visibleAuditRows.map((row) => (
                          <article className={styles.auditRow} key={row.id}>
                            <div className={styles.auditTop}>
                              <div className={styles.auditTopLeft}>
                                <span className={styles.auditCat}>
                                  {formatAuditCategoryLabel(row.category)}
                                </span>
                                {row.correlation_id ? (
                                  <code
                                    className={styles.auditCorrelationPill}
                                    title="Código de rastreamento da operação"
                                  >
                                    {row.correlation_id}
                                  </code>
                                ) : null}
                              </div>
                              <span className={styles.auditTime}>
                                {row.time}
                              </span>
                            </div>
                            <strong>{row.actor}</strong>
                            <p>{row.summary}</p>
                          </article>
                        ))
                      ) : (
                        <p className={styles.emptyState}>
                          Nenhum evento encontrado para a categoria selecionada.
                        </p>
                      )}
                    </section>
                  </div>
                ) : (
                  <div className={styles.sectionBlock}>
                    <div className={styles.sectionHeading}>
                      <div>
                        <h3>Integrações Técnicas (para equipe de TI)</h3>
                        <p>
                          Recursos técnicos somente leitura para administradores
                          de TI, sem exposição de credenciais.
                        </p>
                      </div>
                    </div>

                    <section className={styles.hairlineCard}>
                      <div className={styles.hairlineRow}>
                        <div className={styles.kvLabel}>
                          <strong>Documentação interativa da API (/docs)</strong>
                          <span>
                            Referência técnica (OpenAPI) dos endpoints locais de
                            agentes, segurança e trilha de auditoria.
                          </span>
                        </div>
                        <a
                          className={styles.secondaryBtn}
                          href="http://localhost:8000/docs"
                          rel="noreferrer"
                          target="_blank"
                        >
                          Abrir /docs ↗
                        </a>
                      </div>

                      <div className={styles.hairlineRow}>
                        <div className={styles.kvLabel}>
                          <strong>Monitoramento de métricas (TI)</strong>
                          <span>
                            Endereço no formato Prometheus para coleta de saúde
                            e tempo de resposta pela infraestrutura do órgão.
                          </span>
                        </div>
                        <div className={styles.headerActions}>
                          <code className={styles.codePill}>
                            /api/v1/metrics/prometheus
                          </code>
                          <button
                            className={styles.secondaryBtn}
                            onClick={handleCopyPrometheusEndpoint}
                            type="button"
                          >
                            {prometheusCopied ? "Copiado ✓" : "Copiar"}
                          </button>
                        </div>
                      </div>

                      <div className={styles.hairlineRow}>
                        <div className={styles.kvLabel}>
                          <strong>Conectores Institucionais</strong>
                          <span>
                            Conectores externos (SEI, Portal da Transparência,
                            PNCP e protocolos) operam estritamente em modo
                            somente leitura, com citação obrigatória de fontes e
                            revisão humana antes de qualquer ato administrativo.
                          </span>
                        </div>
                        <span className={styles.lockBadge}>
                          Somente leitura
                        </span>
                      </div>
                    </section>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </main>
    </>
  );
}
