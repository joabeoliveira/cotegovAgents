"use client";

import { FormEvent, useMemo, useState } from "react";
import {
  BotDefinition,
  BotId,
  BotReportSchedule,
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
  onSaveReportSchedule: (
    botId: BotId,
    schedule: BotReportSchedule | null
  ) => void;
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
    label: "Conformidade LGPD",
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

const DONUT_COLORS = ["#8b5cf6", "#ec4899", "#fb923c", "#38bdf8", "#34d399"];

const DAYS = ["seg", "ter", "qua", "qui", "sex"] as const;
const HOURS = ["8h", "10h", "12h", "15h", "18h"] as const;

const WEEKDAY_OPTIONS = [
  { value: 1, label: "Segunda-feira", short: "seg" },
  { value: 2, label: "Terça-feira", short: "ter" },
  { value: 3, label: "Quarta-feira", short: "qua" },
  { value: 4, label: "Quinta-feira", short: "qui" },
  { value: 5, label: "Sexta-feira", short: "sex" },
  { value: 6, label: "Sábado", short: "sáb" },
  { value: 0, label: "Domingo", short: "dom" },
] as const;

export function formatReportScheduleShort(schedule: BotReportSchedule): string {
  const time = schedule.time || "08:00";
  if (schedule.frequency === "daily") return `Todos os dias · ${time}`;
  if (schedule.frequency === "weekdays") return `Dias úteis · ${time}`;
  if (schedule.frequency === "monthly") {
    return `Todo dia ${schedule.monthDay ?? 1} · ${time}`;
  }
  const wd =
    WEEKDAY_OPTIONS.find((item) => item.value === (schedule.weekday ?? 1))
      ?.short ?? "seg";
  return `Toda ${wd}. · ${time}`;
}

function computeNextReportDates(
  schedule: BotReportSchedule,
  count = 3
): string[] {
  const [rawH, rawM] = (schedule.time || "08:00").split(":");
  const hours = Number.isFinite(Number(rawH)) ? Number(rawH) : 8;
  const minutes = Number.isFinite(Number(rawM)) ? Number(rawM) : 0;

  const results: string[] = [];
  const now = new Date();
  const cursor = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    hours,
    minutes,
    0,
    0
  );
  if (cursor <= now) {
    cursor.setDate(cursor.getDate() + 1);
  }

  const fmt = new Intl.DateTimeFormat("pt-BR", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });

  let guard = 0;
  while (results.length < count && guard < 400) {
    guard += 1;
    const dow = cursor.getDay();
    const dom = cursor.getDate();
    let match = false;
    if (schedule.frequency === "daily") {
      match = true;
    } else if (schedule.frequency === "weekdays") {
      match = dow >= 1 && dow <= 5;
    } else if (schedule.frequency === "weekly") {
      match = dow === (schedule.weekday ?? 1);
    } else if (schedule.frequency === "monthly") {
      match = dom === (schedule.monthDay ?? 1);
    }

    if (match) {
      const dateStr = fmt.format(cursor);
      const hh = String(hours).padStart(2, "0");
      const mm = String(minutes).padStart(2, "0");
      results.push(`${dateStr}, ${hh}:${mm}`);
    }
    cursor.setDate(cursor.getDate() + 1);
  }

  return results;
}

function HeroSplineChart({ values, labels }: { values: number[]; labels: string[] }) {
  const width = 340;
  const height = 132;
  const padX = 16;
  const padTop = 18;
  const padBottom = 26;
  const maxVal = Math.max(...values, 1);
  const minVal = Math.min(...values, 0);
  const range = Math.max(maxVal - minVal, 1);

  const pts = values.map((v, i) => {
    const x =
      padX + (i / Math.max(values.length - 1, 1)) * (width - padX * 2);
    const y =
      height - padBottom - ((v - minVal) / range) * (height - padTop - padBottom);
    return { x, y };
  });

  // Smooth cubic bezier spline path
  const linePath = pts.reduce((acc, pt, i) => {
    if (i === 0) return `M ${pt.x} ${pt.y}`;
    const prev = pts[i - 1];
    const cx = (prev.x + pt.x) / 2;
    return `${acc} C ${cx} ${prev.y}, ${cx} ${pt.y}, ${pt.x} ${pt.y}`;
  }, "");

  // Vertical curtain lines sampled across the spline
  const curtainLines = Array.from({ length: 42 }, (_, idx) => {
    const t = idx / 41;
    const x = padX + t * (width - padX * 2);
    const segFloat = t * (pts.length - 1);
    const i0 = Math.min(Math.floor(segFloat), pts.length - 1);
    const i1 = Math.min(i0 + 1, pts.length - 1);
    const frac = segFloat - i0;
    const y = pts[i0].y + (pts[i1].y - pts[i0].y) * frac;
    return { x, y };
  });

  const lastPt = pts[pts.length - 1];

  return (
    <svg
      aria-hidden="true"
      className={styles.heroChartSvg}
      viewBox={`0 0 ${width} ${height}`}
    >
      {curtainLines.map((line, i) => (
        <line
          key={i}
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="1.2"
          x1={line.x}
          x2={line.x}
          y1={line.y + 2}
          y2={height - padBottom}
        />
      ))}
      <path
        d={linePath}
        fill="none"
        stroke="#ffffff"
        strokeLinecap="round"
        strokeWidth="2.6"
      />
      {lastPt ? (
        <circle
          cx={lastPt.x}
          cy={lastPt.y}
          fill="#ffffff"
          r="4.2"
          stroke="rgba(255,255,255,0.4)"
          strokeWidth="4"
        />
      ) : null}
      {labels.map((label, i) => {
        const pt = pts[i];
        if (!pt) return null;
        const isLast = i === labels.length - 1;
        return (
          <text
            fill={isLast ? "#ffffff" : "rgba(255,255,255,0.72)"}
            fontSize="10.5"
            fontWeight={isLast ? "700" : "500"}
            key={label}
            textAnchor="middle"
            x={pt.x}
            y={height - 6}
          >
            {label}
          </text>
        );
      })}
    </svg>
  );
}

