"use client";

import { useState } from "react";
import styles from "./product-preview.module.css";

type ChannelId = "triagem" | "normas" | "minutas";

const channels: Record<
  ChannelId,
  {
    name: string;
    badge: string;
    role: string;
    userPrompt: string;
    agentReply: string;
    cards: Array<{ tag: string; title: string; meta: string; status: string }>;
  }
> = {
  triagem: {
    name: "Agente de Triagem",
    badge: "A0 · Leitura e sugestão",
    role: "TRIAGEM INTERNA",
    userPrompt:
      "Classifique esta solicitação da unidade de atendimento e sugira a fila mais provável com base nas orientações internas.",
    agentReply:
      "Entrada organizada. Identifiquei indício de lentidão em estações de trabalho e preparei três itens para conferência humana:",
    cards: [
      {
        tag: "CLASSIFICAÇÃO",
        title: "Suporte de tecnologia",
        meta: "Fila sugerida: Suporte Técnico",
        status: "Confiança alta · exemplo",
      },
      {
        tag: "FONTE CITADA",
        title: "Guia de Atendimento v2.1",
        meta: "Seção 3.2 · Chamados de TI",
        status: "Referência pública",
      },
      {
        tag: "PRÓXIMO PASSO",
        title: "Minuta de encaminhamento",
        meta: "Aguardando revisão do servidor",
        status: "Editável",
      },
    ],
  },
  normas: {
    name: "Agente de Normas",
    badge: "Fontes versionadas",
    role: "CONSULTA NORMATIVA",
    userPrompt:
      "Quais orientações públicas definem os prazos de resposta para solicitações internas de manutenção predial?",
    agentReply:
      "Localizei duas referências catalogadas no corpus demonstrativo. Nenhuma decisão automática é tomada sem validação da equipe:",
    cards: [
      {
        tag: "ORIENTAÇÃO",
        title: "Fluxo de Manutenção",
        meta: "Prioridade por impacto no atendimento",
        status: "Trecho destacado",
      },
      {
        tag: "CONFORMIDADE",
        title: "LAI & LGPD · Minimização",
        meta: "Sem dados pessoais no exemplo",
        status: "Verificado",
      },
      {
        tag: "ABSTINÊNCIA",
        title: "Lacuna sinalizada",
        meta: "Se faltar fonte, vai para manual",
        status: "Falha segura",
      },
    ],
  },
  minutas: {
    name: "Agente de Minutas",
    badge: "Revisão obrigatória",
    role: "PREPARAÇÃO DE RASCUNHO",
    userPrompt:
      "Prepare um despacho curto encaminhando a demanda de equipamentos lentos para a equipe de infraestrutura.",
    agentReply:
      "Rascunho pronto em formato editável. Nenhum envio ou protocolo é feito pelo agente — a equipe decide se aprova, edita ou descarta:",
    cards: [
      {
        tag: "MINUTA",
        title: "Despacho interno #042",
        meta: "Tom institucional objetivo",
        status: "Pronto p/ edição",
      },
      {
        tag: "REVISÃO",
        title: "Assinatura humana",
        meta: "Responsável: Gestão Pública",
        status: "Pendente",
      },
      {
        tag: "AUDITORIA",
        title: "Trilha da execução",
        meta: "ID: sim-2026-0814-a1",
        status: "Rastreável",
      },
    ],
  },
};

