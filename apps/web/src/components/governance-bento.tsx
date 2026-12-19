import styles from "./governance-bento.module.css";

const policySteps = [
  "1. Finalidade",
  "2. Classificação",
  "3. Minimização LGPD",
  "4. Revisão humana",
  "5. Registro",
];

const providerTags = [
  "Sem lock-in",
  "Chaves no servidor",
  "Camada substituível",
  "Portabilidade",
  "PostgreSQL + pgvector",
  "API aberta",
];

export function GovernanceBento() {
  return (
    <section
      aria-labelledby="governance-title"
      className={styles.section}
      id="governanca"
    >
      <div className={styles.heading}>
        <p className={styles.eyebrow}>Arquitetura para o setor público</p>
        <h2 id="governance-title">
          Governança, rastreabilidade e controle desde o primeiro rascunho.
        </h2>
        <p>
          O desenho do Cotegov Agents parte dos princípios de segurança,
          transparência e supervisão humana previstos na documentação do projeto.
        </p>
      </div>

      <div className={styles.grid}>
        {/* Row 1 - Wide Left */}
        <article className={`${styles.card} ${styles.span7} ${styles.mint}`}>
          <span className={styles.kicker}>GOVERNANÇA PRÉ-EXECUÇÃO</span>
          <h3>Política e finalidade antes de chamar modelos ou ferramentas</h3>
          <p>
            Nenhuma requisição segue sem validar propósito, classificação de
            dados e limites de autonomia do escopo A0–A1.
          </p>
          <div aria-label="Etapas de política" className={styles.pillFlow}>
            {policySteps.map((step) => (
              <span className={styles.flowPill} key={step}>
                {step}
              </span>
            ))}
          </div>
        </article>

        {/* Row 1 - Right */}
        <article className={`${styles.card} ${styles.span5} ${styles.lavender}`}>
          <span className={styles.kicker}>PORTABILIDADE</span>
          <h3>Independência de provedor</h3>
          <p>
            Arquitetura planejada para trocar modelos sem prender dados,
            prompts ou histórico institucional a um único fornecedor.
          </p>
          <div className={styles.tagGrid}>
            {providerTags.map((tag) => (
              <span className={styles.miniTag} key={tag}>
                {tag}
              </span>
            ))}
          </div>
        </article>

        {/* Row 2 - Left */}
        <article className={`${styles.card} ${styles.span6} ${styles.blue}`}>
          <span className={styles.kicker}>FONTES RASTREÁVEIS</span>
          <h3>Citações e versões sempre à vista</h3>
          <p>
            Cada sugestão aponta o documento público de origem e sua versão,
            facilitando a conferência pela equipe técnica.
          </p>
          <div aria-hidden="true" className={styles.docFan}>
            <div className={`${styles.docCard} ${styles.docBack}`}>
              <small>LAI · ART. 31</small>
              <strong>Transparência e privacidade</strong>
            </div>
            <div className={`${styles.docCard} ${styles.docMid}`}>
              <small>PORTARIA · REF</small>
              <strong>Fluxo de atendimento</strong>
            </div>
            <div className={`${styles.docCard} ${styles.docFront}`}>
              <small>GUIA · v2.1</small>
              <strong>Triagem interna · Seção 3.2</strong>
            </div>
          </div>
        </article>

        {/* Row 2 - Right */}
        <article className={`${styles.card} ${styles.span6} ${styles.sand}`}>
          <span className={styles.kicker}>ACESSO MÍNIMO</span>
          <h3>Isolamento entre órgãos, unidades e ambientes</h3>
          <p>
            Separação lógica prevista por órgão e secretaria, evitando
            vazamento de contexto entre equipes distintas.
          </p>
          <div aria-hidden="true" className={styles.tenantBox}>
            <div className={styles.tenantUnit}>
              <span>Secretaria de Gestão</span>
              <small>Corpus e fila isolados</small>
            </div>
            <span className={styles.tenantLock}>ISOLADO</span>
            <div className={styles.tenantUnit}>
              <span>Outras unidades</span>
              <small>Sem acesso cruzado</small>
            </div>
          </div>
        </article>

        {/* Row 3 - Left */}
        <article className={`${styles.card} ${styles.span6} ${styles.amber}`}>
          <span className={styles.kicker}>FALHA SEGURA</span>
          <h3>Abstinência e retorno ao fluxo manual</h3>
          <p>
            Diante de fonte ausente, conflito normativo ou baixa confiança, o
            sistema não improvisa: sinaliza a dúvida e encaminha para análise
            manual.
          </p>
          <div className={styles.fallbackBanner}>
            <span className={styles.fallbackDot} />
            <div>
              <strong>Incerteza detectada</strong>
              <small>Encaminhado para conferência manual da equipe</small>
            </div>
          </div>
        </article>

        {/* Row 3 - Right */}
        <article className={`${styles.card} ${styles.span6} ${styles.darkCard}`}>
          <span className={styles.kickerDark}>TRILHA DE AUDITORIA</span>
          <h3>Evidências correlacionadas por execução</h3>
          <p>
            Registro estruturado de entradas, referências consultadas e decisão
            humana para reconstrução e prestação de contas.
          </p>
          <pre className={styles.auditLog}>
            <code>
{`trace_id : ctg-2026-0814-a1
scope    : A0-A1 (sugestão + rascunho)
source   : guia-atendimento-v2.1
review   : aprovado_por_servidor`}
            </code>
          </pre>
        </article>
      </div>

      <p className={styles.roadmapNote}>
        Nota de transparência: estes pilares guiam a arquitetura-alvo do projeto.
        Autenticação, recuperação documental real e auditoria persistida estão
        planejadas para as próximas fases do MVP.
      </p>
    </section>
  );
}
