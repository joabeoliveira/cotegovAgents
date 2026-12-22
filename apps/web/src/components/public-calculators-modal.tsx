"use client";

import { FormEvent, MouseEvent, useEffect, useMemo, useRef, useState } from "react";
import { BotId } from "@/lib/bots-data";
import styles from "./public-calculators-modal.module.css";

type CalculatorTab = "price-map" | "repactuacao";
type PriceUnit = "UN" | "CX" | "MÊS" | "SV";
type QuoteSource = "PNCP" | "Compras.gov" | "Cotação direta";
type AdjustmentIndex = "IPCA (IBGE)" | "INPC (IBGE)" | "INCC" | "CCT / Dissídio";

interface QuoteRow {
  id: number;
  supplier: string;
  source: QuoteSource;
  unitPrice: string;
}

interface DraftSuccess {
  id: string;
  title: string;
  botId: BotId;
  summaryPrompt: string;
}

export interface PublicCalculatorsModalProps {
  open: boolean;
  onClose: () => void;
  onSendToBot: (botId: BotId, prompt: string) => void;
  onOpenBotChat?: (botId: BotId) => void;
}

const UNITS: PriceUnit[] = ["UN", "CX", "MÊS", "SV"];
const QUOTE_SOURCES: QuoteSource[] = ["PNCP", "Compras.gov", "Cotação direta"];
const ADJUSTMENT_INDICES: AdjustmentIndex[] = [
  "IPCA (IBGE)",
  "INPC (IBGE)",
  "INCC",
  "CCT / Dissídio",
];

const INITIAL_QUOTES: QuoteRow[] = [
  {
    id: 1,
    supplier: "Papelaria Central Ltda (Ata RP 042/2025)",
    source: "PNCP",
    unitPrice: "26.90",
  },
  {
    id: 2,
    supplier: "Distribuidora Escolar Nacional",
    source: "Compras.gov",
    unitPrice: "28.50",
  },
  {
    id: 3,
    supplier: "Suprimentos Públicos Brasil",
    source: "Cotação direta",
    unitPrice: "27.40",
  },
];

