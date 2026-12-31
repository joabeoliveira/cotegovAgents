"use client";

import { FormEvent, useMemo, useState } from "react";
import {
  BotDefinition,
  BotId,
  BotStructuredResponse,
  BotTone,
} from "@/lib/bots-data";
import { BotAvatar } from "@/components/bot-avatar";
import { MarkdownMessage } from "@/components/markdown-message";
import { BotUsageSummary } from "@/components/squad-org-view";
import styles from "./reports-view.module.css";

export interface ReportDraftItem {
  id: string;
  botId: BotId;
  botName: string;
  botTone: BotTone;
  title: string;
  targetQueue: string;
  body: string;
  reviewNote?: string;
  status: "pendente" | "aprovado" | "ajuste" | "descartado";
  createdAt: string;
  sources: BotStructuredResponse["sources"];
}

export interface ReportsViewProps {
  bots: BotDefinition[];
  reports: ReportDraftItem[];
  botUsageById: Record<string, BotUsageSummary>;
  exportingFormat: "docx" | "md" | null;
  generating: boolean;
  onGenerateReport: (botId: BotId, topic: string) => Promise<void>;
  onExportReport: (reportId: string, format: "docx" | "md") => void;
  onOpenReview: (reportId: string) => void;
  onOpenBotChat: (botId: BotId) => void;
}

const REPORT_PRESETS = [
  {
    label: "Síntese semanal",
    prompt:
      "Gere um relatório executivo semanal da unidade em Markdown com: (1) síntese das entregas, (2) pendências e riscos críticos, (3) recomendações para revisão da chefia.",
  },
  {
    label: "Pendências e riscos",
    prompt:
      "Elabore um relatório objetivo de pendências, prazos críticos e riscos operacionais em aberto, indicando o que requer decisão humana.",
  },
  {
    label: "Checklist de conformidade",
    prompt:
      "Monte um relatório de conformidade e boas práticas (LGPD, transparência e revisão humana) para as atividades recentes da unidade.",
  },
] as const;

const STATUS_LABELS: Record<ReportDraftItem["status"], string> = {
  pendente: "Aguardando revisão",
  aprovado: "Aprovado",
  ajuste: "Ajuste solicitado",
  descartado: "Descartado",
};

