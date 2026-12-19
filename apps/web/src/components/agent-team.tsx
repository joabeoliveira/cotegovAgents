"use client";

import { useState } from "react";
import styles from "./agent-team.module.css";

const agents = [
  {
    name: "Gestão",
    role: "COORDENAÇÃO",
    task: "Define prioridades e organiza filas",
    detail: "Consolida demandas internas e aponta gargalos para decisão da chefia.",
    tone: "green",
    position: "12%",
  },
  {
    name: "Pregoeiro",
    role: "LICITAÇÕES",
    task: "Confere documentos e checklists",
    detail: "Apoia conferência preliminar de anexos e normas públicas aplicáveis.",
    tone: "purple",
    position: "27%",
  },
  {
    name: "Fiscal de contratos",
    role: "ACOMPANHAMENTO",
    task: "Monitora prazos e entregas",
    detail: "Destaca vencimentos próximos e prepara lembretes para revisão humana.",
    tone: "blue",
    position: "42%",
  },
  {
    name: "Financeiro",
    role: "ORÇAMENTO",
    task: "Organiza notas e despesas",
    detail: "Estrutura informações de conferência sem autorizar pagamentos.",
    tone: "orange",
    position: "58%",
  },
  {
    name: "Recursos Humanos",
    role: "PESSOAS",
    task: "Orienta fluxos e requerimentos",
    detail: "Resume pedidos internos e indica normas de pessoal com fontes visíveis.",
    tone: "coral",
    position: "73%",
  },
  {
    name: "Estoque",
    role: "MATERIAIS",
    task: "Acompanha pedidos de reposição",
    detail: "Agrupa solicitações de materiais e sugere minuta de requisição.",
    tone: "teal",
    position: "88%",
  },
] as const;

export function AgentTeam() {
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const selected = agents[selectedIndex];

  return (
    <section
      aria-labelledby="agent-team-title"
      className={styles.section}
      id="equipe"
    >
      <div className={styles.heading}>
        <p className={styles.eyebrow}>Uma equipe de agentes para o serviço público</p>
        <h2 id="agent-team-title">O trabalho flui de uma equipe para outra.</h2>
        <p>
          Cada agente apoia uma etapa específica e prepara informações organizadas
          para que o servidor responsável revise e decida.
        </p>
      </div>

      <div className={styles.sceneFrame}>
        <div
          aria-label="Ilustração panorâmica de seis agentes coloridos trabalhando em etapas conectadas"
          className={styles.scene}
          role="img"
        >
          <span className={styles.flowLight} />
          <span className={styles.flowLight} />
          <span className={styles.flowLight} />
          <span className={styles.flowLight} />
          <span className={styles.flowLight} />

          <div
            className={styles.stationBeacon}
            style={{ left: selected.position }}
          >
            <span className={styles.beaconPulse} />
            <strong>{selected.name}</strong>
          </div>
        </div>
      </div>

      <div className={styles.agentList}>
        {agents.map((agent, index) => {
          const isSelected = index === selectedIndex;
          return (
            <button
              aria-pressed={isSelected}
              className={`${styles.agent} ${styles[agent.tone]} ${
                isSelected ? styles.agentActive : ""
              }`}
              key={agent.name}
              onClick={() => setSelectedIndex(index)}
              onMouseEnter={() => setSelectedIndex(index)}
              type="button"
            >
              <div className={styles.agentTop}>
                <span className={styles.roleTag}>{agent.role}</span>
                <span className={styles.status}>
                  <i /> ativo
                </span>
              </div>
              <h3>{agent.name}</h3>
              <p className={styles.task}>{agent.task}</p>
              <p className={styles.detail}>{agent.detail}</p>
            </button>
          );
        })}
      </div>

      <p className={styles.caption}>
        Ilustração conceitual · agentes de software apoiam o trabalho interno e
        não substituem a decisão nem a assinatura dos servidores públicos.
      </p>
    </section>
  );
}
