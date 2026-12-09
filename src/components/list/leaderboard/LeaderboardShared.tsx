import React from "react";
import { Check, ChevronDown } from "lucide-react";
import {
  calculateLevel,
  cn,
  getCoachCertPalette,
  getEarnedCoachCertCount,
  getLevelConfig,
  normalizeForSearch,
} from "../../../lib/apw-utils";
import type { Athlete, SetterCourseMeta, SetterStats, SpotRecord } from "../../../types";

export type LeaderboardMode = "players" | "setters" | "coaches";
export type PlayerSortColumn = "speed" | "skill" | "free" | "total";
export type SetterSortColumn = "total" | "leads" | "speed" | "skill" | "countries" | "cities";
export type CoachSortColumn = "certs" | "l1" | "strength" | "speed" | "l2";
export type DivisionFilter = "all" | "men" | "women";
export type SetterTrackFilter = "all" | "speed" | "skill";
export type SetterRoleFilter = "all" | "lead";

type ScopedSetterCourse = Pick<
  SetterCourseMeta,
  "track" | "city" | "country" | "leadSlugs" | "assistSlugs"
>;

/**
 * Computes filter-scoped setter counts & geography from `spots` and `unmappedCourses`
 * whenever country, track, or role filters are active so `/setters?country=USA` or
 * `?track=speed&sort=cities` ranks and displays accurate totals across all courses.
 */
export function computeScopedSetterStatsMap(
  spots: SpotRecord[],
  countryFilter: string,
  trackFilter: SetterTrackFilter,
  roleFilter: SetterRoleFilter,
  unmappedCourses: SetterCourseMeta[] = [],
): Map<string, SetterStats> | null {
  if (!countryFilter && trackFilter === "all" && roleFilter === "all") return null;
  const allCourses: ScopedSetterCourse[] = unmappedCourses.length
    ? [...spots, ...unmappedCourses]
    : spots;
  if (!allCourses.length) return null;

  const normCountry = countryFilter ? normalizeForSearch(countryFilter) : "";
  const acc = new Map<
    string,
    {
      totalSets: number;
      leadSets: number;
      assistSets: number;
      speedSets: number;
      skillSets: number;
      speedLeadSets: number;
      skillLeadSets: number;
      cities: Set<string>;
      countries: Set<string>;
    }
  >();

  const credit = (slug: string, course: ScopedSetterCourse, isLead: boolean) => {
    let entry = acc.get(slug);
    if (!entry) {
      entry = {
        totalSets: 0,
        leadSets: 0,
        assistSets: 0,
        speedSets: 0,
        skillSets: 0,
        speedLeadSets: 0,
        skillLeadSets: 0,
        cities: new Set<string>(),
        countries: new Set<string>(),
      };
      acc.set(slug, entry);
    }
    entry.totalSets += 1;
    if (isLead) entry.leadSets += 1;
    else entry.assistSets += 1;
    if (course.track === "speed") {
      entry.speedSets += 1;
      if (isLead) entry.speedLeadSets += 1;
    } else {
      entry.skillSets += 1;
      if (isLead) entry.skillLeadSets += 1;
    }
    if (course.city) entry.cities.add(course.city);
    if (course.country) entry.countries.add(course.country);
  };

  for (const course of allCourses) {
    if (normCountry && normalizeForSearch(course.country) !== normCountry) continue;
    if (trackFilter !== "all" && course.track !== trackFilter) continue;
    for (const slug of course.leadSlugs) {
      credit(slug, course, true);
    }
    if (roleFilter !== "lead") {
      for (const slug of course.assistSlugs) {
        if (!course.leadSlugs.includes(slug)) {
          credit(slug, course, false);
        }
      }
    }
  }

  const out = new Map<string, SetterStats>();
  for (const [slug, e] of acc.entries()) {
    const cities = Array.from(e.cities).sort();
    const countries = Array.from(e.countries).sort();
    out.set(slug, {
      totalSets: e.totalSets,
      leadSets: e.leadSets,
      assistSets: e.assistSets,
      speedSets: e.speedSets,
      skillSets: e.skillSets,
      speedLeadSets: e.speedLeadSets,
      skillLeadSets: e.skillLeadSets,
      uniqueCities: cities.length,
      uniqueCountries: countries.length,
      cities,
      countries,
    });
  }
  return out;
}

export const getSortMetric = (
  athlete: Athlete,
  mode: LeaderboardMode,
  playerSort: PlayerSortColumn,
  coachSort: CoachSortColumn,
  setterSort: SetterSortColumn = "total",
  setterTrackFilter: SetterTrackFilter = "all",
  setterRoleFilter: SetterRoleFilter = "all",
  scopedSetterStats?: SetterStats,
): number => {
  if (mode === "players") {
    if (playerSort === "speed") return athlete.speedRuns;
    if (playerSort === "skill") return athlete.skillRuns;
    if (playerSort === "free") return athlete.freeRuns;
    return athlete.totalRuns;
  }
  if (mode === "setters") {
    const s = scopedSetterStats ?? athlete.setterStats;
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

export const hasPositiveSortMetric = (
  athlete: Athlete,
  mode: LeaderboardMode,
  playerSort: PlayerSortColumn,
  coachSort: CoachSortColumn,
  setterSort: SetterSortColumn = "total",
  setterTrackFilter: SetterTrackFilter = "all",
  setterRoleFilter: SetterRoleFilter = "all",
  scopedSetterStats?: SetterStats,
): boolean =>
  getSortMetric(
    athlete,
    mode,
    playerSort,
    coachSort,
    setterSort,
    setterTrackFilter,
    setterRoleFilter,
    scopedSetterStats,
  ) > 0;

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
      "group/sort inline-flex items-center gap-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] transition-colors cursor-pointer whitespace-nowrap min-h-[44px] px-2 rounded-lg hover:bg-zinc-200/60 dark:hover:bg-white/[0.06]",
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
    const playerCfg = getLevelConfig(calculateLevel(value));
    const coachCfg = isPercent ? getCoachCertPalette(value) : null;
    return (
      <span
        title={
          isCertified
            ? "Certified (100%)"
            : isPercent
              ? value === 0
                ? "Not started"
                : `${coachCfg!.label} (${value}%)`
              : `${playerCfg.label} (LVL ${value})`
        }
        className={cn(
          "inline-flex items-center justify-center w-8 h-8 rounded-full border font-mono font-bold tabular-nums shrink-0",
          isLarge ? "text-[11px]" : "text-xs",
          value === 0
            ? "border-transparent text-zinc-400 dark:text-zinc-500 bg-transparent"
            : coachCfg
              ? coachCfg.badgeColor
              : playerCfg.color,
        )}
      >
        {isCertified ? (
          <Check
            className="w-4 h-4 stroke-[2.5] text-emerald-700 dark:text-emerald-300 shrink-0"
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
  const playerCfg = getLevelConfig(calculateLevel(value));
  const coachCfg = isPercent ? getCoachCertPalette(value) : null;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-mono text-[11px] font-bold tabular-nums shrink-0",
        value === 0
          ? "border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-zinc-400 bg-transparent"
          : coachCfg
            ? coachCfg.badgeColor
            : playerCfg.color,
      )}
    >
      {isCertified && (
        <Check
          className="w-3 h-3 stroke-[2.5] text-emerald-700 dark:text-emerald-300 shrink-0"
          aria-hidden="true"
        />
      )}
      <span className="font-sans text-[10px] font-semibold uppercase opacity-80">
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
