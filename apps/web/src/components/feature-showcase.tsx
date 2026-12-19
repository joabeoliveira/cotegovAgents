"use client";

import { useState } from "react";
import styles from "./feature-showcase.module.css";

type TabId = "triagem" | "fontes" | "minutas" | "revisao" | "auditoria";

interface FeatureTab {
  id: TabId;
  label: string;
  tone: "mint" | "lavender" | "amber" | "blue" | "peach";
  eyebrow: string;
  headline: string;
  summary: string;
  leftTitle: string;
  leftTag: string;
  leftItems: Array<{ label: string; value: string }>;
  rightTitle: string;
  rightBadge: string;
  rightLines: string[];
  footerNote: string;
}

const tabs: FeatureTab[] = [
  {
    id: "triagem",
    label: "Triagem assistida",
    tone: "mint",
    eyebrow: "ENTRADA → CLASSIFICAÇÃO",
    headline: "Transforme solicitações extensas em sínteses claras para a fila certa.",
    summary:
      "O agente lê a demanda de entrada, destaca o ponto principal, sugere uma categoria da taxonomia do órgão e aponta pendências antes da revisão.",
    leftTitle: "Solicitação recebida (exemplo)",
    leftTag: "ENTRADA INTERNA",
    leftItems: [
      { label: "Unidade", value: "Atendimento ao Cidadão · Bloco B" },
      {
        label: "Relato",
        value: "Computadores muito lentos atrasando a abertura de protocolos internos.",
      },
      { label: "Dados pessoais", value: "Nenhum · exemplo sintético" },
    ],
    rightTitle: "Sugestão estruturada",
    rightBadge: "Aguardando servidor",
    rightLines: [
      "Categoria sugerida: Suporte de tecnologia (exemplo)",
      "Fila provável: Suporte Técnico · Infraestrutura",
      "Pendência apontada: confirmar número de estações afetadas",
    ],
    footerNote: "Toda classificação é apenas sugestão editável pela equipe.",
  },
  {
    id: "fontes",
    label: "Fontes e normas",
    tone: "lavender",
    eyebrow: "RAG FILTRADO · CITAÇÕES VISÍVEIS",
    headline: "Respostas ancoradas em orientações oficiais, nunca em palpites.",
    summary:
      "Cada sugestão exibirá a referência pública utilizada e sua versão. Se não houver base confiável, o sistema sinaliza incerteza e encaminha para análise manual.",
    leftTitle: "Referências consultadas",
    leftTag: "CORPUS CONTROLADO",
    leftItems: [
      { label: "Documento", value: "Guia de Atendimento Interno · v2.1" },
      { label: "Origem", value: "Portal institucional público" },
      { label: "Regra", value: "Abstinência obrigatória se fonte ausente" },
    ],
    rightTitle: "Trecho vinculado",
    rightBadge: "Fonte verificável",
    rightLines: [
      "§ 3.2 — Chamados que afetam atendimento ao público recebem triagem prioritária.",
      "§ 3.4 — Registrar patrimônio do equipamento quando disponível.",
      "Versão indexada: 2026-12 · hash rastreável",
    ],
    footerNote: "Recuperação documental real está planejada para a fase de MVP assistido.",
  },
  {
    id: "minutas",
    label: "Minutas editáveis",
    tone: "amber",
    eyebrow: "APOIO À REDAÇÃO",
    headline: "Rascunhos objetivos prontos para conferência, ajuste ou descarte.",
    summary:
      "Reduza o tempo gasto redigindo despachos repetitivos mantendo total controle editorial. A pessoa servidora edita cada palavra antes de levar ao fluxo oficial.",
    leftTitle: "Parâmetros do rascunho",
    leftTag: "ESCOPO A0–A1",
    leftItems: [
      { label: "Tom", value: "Institucional, direto e impessoal" },
      { label: "Destino", value: "Equipe de Suporte Técnico (ilustrativo)" },
      { label: "Envio automático", value: "Bloqueado por arquitetura" },
    ],
    rightTitle: "Minuta editável",
    rightBadge: "Rascunho v1",
    rightLines: [
      "À equipe responsável,",
      "Encaminho para análise a solicitação referente à lentidão nos computadores da unidade de atendimento.",
      "Solicito avaliação técnica e orientação sobre os próximos passos.",
    ],
    footerNote: "O protótipo nunca protocola, envia mensagens ou escreve em sistemas legados.",
  },
  {
    id: "revisao",
    label: "Revisão humana",
    tone: "blue",
    eyebrow: "SUPERVISÃO POR RISCO",
    headline: "Pessoas decidem. Agentes preparam o terreno.",
    summary:
      "Decisões administrativas de alto impacto ficam fora da autonomia do agente. A fila de revisão torna explícito o que precisa de conferência antes de qualquer encaminhamento.",
    leftTitle: "Checklist de conferência",
    leftTag: "GATE HUMANO",
    leftItems: [
      { label: "1. Conteúdo", value: "Resumo fiel à solicitação original" },
      { label: "2. Fonte", value: "Orientação citada confere com a norma" },
      { label: "3. Privacidade", value: "Sem exposição indevida de dados (LGPD)" },
    ],
    rightTitle: "Decisão da equipe",
    rightBadge: "Responsável identificado",
    rightLines: [
      "Aprovar rascunho para uso manual no sistema do órgão",
      "Solicitar ajuste de texto ou mudança de fila",
      "Descartar sugestão e seguir atendimento manual",
    ],
    footerNote: "Operação manual e reversibilidade garantidas em todas as etapas.",
  },
  {
    id: "auditoria",
    label: "Auditoria e controle",
    tone: "peach",
    eyebrow: "RASTREABILIDADE COMPLETA",
    headline: "Cada execução documentada com política, versão e evidência.",
    summary:
      "Antes de chamar qualquer modelo ou ferramenta, a arquitetura prevista valida finalidade, isolamento por órgão e minimização de dados — registrando a trilha de ponta a ponta.",
    leftTitle: "Política pré-execução",
    leftTag: "GOVERNANÇA",
    leftItems: [
      { label: "Isolamento", value: "Órgão → Unidade → Ambiente" },
      { label: "Provedor IA", value: "Camada substituível no servidor" },
      { label: "Retenção", value: "Mínima e auditável conforme política" },
    ],
    rightTitle: "Trilha prevista (exemplo)",
    rightBadge: "trace_id: ctg-0814",
    rightLines: [
      "[08:14:02] policy.check → OK (escopo A0-A1, dados sintéticos)",
      "[08:14:03] triage.suggest → categoria=TI, fonte=guia-v2.1",
      "[08:14:19] human.review → status=editado_e_aprovado",
    ],
    footerNote: "Controles de autenticação e auditoria persistida estão no roadmap do MVP.",
  },
];

