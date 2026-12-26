"use client";

import { RefObject, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { INITIAL_QUEUE_TICKETS, QueueTicket } from "@/lib/queues-data";
import styles from "./notification-popover.module.css";

export interface NotificationDraftItem {
  id: string;
  title: string;
  botName: string;
  targetQueue: string;
  createdAt: string;
}

export interface KillSwitchInfo {
  paused: boolean;
  reason?: string;
  updatedAt?: string;
  updatedBy?: string;
}

interface NotificationPopoverProps {
  open: boolean;
  anchorRef?: RefObject<HTMLDivElement | null>;
  pendingDrafts: NotificationDraftItem[];
  readDraftIds: ReadonlySet<string>;
  killSwitch: KillSwitchInfo | null;
  onKillSwitchUpdate?: (info: KillSwitchInfo) => void;
  onMarkAllRead: () => void;
  onSelectDraft: (draftId: string) => void;
  onOpenQueues: () => void;
  onOpenAllWaiting: () => void;
  onClose: () => void;
}

function getSlaBadge(waitMinutes: number): {
  label: string;
  variant: "breach" | "warn" | "high";
} {
  if (waitMinutes >= 120) {
    return { label: "SLA estourado", variant: "breach" };
  }
  if (waitMinutes >= 84) {
    return { label: "SLA em atenção", variant: "warn" };
  }
  return { label: "Alta prioridade", variant: "high" };
}

export function NotificationPopover({
  open,
  anchorRef,
  pendingDrafts,
  readDraftIds,
  killSwitch,
  onKillSwitchUpdate,
  onMarkAllRead,
  onSelectDraft,
  onOpenQueues,
  onOpenAllWaiting,
  onClose,
}: NotificationPopoverProps) {
  const [tickets, setTickets] = useState<QueueTicket[]>(
    () => INITIAL_QUEUE_TICKETS
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    fetch("/api/workspace/tickets", { cache: "no-store" })
      .then(async (resp) => {
        if (cancelled || !resp.ok) return;
        const data = (await resp.json()) as { tickets?: QueueTicket[] };
        if (cancelled || !Array.isArray(data.tickets)) return;
        if (data.tickets.length > 0) {
          setTickets(data.tickets);
        }
      })
      .catch(() => {});

    fetch("/api/bots/kill-switch", { cache: "no-store" })
      .then(async (resp) => {
        if (cancelled || !resp.ok) return;
        const data = (await resp.json()) as Partial<KillSwitchInfo>;
        if (cancelled || !data) return;
        const next: KillSwitchInfo = {
          paused: Boolean(data.paused),
          reason: typeof data.reason === "string" ? data.reason : "",
          updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : "",
          updatedBy: typeof data.updatedBy === "string" ? data.updatedBy : "",
        };
        onKillSwitchUpdate?.(next);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [open, onKillSwitchUpdate]);

  useEffect(() => {
    if (!open) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }

    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node | null;
      if (anchorRef?.current && target && anchorRef.current.contains(target)) {
        return;
      }
      onClose();
    }

    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handlePointerDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handlePointerDown);
    };
  }, [open, anchorRef, onClose]);

  const visibleDrafts = useMemo(
    () => pendingDrafts.slice(0, 5),
    [pendingDrafts]
  );

  const highPriorityTickets = useMemo(() => {
    return tickets
      .filter(
        (t) =>
          t.priority === "Alta" &&
          (t.status === "aguardando" || t.status === "esclarecimento")
      )
      .sort((a, b) => b.waitMinutes - a.waitMinutes)
      .slice(0, 4);
  }, [tickets]);

  const unreadDraftCount = useMemo(
    () => pendingDrafts.filter((d) => !readDraftIds.has(d.id)).length,
    [pendingDrafts, readDraftIds]
  );

  const killSwitchPaused = Boolean(killSwitch?.paused);
  const unreadTotal = unreadDraftCount + (killSwitchPaused ? 1 : 0);

  if (!open) return null;

  return (
    <div
      aria-label="Central de Notificações"
      className={styles.popover}
      role="dialog"
    >
      <div className={styles.header}>
        <div className={styles.headerTitleGroup}>
          <h2 className={styles.headerTitle}>Central de Notificações</h2>
          <span
            className={`${styles.unreadPill} ${
              unreadTotal === 0 ? styles.unreadPillZero : ""
            }`}
          >
            {unreadTotal}
          </span>
        </div>
        <button
          className={styles.markReadBtn}
          disabled={unreadDraftCount === 0}
          onClick={onMarkAllRead}
          type="button"
        >
          Marcar como lidas
        </button>
      </div>

      <div className={styles.body}>
        {killSwitchPaused ? (
          <div className={styles.killSwitchBanner} role="alert">
            <div className={styles.killSwitchTop}>
              <svg
                aria-hidden="true"
                fill="none"
                height="15"
                viewBox="0 0 24 24"
                width="15"
              >
                <path
                  d="M12 9v4m0 4h.01M10.3 3.9 2.6 17.5a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.9"
                />
              </svg>
              <span>Pausa de Emergência da IA ativa · Agentes pausados</span>
            </div>
            {killSwitch?.reason ? (
              <p className={styles.killSwitchReason}>{killSwitch.reason}</p>
            ) : (
              <p className={styles.killSwitchReason}>
                As gerações automáticas estão temporariamente suspensas pela governança.
              </p>
            )}
            <Link
              className={styles.killSwitchLink}
              href="/configuracoes"
              onClick={onClose}
            >
              Abrir Configurações de Governança →
            </Link>
          </div>
        ) : null}

        <section className={styles.section}>
          <div className={styles.sectionHeader}>
            <span className={styles.sectionTitle}>
              Rascunhos pendentes (Aguardando você)
            </span>
            <span className={styles.sectionCount}>{pendingDrafts.length}</span>
          </div>

          {visibleDrafts.length === 0 ? (
            <div className={styles.emptyState}>
              Nenhum rascunho pendente de revisão humana.
            </div>
          ) : (
            <div className={styles.list}>
              {visibleDrafts.map((draft) => {
                const isUnread = !readDraftIds.has(draft.id);
                return (
                  <button
                    className={styles.itemBtn}
                    key={draft.id}
                    onClick={() => onSelectDraft(draft.id)}
                    type="button"
                  >
                    <div className={styles.itemTopRow}>
                      <span className={styles.itemTitleWrap}>
                        {isUnread ? <span className={styles.unreadDot} /> : null}
                        <span className={styles.itemTitle}>{draft.title}</span>
                      </span>
                      <span className={styles.itemTime}>{draft.createdAt}</span>
                    </div>
                    <div className={styles.itemMeta}>
                      <span className={styles.botTag}>{draft.botName}</span>
                      <span>{draft.targetQueue}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHeader}>
            <span className={styles.sectionTitle}>Alertas de SLA nas Filas</span>
            <span className={styles.sectionCount}>
              {highPriorityTickets.length}
            </span>
          </div>

          {highPriorityTickets.length === 0 ? (
            <div className={styles.emptyState}>
              Sem chamados de alta prioridade aguardando nas filas.
            </div>
          ) : (
            <div className={styles.list}>
              {highPriorityTickets.map((ticket) => {
                const sla = getSlaBadge(ticket.waitMinutes);
                const badgeClass =
                  sla.variant === "breach"
                    ? styles.slaBadgeBreach
                    : sla.variant === "warn"
                      ? styles.slaBadgeWarn
                      : styles.slaBadgeHigh;
                return (
                  <button
                    className={styles.itemBtn}
                    key={ticket.id}
                    onClick={onOpenQueues}
                    type="button"
                  >
                    <div className={styles.itemTopRow}>
                      <span className={styles.itemTitle}>{ticket.title}</span>
                      <span className={badgeClass}>{sla.label}</span>
                    </div>
                    <div className={styles.itemMeta}>
                      <span>{ticket.protocol}</span>
                      <span>·</span>
                      <span>{ticket.unit}</span>
                      <span>·</span>
                      <span>{ticket.waitLabel}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <div className={styles.footer}>
        <button
          className={styles.footerLinkBtn}
          onClick={onOpenAllWaiting}
          type="button"
        >
          Ver todos em Aguardando você →
        </button>
      </div>
    </div>
  );
}