function parseNumericInput(raw: string): number {
  const cleaned = raw.trim().replace(/\s+/g, "");
  if (!cleaned) return 0;
  const normalized =
    cleaned.includes(".") && cleaned.includes(",")
      ? cleaned.replace(/\./g, "").replace(",", ".")
      : cleaned.replace(",", ".");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatBRL(value: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(Number.isFinite(value) ? value : 0);
}

function formatPercent(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `${safe.toFixed(2).replace(".", ",")}%`;
}

function computeMedian(sortedValues: number[]): number {
  if (sortedValues.length === 0) return 0;
  const mid = Math.floor(sortedValues.length / 2);
  if (sortedValues.length % 2 === 0) {
    return (sortedValues[mid - 1] + sortedValues[mid]) / 2;
  }
  return sortedValues[mid];
}

export function PublicCalculatorsModal({
  open,
  onClose,
  onSendToBot,
  onOpenBotChat,
}: PublicCalculatorsModalProps) {
  const [activeTab, setActiveTab] = useState<CalculatorTab>("price-map");
  const [submitting, setSubmitting] = useState(false);
  const [draftSuccess, setDraftSuccess] = useState<DraftSuccess | null>(null);

  // Tab 1 — Mapa de Preços (IN 65/2021)
  const [itemDescription, setItemDescription] = useState(
    "Papel sulfite A4 75g/m² — resma com 500 folhas"
  );
  const [unit, setUnit] = useState<PriceUnit>("UN");
  const [quantity, setQuantity] = useState("500");
  const [quotes, setQuotes] = useState<QuoteRow[]>(INITIAL_QUOTES);
  const nextQuoteIdRef = useRef<number>(4);

  // Tab 2 — Repactuação Contratual (Art. 135)
  const [contractNumber, setContractNumber] = useState(
    "CT-014/2024 — Limpeza e Conservação Predial"
  );
  const [contractor, setContractor] = useState("Servilimp Facilities Ltda");
  const [currentMonthly, setCurrentMonthly] = useState("48500.00");
  const [remainingMonths, setRemainingMonths] = useState("12");
  const [indexName, setIndexName] = useState<AdjustmentIndex>("IPCA (IBGE)");
  const [adjustmentPercent, setAdjustmentPercent] = useState("4.83");
  const [baseDate, setBaseDate] = useState("2026-01-01");
  const [notes, setNotes] = useState(
    "Repactuação anual conforme cláusula contratual e art. 135 da Lei nº 14.133/2021."
  );

  useEffect(() => {
    if (!open) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  const priceStats = useMemo(() => {
    const validEntries = quotes
      .map((row) => ({
        row,
        price: parseNumericInput(row.unitPrice),
      }))
      .filter((entry) => entry.price > 0);

    const values = validEntries.map((entry) => entry.price);
    const count = values.length;
    const parsedQty = Math.max(0, parseNumericInput(quantity));

    if (count === 0) {
      return {
        validEntries,
        mean: 0,
        median: 0,
        cvPercent: 0,
        outlierIds: new Set<number>(),
        recommendedRef: 0,
        recommendedMethod: "Mediana" as "Média" | "Mediana",
        estimatedTotal: 0,
        parsedQty,
      };
    }

    const sum = values.reduce((acc, v) => acc + v, 0);
    const mean = sum / count;
    const sorted = [...values].sort((a, b) => a - b);
    const median = computeMedian(sorted);

    let cvPercent = 0;
    if (count >= 2 && mean > 0) {
      const variance =
        values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (count - 1);
      cvPercent = (Math.sqrt(variance) / mean) * 100;
    }

    const outlierIds = new Set<number>();
    if (median > 0) {
      for (const entry of validEntries) {
        if (Math.abs(entry.price - median) / median > 0.25) {
          outlierIds.add(entry.row.id);
        }
      }
    }

    const useMean = cvPercent <= 25 && outlierIds.size === 0;
    const recommendedMethod: "Média" | "Mediana" = useMean ? "Média" : "Mediana";
    const recommendedRef = useMean ? mean : median;
    const estimatedTotal = recommendedRef * parsedQty;

    return {
      validEntries,
      mean,
      median,
      cvPercent,
      outlierIds,
      recommendedRef,
      recommendedMethod,
      estimatedTotal,
      parsedQty,
    };
  }, [quotes, quantity]);

  const repactuacaoStats = useMemo(() => {
    const monthly = Math.max(0, parseNumericInput(currentMonthly));
    const months = Math.max(0, Math.round(parseNumericInput(remainingMonths)));
    const pct = parseNumericInput(adjustmentPercent);
    const newMonthly = monthly * (1 + pct / 100);
    const monthlyDiff = newMonthly - monthly;
    const annualImpact = monthlyDiff * 12;
    const balanceImpact = monthlyDiff * months;
    const newContractBalance = newMonthly * months;

    return {
      monthly,
      months,
      pct,
      newMonthly,
      monthlyDiff,
      annualImpact,
      balanceImpact,
      newContractBalance,
    };
  }, [currentMonthly, remainingMonths, adjustmentPercent]);

  if (!open) return null;

  function handleBackdropClick(event: MouseEvent<HTMLDivElement>) {
    if (event.target === event.currentTarget) {
      onClose();
    }
  }

  function handleSwitchTab(nextTab: CalculatorTab) {
    setActiveTab(nextTab);
    setDraftSuccess(null);
  }

  function handleAddQuoteRow() {
    const id = nextQuoteIdRef.current;
    nextQuoteIdRef.current += 1;
    setQuotes((prev) => [
      ...prev,
      {
        id,
        supplier: "",
        source: "PNCP",
        unitPrice: "",
      },
    ]);
  }

  function handleRemoveQuoteRow(id: number) {
    setQuotes((prev) => (prev.length <= 1 ? prev : prev.filter((q) => q.id !== id)));
  }

  function handleUpdateQuote(
    id: number,
    field: "supplier" | "source" | "unitPrice",
    value: string
  ) {
    setQuotes((prev) =>
      prev.map((row) =>
        row.id === id
          ? {
              ...row,
              [field]: value,
            }
          : row
      )
    );
  }

  function buildPriceMapFallbackPrompt(): string {
    const lines = [
      `Gerar Mapa Comparativo de Preços (IN SEGES/ME nº 65/2021) para revisão humana:`,
      `- Item: ${itemDescription.trim() || "Item não especificado"}`,
      `- Unidade: ${unit} | Quantidade: ${priceStats.parsedQty}`,
      `- Cotações coletadas (${priceStats.validEntries.length}):`,
      ...priceStats.validEntries.map(
        (entry, idx) =>
          `  ${idx + 1}. ${entry.row.supplier.trim() || "Fornecedor não informado"} [${entry.row.source}]: ${formatBRL(entry.price)}${priceStats.outlierIds.has(entry.row.id) ? " (Valor atípico >25%)" : ""}`
      ),
      `- Estatística prévia: Média ${formatBRL(priceStats.mean)} | Mediana ${formatBRL(priceStats.median)} | CV ${formatPercent(priceStats.cvPercent)} | Valores atípicos (>25%): ${priceStats.outlierIds.size}`,
      `- Referência recomendada (${priceStats.recommendedMethod}): ${formatBRL(priceStats.recommendedRef)} | Total Estimado: ${formatBRL(priceStats.estimatedTotal)}`,
      `Inclua fundamentação na IN 65/2021 e Lei nº 14.133/2021 art. 23, metodologia de saneamento de preços e campos pendentes para revisão humana.`,
    ];
    return lines.join("\n");
  }

  function buildRepactuacaoFallbackPrompt(): string {
    const lines = [
      `Gerar Parecer Técnico Preparatório de Repactuação Contratual (Lei nº 14.133/2021, art. 135) para revisão humana:`,
      `- Contrato nº: ${contractNumber.trim() || "Não informado"}`,
      `- Contratada: ${contractor.trim() || "Não informada"}`,
      `- Índice / Base: ${indexName} | Reajuste: ${formatPercent(repactuacaoStats.pct)} | Data-base: ${baseDate || "Não informada"}`,
      `- Valor Mensal Atual: ${formatBRL(repactuacaoStats.monthly)} -> Novo Valor Mensal: ${formatBRL(repactuacaoStats.newMonthly)} (Variação: ${formatBRL(repactuacaoStats.monthlyDiff)})`,
      `- Meses Restantes: ${repactuacaoStats.months} | Impacto Anual (12m): ${formatBRL(repactuacaoStats.annualImpact)} | Impacto no Saldo Contratual: ${formatBRL(repactuacaoStats.balanceImpact)}`,
      ...(notes.trim() ? [`- Observações: ${notes.trim()}`] : []),
      `Inclua checklist documental, verificação de preclusão, disponibilidade orçamentária e nota de revisão jurídica obrigatória.`,
    ];
    return lines.join("\n");
  }

  async function handleSubmitPriceMap(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (priceStats.validEntries.length === 0 || submitting) return;

    const fallbackPrompt = buildPriceMapFallbackPrompt();
    setSubmitting(true);
    setDraftSuccess(null);

    try {
      const response = await fetch("/api/procurement/price-map", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          item_description: itemDescription.trim(),
          unit,
          quantity: priceStats.parsedQty,
          quotes: priceStats.validEntries.map((entry) => ({
            supplier: entry.row.supplier.trim() || "Fornecedor não informado",
            source: entry.row.source,
            unit_price: entry.price,
          })),
        }),
      });

      if (response.ok) {
        const data = (await response.json()) as {
          draft?: { id?: string; title?: string };
        };
        if (data?.draft?.id) {
          setDraftSuccess({
            id: data.draft.id,
            title:
              data.draft.title ||
              `Mapa de Preços — ${itemDescription.trim() || "Item"}`,
            botId: "compras",
            summaryPrompt: fallbackPrompt,
          });
          setSubmitting(false);
          return;
        }
      }
    } catch {
      // Offline or endpoint unavailable — fall through to chat fallback
    }

    setSubmitting(false);
    onSendToBot("compras", fallbackPrompt);
    onClose();
  }

  async function handleSubmitRepactuacao(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (repactuacaoStats.monthly <= 0 || submitting) return;

    const fallbackPrompt = buildRepactuacaoFallbackPrompt();
    setSubmitting(true);
    setDraftSuccess(null);

    try {
      const response = await fetch("/api/bots/repactuacao/calculate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contract_number: contractNumber.trim(),
          contractor: contractor.trim(),
          current_monthly_value: repactuacaoStats.monthly,
          remaining_months: repactuacaoStats.months,
          index_name: indexName,
          adjustment_percent: repactuacaoStats.pct,
          base_date: baseDate,
          notes: notes.trim(),
        }),
      });

      if (response.ok) {
        const data = (await response.json()) as {
          draft?: { id?: string; title?: string };
        };
        if (data?.draft?.id) {
          setDraftSuccess({
            id: data.draft.id,
            title:
              data.draft.title ||
              `Parecer de Repactuação — ${contractNumber.trim() || "Contrato"}`,
            botId: "contratos",
            summaryPrompt: fallbackPrompt,
          });
          setSubmitting(false);
          return;
        }
      }
    } catch {
      // Offline or endpoint unavailable — fall through to chat fallback
    }

    setSubmitting(false);
    onSendToBot("contratos", fallbackPrompt);
    onClose();
  }

  function handleOpenDraftInChat() {
    if (!draftSuccess) return;
    if (onOpenBotChat) {
      onOpenBotChat(draftSuccess.botId);
    } else {
      onSendToBot(draftSuccess.botId, draftSuccess.summaryPrompt);
    }
    onClose();
  }

  return (
    <div
      aria-labelledby="public-calculators-modal-title"
      aria-modal="true"
      className={styles.backdrop}
      onClick={handleBackdropClick}
      role="dialog"
    >
      <div className={styles.modal}>
        <header className={styles.header}>
          <div className={styles.headerTitleGroup}>
            <span className={styles.headerEyebrow}>
              <span aria-hidden="true">🧮</span>
              Calculadoras Públicas · Revisão humana
            </span>
            <h2
              className={styles.headerTitle}
              id="public-calculators-modal-title"
            >
              Calculadoras Interativas de Compras e Contratos
            </h2>
            <p className={styles.headerSubtitle}>
              Simule estatísticas de pesquisa de preços (IN 65/2021) ou impacto de repactuação (art. 135) e envie a minuta estruturada para revisão humana.
            </p>
          </div>

          <button
            aria-label="Fechar calculadoras públicas"
            className={styles.closeBtn}
            onClick={onClose}
            type="button"
          >
            ×
          </button>
        </header>

        <div className={styles.tabBar}>
          <div
            aria-label="Selecionar calculadora pública"
            className={styles.segmentedControl}
            role="tablist"
          >
            <button
              aria-selected={activeTab === "price-map"}
              className={`${styles.tabBtn} ${
                activeTab === "price-map" ? styles.tabBtnActive : ""
              }`}
              onClick={() => handleSwitchTab("price-map")}
              role="tab"
              type="button"
            >
              Mapa de Preços (IN 65/2021)
            </button>
            <button
              aria-selected={activeTab === "repactuacao"}
              className={`${styles.tabBtn} ${
                activeTab === "repactuacao" ? styles.tabBtnActive : ""
              }`}
              onClick={() => handleSwitchTab("repactuacao")}
              role="tab"
              type="button"
            >
              Repactuação (Art. 135)
            </button>
          </div>

          <span className={styles.legalBadge}>
            {activeTab === "price-map"
              ? "Cotegov · Lei 14.133/2021, art. 23"
              : "RepactuaGov · Lei 14.133/2021, art. 135"}
          </span>
        </div>

        <div className={styles.body}>
          {draftSuccess ? (
            <div className={styles.successBanner} role="status">
              <div className={styles.successInfo}>
                <span className={styles.successTitle}>
                  Minuta enviada para revisão humana: {draftSuccess.title}
                </span>
                <span className={styles.successMeta}>
                  Protocolo #{draftSuccess.id} · Pronta para exportação em Word (.docx) ou conferência no chat do agente.
                </span>
              </div>
              <div className={styles.successActions}>
                <a
                  className={styles.downloadBtn}
                  download
                  href={`/api/bots/drafts/${encodeURIComponent(draftSuccess.id)}/export?format=docx`}
                  rel="noopener noreferrer"
                >
                  ↓ Baixar Word (.docx)
                </a>
                <button
                  className={styles.openChatBtn}
                  onClick={handleOpenDraftInChat}
                  type="button"
                >
                  Abrir no chat ↗
                </button>
              </div>
            </div>
          ) : null}

          {activeTab === "price-map" ? (
            <form className={styles.form} onSubmit={handleSubmitPriceMap}>
              <div className={styles.gridThree}>
                <div className={styles.fieldGroup}>
                  <label
                    className={styles.fieldLabel}
                    htmlFor="calc-item-description"
                  >
                    Descrição do Item
                  </label>
                  <input
                    className={styles.fieldInput}
                    id="calc-item-description"
                    onChange={(e) => setItemDescription(e.target.value)}
                    placeholder="Ex.: Papel sulfite A4 75g/m² — resma 500 fls"
                    required
                    type="text"
                    value={itemDescription}
                  />
                </div>

                <div className={styles.fieldGroup}>
                  <label className={styles.fieldLabel} htmlFor="calc-item-unit">
                    Unidade
                  </label>
                  <select
                    className={styles.fieldSelect}
                    id="calc-item-unit"
                    onChange={(e) => setUnit(e.target.value as PriceUnit)}
                    value={unit}
                  >
                    {UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>

                <div className={styles.fieldGroup}>
                  <label className={styles.fieldLabel} htmlFor="calc-item-qty">
                    Quantidade
                  </label>
                  <input
                    className={styles.fieldInput}
                    id="calc-item-qty"
                    min="1"
                    onChange={(e) => setQuantity(e.target.value)}
                    required
                    step="any"
                    type="number"
                    value={quantity}
                  />
                </div>
              </div>

              <div className={styles.sectionCard}>
                <div className={styles.sectionHeader}>
                  <h3 className={styles.sectionTitle}>
                    Cotações Coletadas ({quotes.length})
                  </h3>
                  <button
                    className={styles.addRowBtn}
                    onClick={handleAddQuoteRow}
                    type="button"
                  >
                    + Adicionar cotação
                  </button>
                </div>

                <div className={styles.quotesList}>
                  <div aria-hidden="true" className={styles.quoteHeaderRow}>
                    <span>Fornecedor / Referência</span>
                    <span>Fonte</span>
                    <span>Valor Unitário R$</span>
                    <span />
                  </div>

                  {quotes.map((row, idx) => {
                    const isOutlier = priceStats.outlierIds.has(row.id);
                    return (
                      <div
                        className={`${styles.quoteRow} ${
                          isOutlier ? styles.quoteRowOutlier : ""
                        }`}
                        key={row.id}
                      >
                        <input
                          aria-label={`Fornecedor da cotação ${idx + 1}`}
                          className={styles.fieldInput}
                          onChange={(e) =>
                            handleUpdateQuote(row.id, "supplier", e.target.value)
                          }
                          placeholder="Nome do fornecedor ou órgão/ata"
                          type="text"
                          value={row.supplier}
                        />

                        <select
                          aria-label={`Fonte da cotação ${idx + 1}`}
                          className={styles.fieldSelect}
                          onChange={(e) =>
                            handleUpdateQuote(row.id, "source", e.target.value)
                          }
                          value={row.source}
                        >
                          {QUOTE_SOURCES.map((src) => (
                            <option key={src} value={src}>
                              {src}
                            </option>
                          ))}
                        </select>

                        <input
                          aria-label={`Valor unitário em reais da cotação ${idx + 1}`}
                          className={styles.fieldInput}
                          onChange={(e) =>
                            handleUpdateQuote(row.id, "unitPrice", e.target.value)
                          }
                          placeholder="0,00"
                          type="text"
                          value={row.unitPrice}
                        />

                        <button
                          aria-label={`Remover cotação ${idx + 1}`}
                          className={styles.removeRowBtn}
                          disabled={quotes.length <= 1}
                          onClick={() => handleRemoveQuoteRow(row.id)}
                          title="Remover cotação"
                          type="button"
                        >
                          ×
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div
                aria-label="Prévia estatística do mapa de preços"
                className={styles.previewGrid}
              >
                <div className={styles.metricCard}>
                  <span className={styles.metricLabel}>Média Aritmética</span>
                  <strong className={styles.metricValue}>
                    {formatBRL(priceStats.mean)}
                  </strong>
                  <span className={styles.metricHint}>
                    {priceStats.validEntries.length} cotação(ões) válida(s)
                  </span>
                </div>

                <div className={styles.metricCard}>
                  <span className={styles.metricLabel}>Mediana</span>
                  <strong className={styles.metricValue}>
                    {formatBRL(priceStats.median)}
                  </strong>
                  <span className={styles.metricHint}>
                    Robusta a dispersões extremas
                  </span>
                </div>

                <div
                  className={`${styles.metricCard} ${
                    priceStats.cvPercent > 25 ? styles.metricCardWarn : ""
                  }`}
                >
                  <span className={styles.metricLabel}>
                    CV% · Atípicos &gt;25%
                  </span>
                  <strong className={styles.metricValue}>
                    {formatPercent(priceStats.cvPercent)} ·{" "}
                    {priceStats.outlierIds.size}
                  </strong>
                  <span className={styles.metricHint}>
                    {priceStats.cvPercent <= 25 &&
                    priceStats.outlierIds.size === 0
                      ? "Cesta homogênea (IN 65/2021)"
                      : "Dispersão elevada — priorizar mediana"}
                  </span>
                </div>

                <div
                  className={`${styles.metricCard} ${styles.metricCardHighlight}`}
                >
                  <span className={styles.metricLabel}>
                    Valor de Referência Recomendado
                  </span>
                  <strong className={styles.metricValue}>
                    {formatBRL(priceStats.recommendedRef)}
                  </strong>
                  <span className={styles.metricHint}>
                    Critério sugerido: {priceStats.recommendedMethod}
                  </span>
                </div>

                <div
                  className={`${styles.metricCard} ${styles.metricCardHighlight}`}
                >
                  <span className={styles.metricLabel}>Total Estimado</span>
                  <strong className={styles.metricValue}>
                    {formatBRL(priceStats.estimatedTotal)}
                  </strong>
                  <span className={styles.metricHint}>
                    {priceStats.parsedQty} {unit} ×{" "}
                    {formatBRL(priceStats.recommendedRef)}
                  </span>
                </div>

                <div className={styles.metricCard}>
                  <span className={styles.metricLabel}>Saneamento da amostra</span>
                  <strong className={styles.metricValue}>
                    {priceStats.validEntries.length >= 3
                      ? "Amostra mínima OK"
                      : "Mín. 3 fontes"}
                  </strong>
                  <span className={styles.metricHint}>
                    Art. 6º, IN SEGES/ME nº 65/2021
                  </span>
                </div>
              </div>

              <p className={styles.governanceNote}>
                <strong>Revisão humana obrigatória:</strong> os cálculos são preparatórios e não substituem a conferência documental das fontes (PNCP, Compras.gov e cotações formais) nem a aprovação do agente de contratação.
              </p>

              <div className={styles.formActions}>
                <button
                  className={styles.cancelBtn}
                  onClick={onClose}
                  type="button"
                >
                  Fechar
                </button>
                <button
                  className={styles.submitBtn}
                  disabled={submitting || priceStats.validEntries.length === 0}
                  type="submit"
                >
                  <span>
                    {submitting
                      ? "Gerando mapa..."
                      : "Gerar Mapa & Enviar p/ Revisão"}
                  </span>
                  <span aria-hidden="true">↗</span>
                </button>
              </div>
            </form>
          ) : (
            <form className={styles.form} onSubmit={handleSubmitRepactuacao}>
              <div className={styles.gridTwo}>
                <div className={styles.fieldGroup}>
                  <label
                    className={styles.fieldLabel}
                    htmlFor="repact-contract-number"
                  >
                    Contrato nº
                  </label>
                  <input
                    className={styles.fieldInput}
                    id="repact-contract-number"
                    onChange={(e) => setContractNumber(e.target.value)}
                    placeholder="Ex.: CT-014/2024"
                    required
                    type="text"
                    value={contractNumber}
                  />
                </div>

                <div className={styles.fieldGroup}>
                  <label
                    className={styles.fieldLabel}
                    htmlFor="repact-contractor"
                  >
                    Contratada
                  </label>
                  <input
                    className={styles.fieldInput}
                    id="repact-contractor"
                    onChange={(e) => setContractor(e.target.value)}
                    placeholder="Razão social da contratada"
                    required
                    type="text"
                    value={contractor}
                  />
                </div>
              </div>

              <div className={styles.gridFour}>
                <div className={styles.fieldGroup}>
                  <label
                    className={styles.fieldLabel}
                    htmlFor="repact-current-monthly"
                  >
                    Valor Mensal Atual (R$)
                  </label>
                  <input
                    className={styles.fieldInput}
                    id="repact-current-monthly"
                    onChange={(e) => setCurrentMonthly(e.target.value)}
                    placeholder="0,00"
                    required
                    type="text"
                    value={currentMonthly}
                  />
                </div>

                <div className={styles.fieldGroup}>
                  <label
                    className={styles.fieldLabel}
                    htmlFor="repact-remaining-months"
                  >
                    Meses Restantes
                  </label>
                  <input
                    className={styles.fieldInput}
                    id="repact-remaining-months"
                    min="1"
                    onChange={(e) => setRemainingMonths(e.target.value)}
                    required
                    type="number"
                    value={remainingMonths}
                  />
                </div>

                <div className={styles.fieldGroup}>
                  <label className={styles.fieldLabel} htmlFor="repact-index">
                    Índice
                  </label>
                  <select
                    className={styles.fieldSelect}
                    id="repact-index"
                    onChange={(e) =>
                      setIndexName(e.target.value as AdjustmentIndex)
                    }
                    value={indexName}
                  >
                    {ADJUSTMENT_INDICES.map((idx) => (
                      <option key={idx} value={idx}>
                        {idx}
                      </option>
                    ))}
                  </select>
                </div>

                <div className={styles.fieldGroup}>
                  <label className={styles.fieldLabel} htmlFor="repact-percent">
                    Reajuste (%)
                  </label>
                  <input
                    className={styles.fieldInput}
                    id="repact-percent"
                    onChange={(e) => setAdjustmentPercent(e.target.value)}
                    placeholder="4,83"
                    required
                    type="text"
                    value={adjustmentPercent}
                  />
                </div>
              </div>

              <div className={styles.gridTwo}>
                <div className={styles.fieldGroup}>
                  <label
                    className={styles.fieldLabel}
                    htmlFor="repact-base-date"
                  >
                    Data-base
                  </label>
                  <input
                    className={styles.fieldInput}
                    id="repact-base-date"
                    onChange={(e) => setBaseDate(e.target.value)}
                    type="date"
                    value={baseDate}
                  />
                </div>

                <div className={styles.fieldGroup}>
                  <label className={styles.fieldLabel} htmlFor="repact-notes">
                    Observações
                  </label>
                  <textarea
                    className={styles.fieldTextarea}
                    id="repact-notes"
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Cláusula contratual, CCT de referência, ressalvas..."
                    rows={2}
                    value={notes}
                  />
                </div>
              </div>

              <div
                aria-label="Prévia do impacto financeiro da repactuação"
                className={styles.previewGridFour}
              >
                <div
                  className={`${styles.metricCard} ${styles.metricCardHighlight}`}
                >
                  <span className={styles.metricLabel}>Novo Valor Mensal</span>
                  <strong className={styles.metricValue}>
                    {formatBRL(repactuacaoStats.newMonthly)}
                  </strong>
                  <span className={styles.metricHint}>
                    Base: {formatBRL(repactuacaoStats.monthly)}
                  </span>
                </div>

                <div className={styles.metricCard}>
                  <span className={styles.metricLabel}>Variação Mensal</span>
                  <strong className={styles.metricValue}>
                    {repactuacaoStats.monthlyDiff >= 0 ? "+" : ""}
                    {formatBRL(repactuacaoStats.monthlyDiff)}
                  </strong>
                  <span className={styles.metricHint}>
                    {indexName} · {formatPercent(repactuacaoStats.pct)}
                  </span>
                </div>

                <div className={styles.metricCard}>
                  <span className={styles.metricLabel}>Impacto Anual (12m)</span>
                  <strong className={styles.metricValue}>
                    {formatBRL(repactuacaoStats.annualImpact)}
                  </strong>
                  <span className={styles.metricHint}>
                    Projeção para 12 competências
                  </span>
                </div>

                <div
                  className={`${styles.metricCard} ${styles.metricCardHighlight}`}
                >
                  <span className={styles.metricLabel}>
                    Impacto no Saldo Contratual
                  </span>
                  <strong className={styles.metricValue}>
                    {formatBRL(repactuacaoStats.balanceImpact)}
                  </strong>
                  <span className={styles.metricHint}>
                    {repactuacaoStats.months} mês(es) · Saldo:{" "}
                    {formatBRL(repactuacaoStats.newContractBalance)}
                  </span>
                </div>
              </div>

              <p className={styles.governanceNote}>
                <strong>Revisão humana obrigatória:</strong> o parecer gerado é minuta preparatória com memória de cálculo. A concessão da repactuação depende de verificação de preclusão lógica, disponibilidade orçamentária e análise jurídica humana.
              </p>

              <div className={styles.formActions}>
                <button
                  className={styles.cancelBtn}
                  onClick={onClose}
                  type="button"
                >
                  Fechar
                </button>
                <button
                  className={styles.submitBtn}
                  disabled={submitting || repactuacaoStats.monthly <= 0}
                  type="submit"
                >
                  <span>
                    {submitting
                      ? "Gerando parecer..."
                      : "Gerar Parecer & Enviar p/ Revisão"}
                  </span>
                  <span aria-hidden="true">↗</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
