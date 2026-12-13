"use client";

import { useState } from "react";
import styles from "./api-status.module.css";

type ApiStatus = "idle" | "checking" | "ready" | "unavailable";

const statusMessages: Record<ApiStatus, string> = {
  idle: "Ainda não verificado",
  checking: "Verificando API e banco de dados...",
  ready: "API e banco de dados disponíveis",
  unavailable: "API ou banco de dados indisponível",
};

export function ApiStatusCheck() {
  const [status, setStatus] = useState<ApiStatus>("idle");

  async function checkApi() {
    setStatus("checking");

    try {
      const response = await fetch("/api/health", { cache: "no-store" });
      setStatus(response.ok ? "ready" : "unavailable");
    } catch (error) {
      console.error("API health check failed", error);
      setStatus("unavailable");
    }
  }

  return (
    <div className={styles.check}>
      <button
        className={styles.button}
        disabled={status === "checking"}
        onClick={checkApi}
        type="button"
      >
        {status === "checking" ? "Verificando..." : "Verificar serviços"}
      </button>
      <p aria-live="polite" className={styles.message} role="status">
        {statusMessages[status]}
      </p>
    </div>
  );
}
