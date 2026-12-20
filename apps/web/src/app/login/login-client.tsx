"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import styles from "./login.module.css";

type OidcConfig = {
  configured: boolean;
  providerName: string;
  issuerUrl: string;
  startUrl: string;
};

type DemoAccount = {
  email: string;
  name: string;
  initials: string;
  role: string;
  unit: string;
  permissions: string[];
};

const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    email: "joabe@cotegov.gov.br",
    name: "Joabe Oliveira",
    initials: "JO",
    role: "Administrador / Coordenação",
    unit: "Secretaria de Gestão Pública",
    permissions: [
      "review_drafts",
      "manage_workspace",
      "manage_connectors",
      "manage_settings",
      "view_metrics",
    ],
  },
  {
    email: "ana.paula@cotegov.gov.br",
    name: "Ana Paula Mendes",
    initials: "AP",
    role: "Pregoeira",
    unit: "Coordenação de Licitações",
    permissions: ["review_drafts", "manage_workspace", "view_metrics"],
  },
  {
    email: "carlos.silva@cotegov.gov.br",
    name: "Carlos Silva",
    initials: "CS",
    role: "Fiscal de Contratos",
    unit: "Gestão e Fiscalização Contratual",
    permissions: ["review_drafts", "manage_workspace", "view_metrics"],
  },
  {
    email: "marina.costa@cotegov.gov.br",
    name: "Marina Costa",
    initials: "MC",
    role: "Analista Financeira",
    unit: "Orçamento e Finanças",
    permissions: ["review_drafts", "view_metrics"],
  },
];

function getPermissionPill(permissions: string[]): {
  label: string;
  className: string;
} {
  if (permissions.includes("manage_settings")) {
    return {
      label: "Admin · Acesso total",
      className: styles.pillAdmin,
    };
  }
  if (permissions.includes("manage_workspace")) {
    return {
      label: "Operacional · Unidade",
      className: styles.pillOperational,
    };
  }
  return {
    label: "Consulta · Revisão",
    className: styles.pillViewer,
  };
}

export function LoginClient() {
  const router = useRouter();
  const [email, setEmail] = useState("joabe@cotegov.gov.br");
  const [password, setPassword] = useState("cotegov123");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [oidcConfig, setOidcConfig] = useState<OidcConfig | null>(null);
  const [accounts, setAccounts] = useState<DemoAccount[]>(DEMO_ACCOUNTS);

  useEffect(() => {
    let cancelled = false;

    fetch("/api/auth/oidc/config", { cache: "no-store" })
      .then((resp) => (resp.ok ? resp.json() : null))
      .then((data: OidcConfig | null) => {
        if (!cancelled && data && typeof data.configured === "boolean") {
          setOidcConfig(data);
        }
      })
      .catch(() => {
        // Fallback to unconfigured state if API is offline
      });

    fetch("/api/auth/accounts", { cache: "no-store" })
      .then((resp) => (resp.ok ? resp.json() : null))
      .then((data: { accounts?: DemoAccount[] } | null) => {
        if (
          !cancelled &&
          data &&
          Array.isArray(data.accounts) &&
          data.accounts.length > 0
        ) {
          setAccounts(data.accounts);
        }
      })
      .catch(() => {
        // Keep local prototype fallback accounts
      });

    return () => {
      cancelled = true;
    };
  }, []);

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

  const providerName =
    oidcConfig?.providerName || "SSO Institucional (Gov.br / Keycloak)";
  const oidcConfigured = Boolean(oidcConfig?.configured);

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

        <section
          aria-label="Acesso Institucional (SSO / OIDC)"
          className={styles.ssoSection}
        >
          <div className={styles.ssoHeader}>
            <span className={styles.ssoTitle}>
              Acesso Institucional (SSO / OIDC)
            </span>
            <span
              className={
                oidcConfigured ? styles.ssoBadgeReady : styles.ssoBadgePending
              }
            >
              {oidcConfigured
                ? "Provedor ativo"
                : "SSO aguardando configuração (.env)"}
            </span>
          </div>

          {oidcConfigured ? (
            <a
              className={styles.ssoBtn}
              href={oidcConfig?.startUrl || "/api/auth/oidc/start"}
            >
              Entrar com {providerName}
            </a>
          ) : (
            <>
              <button className={styles.ssoBtnDisabled} disabled type="button">
                Entrar com {providerName}
              </button>
              <p className={styles.ssoHint}>
                Pronto para integração OIDC com Keycloak, Microsoft Entra ID ou
                Gov.br. Configure <code>OIDC_ISSUER_URL</code> e{" "}
                <code>OIDC_CLIENT_ID</code> no <code>.env</code> para ativar.
              </p>
            </>
          )}
        </section>

        <div className={styles.divider}>
          <span>ou acesse com conta local de protótipo</span>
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
            {accounts.map((acc) => {
              const pill = getPermissionPill(acc.permissions || []);
              return (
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
                  <div className={styles.demoInfo}>
                    <div className={styles.demoNameRow}>
                      <strong>{acc.name}</strong>
                      <span
                        className={`${styles.permPill} ${pill.className}`}
                      >
                        {pill.label}
                      </span>
                    </div>
                    <span className={styles.demoSub}>
                      {acc.role} · {acc.unit}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </main>
  );
}
