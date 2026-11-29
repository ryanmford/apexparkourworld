import React from "react";
import { ChevronDown, Crosshair, SlidersHorizontal, X } from "lucide-react";
import {
  PROGRESSION_LEVELS,
  cn,
  getLevelConfig,
} from "../../../lib/apw-utils";
import { APWSearchInput } from "../../common/APWSearchInput";
import { LevelMark, FoundationsMark } from "../../common/LevelMark";
import type {
  CoachSortColumn,
  DivisionFilter,
  LeaderboardMode,
  PlayerSortColumn,
  SetterRoleFilter,
  SetterSortColumn,
  SetterTrackFilter,
} from "./LeaderboardShared";

export interface ActiveFilterChip {
  key: string;
  label: string;
  tierLevel?: number;
  isFoundations?: boolean;
  onClear: () => void;
}

interface LeaderboardToolbarProps {
  toolbarRef: React.RefObject<HTMLDivElement | null>;
  mode: LeaderboardMode;
  playersCount: number;
  settersCount: number;
  coachesCount: number;
  filteredCount: number;
  pinnedRank: number | null;
  hasAnyFilter: boolean;
  searchInput: string;
  filtersOpen: boolean;
  activeFilterCount: number;
  activeFilterChips: ActiveFilterChip[];
  divisionFilter: DivisionFilter;
  levelFilter: string;
  setterTrackFilter: SetterTrackFilter;
  setterRoleFilter: SetterRoleFilter;
  certFilter: string;
  countryFilter: string;
  availableCountries: string[];
  playerSort: PlayerSortColumn;
  setterSort: SetterSortColumn;
  coachSort: CoachSortColumn;
  onModeChange: (mode: LeaderboardMode) => void;
  onJumpToPinned: () => void;
  onResetFilters: () => void;
  onSearchChange: (value: string) => void;
  onToggleFilters: () => void;
  onDivisionChange: (div: DivisionFilter) => void;
  onLevelChange: (level: string) => void;
  onSetterTrackChange: (track: SetterTrackFilter) => void;
  onSetterRoleChange: (role: SetterRoleFilter) => void;
  onCertChange: (cert: string) => void;
  onCountryChange: (country: string) => void;
  onPlayerSortChange: (sort: PlayerSortColumn) => void;
  onSetterSortChange: (sort: SetterSortColumn) => void;
  onCoachSortChange: (sort: CoachSortColumn) => void;
}

