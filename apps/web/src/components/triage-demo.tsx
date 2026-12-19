"use client";

import { useState, type FormEvent } from "react";
import styles from "./triage-demo.module.css";

const presets = [
  {
    id: "ti",
    label: "Suporte de TI",
    text: "Solicito apoio para verificar os computadores da unidade. Os equipamentos estão muito lentos e isso tem atrasado o atendimento interno.",
  },
  {
    id: "predio",
    label: "Manutenção predial",
    text: "Precisamos de manutenção no prédio da secretaria: duas lâmpadas da sala de protocolo queimaram e há infiltração leve no telhado.",
  },
  {
    id: "estoque",
    label: "Materiais e estoque",
    text: "Solicito reposição de material de expediente e verificação do estoque de papel A4 para o próximo mês.",
  },
  {
    id: "ambiguo",
    label: "Pedido ambíguo",
    text: "Precisamos resolver aquela pendência da semana passada com urgência, conforme conversado na reunião.",
  },
] as const;

type Suggestion = {
  category: string;
  destination: string;
  confidence: "alta" | "baixa";
  sourceRef: string;
  summary: string;
  draft: string;
};

function createSuggestion(request: string): Suggestion {
  const normalized = request.toLocaleLowerCase("pt-BR");
  let category = "Análise manual recomendada (informação insuficiente)";
  let destination = "Triagem manual · Secretaria de Gestão (exemplo)";
  let confidence: "alta" | "baixa" = "baixa";
  let sourceRef = "Regra de abstinência · sem correspondência clara";

  if (
    /computador|internet|rede|sistema|impressora|equipamento/.test(normalized)
  ) {
    category = "Suporte de tecnologia (exemplo)";
    destination = "Fila de suporte técnico (exemplo)";
    confidence = "alta";
    sourceRef = "Guia de Atendimento Interno · Seção TI (ilustrativo)";
  } else if (
    /prédio|predio|lâmpada|lampada|telhado|manutenção|manutencao|infiltração/.test(
      normalized
    )
  ) {
    category = "Manutenção de espaço (exemplo)";
    destination = "Fila de infraestrutura (exemplo)";
    confidence = "alta";
    sourceRef = "Orientação de Manutenção Predial (ilustrativo)";
  } else if (/compra|material|estoque|fornecimento|papel/.test(normalized)) {
    category = "Materiais e compras (exemplo)";
    destination = "Fila de materiais (exemplo)";
    confidence = "alta";
    sourceRef = "Fluxo de Reposição de Almoxarifado (ilustrativo)";
  }

  const summary = request.trim().replace(/\s+/g, " ");

  const draft =
    confidence === "baixa"
      ? `À equipe responsável,\n\nA solicitação recebida ("${summary}") não contém detalhes suficientes para classificação automática segura.\n\nSolicito conferência manual e pedido de complementação ao solicitante antes do encaminhamento.`
      : `À equipe responsável,\n\nEncaminho a solicitação para análise: ${summary}\n\nSolicito verificar a demanda e orientar os próximos passos.`;

  return {
    category,
    destination,
    confidence,
    sourceRef,
    summary,
    draft,
  };
}

