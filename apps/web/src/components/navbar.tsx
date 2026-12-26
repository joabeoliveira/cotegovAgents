"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import styles from "./navbar.module.css";

const navItems = [
  { href: "/#recursos", label: "Recursos" },
  { href: "/#equipe", label: "Equipe" },
  { href: "/#governanca", label: "Governança" },
  { href: "/#demonstracao", label: "Demonstração" },
  { href: "/#duvidas", label: "Dúvidas" },
];

type Theme = "light" | "dark";

const THEME_EVENT = "cotegov-theme-change";

function subscribeTheme(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(THEME_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(THEME_EVENT, onStoreChange);
  };
}

function getThemeSnapshot(): Theme {
  const saved = window.localStorage.getItem("cotegov-theme");
  return saved === "dark" ? "dark" : "light";
}

function getServerThemeSnapshot(): Theme {
  return "light";
}

export function Navbar() {
  const theme = useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    getServerThemeSnapshot
  );
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  function toggleTheme() {
    const next: Theme = theme === "light" ? "dark" : "light";
    window.localStorage.setItem("cotegov-theme", next);
    document.documentElement.dataset.theme = next;
    window.dispatchEvent(new Event(THEME_EVENT));
  }

  return (
    <header className={styles.wrapper}>
      <div className={styles.inner}>
        <Link aria-label="Cotegov Agents, início" className={styles.brand} href="/">
          <span aria-hidden="true" className={styles.brandMark}>
            <svg fill="none" height="18" viewBox="0 0 24 24" width="18">
              <path
                d="M12 2.5L4.5 5.8V11.6C4.5 16.4 7.7 20.6 12 21.8C16.3 20.6 19.5 16.4 19.5 11.6V5.8L12 2.5Z"
                stroke="currentColor"
                strokeLinejoin="round"
                strokeWidth="2.1"
              />
              <circle cx="12" cy="11.5" fill="currentColor" r="2.6" />
            </svg>
          </span>
          <span className={styles.brandText}>
            Cotegov <b>Agents</b>
          </span>
        </Link>

        <nav aria-label="Navegação principal" className={styles.nav}>
          {navItems.map((item) => (
            <Link className={styles.navLink} href={item.href} key={item.href}>
              {item.label}
            </Link>
          ))}
        </nav>

        <div className={styles.tools}>
          <button
            aria-label={
              theme === "light" ? "Ativar modo escuro" : "Ativar modo claro"
            }
            className={styles.iconButton}
            onClick={toggleTheme}
            title={theme === "light" ? "Ativar modo escuro" : "Ativar modo claro"}
            type="button"
          >
            {theme === "light" ? (
              <svg aria-hidden="true" fill="none" height="17" viewBox="0 0 24 24" width="17">
                <path
                  d="M20.4 14.5A8.5 8.5 0 0 1 9.5 3.6a8.5 8.5 0 1 0 10.9 10.9Z"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                />
              </svg>
            ) : (
              <svg aria-hidden="true" fill="none" height="17" viewBox="0 0 24 24" width="17">
                <circle cx="12" cy="12" r="4.2" stroke="currentColor" strokeWidth="2" />
                <path
                  d="M12 2.5v2.2M12 19.3v2.2M4.7 4.7l1.6 1.6M17.7 17.7l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.7 19.3l1.6-1.6M17.7 6.3l1.6-1.6"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeWidth="2"
                />
              </svg>
            )}
          </button>

          <Link className={styles.cta} href="/bots">
            <span>Interface dos Agentes</span>
            <span aria-hidden="true" className={styles.ctaArrow}>↗</span>
          </Link>

          <button
            aria-controls="mobile-nav"
            aria-expanded={menuOpen}
            aria-label={menuOpen ? "Fechar menu" : "Abrir menu"}
            className={`${styles.iconButton} ${styles.menuToggle}`}
            onClick={() => setMenuOpen((prev) => !prev)}
            type="button"
          >
            <svg aria-hidden="true" fill="none" height="18" viewBox="0 0 24 24" width="18">
              {menuOpen ? (
                <path
                  d="M6 6l12 12M18 6L6 18"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeWidth="2.1"
                />
              ) : (
                <path
                  d="M4 7h16M4 12h16M4 17h16"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeWidth="2.1"
                />
              )}
            </svg>
          </button>
        </div>
      </div>

      {menuOpen ? (
        <nav aria-label="Navegação móvel" className={styles.mobileDrawer} id="mobile-nav">
          {navItems.map((item) => (
            <Link
              className={styles.mobileLink}
              href={item.href}
              key={item.href}
              onClick={() => setMenuOpen(false)}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      ) : null}
    </header>
  );
}