export const LeaderboardToolbar: React.FC<LeaderboardToolbarProps> = ({
  toolbarRef,
  mode,
  playersCount,
  settersCount,
  coachesCount,
  filteredCount,
  pinnedRank,
  hasAnyFilter,
  searchInput,
  filtersOpen,
  activeFilterCount,
  activeFilterChips,
  divisionFilter,
  levelFilter,
  setterTrackFilter,
  setterRoleFilter,
  certFilter,
  countryFilter,
  availableCountries,
  playerSort,
  setterSort,
  coachSort,
  onModeChange,
  onJumpToPinned,
  onResetFilters,
  onSearchChange,
  onToggleFilters,
  onDivisionChange,
  onLevelChange,
  onSetterTrackChange,
  onSetterRoleChange,
  onCertChange,
  onCountryChange,
  onPlayerSortChange,
  onSetterSortChange,
  onCoachSortChange,
}) => {
  const title =
    mode === "players"
      ? "Players Leaderboard"
      : mode === "setters"
        ? "Setters Leaderboard"
        : "Coaches Leaderboard";

  const searchPlaceholder =
    mode === "players"
      ? "search players..."
      : mode === "setters"
        ? "search setters..."
        : "search coaches...";

  const searchAriaLabel =
    mode === "players"
      ? "Search players"
      : mode === "setters"
        ? "Search setters"
        : "Search coaches";

  const modeTabs: Array<{ id: LeaderboardMode; label: string; count: number }> = [
    { id: "players", label: "Players", count: playersCount },
    { id: "setters", label: "Setters", count: settersCount },
    { id: "coaches", label: "Coaches", count: coachesCount },
  ];

  return (
    <div
      ref={toolbarRef}
      className="p-4 sm:p-6 border-b border-zinc-200 dark:border-white/[0.08] rounded-t-2xl space-y-3.5 sm:space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
            {title}
          </h1>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
            <span>
              {filteredCount.toLocaleString()}{" "}
              {filteredCount === 1
                ? mode === "players"
                  ? "player"
                  : mode === "setters"
                    ? "setter"
                    : "coach"
                : mode}{" "}
              on record
            </span>
            {pinnedRank !== null && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={onJumpToPinned}
                  className="inline-flex items-center gap-1 min-h-[44px] -my-2.5 font-semibold text-zinc-900 dark:text-white hover:underline cursor-pointer"
                >
                  <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Jump to my rank (#{pinnedRank})</span>
                </button>
              </>
            )}
            {hasAnyFilter && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="min-h-[44px] -my-2.5 font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white underline underline-offset-2 cursor-pointer"
                >
                  Clear filters
                </button>
              </>
            )}
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Leaderboard roles"
          className="inline-flex bg-zinc-100 dark:bg-zinc-900/80 border border-zinc-200 dark:border-white/10 rounded-xl p-1 w-full sm:w-auto"
        >
          {modeTabs.map((tab) => {
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onModeChange(tab.id)}
                className={cn(
                  "flex-1 sm:flex-initial min-h-[44px] sm:min-h-[38px] px-3 sm:px-4 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap inline-flex items-center justify-center gap-1.5",
                  active
                    ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm"
                    : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200",
                )}
              >
                <span>{tab.label}</span>
                <span
                  className={cn(
                    "font-mono text-[11px] font-medium tabular-nums",
                    active
                      ? "text-zinc-500 dark:text-zinc-300"
                      : "text-zinc-400 dark:text-zinc-500",
                  )}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Search + Filter Toggle Row (16px on touch via apw-input-text; keep lowercase placeholder) */}
      <div className="flex items-center gap-2">
        <APWSearchInput
          value={searchInput}
          onValueChange={onSearchChange}
          placeholder={searchPlaceholder}
          aria-label={searchAriaLabel}
          containerClassName="flex-1"
        />

        <button
          type="button"
          onClick={onToggleFilters}
          aria-expanded={filtersOpen}
          className={cn(
            "min-h-[44px] px-3.5 rounded-xl border inline-flex items-center gap-1.5 text-xs font-semibold transition-colors shrink-0 cursor-pointer",
            filtersOpen || activeFilterCount > 0
              ? "border-zinc-900/35 dark:border-white/25 bg-zinc-200/75 dark:bg-white/12 text-zinc-950 dark:text-white"
              : "border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/80 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800",
          )}
        >
          <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
          <span className="hidden sm:inline">Filters</span>
          {activeFilterCount > 0 && (
            <span className="font-mono text-[11px] font-bold tabular-nums">
              ({activeFilterCount})
            </span>
          )}
        </button>
      </div>

      {/* Active Filter Summary Chips when filter bar is collapsed (>=44px touch targets) */}
      {!filtersOpen && activeFilterChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {activeFilterChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={chip.onClear}
              aria-label={`Remove filter ${chip.label}`}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg border border-zinc-300 dark:border-white/15 bg-zinc-100 dark:bg-white/10 text-zinc-900 dark:text-zinc-100 text-xs font-medium hover:bg-zinc-200/80 dark:hover:bg-white/15 transition-colors cursor-pointer"
            >
              {chip.isFoundations && <FoundationsMark size="xs" />}
              {typeof chip.tierLevel === "number" && <LevelMark level={chip.tierLevel} size="xs" />}
              <span>{chip.label}</span>
              <X className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </button>
          ))}
        </div>
      )}

      {/* Collapsible Structured Filter Bar */}
      {filtersOpen && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {mode === "players" && (
            <div
              className="inline-flex bg-zinc-100 dark:bg-zinc-900/80 border border-zinc-200 dark:border-white/10 rounded-xl p-0.5"
              role="group"
              aria-label="Division filter"
            >
              {(
                [
                  { id: "all", label: "All" },
                  { id: "men", label: "Men" },
                  { id: "women", label: "Women" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={divisionFilter === opt.id}
                  onClick={() => onDivisionChange(opt.id)}
                  className={cn(
                    "min-h-[44px] sm:min-h-[38px] px-3.5 rounded-lg text-xs font-medium transition-colors cursor-pointer",
                    divisionFilter === opt.id
                      ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm"
                      : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {mode === "setters" && (
            <>
              <div
                className="inline-flex bg-zinc-100 dark:bg-zinc-900/80 border border-zinc-200 dark:border-white/10 rounded-xl p-0.5"
                role="group"
                aria-label="Setter discipline filter"
              >
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "speed", label: "Speed" },
                    { id: "skill", label: "Skill" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={setterTrackFilter === opt.id}
                    onClick={() => onSetterTrackChange(opt.id)}
                    className={cn(
                      "min-h-[44px] sm:min-h-[38px] px-3.5 rounded-lg text-xs font-medium transition-colors cursor-pointer",
                      setterTrackFilter === opt.id
                        ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm"
                        : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div
                className="inline-flex bg-zinc-100 dark:bg-zinc-900/80 border border-zinc-200 dark:border-white/10 rounded-xl p-0.5"
                role="group"
                aria-label="Setter role filter"
              >
                {(
                  [
                    { id: "all", label: "All Roles" },
                    { id: "lead", label: "Leads Only" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={setterRoleFilter === opt.id}
                    onClick={() => onSetterRoleChange(opt.id)}
                    className={cn(
                      "min-h-[44px] sm:min-h-[38px] px-3.5 rounded-lg text-xs font-medium transition-colors cursor-pointer",
                      setterRoleFilter === opt.id
                        ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm"
                        : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </>
          )}

          {mode === "players" && (
            <div className="relative inline-flex items-center">
              <select
                aria-label="Filter by level-up tier or Foundations"
                value={levelFilter}
                onChange={(e) => onLevelChange(e.target.value)}
                className="appearance-none min-h-[44px] pl-3.5 pr-9 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/80 text-zinc-900 dark:text-zinc-100 font-medium apw-input-text outline-none focus:border-zinc-400 dark:focus:border-white/25 cursor-pointer"
              >
                <option value="">
                  {playerSort === "speed"
                    ? "All Speed Tiers"
                    : playerSort === "skill"
                      ? "All Skill Tiers"
                      : playerSort === "style"
                        ? "All Style Tiers"
                        : "All Level-Up Tiers"}
                </option>
                <option value="foundations">Foundations (26/26)</option>
                {PROGRESSION_LEVELS.filter((lvl) => lvl > 0).map((lvl) => {
                  const cfg = getLevelConfig(lvl);
                  return (
                    <option key={lvl} value={String(lvl)}>
                      {`${cfg.label}+ (LVL ${lvl}+)`}
                    </option>
                  );
                })}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-3 w-4 h-4 text-zinc-500 dark:text-zinc-400"
                aria-hidden="true"
              />
            </div>
          )}

          {mode === "coaches" && (
            <div className="relative inline-flex items-center">
              <select
                aria-label="Filter by certification"
                value={certFilter}
                onChange={(e) => onCertChange(e.target.value)}
                className="appearance-none min-h-[44px] pl-3.5 pr-9 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/80 text-zinc-900 dark:text-zinc-100 font-medium apw-input-text outline-none focus:border-zinc-400 dark:focus:border-white/25 cursor-pointer"
              >
                <option value="">All Certifications</option>
                <option value="any">Any Certified (1+)</option>
                <option value="l1">LVL 1 Certified (100%)</option>
                <option value="strength">Strength Certified (100%)</option>
                <option value="speed">Speed Certified (100%)</option>
                <option value="l2">LVL 2 Certified (100%)</option>
                <option value="foundations">Foundations 26/26 Earned</option>
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-3 w-4 h-4 text-zinc-500 dark:text-zinc-400"
                aria-hidden="true"
              />
            </div>
          )}

          {availableCountries.length > 0 && (
            <div className="relative inline-flex items-center">
              <select
                aria-label="Filter by country"
                value={countryFilter}
                onChange={(e) => onCountryChange(e.target.value)}
                className="appearance-none min-h-[44px] pl-3.5 pr-9 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/80 text-zinc-900 dark:text-zinc-100 font-medium apw-input-text outline-none focus:border-zinc-400 dark:focus:border-white/25 cursor-pointer max-w-[220px]"
              >
                <option value="">All Countries</option>
                {availableCountries.map((country) => (
                  <option key={country} value={country}>
                    {country}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-3 w-4 h-4 text-zinc-500 dark:text-zinc-400"
                aria-hidden="true"
              />
            </div>
          )}
        </div>
      )}

      {/* Mobile Sort Selector */}
      <div className="sm:hidden flex items-center justify-between gap-2 pt-1">
        <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400 shrink-0">
          Sort by
        </span>
        <div className="inline-flex items-center p-0.5 rounded-xl bg-zinc-100 dark:bg-zinc-900/80 border border-zinc-200 dark:border-white/10 overflow-x-auto no-scrollbar">
          {mode === "players"
            ? (
                [
                  { id: "total", label: "Runs" },
                  { id: "speed", label: "Speed" },
                  { id: "skill", label: "Skill" },
                  { id: "style", label: "Style" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={playerSort === opt.id}
                  onClick={() => onPlayerSortChange(opt.id)}
                  className={cn(
                    "min-h-[44px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer shrink-0",
                    playerSort === opt.id
                      ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white font-semibold shadow-sm"
                      : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
                  )}
                >
                  {opt.label}
                </button>
              ))
            : mode === "setters"
              ? (
                  [
                    { id: "total", label: "Sets" },
                    { id: "leads", label: "Leads" },
                    { id: "speed", label: "Speed" },
                    { id: "skill", label: "Skill" },
                    { id: "countries", label: "Countries" },
                    { id: "cities", label: "Cities" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={setterSort === opt.id}
                    onClick={() => onSetterSortChange(opt.id)}
                    className={cn(
                      "min-h-[44px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer shrink-0",
                      setterSort === opt.id
                        ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white font-semibold shadow-sm"
                        : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
                    )}
                  >
                    {opt.label}
                  </button>
                ))
              : (
                  [
                    { id: "certs", label: "Certs" },
                    { id: "l1", label: "LVL 1" },
                    { id: "strength", label: "Str" },
                    { id: "speed", label: "Spd" },
                    { id: "l2", label: "LVL 2" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={coachSort === opt.id}
                    onClick={() => onCoachSortChange(opt.id)}
                    className={cn(
                      "min-h-[44px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer shrink-0",
                      coachSort === opt.id
                        ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white font-semibold shadow-sm"
                        : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
        </div>
      </div>
    </div>
  );
};
