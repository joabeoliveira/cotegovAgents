"use client";

import { useState } from "react";
import styles from "./standards-marquee.module.css";

const rowOne = [
  "Triagem interna",
  "Revisão humana obrigatória",
  "Fontes versionadas",
  "LAI · Transparência",
  "LGPD · Minimização",
  "Escopo A0–A1",
  "Falha segura",
  "Sem escrita externa",
];

const rowTwo = [
  "Next.js + TypeScript",
  "FastAPI + Python",
  "PostgreSQL + pgvector",
  "Isolamento por unidade",
  "Operação reversível",
  "Auditoria correlacionada",
  "Portabilidade de dados",
  "Dados sintéticos no protótipo",
];

export function StandardsMarquee() {
  const [paused, setPaused] = useState(false);

  return (
    <section aria-label="Princípios, padrões e base técnica" className={styles.section}>
      <div className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Padrões e fundação técnica</p>
          <h2>Construído com boas práticas abertas e controles transparentes.</h2>
        </div>
        <button
          aria-pressed={paused}
          className={styles.pauseBtn}
          onClick={() => setPaused((prev) => !prev)}
          type="button"
        >
          {paused ? "▶ Retomar animação" : "❚❚ Pausar animação"}
        </button>
      </div>

      <div className={`${styles.marqueeWrap} ${paused ? styles.paused : ""}`}>
        <div className={styles.track}>
          {[...rowOne, ...rowOne].map((item, idx) => (
            <span className={styles.pill} key={`r1-${idx}`}>
              <i aria-hidden="true" className={styles.dotMint} />
              {item}
            </span>
          ))}
        </div>

        <div className={`${styles.track} ${styles.trackReverse}`}>
          {[...rowTwo, ...rowTwo].map((item, idx) => (
            <span className={styles.pill} key={`r2-${idx}`}>
              <i aria-hidden="true" className={styles.dotViolet} />
              {item}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
