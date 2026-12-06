import React from "react";
import { cn, getLevelConfig } from "../../lib/apw-utils";

type MarkSize = "xs" | "sm" | "md" | "lg";

const SIZE_CLASSES: Record<MarkSize, string> = {
  xs: "w-3 h-3",
  sm: "w-3.5 h-3.5",
  md: "w-4 h-4",
  lg: "w-5 h-5",
};

interface LevelPalette {
  fill: string;
  stroke: string;
  inner?: string;
  shape: "hollow" | "circle" | "onyx" | "ether";
}

function getLevelPalette(level: number): LevelPalette {
  if (level <= 0) {
    return {
      fill: "none",
      stroke: "#71717a",
      inner: "#a1a1aa",
      shape: "hollow",
    };
  }
  const base = Math.floor(level / 10) * 10;
  if (base >= 100) {
    return {
      fill: "#38bdf8",
      stroke: "#e0f2fe",
      inner: "#ffffff",
      shape: "ether",
    };
  }
  switch (base) {
    case 90:
      return {
        fill: "#0f172a",
        stroke: "#94a3b8",
        inner: "#e2e8f0",
        shape: "onyx",
      };
    case 80:
      return {
        fill: "#18181b",
        stroke: "#a1a1aa",
        inner: "#3f3f46",
        shape: "circle",
      };
    case 70:
      return {
        fill: "#8b5a3c",
        stroke: "#c69c7e",
        shape: "circle",
      };
    case 60:
      return {
        fill: "#a855f7",
        stroke: "#d8b4fe",
        shape: "circle",
      };
    case 50:
      return {
        fill: "#3b82f6",
        stroke: "#93c5fd",
        shape: "circle",
      };
    case 40:
      return {
        fill: "#22c55e",
        stroke: "#86efac",
        shape: "circle",
      };
    case 30:
      return {
        fill: "#ef4444",
        stroke: "#fca5a5",
        shape: "circle",
      };
    case 20:
      return {
        fill: "#f97316",
        stroke: "#fdba74",
        shape: "circle",
      };
    case 10:
      return {
        fill: "#facc15",
        stroke: "#fef08a",
        shape: "circle",
      };
    default:
      return {
        fill: "#ffffff",
        stroke: "#71717a",
        inner: "#d4d4d8",
        shape: "circle",
      };
  }
}

interface LevelMarkProps {
  level: number;
  size?: MarkSize;
  className?: string;
  decorative?: boolean;
  title?: string;
}

/**
 * Crisp geometric vector level-up tier emblem that replaces inconsistent OS-native orb/square emojis
 * across dark & light modes while keeping plain-text emoji strings available for exports/sharing.
 */
export const LevelMark: React.FC<LevelMarkProps> = React.memo(
  ({ level, size = "sm", className, decorative = true, title }) => {
    const palette = getLevelPalette(level);
    const label = getLevelConfig(level).label;

    return (
      <svg
        viewBox="0 0 16 16"
        fill="none"
        className={cn("inline-block shrink-0 align-middle", SIZE_CLASSES[size], className)}
        aria-hidden={decorative ? "true" : undefined}
        role={decorative ? undefined : "img"}
        aria-label={decorative ? undefined : title || `${label} tier`}
      >
        {title && <title>{title}</title>}
        {palette.shape === "hollow" && (
          <>
            <circle cx="8" cy="8" r="5.5" stroke={palette.stroke} strokeWidth="1.6" />
            <circle cx="8" cy="8" r="2" fill={palette.inner} />
          </>
        )}
        {palette.shape === "circle" && (
          <>
            <circle
              cx="8"
              cy="8"
              r="5.75"
              fill={palette.fill}
              stroke={palette.stroke}
              strokeWidth="1.25"
            />
            {palette.inner && <circle cx="8" cy="8" r="2.2" fill={palette.inner} />}
          </>
        )}
        {palette.shape === "onyx" && (
          <>
            <rect
              x="2.25"
              y="2.25"
              width="11.5"
              height="11.5"
              rx="2.6"
              fill={palette.fill}
              stroke={palette.stroke}
              strokeWidth="1.4"
            />
            <rect x="5.5" y="5.5" width="5" height="5" rx="1" fill={palette.inner} opacity="0.28" />
          </>
        )}
        {palette.shape === "ether" && (
          <>
            <rect
              x="2"
              y="2"
              width="12"
              height="12"
              rx="2.8"
              fill="#0c4a6e"
              stroke="#38bdf8"
              strokeWidth="1.5"
            />
            <path
              d="M8 4.2L11.8 8L8 11.8L4.2 8Z"
              fill="#e0f2fe"
              stroke="#38bdf8"
              strokeWidth="0.9"
            />
            <circle cx="8" cy="8" r="1.35" fill="#0284c7" />
          </>
        )}
      </svg>
    );
  },
);
LevelMark.displayName = "LevelMark";

interface FoundationsMarkProps {
  size?: MarkSize;
  className?: string;
  decorative?: boolean;
  title?: string;
}

/**
 * Crisp Emerald geometric check badge for the 24/24 Foundations curriculum credential,
 * replacing the OS-native ✅ emoji to match APW's Obsidian/Platinum & Emerald design system.
 */
export const FoundationsMark: React.FC<FoundationsMarkProps> = React.memo(
  ({ size = "sm", className, decorative = true, title }) => (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      className={cn("inline-block shrink-0 align-middle", SIZE_CLASSES[size], className)}
      aria-hidden={decorative ? "true" : undefined}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : title || "Foundations earned"}
    >
      {title && <title>{title}</title>}
      <rect
        x="1.75"
        y="1.75"
        width="12.5"
        height="12.5"
        rx="3.5"
        className="fill-emerald-500/20 stroke-emerald-600 dark:stroke-emerald-400"
        strokeWidth="1.4"
      />
      <path
        d="M4.9 8.2L7.05 10.35L11.2 5.9"
        className="stroke-emerald-600 dark:stroke-emerald-400"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ),
);
FoundationsMark.displayName = "FoundationsMark";