export function TriageDemo() {
  const [request, setRequest] = useState<string>(presets[0].text);
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [draft, setDraft] = useState("");
  const [reviewMessage, setReviewMessage] = useState("");
  const [copied, setCopied] = useState(false);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCopied(false);

    if (!request.trim()) {
      setSuggestion(null);
      setReviewMessage("Escreva uma solicitação de exemplo para continuar.");
      return;
    }

    const nextSuggestion = createSuggestion(request);
    setSuggestion(nextSuggestion);
    setDraft(nextSuggestion.draft);
    setReviewMessage(
      nextSuggestion.confidence === "baixa"
        ? "Incerteza sinalizada: encaminhamento manual recomendado para revisão."
        : "Sugestão demonstrativa pronta para revisão humana."
    );
  }

  function applyPreset(text: string) {
    setRequest(text);
    setSuggestion(null);
    setDraft("");
    setCopied(false);
    setReviewMessage("Exemplo carregado. Clique em Gerar sugestão para testar.");
  }

  function resetDemo() {
    setRequest(presets[0].text);
    setSuggestion(null);
    setDraft("");
    setCopied(false);
    setReviewMessage("");
  }

  async function copyDraft() {
    if (!draft) return;
    try {
      await navigator.clipboard.writeText(draft);
      setCopied(true);
      setReviewMessage("Rascunho copiado para a área de transferência.");
    } catch {
      setReviewMessage("Não foi possível copiar automaticamente neste navegador.");
    }
  }

  return (
    <div aria-labelledby="triage-title" className={styles.card}>
      <div className={styles.heading}>
        <div>
          <p className={styles.eyebrow}>Demonstração interativa local</p>
          <h3 id="triage-title">Triagem de solicitação interna</h3>
          <p className={styles.description}>
            Escolha um exemplo fictício ou escreva o seu. Toda saída é editável
            e fica restrita ao seu navegador.
          </p>
        </div>
        <span className={styles.badge}>Dados não são salvos</span>
      </div>

      <div className={styles.notice}>
        <strong>Aviso de transparência:</strong> esta demonstração usa regras
        locais de palavras-chave e categorias ilustrativas. Ainda não há modelo
        de IA conectado nem envio para sistemas externos.
      </div>

      <div aria-label="Exemplos rápidos" className={styles.presets}>
        <span className={styles.presetsLabel}>Exemplos sintéticos:</span>
        {presets.map((preset) => (
          <button
            className={styles.presetChip}
            key={preset.id}
            onClick={() => applyPreset(preset.text)}
            type="button"
          >
            {preset.label}
          </button>
        ))}
      </div>

      <form className={styles.form} onSubmit={handleSubmit}>
        <label className={styles.label} htmlFor="demo-request">
          Solicitação fictícia de entrada
        </label>
        <textarea
          className={styles.input}
          id="demo-request"
          onChange={(event) => setRequest(event.target.value)}
          rows={4}
          value={request}
        />
        <div className={styles.actions}>
          <button className={styles.primaryButton} type="submit">
            Gerar sugestão ↗
          </button>
          <button
            className={styles.secondaryButton}
            onClick={resetDemo}
            type="button"
          >
            Restaurar exemplo
          </button>
        </div>
      </form>

      <p aria-live="polite" className={styles.liveMessage} role="status">
        {reviewMessage}
      </p>

      {suggestion ? (
        <div className={styles.result}>
          <div className={styles.resultHeader}>
            <div>
              <p className={styles.resultLabel}>
                {suggestion.confidence === "baixa"
                  ? "Sinalização de incerteza · falha segura"
                  : "Sugestão para revisão humana"}
              </p>
              <h4>{suggestion.category}</h4>
            </div>
            <span
              className={`${styles.destination} ${
                suggestion.confidence === "baixa" ? styles.destinationWarn : ""
              }`}
            >
              {suggestion.destination}
            </span>
          </div>

          <div className={styles.metaBar}>
            <span>
              <b>Referência ilustrativa:</b> {suggestion.sourceRef}
            </span>
          </div>

          <div className={styles.summary}>
            <h5>Resumo da entrada</h5>
            <p>{suggestion.summary}</p>
          </div>

          <label className={styles.label} htmlFor="demo-draft">
            Rascunho editável (conferência obrigatória)
          </label>
          <textarea
            className={styles.input}
            id="demo-draft"
            onChange={(event) => {
              setDraft(event.target.value);
              setCopied(false);
            }}
            rows={5}
            value={draft}
          />
          <div className={styles.actions}>
            <button
              className={styles.primaryButton}
              onClick={() =>
                setReviewMessage(
                  "Rascunho marcado como revisado nesta demonstração local."
                )
              }
              type="button"
            >
              Marcar como revisado
            </button>
            <button
              className={styles.secondaryButton}
              onClick={copyDraft}
              type="button"
            >
              {copied ? "✓ Copiado" : "Copiar rascunho"}
            </button>
            <button
              className={styles.secondaryButton}
              onClick={() => {
                setSuggestion(null);
                setCopied(false);
                setReviewMessage(
                  "Sugestão descartada nesta demonstração local."
                );
              }}
              type="button"
            >
              Descartar sugestão
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