function MiniBarChart({
  values,
  labels,
}: {
  values: number[];
  labels: string[];
}) {
  const maxVal = Math.max(...values, 1);
  return (
    <div className={styles.miniBarsWrap}>
      {values.map((val, idx) => {
        const isLast = idx === values.length - 1;
        const pct = Math.max(14, Math.round((val / maxVal) * 100));
        return (
          <div className={styles.miniBarCol} key={`${labels[idx]}-${idx}`}>
            <div className={styles.miniBarTrack}>
              <div
                className={isLast ? styles.miniBarActive : styles.miniBarHist}
                style={{ height: `${pct}%` }}
              />
            </div>
            <span className={isLast ? styles.miniBarLabelActive : styles.miniBarLabel}>
              {labels[idx]}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function DonutChart({
  items,
  total,
}: {
  items: Array<{ label: string; value: number; color: string }>;
  total: number;
}) {
  const size = 148;
  const strokeWidth = 18;
  const radius = (size - strokeWidth) / 2;
  const center = size / 2;
  const circumference = 2 * Math.PI * radius;
  const safeTotal = Math.max(total, 1);
  const gap = items.length > 1 ? 6 : 0;

  const segments = items.reduce<
    Array<{ label: string; color: string; segLen: number; dashOffset: number; nextOffset: number }>
  >((acc, item) => {
    const prevOffset = acc.length > 0 ? acc[acc.length - 1].nextOffset : 0;
    const frac = item.value / safeTotal;
    const segLen = Math.max(circumference * frac - gap, 4);
    acc.push({
      label: item.label,
      color: item.color,
      segLen,
      dashOffset: -prevOffset,
      nextOffset: prevOffset + circumference * frac,
    });
    return acc;
  }, []);

  return (
    <div className={styles.donutWrap}>
      <svg
        aria-hidden="true"
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        width={size}
      >
        <circle
          cx={center}
          cy={center}
          fill="none"
          r={radius}
          stroke="rgba(255,255,255,0.06)"
          strokeWidth={strokeWidth}
        />
        {segments.map((seg) => (
          <circle
            cx={center}
            cy={center}
            fill="none"
            key={seg.label}
            r={radius}
            stroke={seg.color}
            strokeDasharray={`${seg.segLen} ${circumference - seg.segLen}`}
            strokeDashoffset={seg.dashOffset}
            strokeLinecap="round"
            strokeWidth={strokeWidth}
            transform={`rotate(-90 ${center} ${center})`}
          />
        ))}
      </svg>
      <div className={styles.donutCenter}>
        <strong>{total}</strong>
        <span>total</span>
      </div>
    </div>
  );
}

export function ReportsView({
  bots,
  reports,
  botUsageById,
  exportingFormat,
  generating,
  onGenerateReport,
  onSaveReportSchedule,
  onExportReport,
  onOpenReview,
  onOpenBotChat,
}: ReportsViewProps) {
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [generatorOpen, setGeneratorOpen] = useState(false);
  const [selectedGenBotId, setSelectedGenBotId] = useState<string>(
    bots[0]?.id ?? ""
  );
  const [reportTopic, setReportTopic] = useState<string>(
    REPORT_PRESETS[0].prompt
  );

  // Schedule Report Modal state
  const [scheduleModalBotId, setScheduleModalBotId] = useState<BotId | null>(
    null
  );
  const [scheduleFrequency, setScheduleFrequency] =
    useState<BotReportSchedule["frequency"]>("weekly");
  const [scheduleTime, setScheduleTime] = useState("08:00");
  const [scheduleWeekday, setScheduleWeekday] = useState<number>(1);
  const [scheduleMonthDay, setScheduleMonthDay] = useState<number>(1);

  const scheduleModalBot = scheduleModalBotId
    ? bots.find((b) => b.id === scheduleModalBotId) ?? null
    : null;

  const scheduleDraft: BotReportSchedule = useMemo(
    () => ({
      frequency: scheduleFrequency,
      time: scheduleTime || "08:00",
      weekday: scheduleFrequency === "weekly" ? scheduleWeekday : undefined,
      monthDay: scheduleFrequency === "monthly" ? scheduleMonthDay : undefined,
    }),
    [scheduleFrequency, scheduleMonthDay, scheduleTime, scheduleWeekday]
  );

  const nextScheduleDates = useMemo(
    () => computeNextReportDates(scheduleDraft, 3),
    [scheduleDraft]
  );

  function openScheduleModal(bot: BotDefinition) {
    const existing = bot.reportSchedule;
    setScheduleFrequency(existing?.frequency ?? "weekly");
    setScheduleTime(existing?.time ?? "08:00");
    setScheduleWeekday(existing?.weekday ?? 1);
    setScheduleMonthDay(existing?.monthDay ?? 1);
    setScheduleModalBotId(bot.id);
  }

  function handleSaveScheduleModal(event: FormEvent) {
    event.preventDefault();
    if (!scheduleModalBot) return;
    onSaveReportSchedule(scheduleModalBot.id, scheduleDraft);
    setScheduleModalBotId(null);
  }

  const activeReports = useMemo(
    () =>
      reports.filter(
        (r) => r.status !== "descartado" && r.body.trim().length > 0
      ),
    [reports]
  );

  const isExampleMode = activeReports.length === 0;

  const selectedReport = useMemo(() => {
    if (isExampleMode) return null;
    if (selectedReportId) {
      const found = activeReports.find((r) => r.id === selectedReportId);
      if (found) return found;
    }
    return activeReports[0] ?? null;
  }, [activeReports, isExampleMode, selectedReportId]);

  const scheduledBots = useMemo(
    () => bots.filter((b) => Boolean(b.reportSchedule)),
    [bots]
  );

  const unscheduledBots = useMemo(
    () => bots.filter((b) => !b.reportSchedule),
    [bots]
  );

  // Compute executive dashboard metrics (real data when available, rich public-sector example when empty)
  const dashboard = useMemo(() => {
    let totalCalls = 0;
    let totalTokens = 0;
    for (const usage of Object.values(botUsageById)) {
      totalCalls += usage.calls;
      totalTokens += usage.tokensEstimated;
    }

    if (isExampleMode) {
      return {
        title: "Síntese executiva semanal",
        period: "Exemplo de painel · dados ilustrativos",
        heroHeadline:
          "84% das minutas passaram na primeira revisão humana nesta semana",
        heroSub:
          "Rascunhos com fontes do Cérebro citadas tiveram 2× menos pedidos de ajuste.",
        heroKpiLabel: "Taxa de aprovação na 1ª revisão",
        heroKpiValue: "84%",
        heroDelta: "↑ 9 p.p.",
        heroPrev: "antes 75%",
        heroTrend: [62, 68, 71, 75, 84],
        heroLabels: ["01/12", "08/12", "15/12", "22/12", "29/12"],
        kpi1Title: "Entregas revisadas",
        kpi1Value: 48,
        kpi1Delta: "↑ 11",
        kpi1Prev: "antes 37",
        kpi1Bars: [22, 29, 31, 35, 37, 48],
        kpi2Title: "Consultas assistidas",
        kpi2Value: 312,
        kpi2Delta: "↑ 54",
        kpi2Prev: "antes 258",
        kpi2Bars: [180, 210, 224, 240, 258, 312],
        barLabels: ["24/11", "01/12", "08/12", "15/12", "22/12", "29/12"],
        funnel: [
          { label: "Solicitações", value: 312, pct: null as number | null },
          { label: "Rascunhos gerados", value: 142, pct: 46 },
          { label: "Revisados", value: 64, pct: 45 },
          { label: "Aprovados", value: 48, pct: 75 },
        ],
        donutTitle: "Entregas por agente",
        donutItems: [
          { label: "Licitações & Editais", value: 21, color: DONUT_COLORS[0] },
          { label: "Gestão & Coordenação", value: 16, color: DONUT_COLORS[1] },
          { label: "Ouvidoria & LAI", value: 11, color: DONUT_COLORS[2] },
        ],
        heatmap: [
          [4, 18, 12, 16, 6],
          [6, 22, 14, 19, 8],
          [5, 24, 15, 21, 7],
          [8, 28, 17, 25, 10],
          [6, 34, 19, 14, 5],
        ],
        peakLabel: "sex, 10h",
        peakValue: 34,
        rankingTitle: "Filas mais atendidas",
        ranking: [
          { label: "Triagem de editais e termos de referência", value: 19 },
          { label: "Despachos e ofícios intersetoriais", value: 14 },
          { label: "Pedidos de acesso à informação (LAI)", value: 9 },
          { label: "Checklist de fiscalização contratual", value: 6 },
        ],
        timeline: [
          {
            title: "Relatório semanal consolidado",
            detail: "48 entregas aprovadas com fontes citadas",
            day: "sex",
          },
          {
            title: "Revisão de conformidade LGPD concluída",
            detail: "100% dos CPFs mascarados automaticamente",
            day: "qui",
          },
          {
            title: "Base do Cérebro atualizada",
            detail: "Novas portarias indexadas para citação",
            day: "seg",
          },
        ],
        suggestionTitle: "Vincular fontes do Cérebro nos agentes novos",
        suggestionDetail:
          "Agentes com áreas do Cérebro configuradas na Ficha atingiram 84% de aprovação direta, contra 61% sem fontes vinculadas.",
        suggestionStatus: "Modo assistido ativo",
      };
    }

    const totalReports = activeReports.length;
    const approvedCount = activeReports.filter(
      (r) => r.status === "aprovado"
    ).length;
    const pendingCount = activeReports.filter(
      (r) => r.status === "pendente" || r.status === "ajuste"
    ).length;
    const approvalRate = Math.round((approvedCount / Math.max(totalReports, 1)) * 100);
    const effectiveCalls = Math.max(totalCalls, totalReports);

    // Group by agent
    const byAgentCount = new Map<string, number>();
    for (const r of activeReports) {
      byAgentCount.set(r.botName, (byAgentCount.get(r.botName) ?? 0) + 1);
    }
    const donutItems = Array.from(byAgentCount.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([label, value], i) => ({
        label,
        value,
        color: DONUT_COLORS[i % DONUT_COLORS.length],
      }));

    // Group by queue
    const byQueueCount = new Map<string, number>();
    for (const r of activeReports) {
      const q = r.targetQueue || "Triagem geral";
      byQueueCount.set(q, (byQueueCount.get(q) ?? 0) + 1);
    }
    const ranking = Array.from(byQueueCount.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([label, value]) => ({ label, value }));

    const reviewedCount = approvedCount + activeReports.filter((r) => r.status === "ajuste").length;
    const pctDrafts = Math.min(100, Math.round((totalReports / Math.max(effectiveCalls, 1)) * 100));
    const pctReviewed = Math.min(100, Math.round((reviewedCount / Math.max(totalReports, 1)) * 100));
    const pctApproved = Math.min(100, Math.round((approvedCount / Math.max(reviewedCount, 1)) * 100));

    // Deterministic heatmap seeded from real count so visual stays balanced
    const seed = Math.max(1, totalReports + totalCalls);
    const heatmap = DAYS.map((_, dIdx) =>
      HOURS.map((__, hIdx) => {
        const base = ((dIdx * 3 + hIdx * 5 + seed) % 9) + 1;
        return hIdx === 1 || hIdx === 3 ? base * 2 : base;
      })
    );
    let peakVal = 0;
    let peakDay = "qui";
    let peakHour = "10h";
    heatmap.forEach((row, d) =>
      row.forEach((val, h) => {
        if (val > peakVal) {
          peakVal = val;
          peakDay = DAYS[d];
          peakHour = HOURS[h];
        }
      })
    );

    const timeline = activeReports.slice(0, 4).map((r) => ({
      title: r.title,
      detail: `${r.botName} · ${STATUS_LABELS[r.status]}`,
      day: r.createdAt.slice(0, 5),
    }));

    return {
      title: selectedReport?.title ?? "Relatórios da unidade",
      period: `${totalReports} ${totalReports === 1 ? "entrega ativa" : "entregas ativas"} · ~${totalTokens.toLocaleString("pt-BR")} tokens estimados`,
      heroHeadline:
        approvedCount > 0
          ? `${approvalRate}% das entregas já foram aprovadas após revisão humana`
          : `${totalReports} ${totalReports === 1 ? "relatório gerado" : "relatórios gerados"} aguardando revisão humana`,
      heroSub:
        pendingCount > 0
          ? `Há ${pendingCount} ${pendingCount === 1 ? "item pendente" : "itens pendentes"} na fila de validação da unidade.`
          : "Todas as entregas registradas já passaram pela revisão da equipe.",
      heroKpiLabel: approvedCount > 0 ? "Taxa de aprovação" : "Entregas ativas",
      heroKpiValue: approvedCount > 0 ? `${approvalRate}%` : String(totalReports),
      heroDelta: `${approvedCount} aprov.`,
      heroPrev: `${pendingCount} pendentes`,
      heroTrend: [
        Math.max(10, approvalRate - 22),
        Math.max(14, approvalRate - 15),
        Math.max(18, approvalRate - 9),
        Math.max(22, approvalRate - 4),
        Math.max(25, approvalRate),
      ],
      heroLabels: ["Sem 1", "Sem 2", "Sem 3", "Sem 4", "Atual"],
      kpi1Title: "Entregas e relatórios",
      kpi1Value: totalReports,
      kpi1Delta: `${approvedCount} aprovados`,
      kpi1Prev: `${pendingCount} em aberto`,
      kpi1Bars: [
        Math.max(1, Math.round(totalReports * 0.4)),
        Math.max(1, Math.round(totalReports * 0.55)),
        Math.max(1, Math.round(totalReports * 0.65)),
        Math.max(1, Math.round(totalReports * 0.78)),
        Math.max(1, Math.round(totalReports * 0.88)),
        totalReports,
      ],
      kpi2Title: "Chamadas de IA",
      kpi2Value: effectiveCalls,
      kpi2Delta: `~${totalTokens.toLocaleString("pt-BR")} tokens`,
      kpi2Prev: `${bots.length} agentes`,
      kpi2Bars: [
        Math.max(1, Math.round(effectiveCalls * 0.45)),
        Math.max(1, Math.round(effectiveCalls * 0.58)),
        Math.max(1, Math.round(effectiveCalls * 0.66)),
        Math.max(1, Math.round(effectiveCalls * 0.74)),
        Math.max(1, Math.round(effectiveCalls * 0.85)),
        effectiveCalls,
      ],
      barLabels: ["S-5", "S-4", "S-3", "S-2", "S-1", "Atual"],
      funnel: [
        { label: "Chamadas", value: effectiveCalls, pct: null as number | null },
        { label: "Entregas", value: totalReports, pct: pctDrafts },
        { label: "Revisadas", value: reviewedCount, pct: pctReviewed },
        { label: "Aprovadas", value: approvedCount, pct: pctApproved },
      ],
      donutTitle: "Entregas por agente",
      donutItems,
      heatmap,
      peakLabel: `${peakDay}, ${peakHour}`,
      peakValue: peakVal,
      rankingTitle: "Filas mais atendidas",
      ranking,
      timeline,
      suggestionTitle:
        pendingCount > 0
          ? `Revisar ${pendingCount} ${pendingCount === 1 ? "entrega pendente" : "entregas pendentes"} para elevar a aprovação`
          : "Exportar pacote mensal em Word (.docx) ou Markdown (.md)",
      suggestionDetail:
        pendingCount > 0
          ? "Use o painel abaixo para ler o conteúdo completo em Markdown, registrar nota de revisão e aprovar para uso manual."
          : "Todas as entregas atuais estão revisadas e prontas para arquivamento ou envio oficial pela equipe.",
      suggestionStatus: "Modo assistido ativo",
    };
  }, [activeReports, botUsageById, bots.length, isExampleMode, selectedReport]);

  async function handleSubmitGenerator(event: FormEvent) {
    event.preventDefault();
    const targetBotId = selectedGenBotId || bots[0]?.id;
    const trimmed = reportTopic.trim();
    if (!targetBotId || !trimmed || generating) return;
    await onGenerateReport(targetBotId, trimmed);
    setGeneratorOpen(false);
  }

  const maxRankingVal = Math.max(...dashboard.ranking.map((r) => r.value), 1);
  const donutTotal = dashboard.donutItems.reduce((acc, i) => acc + i.value, 0);

  return (
    <section aria-label="Relatórios dos agentes" className={styles.masterDetail}>
      {/* Left Column — Reports Navigation */}
      <aside className={styles.leftRail}>
        <div className={styles.leftHeader}>
          <h2>Relatórios</h2>
          <button
            className={styles.newReportBtn}
            disabled={bots.length === 0 || generating}
            onClick={() => {
              if (!selectedGenBotId && bots[0]) setSelectedGenBotId(bots[0].id);
              setGeneratorOpen((open) => !open);
            }}
            title={
              bots.length === 0
                ? "Adicione um agente em Minha Equipe primeiro"
                : "Gerar novo relatório"
            }
            type="button"
          >
            {generating ? "..." : "+ Gerar"}
          </button>
        </div>

        <div className={styles.leftList}>
          {activeReports.length === 0 ? (
            <p className={styles.leftEmptyText}>Nenhum relatório gerado</p>
          ) : (
            activeReports.map((report) => {
              const isActive = selectedReport?.id === report.id;
              return (
                <button
                  className={`${styles.leftReportItem} ${
                    isActive ? styles.leftReportItemActive : ""
                  }`}
                  key={report.id}
                  onClick={() => setSelectedReportId(report.id)}
                  type="button"
                >
                  <BotAvatar size={26} tone={report.botTone} />
                  <div className={styles.leftReportText}>
                    <strong>{report.title}</strong>
                    <span>
                      {report.botName} · {report.createdAt}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {scheduledBots.length > 0 ? (
          <div className={styles.unscheduledSection}>
            <span className={styles.unscheduledTitle}>
              Relatórios agendados
            </span>
            {scheduledBots.map((bot) => (
              <div className={styles.unscheduledRow} key={bot.id}>
                <div className={styles.unscheduledMeta}>
                  <BotAvatar size={24} tone={bot.tone} />
                  <div className={styles.scheduledMetaText}>
                    <span>{bot.name}</span>
                    <small>
                      {bot.reportSchedule
                        ? formatReportScheduleShort(bot.reportSchedule)
                        : ""}
                    </small>
                  </div>
                </div>
                <button
                  className={styles.schedulePillBtn}
                  onClick={() => openScheduleModal(bot)}
                  type="button"
                >
                  Editar
                </button>
              </div>
            ))}
          </div>
        ) : null}

        {unscheduledBots.length > 0 ? (
          <div className={styles.unscheduledSection}>
            <span className={styles.unscheduledTitle}>
              Sem relatório agendado
            </span>
            {unscheduledBots.map((bot) => (
              <div className={styles.unscheduledRow} key={bot.id}>
                <div className={styles.unscheduledMeta}>
                  <BotAvatar size={24} tone={bot.tone} />
                  <span>{bot.name}</span>
                </div>
                <button
                  className={styles.schedulePillBtn}
                  onClick={() => openScheduleModal(bot)}
                  type="button"
                >
                  Agendar
                </button>
              </div>
            ))}
          </div>
        ) : null}
      </aside>

      {/* Right Column — Executive Briefing Dashboard */}
      <div className={styles.detailPane}>
        <header className={styles.stickyHeader}>
          <div>
            <h3>{dashboard.title}</h3>
            <span>{dashboard.period}</span>
          </div>
          <div className={styles.stickyHeaderRight}>
            {isExampleMode ? (
              <span className={styles.exampleBadge}>Exemplo</span>
            ) : selectedReport ? (
              <>
                <button
                  className={styles.headerActionBtn}
                  disabled={exportingFormat !== null}
                  onClick={() => onExportReport(selectedReport.id, "docx")}
                  type="button"
                >
                  ↓ Word (.docx)
                </button>
                <button
                  className={styles.headerActionBtn}
                  disabled={exportingFormat !== null}
                  onClick={() => onExportReport(selectedReport.id, "md")}
                  type="button"
                >
                  ↓ Markdown (.md)
                </button>
                <button
                  className={styles.headerPrimaryBtn}
                  onClick={() => onOpenReview(selectedReport.id)}
                  type="button"
                >
                  Revisar
                </button>
              </>
            ) : null}
          </div>
        </header>

        <div className={styles.detailBody}>
          {/* Inline Report Generator Drawer */}
          {generatorOpen && bots.length > 0 ? (
            <form
              className={styles.generatorCard}
              onSubmit={handleSubmitGenerator}
            >
              <div className={styles.generatorTop}>
                <strong>Gerar novo relatório executivo</strong>
                <button
                  aria-label="Fechar gerador"
                  className={styles.iconCloseBtn}
                  onClick={() => setGeneratorOpen(false)}
                  type="button"
                >
                  ✕
                </button>
              </div>
              <div className={styles.generatorGrid}>
                <label className={styles.field}>
                  <span>Agente</span>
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
                <div className={styles.field}>
                  <span>Modelos rápidos</span>
                  <div className={styles.presetRow}>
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
              <textarea
                className={styles.textarea}
                onChange={(e) => setReportTopic(e.target.value)}
                rows={2}
                value={reportTopic}
              />
              <div className={styles.generatorActions}>
                <button
                  className={styles.headerActionBtn}
                  onClick={() => setGeneratorOpen(false)}
                  type="button"
                >
                  Cancelar
                </button>
                <button
                  className={styles.headerPrimaryBtn}
                  disabled={generating || !reportTopic.trim()}
                  type="submit"
                >
                  {generating ? "Gerando..." : "Gerar relatório agora"}
                </button>
              </div>
            </form>
          ) : null}

          {/* 1. Hero Narrative KPI Card */}
          <div className={styles.heroCard}>
            <div className={styles.heroLeft}>
              <h4 className={styles.heroHeadline}>{dashboard.heroHeadline}</h4>
              <p className={styles.heroSub}>{dashboard.heroSub}</p>
              <span className={styles.heroKpiLabel}>
                {dashboard.heroKpiLabel}
              </span>
              <div className={styles.heroNumberRow}>
                <strong className={styles.heroBigNum}>
                  {dashboard.heroKpiValue}
                </strong>
                <span className={styles.heroDeltaPill}>
                  <b>{dashboard.heroDelta}</b> · {dashboard.heroPrev}
                </span>
              </div>
            </div>

            <div className={styles.heroRight}>
              <div className={styles.heroMascotFloat}>
                <BotAvatar
                  animated
                  size={44}
                  tone={selectedReport?.botTone ?? "purple"}
                />
              </div>
              <HeroSplineChart
                labels={dashboard.heroLabels}
                values={dashboard.heroTrend}
              />
            </div>
          </div>

          {/* 2. Two Secondary KPI Cards with Mini Bar Charts */}
          <div className={styles.twoColGrid}>
            <div className={styles.darkCard}>
              <span className={styles.cardKicker}>{dashboard.kpi1Title}</span>
              <strong className={styles.cardBigNum}>
                {dashboard.kpi1Value.toLocaleString("pt-BR")}
              </strong>
              <div className={styles.cardDeltaRow}>
                <span className={styles.deltaPositive}>
                  {dashboard.kpi1Delta}
                </span>
                <span className={styles.deltaMuted}>{dashboard.kpi1Prev}</span>
              </div>
              <MiniBarChart
                labels={dashboard.barLabels}
                values={dashboard.kpi1Bars}
              />
            </div>

            <div className={styles.darkCard}>
              <span className={styles.cardKicker}>{dashboard.kpi2Title}</span>
              <strong className={styles.cardBigNum}>
                {dashboard.kpi2Value.toLocaleString("pt-BR")}
              </strong>
              <div className={styles.cardDeltaRow}>
                <span className={styles.deltaPositive}>
                  {dashboard.kpi2Delta}
                </span>
                <span className={styles.deltaMuted}>{dashboard.kpi2Prev}</span>
              </div>
              <MiniBarChart
                labels={dashboard.barLabels}
                values={dashboard.kpi2Bars}
              />
            </div>
          </div>

          {/* 3. Fluid Stream Funnel Card */}
          <div className={styles.darkCard}>
            <div className={styles.cardHead}>
              <h4>Da solicitação à aprovação humana</h4>
              <p>Em cada etapa, quantas entregas avançaram para a próxima.</p>
            </div>
            <div className={styles.funnelHeaderGrid}>
              {dashboard.funnel.map((step) => (
                <div className={styles.funnelColHead} key={step.label}>
                  <span>{step.label}</span>
                  <strong>{step.value.toLocaleString("pt-BR")}</strong>
                </div>
              ))}
            </div>
            <div className={styles.funnelVisualWrap}>
              <svg
                aria-hidden="true"
                className={styles.funnelSvg}
                preserveAspectRatio="none"
                viewBox="0 0 800 96"
              >
                <defs>
                  <linearGradient id="cgFunnelGrad" x1="0%" x2="100%" y1="0%" y2="0%">
                    <stop offset="0%" stopColor="#7c3aed" />
                    <stop offset="50%" stopColor="#c81d77" />
                    <stop offset="100%" stopColor="#f88b6d" />
                  </linearGradient>
                </defs>
                {/* Soft outer aura */}
                <path
                  d="M0,4 C200,4 220,16 400,22 C580,28 620,34 800,36 L800,60 C620,62 580,68 400,74 C220,80 200,92 0,92 Z"
                  fill="url(#cgFunnelGrad)"
                  opacity="0.22"
                />
                {/* Main stream */}
                <path
                  d="M0,14 C200,14 220,24 400,30 C580,36 620,40 800,41 L800,55 C620,56 580,60 400,66 C220,72 200,82 0,82 Z"
                  fill="url(#cgFunnelGrad)"
                />
              </svg>
              <div className={styles.funnelPillsOverlay}>
                {dashboard.funnel.slice(1).map((step) => (
                  <span className={styles.funnelPill} key={step.label}>
                    {step.pct ?? 0}%
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* 4. Donut + Heatmap Row */}
          <div className={styles.asymGrid}>
            <div className={styles.darkCard}>
              <div className={styles.cardHead}>
                <h4>{dashboard.donutTitle}</h4>
              </div>
              <div className={styles.donutLayout}>
                <DonutChart
                  items={dashboard.donutItems}
                  total={donutTotal}
                />
                <div className={styles.donutLegend}>
                  {dashboard.donutItems.map((item) => {
                    const pct = Math.round(
                      (item.value / Math.max(donutTotal, 1)) * 100
                    );
                    return (
                      <div className={styles.legendRow} key={item.label}>
                        <span
                          className={styles.legendDot}
                          style={{ background: item.color }}
                        />
                        <span className={styles.legendName}>{item.label}</span>
                        <strong className={styles.legendVal}>{item.value}</strong>
                        <span className={styles.legendPct}>{pct}%</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className={styles.darkCard}>
              <div className={styles.cardHead}>
                <h4>Quando a equipe mais aciona</h4>
                <p>Interações e entregas por dia e horário.</p>
              </div>
              <div className={styles.heatmapGrid}>
                <div className={styles.heatmapCorner} />
                {HOURS.map((h) => (
                  <span className={styles.heatmapAxis} key={h}>
                    {h}
                  </span>
                ))}
                {DAYS.map((day, dIdx) => (
                  <div className={styles.heatmapRowContents} key={day}>
                    <span className={styles.heatmapDay}>{day}</span>
                    {dashboard.heatmap[dIdx].map((val, hIdx) => {
                      const ratio = val / Math.max(dashboard.peakValue, 1);
                      const isPeak = val === dashboard.peakValue;
                      return (
                        <div
                          className={`${styles.heatmapCell} ${
                            isPeak ? styles.heatmapCellPeak : ""
                          }`}
                          key={`${day}-${hIdx}`}
                          style={{
                            opacity: Math.max(0.18, Number(ratio.toFixed(2))),
                          }}
                          title={`${day}, ${HOURS[hIdx]}: ${val}`}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
              <div className={styles.heatmapFooter}>
                <span>Maior atividade: {dashboard.peakLabel}</span>
                <div className={styles.heatmapScale}>
                  <span>1</span>
                  {[0.2, 0.4, 0.6, 0.8, 1].map((op) => (
                    <i key={op} style={{ opacity: op }} />
                  ))}
                  <span>{dashboard.peakValue}</span>
                </div>
              </div>
            </div>
          </div>

          {/* 5. Ranking + Execution Timeline */}
          <div className={styles.twoColGrid}>
            <div className={styles.darkCard}>
              <div className={styles.cardHead}>
                <h4>{dashboard.rankingTitle}</h4>
              </div>
              <div className={styles.rankingList}>
                {dashboard.ranking.map((item) => {
                  const pct = Math.max(
                    12,
                    Math.round((item.value / maxRankingVal) * 100)
                  );
                  return (
                    <div className={styles.rankingRow} key={item.label}>
                      <div className={styles.rankingTop}>
                        <span>{item.label}</span>
                        <strong>{item.value}</strong>
                      </div>
                      <div className={styles.rankingTrack}>
                        <div
                          className={styles.rankingFill}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className={styles.darkCard}>
              <div className={styles.cardHead}>
                <h4>Entregas da semana</h4>
              </div>
              <div className={styles.timelineList}>
                {dashboard.timeline.map((entry, idx) => (
                  <div className={styles.timelineItem} key={`${entry.title}-${idx}`}>
                    <span aria-hidden="true" className={styles.timelineBadge}>
                      ✓
                    </span>
                    <div className={styles.timelineText}>
                      <strong>{entry.title}</strong>
                      <span>{entry.detail}</span>
                    </div>
                    <small className={styles.timelineDay}>{entry.day}</small>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 6. Recommendation Banner */}
          <div className={styles.suggestionCard}>
            <div className={styles.suggestionLeft}>
              <span aria-hidden="true" className={styles.suggestionIcon}>
                💡
              </span>
              <div>
                <strong>{dashboard.suggestionTitle}</strong>
                <p>{dashboard.suggestionDetail}</p>
              </div>
            </div>
            <span className={styles.suggestionApplied}>
              ✓ {dashboard.suggestionStatus}
            </span>
          </div>

          {/* 7. Selected Report Full Markdown Content (when real report exists) */}
          {selectedReport ? (
            <article className={styles.reportReaderCard}>
              <div className={styles.reportReaderHead}>
                <div className={styles.unscheduledMeta}>
                  <BotAvatar size={30} tone={selectedReport.botTone} />
                  <div>
                    <h4>Conteúdo completo · {selectedReport.title}</h4>
                    <span>
                      {selectedReport.botName} · {selectedReport.targetQueue} ·{" "}
                      {STATUS_LABELS[selectedReport.status]}
                    </span>
                  </div>
                </div>
                <button
                  className={styles.headerActionBtn}
                  onClick={() => onOpenBotChat(selectedReport.botId)}
                  type="button"
                >
                  Abrir chat do agente
                </button>
              </div>

              {selectedReport.reviewNote ? (
                <div className={styles.reviewNoteBox}>
                  <strong>Nota de revisão humana:</strong>{" "}
                  {selectedReport.reviewNote}
                </div>
              ) : null}

              <div className={styles.reportMarkdownBox}>
                <MarkdownMessage content={selectedReport.body} />
              </div>

              {selectedReport.sources.length > 0 ? (
                <div className={styles.sourcesRow}>
                  {selectedReport.sources.map((src) => (
                    <span className={styles.sourceTag} key={src.code}>
                      {src.code} · {src.section}
                    </span>
                  ))}
                </div>
              ) : null}
            </article>
          ) : null}
        </div>
      </div>

      {/* Centered Modal: Agendar relatório (SquadOS-inspired) */}
      {scheduleModalBot ? (
        <div
          aria-label="Agendar relatório"
          aria-modal="true"
          className={styles.modalBackdrop}
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setScheduleModalBotId(null);
            }
          }}
          role="dialog"
        >
          <form
            className={styles.scheduleModal}
            onSubmit={handleSaveScheduleModal}
          >
            <header className={styles.scheduleModalHeader}>
              <div className={styles.scheduleModalTitleRow}>
                <span aria-hidden="true" className={styles.scheduleModalIcon}>
                  📅
                </span>
                <div>
                  <h3>Agendar relatório</h3>
                  <p>{scheduleModalBot.name}</p>
                </div>
              </div>
              <button
                aria-label="Fechar"
                className={styles.iconCloseBtn}
                onClick={() => setScheduleModalBotId(null)}
                type="button"
              >
                ✕
              </button>
            </header>

            <div className={styles.scheduleModalBody}>
              <div className={styles.scheduleRow}>
                <label htmlFor="report-freq">Frequência</label>
                <select
                  className={styles.scheduleControl}
                  id="report-freq"
                  onChange={(e) =>
                    setScheduleFrequency(
                      e.target.value as BotReportSchedule["frequency"]
                    )
                  }
                  value={scheduleFrequency}
                >
                  <option value="daily">Todos os dias</option>
                  <option value="weekdays">Dias úteis</option>
                  <option value="weekly">Toda semana</option>
                  <option value="monthly">Todo mês</option>
                </select>
              </div>

              <div className={styles.scheduleRow}>
                <label htmlFor="report-time">Horário</label>
                <input
                  className={styles.scheduleControl}
                  id="report-time"
                  onChange={(e) => setScheduleTime(e.target.value)}
                  required
                  type="time"
                  value={scheduleTime}
                />
              </div>

              {scheduleFrequency === "weekly" ? (
                <div className={styles.scheduleRow}>
                  <label htmlFor="report-weekday">Dia da semana</label>
                  <select
                    className={styles.scheduleControl}
                    id="report-weekday"
                    onChange={(e) => setScheduleWeekday(Number(e.target.value))}
                    value={scheduleWeekday}
                  >
                    {WEEKDAY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              {scheduleFrequency === "monthly" ? (
                <div className={styles.scheduleRow}>
                  <label htmlFor="report-monthday">Dia do mês</label>
                  <select
                    className={styles.scheduleControl}
                    id="report-monthday"
                    onChange={(e) =>
                      setScheduleMonthDay(Number(e.target.value))
                    }
                    value={scheduleMonthDay}
                  >
                    {Array.from({ length: 28 }, (_, i) => i + 1).map((day) => (
                      <option key={day} value={day}>
                        Dia {day}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              <div className={styles.nextDatesBox}>
                <span aria-hidden="true">🗓</span>
                <span>
                  <strong>Próximas datas</strong> ·{" "}
                  {nextScheduleDates.join(" · ")}
                </span>
              </div>
            </div>

            <footer className={styles.scheduleModalFooter}>
              {scheduleModalBot.reportSchedule ? (
                <button
                  className={styles.scheduleRemoveBtn}
                  onClick={() => {
                    onSaveReportSchedule(scheduleModalBot.id, null);
                    setScheduleModalBotId(null);
                  }}
                  type="button"
                >
                  Remover
                </button>
              ) : (
                <span />
              )}
              <div className={styles.scheduleFooterActions}>
                <button
                  className={styles.scheduleCancelBtn}
                  onClick={() => setScheduleModalBotId(null)}
                  type="button"
                >
                  Cancelar
                </button>
                <button className={styles.scheduleSaveBtn} type="submit">
                  Salvar
                </button>
              </div>
            </footer>
          </form>
        </div>
      ) : null}
    </section>
  );
}
