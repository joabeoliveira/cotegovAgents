import { BotTone } from "@/lib/bots-data";
import styles from "./bot-avatar.module.css";

interface TonePalette {
  bodyTop: string;
  bodyBottom: string;
  visorTop: string;
  visorBottom: string;
  accent: string;
  cheek: string;
  eye: string;
  shape: "capsule" | "square" | "dome" | "cube" | "pill" | "star";
}

const PALETTES: Record<BotTone, TonePalette> = {
  green: {
    bodyTop: "#f6fffb",
    bodyBottom: "#c5ebd9",
    visorTop: "#1c4a3c",
    visorBottom: "#102d25",
    accent: "#34d399",
    cheek: "#6ee7b7",
    eye: "#ffffff",
    shape: "square",
  },
  purple: {
    bodyTop: "#fcfaff",
    bodyBottom: "#d8ccff",
    visorTop: "#2f225c",
    visorBottom: "#1b123b",
    accent: "#a78bfa",
    cheek: "#c4b5fd",
    eye: "#ffffff",
    shape: "capsule",
  },
  blue: {
    bodyTop: "#f5faff",
    bodyBottom: "#c2deff",
    visorTop: "#1a3966",
    visorBottom: "#0f2242",
    accent: "#60a5fa",
    cheek: "#93c5fd",
    eye: "#ffffff",
    shape: "dome",
  },
  orange: {
    bodyTop: "#fff9f2",
    bodyBottom: "#ffd7b0",
    visorTop: "#522d0e",
    visorBottom: "#2f1805",
    accent: "#fb923c",
    cheek: "#fdba74",
    eye: "#fff7ed",
    shape: "cube",
  },
  coral: {
    bodyTop: "#fff5f7",
    bodyBottom: "#ffc9d5",
    visorTop: "#591d2b",
    visorBottom: "#360e18",
    accent: "#fb7185",
    cheek: "#fda4af",
    eye: "#ffffff",
    shape: "pill",
  },
  teal: {
    bodyTop: "#f2ffff",
    bodyBottom: "#bdefef",
    visorTop: "#14474a",
    visorBottom: "#0a2a2d",
    accent: "#2dd4bf",
    cheek: "#5eead4",
    eye: "#ffffff",
    shape: "star",
  },
};

export interface BotAvatarProps {
  tone: BotTone;
  size?: number;
  animated?: boolean;
  showArms?: boolean;
  excited?: boolean;
  thinking?: boolean;
}

