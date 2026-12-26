"use client";

import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { BotDefinition, BotId, BotSkill, SkillAttachment } from "@/lib/bots-data";
import styles from "./skill-editor-modal.module.css";

interface SkillEditorModalProps {
  bots: BotDefinition[];
  editingSkill: BotSkill | null;
  isCopy?: boolean;
  onClose: () => void;
  onSave: (
    data: Omit<BotSkill, "id" | "code" | "version">,
    editingId: string | null
  ) => void;
}

const ICON_OPTIONS = [
  { id: "auto", symbol: "✦", label: "Automático" },
  { id: "✎", symbol: "✎", label: "Escrita" },
  { id: "📄", symbol: "📄", label: "Documento" },
  { id: "⚖", symbol: "⚖", label: "Norma / Lei" },
  { id: "🏛", symbol: "🏛", label: "Órgão Público" },
  { id: "📋", symbol: "📋", label: "Checklist" },
  { id: "📊", symbol: "📊", label: "Preços / Orçamento" },
  { id: "🔍", symbol: "🔍", label: "Pesquisa" },
  { id: "🛡", symbol: "🛡", label: "Governança / LGPD" },
  { id: "📁", symbol: "📁", label: "Pasta / Processo" },
  { id: "⚙", symbol: "⚙", label: "Rotina" },
  { id: "💬", symbol: "💬", label: "Atendimento" },
];

const COLOR_SWATCHES = [
  { id: "auto", label: "Automático", bg: "#3b2a6e", fg: "#c084fc" },
  { id: "#1e294a", label: "Índigo", bg: "#1e294a", fg: "#60a5fa" },
  { id: "#2e1f5e", label: "Violeta", bg: "#2e1f5e", fg: "#c084fc" },
  { id: "#1a3c34", label: "Esmeralda", bg: "#1a3c34", fg: "#34d399" },
  { id: "#4a2e16", label: "Âmbar", bg: "#4a2e16", fg: "#fbbf24" },
  { id: "#4a1d28", label: "Coral", bg: "#4a1d28", fg: "#fb7185" },
  { id: "#163b42", label: "Turquesa", bg: "#163b42", fg: "#2dd4bf" },
];

interface VaultSecret {
  name: string;
  description?: string;
}

