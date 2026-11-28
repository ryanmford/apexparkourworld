import React from "react";
import { Check, ChevronDown } from "lucide-react";
import {
  calculateLevel,
  cn,
  getEarnedCoachCertCount,
  getLevelConfig,
} from "../../../lib/apw-utils";
import type { Athlete } from "../../../types";

export type LeaderboardMode = "players" | "setters" | "coaches";
export type PlayerSortColumn = "speed" | "skill" | "style" | "total";
export type SetterSortColumn = "total" | "leads" | "speed" | "skill" | "countries" | "cities";
export type CoachSortColumn = "certs" | "l1" | "strength" | "speed" | "l2";
export type DivisionFilter = "all" | "men" | "women";
export type SetterTrackFilter = "all" | "speed" | "skill";
export type SetterRoleFilter = "all" | "lead";

export const getSortMetric = (
  athlete: Athlete,
  mode: LeaderboardMode,
  playerSort: PlayerSortColumn,
  coachSort: CoachSortColumn,
  setterSort: SetterSortColumn = "total",
  setterTrackFilter: SetterTrackFilter = "all",
  setterRoleFilter: SetterRoleFilter = "all",
): number => {
  if (mode === "players") {
    if (playerSort === "speed") return athlete.speedRuns;
    if (playerSort === "skill") return athlete.skillRuns;
    if (playerSort === "style") return athlete.styleRuns;
    return athlete.totalRuns;
  }
  if (mode === "setters") {
    const s = athlete.setterStats;
    if (!s) return 0;
    if (setterSort === "leads") {
      if (setterTrackFilter === "speed") return s.speedLeadSets;
      if (setterTrackFilter === "skill") return s.skillLeadSets;
      return s.leadSets;
    }
    if (setterSort === "speed") {
      return setterRoleFilter === "lead" ? s.speedLeadSets : s.speedSets;
    }
    if (setterSort === "skill") {
      return setterRoleFilter === "lead" ? s.skillLeadSets : s.skillSets;
    }
    if (setterSort === "countries") return s.uniqueCountries;
    if (setterSort === "cities") return s.uniqueCities;
    if (setterTrackFilter === "speed" && setterRoleFilter === "lead") return s.speedLeadSets;
    if (setterTrackFilter === "skill" && setterRoleFilter === "lead") return s.skillLeadSets;
    if (setterTrackFilter === "speed") return s.speedSets;
    if (setterTrackFilter === "skill") return s.skillSets;
    if (setterRoleFilter === "lead") return s.leadSets;
    return s.totalSets;
  }
  const c = athlete.coaching;
  if (!c) return 0;
  if (coachSort === "l1") return c.l1;
  if (coachSort === "strength") return c.strength;
  if (coachSort === "speed") return c.speed;
  if (coachSort === "l2") return c.l2;
  return getEarnedCoachCertCount(c) * 1000 + c.total;
};

export const SortButton: React.FC<{
  active: boolean;
  label: React.ReactNode;
  align?: "center" | "right";
  onClick: () => void;
}> = React.memo(({ active, label, align = "center", onClick }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={active}
    className={cn(
      "group/sort inline-flex items-center gap-0.5 text-xs font-display font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap min-h-[44px] px-2 rounded-lg hover:bg-zinc-200/60 dark:hover:bg-white/[0.06]",
      align === "right" ? "justify-end" : "justify-center",
      active
        ? "text-zinc-950 dark:text-white"
        : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white",
    )}
  >
    <span>{label}</span>
    <ChevronDown
      className={cn(
        "w-3.5 h-3.5 shrink-0 transition-opacity",
        active ? "opacity-100" : "opacity-0 group-hover/sort:opacity-55",
      )}
      aria-hidden="true"
    />
  </button>
));

export const StatCircle: React.FC<{ value: number; isPercent?: boolean }> = React.memo(
  ({ value, isPercent = false }) => {
    const isLarge = value >= 100;
    const isCertified = isPercent && value >= 100;
    const cfg = getLevelConfig(calculateLevel(value));
    return (
      <span
        title={
          isCertified
            ? "Certified (100%)"
            : isPercent
              ? value === 0
                ? "Not started"
                : `${cfg.label} (${value}%)`
              : `${cfg.label} (LVL ${value})`
        }
        className={cn(
          "inline-flex items-center justify-center w-8 h-8 rounded-full border font-mono font-bold tabular-nums shrink-0",
          isLarge ? "text-[10px]" : "text-xs",
          value === 0
            ? "border-transparent text-zinc-400 dark:text-zinc-600 bg-transparent"
            : cfg.color,
        )}
      >
        {isCertified ? (
          <Check
            className="w-4 h-4 stroke-[2.5] text-zinc-900 dark:text-white opacity-90 shrink-0"
            aria-label="Certified"
          />
        ) : isPercent && value === 0 ? (
          "—"
        ) : (
          value
        )}
      </span>
    );
  },
);

export const MobileStatChip: React.FC<{
  label: string;
  value: number;
  isPercent?: boolean;
}> = React.memo(({ label, value, isPercent = false }) => {
  const isCertified = isPercent && value >= 100;
  const cfg = getLevelConfig(calculateLevel(value));
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-mono text-[11px] font-bold tabular-nums shrink-0",
        value === 0
          ? "border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-zinc-400 bg-transparent"
          : cfg.color,
      )}
    >
      {isCertified && (
        <Check
          className="w-3 h-3 stroke-[2.5] text-zinc-900 dark:text-white opacity-80 shrink-0"
          aria-hidden="true"
        />
      )}
      <span className="font-display text-[9px] uppercase tracking-wider opacity-85">
        {label}
      </span>
      {!isCertified && (
        <span>
          {value}
          {isPercent ? "%" : ""}
        </span>
      )}
    </span>
  );
});