export function BotAvatar({
  tone,
  size = 30,
  animated = false,
  showArms = false,
  excited = false,
  thinking = false,
}: BotAvatarProps) {
  const p = PALETTES[tone] ?? PALETTES.purple;
  const gradBodyId = `bot-body-${tone}-${size}`;
  const gradVisorId = `bot-visor-${tone}-${size}`;
  const renderArms = showArms || size >= 44;

  const rootClass = [
    styles.root,
    animated ? styles.animated : "",
    excited ? styles.excited : "",
    thinking ? styles.thinking : "",
  ]
    .filter(Boolean)
    .join(" ");

  // Wider 56x48 viewBox when arms are shown; square 48x48 crop for compact icons
  const width = renderArms ? Math.round(size * (56 / 48)) : size;
  const viewBox = renderArms ? "0 0 56 48" : "4 0 48 48";

  return (
    <span className={rootClass} style={{ width, height: size }}>
      <svg
        aria-hidden="true"
        className={styles.svg}
        fill="none"
        height={size}
        viewBox={viewBox}
        width={width}
      >
        <defs>
          <linearGradient
            gradientUnits="userSpaceOnUse"
            id={gradBodyId}
            x1="28"
            x2="28"
            y1="6"
            y2="46"
          >
            <stop offset="0%" stopColor={p.bodyTop} />
            <stop offset="100%" stopColor={p.bodyBottom} />
          </linearGradient>
          <linearGradient
            gradientUnits="userSpaceOnUse"
            id={gradVisorId}
            x1="28"
            x2="28"
            y1="15"
            y2="30"
          >
            <stop offset="0%" stopColor={p.visorTop} />
            <stop offset="100%" stopColor={p.visorBottom} />
          </linearGradient>
        </defs>

        {/* Expressive Raised 3D Arms with Rounded Hands */}
        {renderArms ? (
          <>
            <g className={styles.armLeft}>
              <path
                d="M15.5 31.5 C10.5 30.5 6.8 27.2 4.8 22.8"
                stroke={`url(#${gradBodyId})`}
                strokeLinecap="round"
                strokeWidth="6.2"
              />
              <circle
                cx="4.5"
                cy="22.2"
                fill={p.bodyTop}
                r="3.4"
                stroke="rgba(255,255,255,0.65)"
                strokeWidth="0.8"
              />
            </g>
            <g className={styles.armRight}>
              <path
                d="M40.5 31.5 C45.5 30.5 49.2 27.2 51.2 22.8"
                stroke={`url(#${gradBodyId})`}
                strokeLinecap="round"
                strokeWidth="6.2"
              />
              <circle
                cx="51.5"
                cy="22.2"
                fill={p.bodyTop}
                r="3.4"
                stroke="rgba(255,255,255,0.65)"
                strokeWidth="0.8"
              />
            </g>
          </>
        ) : null}

        {/* Antenna / Crown accent */}
        <g className={styles.antenna}>
          <path
            d="M28 10V6.5"
            stroke={p.accent}
            strokeLinecap="round"
            strokeWidth="2.2"
          />
          {p.shape === "star" ? (
            <path
              d="M28 2.2 29.3 4.8 32 5.4 30 7.2 30.4 9.6 28 8.3 25.6 9.6 26 7.2 24 5.4 26.7 4.8Z"
              fill={p.accent}
            />
          ) : (
            <circle cx="28" cy="5.2" fill={p.accent} r="3.1" />
          )}
        </g>

        {/* Side Ear Pods */}
        <rect fill={p.accent} height="8" rx="2.5" width="3.5" x="10.5" y="19" />
        <rect fill={p.accent} height="8" rx="2.5" width="3.5" x="42" y="19" />

        {/* Head Silhouette */}
        {p.shape === "dome" ? (
          <path
            d="M14 24C14 14.5 20.2 9.5 28 9.5C35.8 9.5 42 14.5 42 24V28C42 32.4 38.4 35.5 34 35.5H22C17.6 35.5 14 32.4 14 28V24Z"
            fill={`url(#${gradBodyId})`}
            stroke="rgba(255,255,255,0.72)"
            strokeWidth="1"
          />
        ) : p.shape === "cube" ? (
          <rect
            fill={`url(#${gradBodyId})`}
            height="25"
            rx="7"
            stroke="rgba(255,255,255,0.72)"
            strokeWidth="1"
            width="28"
            x="14"
            y="10.5"
          />
        ) : p.shape === "pill" ? (
          <rect
            fill={`url(#${gradBodyId})`}
            height="25"
            rx="12.5"
            stroke="rgba(255,255,255,0.72)"
            strokeWidth="1"
            width="28"
            x="14"
            y="10.5"
          />
        ) : (
          <rect
            fill={`url(#${gradBodyId})`}
            height="25"
            rx={p.shape === "square" ? "9" : "11"}
            stroke="rgba(255,255,255,0.72)"
            strokeWidth="1"
            width="28"
            x="14"
            y="10.5"
          />
        )}

        {/* Visor Faceplate */}
        <rect
          fill={`url(#${gradVisorId})`}
          height="14.5"
          rx="7"
          width="21.5"
          x="17.25"
          y="15.8"
        />

        {/* Glossy Visor Highlight */}
        <path
          className={styles.visorShine}
          d="M20.5 17.6H27.5L24 22.8H19.2Z"
          fill="#ffffff"
        />

        {/* Expressive Blinking Eyes */}
        <g className={styles.eyes}>
          <rect fill={p.eye} height="4.8" rx="2.4" width="3.6" x="21.8" y="19.6" />
          <rect fill={p.eye} height="4.8" rx="2.4" width="3.6" x="30.6" y="19.6" />
        </g>

        {/* Subtle Cheeks */}
        <circle cx="20.2" cy="25.6" fill={p.cheek} opacity="0.45" r="1.4" />
        <circle cx="35.8" cy="25.6" fill={p.cheek} opacity="0.45" r="1.4" />

        {/* Friendly Smile */}
        <path
          d={
            thinking
              ? "M25.5 26.8H30.5"
              : "M25 26.2C26.4 27.6 29.6 27.6 31 26.2"
          }
          stroke={p.accent}
          strokeLinecap="round"
          strokeWidth="1.8"
        />

        {/* Compact Rounded Torso */}
        <rect
          fill={`url(#${gradBodyId})`}
          height="9"
          rx="4.5"
          stroke="rgba(255,255,255,0.65)"
          strokeWidth="0.9"
          width="15"
          x="20.5"
          y="36.8"
        />
        <circle cx="28" cy="41.2" fill={p.accent} r="1.9" />
      </svg>
    </span>
  );
}
