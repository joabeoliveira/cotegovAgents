import styles from "./faq-section.module.css";

const faqs = [
  {
    q: "O Cotegov Agents já está pronto para uso em produção em um órgão público?",
    a: "Ainda não. O repositório está na fase de fundação técnica e protótipo demonstrativo. A página inicial permite explorar a interface e testar um fluxo local de triagem com dados fictícios; autenticação, recuperação documental real e auditoria persistida estão planejadas para as fases seguintes do MVP.",
  },
  {
    q: "Os agentes podem enviar ofícios, protocolar ou tomar decisões sozinhos?",
    a: "Não. O escopo inicial (A0–A1) limita a atuação à leitura, síntese, sugestão de classificação e preparação de rascunhos editáveis. Toda saída exige conferência e decisão humana, e não há escrita automática em sistemas externos.",
  },
  {
    q: "Como o projeto trata privacidade, LGPD e Lei de Acesso à Informação (LAI)?",
    a: "Os testes e demonstrações utilizam exclusivamente solicitações sintéticas e orientações públicas. Na arquitetura-alvo, política, finalidade, classificação e minimização de dados são verificadas antes de chamadas a modelos ou ferramentas.",
  },
  {
    q: "A demonstração de triagem desta página envia meus dados para algum servidor?",
    a: "Não. A demonstração local funciona 100% no navegador com regras ilustrativas de palavras-chave, sem modelo de IA conectado e sem salvar nenhum texto digitado.",
  },
  {
    q: "Qual é a stack técnica utilizada na fundação do projeto?",
    a: "O frontend usa Next.js com TypeScript, a API usa FastAPI em Python e o banco local usa PostgreSQL com extensão pgvector, tudo empacotado para execução local com Docker Compose.",
  },
];

export function FaqSection() {
  return (
    <section
      aria-labelledby="faq-title"
      className={styles.section}
      id="duvidas"
    >
      <div className={styles.intro}>
        <p className={styles.eyebrow}>Perguntas frequentes</p>
        <h2 id="faq-title">Transparência sobre o que já existe e o que vem a seguir.</h2>
        <p>
          Respostas diretas sobre o estágio atual do protótipo, limites de
          autonomia dos agentes e cuidados com dados públicos.
        </p>
        <a className={styles.ctaLink} href="#demonstracao">
          Voltar à demonstração →
        </a>
      </div>

      <div className={styles.list}>
        {faqs.map((item, index) => (
          <details
            className={styles.item}
            key={item.q}
            open={index === 0}
          >
            <summary className={styles.summary}>
              <span>{item.q}</span>
              <span aria-hidden="true" className={styles.plus} />
            </summary>
            <p className={styles.answer}>{item.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