export function ProductPreview() {
  const [activeChannel, setActiveChannel] = useState<ChannelId>("triagem");
  const [approvalState, setApprovalState] = useState<
    "pending" | "approved" | "revision"
  >("pending");

  const current = channels[activeChannel];

  return (
    <section aria-label="Prévia interativa do console Cotegov Agents" className={styles.stage}>
      <div className={styles.frameWrap}>
        {/* Floating Notification 1: Top-Left */}
        <aside aria-label="Notificação de rotina" className={`${styles.floatCard} ${styles.floatTopLeft}`}>
          <span className={styles.floatHeader}>
            <i className={`${styles.dot} ${styles.dotGood}`} />
            <span>Triagem concluída</span>
            <time className={styles.monoTime}>08:14</time>
          </span>
          <p>Resumo estruturado e 2 referências públicas anexadas para conferência.</p>
        </aside>

        {/* Floating Notification 2: Top-Right (Interactive Human Approval!) */}
        <aside
          aria-label="Solicitação de revisão humana"
          className={`${styles.floatCard} ${styles.floatTopRight}`}
        >
          <span className={styles.floatHeader}>
            <i className={`${styles.dot} ${styles.dotWarn}`} />
            <span>Agente de Minutas pede revisão</span>
          </span>
          <p>
            {approvalState === "pending"
              ? "Liberar rascunho de encaminhamento para a fila de Suporte Técnico?"
              : approvalState === "approved"
                ? "Rascunho aprovado na simulação. Pronto para uso manual pela equipe."
                : "Ajuste solicitado. O rascunho voltou para edição humana."}
          </p>
          <div aria-live="polite" className={styles.floatActions}>
            {approvalState === "pending" ? (
              <>
                <button
                  className={styles.approveBtn}
                  onClick={() => setApprovalState("approved")}
                  type="button"
                >
                  Aprovar rascunho
                </button>
                <button
                  className={styles.secondaryBtn}
                  onClick={() => setApprovalState("revision")}
                  type="button"
                >
                  Pedir ajuste
                </button>
              </>
            ) : (
              <button
                className={styles.resetBtn}
                onClick={() => setApprovalState("pending")}
                type="button"
              >
                ↺ Simular novamente
              </button>
            )}
          </div>
        </aside>

        {/* Main Thick-Bezel Dark Workspace Window */}
        <div className={styles.window}>
          <div className={styles.windowTop}>
            <div aria-hidden="true" className={styles.windowDots}>
              <span />
              <span />
              <span />
            </div>
            <div className={styles.windowTitle}>
              <span>Cotegov Workspace</span>
              <span className={styles.windowDivider}>/</span>
              <span className={styles.windowSub}>
                Secretaria de Gestão Pública · simulação
              </span>
            </div>
            <span className={styles.scopePill}>
              <i /> Escopo A0–A1 · Revisão humana
            </span>
          </div>

          <div className={styles.windowBody}>
            <aside aria-label="Agentes disponíveis na prévia" className={styles.sidebar}>
              <div className={styles.sidebarGroup}>
                <p className={styles.sidebarLabel}>AGENTES DO PROJETO</p>
                {(
                  [
                    { id: "triagem", label: "Triagem", icon: "↗" },
                    { id: "normas", label: "Normas", icon: "⌕" },
                    { id: "minutas", label: "Minutas", icon: "✳" },
                  ] as const
                ).map((item) => (
                  <button
                    aria-pressed={activeChannel === item.id}
                    className={`${styles.sidebarItem} ${
                      activeChannel === item.id ? styles.sidebarItemActive : ""
                    }`}
                    key={item.id}
                    onClick={() => setActiveChannel(item.id)}
                    type="button"
                  >
                    <span aria-hidden="true" className={styles.sidebarIcon}>
                      {item.icon}
                    </span>
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>

              <div className={styles.sidebarGroup}>
                <p className={styles.sidebarLabel}>FILAS DE EXEMPLO</p>
                <div className={styles.channelTag}># gestao-publica</div>
                <div className={styles.channelTag}># suporte-tecnico</div>
                <div className={styles.channelTag}># contratos-prazos</div>
              </div>
            </aside>

            <div className={styles.consoleMain}>
              <div className={styles.consoleHeader}>
                <div>
                  <strong>{current.name}</strong>
                  <span className={styles.consoleBadge}>{current.badge}</span>
                </div>
                <span className={styles.consoleMode}>Dados fictícios</span>
              </div>

              <div className={styles.chatArea} key={activeChannel}>
                <div className={styles.userBubble}>
                  <span className={styles.userAvatar}>GP</span>
                  <p>{current.userPrompt}</p>
                </div>

                <div className={styles.agentReply}>
                  <span aria-hidden="true" className={styles.agentAvatar}>
                    ✳
                  </span>
                  <div className={styles.agentContent}>
                    <span className={styles.agentRole}>{current.role}</span>
                    <p>{current.agentReply}</p>

                    <div className={styles.miniGrid}>
                      {current.cards.map((card) => (
                        <div className={styles.miniCard} key={card.title}>
                          <span className={styles.miniTag}>{card.tag}</span>
                          <strong>{card.title}</strong>
                          <small>{card.meta}</small>
                          <span className={styles.miniStatus}>{card.status}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className={styles.composer}>
                <span>
                  Clique nos agentes à esquerda ou teste o protótipo interativo abaixo...
                </span>
                <a className={styles.composerBtn} href="#demonstracao">
                  Testar ↗
                </a>
              </div>
            </div>
          </div>
        </div>

        {/* Floating Notification 3: Bottom-Left */}
        <aside aria-label="Fonte rastreada" className={`${styles.floatCard} ${styles.floatBottomLeft}`}>
          <span className={styles.floatHeader}>
            <i className={`${styles.dot} ${styles.dotViolet}`} />
            <span>Fonte rastreada</span>
          </span>
          <p>
            <code className={styles.inlineCode}>guia-atendimento-v2.1</code> vinculada à
            sugestão com versão visível.
          </p>
        </aside>

        {/* Floating Notification 4: Bottom-Right */}
        <aside aria-label="Isolamento por unidade" className={`${styles.floatCard} ${styles.floatBottomRight}`}>
          <span className={styles.floatHeader}>
            <i className={`${styles.dot} ${styles.dotGood}`} />
            <span>Operação segura</span>
          </span>
          <p>Isolamento por unidade e nenhuma escrita automática em sistemas externos.</p>
        </aside>
      </div>
    </section>
  );
}