export function ReportsView({
  bots,
  reports,
  botUsageById,
  exportingFormat,
  generating,
  onGenerateReport,
  onExportReport,
  onOpenReview,
  onOpenBotChat,
}: ReportsViewProps) {
  const [statusFilter, setStatusFilter] = useState<
    "todos" | "aprovado" | "pendente" | "ajuste"
  >("todos");
  const [botFilter, setBotFilter] = useState<string>("todos");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);

  // Quick generator panel
  const [generatorOpen, setGeneratorOpen] = useState(false);
  const [selectedGenBotId, setSelectedGenBotId] = useState<string>(
    bots[0]?.id ?? ""
  );
  const [reportTopic, setReportTopic] = useState<string>(
    REPORT_PRESETS[0].prompt
  );

  const activeReports = useMemo(
    () =>
      reports.filter(
        (r) => r.status !== "descartado" && r.body.trim().length > 0
      ),
    [reports]
  );

  const stats = useMemo(() => {
    const approved = activeReports.filter(
      (r) => r.status === "aprovado"
    ).length;
    const pending = activeReports.filter(
      (r) => r.status === "pendente" || r.status === "ajuste"
    ).length;
    let totalCalls = 0;
    let totalTokens = 0;
    for (const usage of Object.values(botUsageById)) {
      totalCalls += usage.calls;
      totalTokens += usage.tokensEstimated;
    }
    return {
      total: activeReports.length,
      approved,
      pending,
      totalCalls,
      totalTokens,
    };
  }, [activeReports, botUsageById]);

  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeReports.filter((r) => {
      if (statusFilter !== "todos" && r.status !== statusFilter) return false;
      if (botFilter !== "todos" && r.botId !== botFilter) return false;
      if (q) {
        const hay =
          `${r.title} ${r.botName} ${r.targetQueue} ${r.body}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeReports, botFilter, searchQuery, statusFilter]);

  const activeReport = selectedReportId
    ? activeReports.find((r) => r.id === selectedReportId) ?? null
    : null;

  async function handleSubmitGenerator(event: FormEvent) {
    event.preventDefault();
    const targetBotId = selectedGenBotId || bots[0]?.id;
    const trimmed = reportTopic.trim();
    if (!targetBotId || !trimmed || generating) return;
    await onGenerateReport(targetBotId, trimmed);
    setGeneratorOpen(false);
  }

  return (
    <section aria-label="Relatórios dos agentes" className={styles.reportsShell}>
      <header className={styles.header}>
        <div>
          <h2>Relatórios</h2>
          <p>
            Entregas, sínteses e relatórios produzidos pelos agentes da unidade
            — prontos para leitura, revisão humana e exportação oficial.
          </p>
        </div>
        <button
          className={styles.primaryBtn}
          disabled={bots.length === 0 || generating}
          onClick={() => {
            if (!selectedGenBotId && bots[0]) {
              setSelectedGenBotId(bots[0].id);
            }
            setGeneratorOpen((open) => !open);
          }}
          title={
            bots.length === 0
              ? "Adicione pelo menos um agente em Minha Equipe para gerar relatórios"
              : "Gerar um novo relatório com IA assistida"
          }
          type="button"
        >
          {generating ? "Gerando relatório..." : "+ Gerar relatório agora"}
        </button>
      </header>

      {/* Inline Report Generator Card */}
      {generatorOpen && bots.length > 0 ? (
        <form
          className={styles.generatorCard}
          onSubmit={handleSubmitGenerator}
        >
          <div className={styles.generatorTop}>
            <strong>Gerar novo relatório assistido</strong>
            <button
              aria-label="Fechar gerador"
              className={styles.iconCloseBtn}
              onClick={() => setGeneratorOpen(false)}
              type="button"
            >
              ✕
            </button>
          </div>

          <div className={styles.generatorRow}>
            <label className={styles.field}>
              <span>Agente responsável</span>
              <select
                className={styles.select}
                onChange={(e) => setSelectedGenBotId(e.target.value)}
                value={selectedGenBotId || bots[0]?.id || ""}
              >
                {bots.map((bot) => (
                  <option key={bot.id} value={bot.id}>
                    {bot.name} · {bot.role}
                  </option>
                ))}
              </select>
            </label>

            <div className={styles.presetsWrap}>
              <span>Modelos rápidos</span>
              <div className={styles.presetChips}>
                {REPORT_PRESETS.map((preset) => (
                  <button
                    className={styles.presetChip}
                    key={preset.label}
                    onClick={() => setReportTopic(preset.prompt)}
                    type="button"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <label className={styles.field}>
            <span>Escopo ou instrução do relatório</span>
            <textarea
              className={styles.textarea}
              onChange={(e) => setReportTopic(e.target.value)}
              placeholder="Descreva o recorte, período ou temas que o relatório deve consolidar..."
              rows={3}
              value={reportTopic}
            />
          </label>

          <div className={styles.generatorActions}>
            <button
              className={styles.secondaryBtn}
              onClick={() => setGeneratorOpen(false)}
              type="button"
            >
              Cancelar
            </button>
            <button
              className={styles.primaryBtn}
              disabled={generating || !reportTopic.trim()}
              type="submit"
            >
              {generating ? "Gerando..." : "Gerar relatório"}
            </button>
          </div>
        </form>
      ) : null}

      {/* 4 KPI Summary Cards */}
      <div className={styles.kpiGrid}>
        <div className={styles.kpiCard}>
          <span>Total de relatórios</span>
          <strong>{stats.total}</strong>
          <small>Entregas ativas na unidade</small>
        </div>
        <div className={styles.kpiCard}>
          <span>Aprovados</span>
          <strong className={styles.kpiGood}>{stats.approved}</strong>
          <small>Liberados após revisão humana</small>
        </div>
        <div className={styles.kpiCard}>
          <span>Aguardando revisão</span>
          <strong className={styles.kpiWarn}>{stats.pending}</strong>
          <small>Pendentes ou em ajuste</small>
        </div>
        <div className={styles.kpiCard}>
          <span>Consumo de IA</span>
          <strong>{stats.totalCalls}</strong>
          <small>
            ~{stats.totalTokens.toLocaleString("pt-BR")} tokens estimados
          </small>
        </div>
      </div>

      {/* Filter Bar */}
      <div className={styles.filterBar}>
        <div className={styles.statusChips}>
          {(
            [
              { id: "todos", label: "Todos" },
              { id: "aprovado", label: "Aprovados" },
              { id: "pendente", label: "Pendentes" },
              { id: "ajuste", label: "Em ajuste" },
            ] as const
          ).map((chip) => (
            <button
              className={`${styles.filterChip} ${
                statusFilter === chip.id ? styles.filterChipActive : ""
              }`}
              key={chip.id}
              onClick={() => setStatusFilter(chip.id)}
              type="button"
            >
              {chip.label}
            </button>
          ))}
        </div>

        <div className={styles.filterControls}>
          <select
            aria-label="Filtrar relatórios por agente"
            className={styles.selectCompact}
            onChange={(e) => setBotFilter(e.target.value)}
            value={botFilter}
          >
            <option value="todos">Todos os agentes</option>
            {bots.map((bot) => (
              <option key={bot.id} value={bot.id}>
                {bot.name}
              </option>
            ))}
          </select>

          <input
            aria-label="Buscar relatórios"
            className={styles.searchInput}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar relatório..."
            type="search"
            value={searchQuery}
          />
        </div>
      </div>

      {/* Reports List */}
      <div className={styles.listWrap}>
        {filteredReports.length === 0 ? (
          <div className={styles.emptyState}>
            <strong>Nenhum relatório encontrado</strong>
            <p>
              {activeReports.length === 0
                ? "Gere um relatório agora ou execute uma rotina/conversa com seus agentes para consolidar entregas aqui."
                : "Ajuste os filtros acima para visualizar outros relatórios."}
            </p>
          </div>
        ) : (
          filteredReports.map((report) => (
            <article className={styles.reportCard} key={report.id}>
              <div className={styles.reportCardTop}>
                <div className={styles.reportMeta}>
                  <BotAvatar size={30} tone={report.botTone} />
                  <div>
                    <h3>{report.title}</h3>
                    <span>
                      {report.botName} · {report.targetQueue} ·{" "}
                      {report.createdAt}
                    </span>
                  </div>
                </div>
                <span
                  className={
                    report.status === "aprovado"
                      ? styles.badgeApproved
                      : report.status === "ajuste"
                        ? styles.badgeAdjust
                        : styles.badgePending
                  }
                >
                  {STATUS_LABELS[report.status]}
                </span>
              </div>

              <div className={styles.reportPreview}>
                <MarkdownMessage
                  content={
                    report.body.length > 320
                      ? `${report.body.slice(0, 320).trim()}…`
                      : report.body
                  }
                />
              </div>

              {report.sources.length > 0 ? (
                <div className={styles.sourcesRow}>
                  {report.sources.slice(0, 3).map((src) => (
                    <span className={styles.sourceTag} key={src.code}>
                      {src.code} · {src.section}
                    </span>
                  ))}
                </div>
              ) : null}

              <div className={styles.reportActions}>
                <button
                  className={styles.actionBtnPrimary}
                  onClick={() => setSelectedReportId(report.id)}
                  type="button"
                >
                  Ler completo
                </button>
                <button
                  className={styles.actionBtn}
                  disabled={exportingFormat !== null}
                  onClick={() => onExportReport(report.id, "docx")}
                  type="button"
                >
                  ↓ Word (.docx)
                </button>
                <button
                  className={styles.actionBtn}
                  disabled={exportingFormat !== null}
                  onClick={() => onExportReport(report.id, "md")}
                  type="button"
                >
                  ↓ Markdown (.md)
                </button>
                <button
                  className={styles.actionBtn}
                  onClick={() => onOpenReview(report.id)}
                  type="button"
                >
                  Revisar
                </button>
                <button
                  className={styles.actionBtnGhost}
                  onClick={() => onOpenBotChat(report.botId)}
                  type="button"
                >
                  Abrir chat
                </button>
              </div>
            </article>
          ))
        )}
      </div>

      {/* Right Slide-Over Reader Drawer */}
      {activeReport ? (
        <aside
          aria-label={`Leitura do relatório ${activeReport.title}`}
          className={styles.readerDrawer}
        >
          <div className={styles.readerHeader}>
            <div className={styles.reportMeta}>
              <BotAvatar size={32} tone={activeReport.botTone} />
              <div>
                <h3>{activeReport.title}</h3>
                <span>
                  {activeReport.botName} · {activeReport.createdAt}
                </span>
              </div>
            </div>
            <button
              aria-label="Fechar leitura"
              className={styles.iconCloseBtn}
              onClick={() => setSelectedReportId(null)}
              type="button"
            >
              ✕
            </button>
          </div>

          <div className={styles.readerBody}>
            {activeReport.reviewNote ? (
              <div className={styles.reviewNoteBox}>
                <strong>Nota de revisão humana:</strong>{" "}
                {activeReport.reviewNote}
              </div>
            ) : null}

            <MarkdownMessage content={activeReport.body} />

            {activeReport.sources.length > 0 ? (
              <div className={styles.readerSources}>
                <span className={styles.readerSourcesTitle}>
                  FONTES CITADAS
                </span>
                <div className={styles.sourcesRow}>
                  {activeReport.sources.map((src) => (
                    <span className={styles.sourceTag} key={src.code}>
                      {src.code} · {src.title} ({src.section})
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          <div className={styles.readerFooter}>
            <button
              className={styles.actionBtn}
              disabled={exportingFormat !== null}
              onClick={() => onExportReport(activeReport.id, "docx")}
              type="button"
            >
              ↓ Word (.docx)
            </button>
            <button
              className={styles.actionBtn}
              disabled={exportingFormat !== null}
              onClick={() => onExportReport(activeReport.id, "md")}
              type="button"
            >
              ↓ Markdown (.md)
            </button>
            <button
              className={styles.actionBtnPrimary}
              onClick={() => {
                setSelectedReportId(null);
                onOpenReview(activeReport.id);
              }}
              type="button"
            >
              Abrir revisão humana
            </button>
          </div>
        </aside>
      ) : null}
    </section>
  );
}