function readVaultSecrets(data: unknown): VaultSecret[] {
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

function formatBytesKb(text: string): string {
  const bytes = new TextEncoder().encode(text).length;
  if (bytes === 0) return "0 KB";
  const kb = bytes / 1024;
  return kb < 1 ? `${kb.toFixed(1)} KB` : `${Math.round(kb)} KB`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export function SkillEditorModal({
  bots,
  editingSkill,
  isCopy = false,
  onClose,
  onSave,
}: SkillEditorModalProps) {
  const [name, setName] = useState(editingSkill?.name ?? "");
  const [description, setDescription] = useState(editingSkill?.description ?? "");
  const [procedure, setProcedure] = useState(editingSkill?.procedure ?? "");
  const [linkedBotIds, setLinkedBotIds] = useState<BotId[]>(
    editingSkill?.linkedBotIds ?? []
  );
  const [iconSymbol, setIconSymbol] = useState(
    editingSkill?.iconSymbol ?? "auto"
  );
  const [iconColor, setIconColor] = useState(editingSkill?.iconColor ?? "auto");
  const [files, setFiles] = useState<SkillAttachment[]>(
    editingSkill?.files ?? []
  );
  const [vaultSecrets, setVaultSecrets] = useState<VaultSecret[]>([]);
  const [vaultFormOpen, setVaultFormOpen] = useState(false);
  const [vaultName, setVaultName] = useState("");
  const [vaultValue, setVaultValue] = useState("");
  const [vaultDescription, setVaultDescription] = useState("");
  const [vaultSaving, setVaultSaving] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/secrets", { cache: "no-store" })
      .then((response) => response.ok ? response.json() : [])
      .then((data: unknown) => { if (active) setVaultSecrets(readVaultSecrets(data)); })
      .catch(() => { if (active) setVaultSecrets([]); });
    return () => { active = false; };
  }, []);

  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [editorMode, setEditorMode] = useState<"text" | "preview">("text");
  const [findOpen, setFindOpen] = useState(false);
  const [findTerm, setFindTerm] = useState("");
  const [replaceTerm, setReplaceTerm] = useState("");

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeSwatch =
    COLOR_SWATCHES.find((c) => c.id === iconColor) ?? COLOR_SWATCHES[0];
  const activeIcon =
    ICON_OPTIONS.find((i) => i.id === iconSymbol) ?? ICON_OPTIONS[0];

  const canSave = name.trim().length > 0 && description.trim().length > 0;

  function applyWrap(prefix: string, suffix = prefix, placeholder = "texto") {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = procedure.slice(start, end) || placeholder;
    const next =
      procedure.slice(0, start) +
      prefix +
      selected +
      suffix +
      procedure.slice(end);
    setProcedure(next);
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(
        start + prefix.length,
        start + prefix.length + selected.length
      );
    });
  }

  function insertSecretReference(secretName: string) {
    const reference = `{{secret:${secretName}}}`;
    const el = textareaRef.current;
    if (!el) {
      setProcedure((current) => `${current}${current ? "\n" : ""}${reference}`);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const next = procedure.slice(0, start) + reference + procedure.slice(end);
    setProcedure(next);
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + reference.length, start + reference.length);
    });
  }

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
      const secret = readVaultSecrets(created)[0] ?? { name: vaultName.trim(), description: vaultDescription.trim() };
      setVaultSecrets((current) => [secret, ...current.filter((item) => item.name !== secret.name)]);
      setVaultName("");
      setVaultValue("");
      setVaultDescription("");
      setVaultFormOpen(false);
    } finally {
      setVaultSaving(false);
    }
  }

  function applyLinePrefix(prefix: string) {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const lineStart = procedure.lastIndexOf("\n", start - 1) + 1;
    const next =
      procedure.slice(0, lineStart) + prefix + procedure.slice(lineStart);
    setProcedure(next);
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + prefix.length, start + prefix.length);
    });
  }

  function insertHorizontalRule() {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const insertion = "\n\n---\n\n";
    const next =
      procedure.slice(0, start) + insertion + procedure.slice(start);
    setProcedure(next);
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + insertion.length, start + insertion.length);
    });
  }

  function handleReplaceAll() {
    if (!findTerm) return;
    setProcedure((prev) => prev.split(findTerm).join(replaceTerm));
  }

  function handleAttachFiles(e: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(e.target.files ?? []);
    if (selected.length === 0) return;
    setFiles((prev) => [
      ...prev,
      ...selected.map((f) => ({
        name: f.name,
        sizeLabel: formatFileSize(f.size),
      })),
    ]);
    e.target.value = "";
  }

  function toggleBot(id: BotId) {
    setLinkedBotIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canSave) return;
    onSave(
      {
        name: name.trim(),
        description: description.trim(),
        procedure:
          procedure.trim() ||
          "1. Conferir dados mínimos.\n2. Citar fonte oficial.",
        linkedBotIds,
        iconSymbol: iconSymbol === "auto" ? undefined : iconSymbol,
        iconColor: iconColor === "auto" ? undefined : iconColor,
        files,
      },
      isCopy ? null : editingSkill?.id ?? null
    );
  }

  const previewBlocks = useMemo(() => {
    const lines = procedure.split("\n");
    return lines.map((line, idx) => {
      const trimmed = line.trim();
      if (!trimmed) return <div className={styles.previewSpacer} key={idx} />;
      if (trimmed === "---") return <hr className={styles.previewHr} key={idx} />;
      if (trimmed.startsWith("### ")) {
        return <h4 key={idx}>{trimmed.slice(4)}</h4>;
      }
      if (trimmed.startsWith("## ")) {
        return <h3 key={idx}>{trimmed.slice(3)}</h3>;
      }
      if (trimmed.startsWith("# ")) {
        return <h2 key={idx}>{trimmed.slice(2)}</h2>;
      }
      if (trimmed.startsWith("> ")) {
        return (
          <blockquote className={styles.previewQuote} key={idx}>
            {trimmed.slice(2)}
          </blockquote>
        );
      }
      if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
        return (
          <div className={styles.previewBullet} key={idx}>
            <span>•</span>
            <span>{trimmed.slice(2)}</span>
          </div>
        );
      }
      return <p key={idx}>{trimmed}</p>;
    });
  }, [procedure]);

  return (
    <div
      aria-modal="true"
      className={styles.overlay}
      onClick={onClose}
      role="dialog"
    >
      <form
        className={styles.modal}
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <input
          className={styles.hiddenInput}
          multiple
          onChange={handleAttachFiles}
          onClick={(e) => e.stopPropagation()}
          ref={fileInputRef}
          type="file"
        />
        {/* Sticky Header */}
        <div className={styles.header}>
          <div className={styles.headerLeft}>
            <span aria-hidden="true" className={styles.headerIconBadge}>
              ✎
            </span>
            <h2>{isCopy ? "Duplicar habilidade" : editingSkill ? "Editar habilidade" : "Criar habilidade"}</h2>
          </div>
          <button
            aria-label="Fechar"
            className={styles.closeBtn}
            onClick={onClose}
            type="button"
          >
            ✕
          </button>
        </div>

        {/* Scrollable Body */}
        <div className={styles.body}>
          {/* 1. 2-Column Identity Row: Nome (35%) | Use quando (65%) */}
          <div className={styles.identityRow}>
            <label className={styles.field}>
              <span>Nome</span>
              <input
                autoFocus
                className={styles.slugInput}
                onChange={(e) => setName(e.target.value)}
                placeholder="pesquisa-de-precos"
                required
                type="text"
                value={name}
              />
              <small className={styles.helperText}>
                Use letras minúsculas, números e hífens. Exemplo:
                pesquisa-de-precos.
              </small>
            </label>

            <label className={styles.field}>
              <span>Use quando</span>
              <textarea
                className={styles.useWhenInput}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Para que serve a habilidade e quando o agente deve usá-la"
                required
                rows={2}
                value={description}
              />
              <small className={styles.helperText}>
                Obrigatória. É o que o agente lê para decidir se deve usar esta
                habilidade.
              </small>
            </label>
          </div>

          {/* 2. Collapsible Ícone e cor Accordion */}
          <div className={styles.accordionCard}>
            <button
              aria-expanded={appearanceOpen}
              className={styles.accordionTrigger}
              onClick={() => setAppearanceOpen((prev) => !prev)}
              type="button"
            >
              <div className={styles.accordionLeft}>
                <span
                  aria-hidden="true"
                  className={styles.sparkleBadge}
                  style={{ background: activeSwatch.bg, color: activeSwatch.fg }}
                >
                  {activeIcon.symbol}
                </span>
                <div>
                  <strong>Ícone e cor</strong>
                  <span>
                    {iconSymbol === "auto" && iconColor === "auto"
                      ? "A sugestão chega ao salvar."
                      : `${activeIcon.label} · ${activeSwatch.label}`}
                  </span>
                </div>
              </div>
              <span className={styles.chevron}>
                {appearanceOpen ? "▴" : "▾"}
              </span>
            </button>

            {appearanceOpen ? (
              <div className={styles.accordionBody}>
                <div className={styles.pickerGroup}>
                  <span className={styles.subLabel}>Ícone</span>
                  <div className={styles.iconGrid}>
                    {ICON_OPTIONS.map((opt) => (
                      <button
                        aria-label={opt.label}
                        className={`${styles.iconPickBtn} ${
                          iconSymbol === opt.id ? styles.iconPickBtnActive : ""
                        }`}
                        key={opt.id}
                        onClick={() => setIconSymbol(opt.id)}
                        title={opt.label}
                        type="button"
                      >
                        {opt.symbol}
                      </button>
                    ))}
                  </div>
                </div>

                <div className={styles.pickerGroup}>
                  <span className={styles.subLabel}>Cor</span>
                  <div className={styles.swatchRow}>
                    {COLOR_SWATCHES.map((sw) => (
                      <button
                        className={`${styles.swatchBtn} ${
                          iconColor === sw.id ? styles.swatchBtnActive : ""
                        }`}
                        key={sw.id}
                        onClick={() => setIconColor(sw.id)}
                        type="button"
                      >
                        <i style={{ background: sw.fg }} />
                        {sw.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className={styles.botsAssignRow}>
                  <span className={styles.subLabel}>
                    Agentes com acesso (opcional):
                  </span>
                  <div className={styles.botChips}>
                    {bots.map((b) => {
                      const active = linkedBotIds.includes(b.id);
                      return (
                        <button
                          className={`${styles.botChip} ${
                            active ? styles.botChipActive : ""
                          }`}
                          key={b.id}
                          onClick={() => toggleBot(b.id)}
                          type="button"
                        >
                          {b.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          {/* 3. Unified Markdown Editor Card (Instruções) */}
          <section style={{ padding: "11px 13px", border: "1px solid var(--sq-border)", borderRadius: 10, background: "var(--sq-card)", display: "flex", flexDirection: "column", gap: 8 }}>
            <strong style={{ color: "var(--sq-text)", fontSize: "0.8rem" }}>Credenciais do Cofre (APIs autenticadas)</strong>
            {vaultSecrets.length ? <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {vaultSecrets.map((secret) => <button key={secret.name} onClick={() => insertSecretReference(secret.name)} title="Inserir referência segura nas instruções" type="button" style={{ padding: "4px 9px", border: "1px solid var(--sq-border-strong)", borderRadius: 999, background: "var(--sq-canvas)", color: "var(--sq-text)", cursor: "pointer", fontSize: "0.74rem" }}>🔑 {secret.name}</button>)}
            </div> : <small style={{ color: "var(--sq-text-muted)" }}>Nenhum segredo disponível no Cofre.</small>}
            <small style={{ color: "var(--sq-text-muted)" }}>A referência segura será inserida nas instruções. Cadastre o endpoint em Conectores → Ferramentas HTTP.</small>
            <button onClick={() => setVaultFormOpen((open) => !open)} type="button" style={{ alignSelf: "flex-start", padding: 0, border: 0, background: "transparent", color: "var(--sq-text-secondary)", cursor: "pointer", fontSize: "0.75rem" }}>+ Novo segredo no Cofre</button>
            {vaultFormOpen ? <form onSubmit={(e) => void handleCreateVaultSecret(e)} style={{ display: "grid", gap: 7 }}>
              <input aria-label="Nome do segredo" onChange={(e) => setVaultName(e.target.value)} placeholder="Nome (ex.: MEU_SISTEMA_TOKEN)" required style={{ padding: "7px 9px", border: "1px solid var(--sq-border-strong)", borderRadius: 7, background: "var(--sq-canvas)", color: "var(--sq-text)" }} value={vaultName} />
              <input aria-label="Valor do segredo" onChange={(e) => setVaultValue(e.target.value)} placeholder="Valor do token" required style={{ padding: "7px 9px", border: "1px solid var(--sq-border-strong)", borderRadius: 7, background: "var(--sq-canvas)", color: "var(--sq-text)" }} type="password" value={vaultValue} />
              <input aria-label="Descrição do segredo" onChange={(e) => setVaultDescription(e.target.value)} placeholder="Descrição (opcional)" style={{ padding: "7px 9px", border: "1px solid var(--sq-border-strong)", borderRadius: 7, background: "var(--sq-canvas)", color: "var(--sq-text)" }} value={vaultDescription} />
              <button disabled={vaultSaving} style={{ justifySelf: "start", padding: "5px 10px", border: "1px solid var(--sq-border-strong)", borderRadius: 7, background: "var(--sq-canvas)", color: "var(--sq-text)", cursor: "pointer" }} type="submit">{vaultSaving ? "Salvando…" : "Salvar segredo"}</button>
            </form> : null}
          </section>

          <div className={styles.editorSection}>
            <span className={styles.sectionLabel}>Instruções</span>

            <div className={styles.editorCard}>
              {/* Row 1: Texto | Prévia */}
              <div className={styles.editorModeBar}>
                <div className={styles.modeTabs}>
                  <button
                    className={`${styles.modeTab} ${
                      editorMode === "text" ? styles.modeTabActive : ""
                    }`}
                    onClick={() => setEditorMode("text")}
                    type="button"
                  >
                    Texto
                  </button>
                  <button
                    className={`${styles.modeTab} ${
                      editorMode === "preview" ? styles.modeTabActive : ""
                    }`}
                    onClick={() => setEditorMode("preview")}
                    type="button"
                  >
                    Prévia
                  </button>
                </div>
              </div>

              {/* Row 2: Formatting Toolbar */}
              {editorMode === "text" ? (
                <>
                  <div className={styles.formatBar}>
                    <button
                      onClick={() => applyWrap("**", "**", "negrito")}
                      title="Negrito"
                      type="button"
                    >
                      <b>B</b>
                    </button>
                    <button
                      onClick={() => applyWrap("*", "*", "itálico")}
                      title="Itálico"
                      type="button"
                    >
                      <i>I</i>
                    </button>
                    <button
                      onClick={() => applyWrap("~~", "~~", "tachado")}
                      title="Tachado"
                      type="button"
                    >
                      <s>S</s>
                    </button>
                    <button
                      onClick={() => applyWrap("`", "`", "código")}
                      title="Código"
                      type="button"
                    >
                      {"<>"}
                    </button>

                    <span className={styles.toolDivider} />

                    <button
                      onClick={() => applyLinePrefix("# ")}
                      title="Título 1"
                      type="button"
                    >
                      H1
                    </button>
                    <button
                      onClick={() => applyLinePrefix("## ")}
                      title="Título 2"
                      type="button"
                    >
                      H2
                    </button>
                    <button
                      onClick={() => applyLinePrefix("### ")}
                      title="Título 3"
                      type="button"
                    >
                      H3
                    </button>
                    <button
                      onClick={() => applyLinePrefix("")}
                      title="Parágrafo"
                      type="button"
                    >
                      ¶
                    </button>

                    <span className={styles.toolDivider} />

                    <button
                      onClick={() => applyLinePrefix("- ")}
                      title="Lista com marcadores"
                      type="button"
                    >
                      •≡
                    </button>
                    <button
                      onClick={() => applyLinePrefix("1. ")}
                      title="Lista numerada"
                      type="button"
                    >
                      1.
                    </button>
                    <button
                      onClick={() => applyLinePrefix("> ")}
                      title="Citação"
                      type="button"
                    >
                      ”
                    </button>
                    <button
                      onClick={insertHorizontalRule}
                      title="Separador horizontal"
                      type="button"
                    >
                      —
                    </button>

                    <span className={styles.toolDivider} />

                    <button
                      className={findOpen ? styles.toolBtnActive : ""}
                      onClick={() => setFindOpen((prev) => !prev)}
                      title="Buscar e substituir"
                      type="button"
                    >
                      🔍
                    </button>
                  </div>

                  {findOpen ? (
                    <div className={styles.findReplaceBar}>
                      <input
                        onChange={(e) => setFindTerm(e.target.value)}
                        placeholder="Buscar..."
                        type="text"
                        value={findTerm}
                      />
                      <input
                        onChange={(e) => setReplaceTerm(e.target.value)}
                        placeholder="Substituir por..."
                        type="text"
                        value={replaceTerm}
                      />
                      <button
                        className={styles.smallOutlineBtn}
                        onClick={handleReplaceAll}
                        type="button"
                      >
                        Substituir tudo
                      </button>
                    </div>
                  ) : null}

                  <textarea
                    aria-label="Instruções da habilidade"
                    className={styles.markdownTextarea}
                    onChange={(e) => setProcedure(e.target.value)}
                    placeholder="Escreva o passo a passo que o agente deve seguir"
                    ref={textareaRef}
                    rows={11}
                    value={procedure}
                  />
                </>
              ) : (
                <div className={styles.previewArea}>
                  {procedure.trim() ? (
                    previewBlocks
                  ) : (
                    <span className={styles.previewEmpty}>
                      Nada escrito ainda. Volte para &quot;Texto&quot; para
                      redigir as instruções.
                    </span>
                  )}
                </div>
              )}
            </div>

            <span className={styles.sizeCounter}>
              {formatBytesKb(procedure)} de 100 KB
            </span>
          </div>

          {/* 4. Arquivos (Support Files Section) */}
          <div className={styles.filesSection}>
            <div className={styles.filesHeader}>
              <strong>Arquivos</strong>
              <button
                className={styles.attachBtn}
                onClick={() => fileInputRef.current?.click()}
                type="button"
              >
                Anexar arquivos
              </button>
            </div>

            {files.length === 0 ? (
              <p className={styles.filesEmpty}>
                Nenhum arquivo. Anexe modelos, scripts ou materiais de apoio que
                as instruções citam.
              </p>
            ) : (
              <div className={styles.filesList}>
                {files.map((f, idx) => (
                  <div className={styles.fileRow} key={`${f.name}-${idx}`}>
                    <div className={styles.fileLeft}>
                      <span>📄</span>
                      <strong>{f.name}</strong>
                      <small>{f.sizeLabel}</small>
                    </div>
                    <button
                      aria-label={`Remover ${f.name}`}
                      className={styles.removeFileBtn}
                      onClick={() =>
                        setFiles((prev) => prev.filter((_, i) => i !== idx))
                      }
                      type="button"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Sticky Footer */}
        <div className={styles.footer}>
          <button
            className={styles.cancelBtn}
            onClick={onClose}
            type="button"
          >
            Cancelar
          </button>
          <button
            className={styles.saveBtn}
            disabled={!canSave}
            type="submit"
          >
            Salvar habilidade
          </button>
        </div>
      </form>
    </div>
  );
}
