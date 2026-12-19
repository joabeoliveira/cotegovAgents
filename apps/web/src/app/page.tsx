import Link from "next/link";

import { AgentTeam } from "@/components/agent-team";
import { ApiStatusCheck } from "@/components/api-status";
import { FaqSection } from "@/components/faq-section";
import { FeatureShowcase } from "@/components/feature-showcase";
import { GovernanceBento } from "@/components/governance-bento";
import { Navbar } from "@/components/navbar";
import { ProductPreview } from "@/components/product-preview";
import { StandardsMarquee } from "@/components/standards-marquee";
import { TriageDemo } from "@/components/triage-demo";
import styles from "./page.module.css";

const workflowSteps = [
  {
    number: "01",
    title: "A solicitação chega",
    description:
      "A pessoa servidora registra ou seleciona uma demanda interna de exemplo para triagem.",
  },
  {
    number: "02",
    title: "O agente organiza e cita fontes",
    description:
      "Resumo, categoria sugerida, fila provável e referências ficam reunidos no mesmo painel.",
  },
  {
    number: "03",
    title: "A equipe revisa e decide",
    description:
      "O rascunho é editado, aprovado para uso manual ou descartado — sempre sob controle humano.",
  },
];

export default function Home() {
  return (
    <div className={styles.page}>
      <Navbar />

      <main className={styles.main}>
        {/* 1. Daytime Claymation Hero Stage */}
        <section
          aria-labelledby="welcome-title"
          className={styles.hero}
          id="plataforma"
        >
          <div
            aria-label="Ilustração de equipe de serviço público trabalhando em conjunto na triagem de solicitações, consulta a orientações e preparação de rascunhos"
            className={styles.heroArt}
            role="img"
          />

          <div className={styles.heroCopy}>
            <p className={styles.eyebrow}>
              <span aria-hidden="true" className={styles.eyebrowDot} />
              IA governada para o serviço público brasileiro
            </p>
            <h1 id="welcome-title">
              Agentes que ajudam o serviço público a avançar.
            </h1>
            <p className={styles.intro}>
              Organize solicitações internas, consulte orientações públicas e
              prepare rascunhos editáveis com <strong>fontes visíveis</strong> e{" "}
              <strong>revisão humana obrigatória</strong> em cada etapa.
            </p>

            <div className={styles.heroActions}>
              <Link className={styles.primaryAction} href="/bots">
                Abrir interface dos bots <span aria-hidden="true">↗</span>
              </Link>
              <a className={styles.secondaryAction} href="#demonstracao">
                Testar triagem rápida
              </a>
            </div>

            <p className={styles.heroFootnote}>
              Protótipo em desenvolvimento · demonstração local com dados
              sintéticos · sem envio externo automático
            </p>
          </div>
        </section>

        {/* 2. Overlapping Thick-Bezel Product Preview + 4 Floating Drifting Cards */}
        <ProductPreview />

        {/* 3. Interactive Color-Coded Feature Tabs Showcase */}
        <FeatureShowcase />

        {/* 4. Panoramic 6-Agent Team + Interactive Station Highlight */}
        <AgentTeam />

        {/* 5. Governance & Public-Sector Architecture Bento */}
        <GovernanceBento />

        {/* 6. Dual-Row Standards & Tech Marquee with Pause Toggle */}
        <StandardsMarquee />

        {/* 7. 3-Step Clear Flow + Interactive Local Triage Demo */}
        <section
          aria-labelledby="demo-heading"
          className={styles.demoBand}
          id="demonstracao"
        >
          <div className={styles.demoIntro}>
            <div>
              <p className={styles.sectionEyebrow}>Do pedido ao rascunho</p>
              <h2 id="demo-heading">Experimente a triagem assistida.</h2>
            </div>
            <p>
              Veja na prática como uma solicitação fictícia vira um rascunho
              organizado, editável e pronto para decisão da equipe.
            </p>
          </div>

          <ol className={styles.flowRail}>
            {workflowSteps.map((step) => (
              <li className={styles.flowCard} key={step.number}>
                <span className={styles.flowNum}>{step.number}</span>
                <h3>{step.title}</h3>
                <p>{step.description}</p>
              </li>
            ))}
          </ol>

          <TriageDemo />
        </section>

        {/* 8. Two-Column Sticky FAQ */}
        <FaqSection />

        {/* 9. Local Prototype Services Status */}
        <section aria-labelledby="status-title" className={styles.statusCard}>
          <div>
            <p className={styles.sectionEyebrow}>Ambiente de desenvolvimento</p>
            <h2 id="status-title">Disponibilidade dos serviços locais</h2>
            <p>
              Verifique a saúde da API FastAPI e a prontidão do PostgreSQL
              configurados no ambiente local.
            </p>
          </div>
          <ApiStatusCheck />
        </section>
      </main>

      {/* 10. Nighttime Closing Banner + Deep Indigo Aurora Footer */}
      <footer className={styles.nightFooter}>
        <div className={styles.nightCta}>
          <p className={styles.nightEyebrow}>COTEGOV AGENTS · PROTÓTIPO ABERTO</p>
          <h2>Tecnologia governada para equipes que fazem o setor público acontecer.</h2>
          <p>
            Construído com supervisão humana, fontes rastreáveis e respeito à
            LAI e à LGPD desde a primeira linha de código.
          </p>
          <div className={styles.nightActions}>
            <a className={styles.nightPrimary} href="#demonstracao">
              Explorar demonstração ↗
            </a>
            <a className={styles.nightSecondary} href="#governanca">
              Ver pilares de governança
            </a>
          </div>
        </div>

        <div className={styles.footerGrid}>
          <div className={styles.footerBrandCol}>
            <Link
              aria-label="Cotegov Agents, voltar ao topo"
              className={styles.footerBrand}
              href="/"
            >
              <span aria-hidden="true" className={styles.footerMark}>
                C
              </span>
              <span>
                Cotegov <b>Agents</b>
              </span>
            </Link>
            <p>
              Plataforma em desenvolvimento para apoiar órgãos públicos
              brasileiros com agentes de IA auditáveis e supervisionados por
              pessoas.
            </p>
          </div>

          <div className={styles.footerLinks}>
            <div>
              <h3>Navegação</h3>
              <a href="#plataforma">Início</a>
              <a href="#recursos">Recursos</a>
              <a href="#equipe">Equipe de agentes</a>
              <a href="#governanca">Governança</a>
            </div>
            <div>
              <h3>Protótipo</h3>
              <a href="#demonstracao">Demonstração local</a>
              <a href="#duvidas">Perguntas frequentes</a>
              <a href="#status-title">Status dos serviços</a>
            </div>
          </div>
        </div>

        <div className={styles.footerBottom}>
          <span>© 2026 Cotegov Agents</span>
          <span>Protótipo em desenvolvimento · sem uso em produção</span>
        </div>
      </footer>
    </div>
  );
}