export function FeatureShowcase() {
  const [activeId, setActiveId] = useState<TabId>("triagem");
  const active = tabs.find((t) => t.id === activeId) ?? tabs[0];

  return (
    <section
      aria-labelledby="feature-showcase-title"
      className={styles.section}
      id="recursos"
    >
      <div className={styles.heading}>
        <p className={styles.eyebrow}>Veja os recursos em ação</p>
        <h2 id="feature-showcase-title">
          Cada etapa do fluxo pensada para dar clareza e segurança.
        </h2>
        <p>
          Explore como a interface organiza entrada, fontes, minutas e revisão
          humana em um único ambiente coerente.
        </p>
      </div>

      <div aria-label="Recursos da plataforma" className={styles.tabBar} role="tablist">
        {tabs.map((tab) => {
          const isSelected = tab.id === active.id;
          return (
            <button
              aria-controls={`panel-${tab.id}`}
              aria-selected={isSelected}
              className={`${styles.tabButton} ${styles[`tone_${tab.tone}`]} ${
                isSelected ? styles.tabActive : ""
              }`}
              id={`tab-${tab.id}`}
              key={tab.id}
              onClick={() => setActiveId(tab.id)}
              role="tab"
              type="button"
            >
              <span aria-hidden="true" className={styles.tabDot} />
              {tab.label}
            </button>
          );
        })}
      </div>

      <div
        aria-labelledby={`tab-${active.id}`}
        className={`${styles.stage} ${styles[`stage_${active.tone}`]}`}
        id={`panel-${active.id}`}
        role="tabpanel"
      >
        <div className={styles.stageCopy} key={`copy-${active.id}`}>
          <span className={styles.stageEyebrow}>{active.eyebrow}</span>
          <h3>{active.headline}</h3>
          <p>{active.summary}</p>
          <p className={styles.footerNote}>{active.footerNote}</p>
        </div>

        <div className={styles.mockups} key={`mock-${active.id}`}>
          <div className={styles.mockWindowLeft}>
            <div className={styles.mockTop}>
              <span className={styles.mockTitle}>{active.leftTitle}</span>
              <span className={styles.mockTag}>{active.leftTag}</span>
            </div>
            <dl className={styles.kvList}>
              {active.leftItems.map((item) => (
                <div className={styles.kvRow} key={item.label}>
                  <dt>{item.label}</dt>
                  <dd>{item.value}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className={styles.mockWindowRight}>
            <div className={styles.mockTop}>
              <span className={styles.mockTitle}>{active.rightTitle}</span>
              <span className={styles.mockBadge}>{active.rightBadge}</span>
            </div>
            <ul className={styles.lineList}>
              {active.rightLines.map((line) => (
                <li key={line}>
                  <span aria-hidden="true" className={styles.lineBullet} />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
