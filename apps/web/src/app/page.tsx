import Link from "next/link";

import { ApiStatusCheck } from "@/components/api-status";
import styles from "./page.module.css";

const principles = [
  {
    title: "Supervisão humana",
    description:
      "Sugestões e rascunhos permanecem sujeitos à revisão de uma pessoa responsável.",
  },
  {
    title: "Rastreabilidade",
    description:
      "Fontes, versões e decisões serão registradas para permitir análise e auditoria.",
  },
  {
    title: "Acesso controlado",
    description:
      "Dados e ferramentas devem respeitar finalidade, classificação e permissões.",
  },
];

export default function Home() {
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <Link
          aria-label="Cotegov Agents, início"
          className={styles.brand}
          href="/"
        >
          <span aria-hidden="true" className={styles.brandMark}>
            C
          </span>
          <span>Cotegov Agents</span>
        </Link>
        <span className={styles.environment}>Ambiente inicial</span>
      </header>

      <section aria-labelledby="welcome-title" className={styles.hero}>
        <p className={styles.eyebrow}>Plataforma em desenvolvimento</p>
        <h1 id="welcome-title">
          Inteligência artificial com governança desde o início.
        </h1>
        <p className={styles.intro}>
          Base técnica para agentes que apoiam o trabalho público com fontes
          controladas, limites claros e revisão humana.
        </p>
      </section>

      <section aria-labelledby="status-title" className={styles.statusCard}>
        <div>
          <p className={styles.cardLabel}>Ambiente de desenvolvimento</p>
          <h2 id="status-title">Serviços essenciais</h2>
          <p className={styles.cardDescription}>
            Confira se a API e o banco de dados estão acessíveis.
          </p>
        </div>
        <ApiStatusCheck />
      </section>

      <section aria-labelledby="principles-title" className={styles.principles}>
        <div className={styles.sectionHeading}>
          <p className={styles.eyebrow}>Fundação do produto</p>
          <h2 id="principles-title">Princípios que orientam o desenvolvimento</h2>
        </div>
        <ul className={styles.principleList}>
          {principles.map((principle, index) => (
            <li className={styles.principle} key={principle.title}>
              <span aria-hidden="true" className={styles.principleNumber}>
                0{index + 1}
              </span>
              <h3>{principle.title}</h3>
              <p>{principle.description}</p>
            </li>
          ))}
        </ul>
      </section>

      <footer className={styles.footer}>
        <p>
          Protótipo técnico. Ainda não há autenticação, dados de negócio ou
          integração com sistemas institucionais.
        </p>
      </footer>
    </main>
  );
}
