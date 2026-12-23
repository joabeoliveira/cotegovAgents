"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./keyboard-shortcuts-modal.module.css";

const SHORTCUT_GROUPS = [
  { title: "Navegação", items: [["Ctrl + K", "Busca global no HUB"], ["Ctrl + /", "Atalhos de teclado"], ["Esc", "Fechar modais e menus"]] },
  { title: "Chat dos Agentes", items: [["Enter", "Enviar mensagem"], ["Shift + Enter", "Nova linha"], ["/", "Abrir comandos rápidos no campo de mensagem"], ["↑ / ↓", "Navegar nos atalhos /"]] },
];

export function KeyboardShortcutsModal() {
  const [open, setOpen] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target;
      const isTextField = target instanceof HTMLElement && (target.isContentEditable || target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement);
      const isShortcut = ((event.ctrlKey || event.metaKey) && event.key === "/") || (event.shiftKey && event.key === "?");
      if (isShortcut && !isTextField) {
        event.preventDefault();
        setOpen((current) => !current);
      } else if (event.key === "Escape") {
        setOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => { if (open) closeButtonRef.current?.focus(); }, [open]);
  if (!open) return null;

  return (
    <div className={styles.backdrop} onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
      <section aria-labelledby="keyboard-shortcuts-title" aria-modal="true" className={styles.modal} role="dialog">
        <header className={styles.header}>
          <div><p className={styles.eyebrow}>COTEGOV AGENTS</p><h2 id="keyboard-shortcuts-title">Atalhos de teclado</h2></div>
          <button aria-label="Fechar atalhos de teclado" className={styles.closeButton} onClick={() => setOpen(false)} ref={closeButtonRef} type="button">✕</button>
        </header>
        <div className={styles.body}>
          {SHORTCUT_GROUPS.map((group) => <section aria-labelledby={`shortcut-${group.title}`} className={styles.group} key={group.title}>
            <h3 id={`shortcut-${group.title}`}>{group.title}</h3><dl>
              {group.items.map(([shortcut, description]) => <div className={styles.row} key={shortcut}><dt><kbd>{shortcut}</kbd></dt><dd>{description}</dd></div>)}
            </dl>
          </section>)}
          <section aria-labelledby="shortcut-dicas" className={styles.group}><h3 id="shortcut-dicas">Dicas rápidas</h3>
            <ul className={styles.tips}><li>Arraste arquivos no <code>/cerebro</code> para indexar.</li><li>Arraste cartões no Kanban em <code>/filas</code>.</li><li>Mencione <code>@Agente</code> nas salas de <code>/time</code>.</li></ul>
          </section>
        </div>
        <footer className={styles.footer}>Pressione <kbd>Esc</kbd> para fechar</footer>
      </section>
    </div>
  );
}
