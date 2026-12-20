"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import styles from "./login.module.css";

const DEMO_ACCOUNTS = [
  {
    email: "joabe@cotegov.gov.br",
    name: "Joabe Oliveira",
    initials: "JO",
    role: "Coordenação",
    unit: "Secretaria de Gestão Pública",
  },
  {
    email: "ana.paula@cotegov.gov.br",
    name: "Ana Paula Mendes",
    initials: "AP",
    role: "Pregoeira",
    unit: "Coordenação de Licitações",
  },
  {
    email: "carlos.silva@cotegov.gov.br",
    name: "Carlos Silva",
    initials: "CS",
    role: "Fiscal de Contratos",
    unit: "Gestão Contratual",
  },
  {
    email: "marina.costa@cotegov.gov.br",
    name: "Marina Costa",
    initials: "MC",
    role: "Analista Financeira",
    unit: "Orçamento e Finanças",
  },
];

export function LoginClient() {
  const router = useRouter();
  const [email, setEmail] = useState("joabe@cotegov.gov.br");
  const [password, setPassword] = useState("cotegov123");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function doLogin(targetEmail: string, targetPassword: string) {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: targetEmail.trim(),
          password: targetPassword,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setError(data.detail || "Não foi possível iniciar sessão.");
        return;
      }
      router.push("/bots");
      router.refresh();
    } catch {
      setError(
        "API FastAPI indisponível em localhost:8000. Inicie o backend para autenticar a sessão."
      );
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void doLogin(email, password);
  }

  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <div className={styles.topRow}>
          <Link className={styles.backLink} href="/bots">
            ← Voltar ao Hub
          </Link>
          <span className={styles.badge}>Nível A0 · Sessão Local</span>
        </div>

        <div className={styles.brandBlock}>
          <div className={styles.shieldIcon}>
            <svg fill="none" height="20" viewBox="0 0 24 24" width="20">
              <path
                d="M12 2.5 4.5 5.8v5.8c0 4.8 3.2 9 7.5 10.2 4.3-1.2 7.5-5.4 7.5-10.2V5.8L12 2.5Z"
                stroke="currentColor"
                strokeLinejoin="round"
                strokeWidth="2"
              />
              <circle cx="12" cy="11.5" fill="currentColor" r="2.5" />
            </svg>
          </div>
          <h1>Entrar no Cotegov Agents</h1>
          <p>
            Identifique o servidor responsável para registrar aprovações humanas
            e eventos na Trilha de Auditoria.
          </p>
        </div>

        <form className={styles.form} onSubmit={handleSubmit}>
          <label className={styles.field}>
            E-mail institucional
            <input
              autoComplete="email"
              onChange={(e) => setEmail(e.target.value)}
              placeholder="servidor@cotegov.gov.br"
              required
              type="email"
              value={email}
            />
          </label>

          <label className={styles.field}>
            Senha (ambiente local)
            <input
              autoComplete="current-password"
              onChange={(e) => setPassword(e.target.value)}
              required
              type="password"
              value={password}
            />
          </label>

          {error ? <div className={styles.errorBox}>{error}</div> : null}

          <button className={styles.submitBtn} disabled={loading} type="submit">
            {loading ? "Entrando..." : "Entrar no hub"}
          </button>
        </form>

        <div className={styles.demoSection}>
          <span className={styles.demoLabel}>
            ACESSO RÁPIDO · CONTAS DE PROTÓTIPO (SENHA: cotegov123)
          </span>
          <div className={styles.demoGrid}>
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                className={styles.demoBtn}
                disabled={loading}
                key={acc.email}
                onClick={() => {
                  setEmail(acc.email);
                  setPassword("cotegov123");
                  void doLogin(acc.email, "cotegov123");
                }}
                type="button"
              >
                <span className={styles.avatar}>{acc.initials}</span>
                <div>
                  <strong>{acc.name}</strong>
                  <span>
                    {acc.role} · {acc.unit}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
