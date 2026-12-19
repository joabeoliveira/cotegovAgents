"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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

const LOOP_START_SECONDS = 0.22;
const HANDOFF_LEAD_SECONDS = 0.24;
const CROSSFADE_MS = 200;

export function AgentTeam() {
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [videoReady, setVideoReady] = useState(false);
  const [activeSlot, setActiveSlot] = useState<0 | 1>(0);
  const [prevSlot, setPrevSlot] = useState<0 | 1 | null>(null);
  const videoRefs = useRef<[HTMLVideoElement | null, HTMLVideoElement | null]>([
    null,
    null,
  ]);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const activeSlotRef = useRef<0 | 1>(0);
  const swappingRef = useRef(false);
  const cleanupTimerRef = useRef<number | null>(null);
  const selected = agents[selectedIndex];

  const clearCleanupTimer = useCallback(() => {
    if (cleanupTimerRef.current !== null) {
      window.clearTimeout(cleanupTimerRef.current);
      cleanupTimerRef.current = null;
    }
  }, []);

  const swapToNextVideo = useCallback(() => {
    if (swappingRef.current) return;
    const currentIndex = activeSlotRef.current;
    const nextIndex: 0 | 1 = currentIndex === 0 ? 1 : 0;
    const currentVideo = videoRefs.current[currentIndex];
    const nextVideo = videoRefs.current[nextIndex];
    if (!currentVideo || !nextVideo) return;

    swappingRef.current = true;
    clearCleanupTimer();

    if (nextVideo.currentTime < LOOP_START_SECONDS - 0.05) {
      nextVideo.currentTime = LOOP_START_SECONDS;
    }

    void nextVideo.play().catch(() => {});

    activeSlotRef.current = nextIndex;
    setPrevSlot(currentIndex);
    setActiveSlot(nextIndex);

    cleanupTimerRef.current = window.setTimeout(() => {
      currentVideo.pause();
      currentVideo.currentTime = LOOP_START_SECONDS;
      setPrevSlot(null);
      swappingRef.current = false;
      cleanupTimerRef.current = null;
    }, CROSSFADE_MS + 30);
  }, [clearCleanupTimer]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;

    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    if (prefersReduced) {
      videoRefs.current[0]?.pause();
      videoRefs.current[1]?.pause();
      return;
    }

    let rafId = 0;

    const tick = () => {
      const active = videoRefs.current[activeSlotRef.current];
      if (
        active &&
        !active.paused &&
        Number.isFinite(active.duration) &&
        active.duration > 0 &&
        active.currentTime >= active.duration - HANDOFF_LEAD_SECONDS
      ) {
        swapToNextVideo();
      }
      rafId = window.requestAnimationFrame(tick);
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        const active = videoRefs.current[activeSlotRef.current];
        if (!active) return;

        if (entry.isIntersecting) {
          void active.play().catch(() => {
            // Autoplay fallback handled silently; poster remains visible.
          });
          if (!rafId) {
            rafId = window.requestAnimationFrame(tick);
          }
        } else {
          clearCleanupTimer();
          swappingRef.current = false;
          setPrevSlot(null);
          videoRefs.current[0]?.pause();
          videoRefs.current[1]?.pause();
          if (rafId) {
            window.cancelAnimationFrame(rafId);
            rafId = 0;
          }
        }
      },
      { threshold: 0.25 }
    );

    observer.observe(frame);
    return () => {
      observer.disconnect();
      clearCleanupTimer();
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [clearCleanupTimer, swapToNextVideo]);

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

      <div className={styles.sceneFrame} ref={frameRef}>
        <div className={`${styles.scene} ${styles.sceneVideoStage}`}>
          {([0, 1] as const).map((slot) => {
            const isActive = activeSlot === slot;
            const isPrevious = prevSlot === slot;
            return (
              <video
                aria-hidden={!isActive}
                aria-label={
                  isActive
                    ? "Animação em loop de agentes de massinha trabalhando em estações conectadas do Cotegov Agents"
                    : undefined
                }
                autoPlay={slot === 0}
                className={`${styles.sceneVideo} ${
                  videoReady && isActive ? styles.sceneVideoActive : ""
                } ${videoReady && isPrevious ? styles.sceneVideoPrev : ""}`}
                disablePictureInPicture
                key={slot}
                muted
                onCanPlay={() => {
                  if (slot === 0) setVideoReady(true);
                }}
                onEnded={() => {
                  if (activeSlotRef.current === slot) {
                    swapToNextVideo();
                  }
                }}
                onLoadedMetadata={(event) => {
                  if (slot === 1) {
                    event.currentTarget.currentTime = LOOP_START_SECONDS;
                  }
                }}
                playsInline
                poster="/images/public-service-agent-team.png"
                preload="auto"
                ref={(el) => {
                  videoRefs.current[slot] = el;
                }}
                src="/videos/cotegov-agent-team.mp4"
              />
            );
          })}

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
