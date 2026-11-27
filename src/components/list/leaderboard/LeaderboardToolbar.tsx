import React from "react";
import { Crosshair, SlidersHorizontal, X } from "lucide-react";
import {
  PROGRESSION_LEVELS,
  cn,
  getLevelConfig,
} from "../../../lib/apw-utils";
import { APWSearchInput } from "../../common/APWSearchInput";
import type {
  CoachSortColumn,
  DivisionFilter,
  LeaderboardMode,
  PlayerSortColumn,
} from "./LeaderboardShared";

export interface ActiveFilterChip {
  key: string;
  label: string;
  onClear: () => void;
}

interface LeaderboardToolbarProps {
  toolbarRef: React.RefObject<HTMLDivElement | null>;
  mode: LeaderboardMode;
  filteredCount: number;
  pinnedRank: number | null;
  hasAnyFilter: boolean;
  searchInput: string;
  filtersOpen: boolean;
  activeFilterCount: number;
  activeFilterChips: ActiveFilterChip[];
  divisionFilter: DivisionFilter;
  beltFilter: string;
  certFilter: string;
  countryFilter: string;
  availableCountries: string[];
  playerSort: PlayerSortColumn;
  coachSort: CoachSortColumn;
  onModeChange: (mode: LeaderboardMode) => void;
  onJumpToPinned: () => void;
  onResetFilters: () => void;
  onSearchChange: (value: string) => void;
  onToggleFilters: () => void;
  onDivisionChange: (div: DivisionFilter) => void;
  onBeltChange: (belt: string) => void;
  onCertChange: (cert: string) => void;
  onCountryChange: (country: string) => void;
  onPlayerSortChange: (sort: PlayerSortColumn) => void;
  onCoachSortChange: (sort: CoachSortColumn) => void;
}

export const LeaderboardToolbar: React.FC<LeaderboardToolbarProps> = ({
  toolbarRef,
  mode,
  filteredCount,
  pinnedRank,
  hasAnyFilter,
  searchInput,
  filtersOpen,
  activeFilterCount,
  activeFilterChips,
  divisionFilter,
  beltFilter,
  certFilter,
  countryFilter,
  availableCountries,
  playerSort,
  coachSort,
  onModeChange,
  onJumpToPinned,
  onResetFilters,
  onSearchChange,
  onToggleFilters,
  onDivisionChange,
  onBeltChange,
  onCertChange,
  onCountryChange,
  onPlayerSortChange,
  onCoachSortChange,
}) => (
  <div
    ref={toolbarRef}
    className="p-4 sm:p-6 border-b border-zinc-200 dark:border-white/10 rounded-t-2xl space-y-3.5 sm:space-y-4"
  >
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4">
      <div>
        <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
          {mode === "players" ? "Players Leaderboard" : "Coaches Leaderboard"}
        </h1>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-0.5 font-mono tabular-nums">
          <span>
            {filteredCount.toLocaleString()} {mode === "players" ? "players" : "coaches"} on record
          </span>
          {pinnedRank !== null && (
            <>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={onJumpToPinned}
                className="inline-flex items-center gap-1 min-h-[36px] font-sans font-semibold text-zinc-900 dark:text-white hover:underline cursor-pointer"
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
                className="min-h-[36px] font-sans font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white underline underline-offset-2 cursor-pointer"
              >
                Clear filters
              </button>
            </>
          )}
        </div>
      </div>

      <div className="inline-flex bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-white/10 rounded-xl p-1 w-full sm:w-auto">
        <button
          type="button"
          onClick={() => onModeChange("players")}
          className={cn(
            "flex-1 sm:flex-initial min-h-[44px] px-4 text-xs font-display font-bold uppercase tracking-wider rounded-lg transition-colors cursor-pointer whitespace-nowrap",
            mode === "players"
              ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm"
              : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200",
          )}
        >
          Players
        </button>
        <button
          type="button"
          onClick={() => onModeChange("coaches")}
          className={cn(
            "flex-1 sm:flex-initial min-h-[44px] px-4 text-xs font-display font-bold uppercase tracking-wider rounded-lg transition-colors cursor-pointer whitespace-nowrap",
            mode === "coaches"
              ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm"
              : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200",
          )}
        >
          Coaches
        </button>
      </div>
    </div>

    {/* Search + Filter Toggle Row (16px text-base prevents iOS Safari zoom; keep lowercase placeholder) */}
    <div className="flex items-center gap-2">
      <APWSearchInput
        value={searchInput}
        onValueChange={onSearchChange}
        placeholder={mode === "players" ? "search players..." : "search coaches..."}
        aria-label={mode === "players" ? "Search players" : "Search coaches"}
        containerClassName="flex-1"
      />

      <button
        type="button"
        onClick={onToggleFilters}
        aria-expanded={filtersOpen}
        className={cn(
          "min-h-[44px] px-3.5 rounded-xl border inline-flex items-center gap-1.5 text-xs font-display font-bold uppercase tracking-wider transition-colors shrink-0 cursor-pointer",
          filtersOpen || activeFilterCount > 0
            ? "border-zinc-900 dark:border-white bg-zinc-900 text-white dark:bg-white dark:text-zinc-950"
            : "border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900",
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
            <span>{chip.label}</span>
            <X className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          </button>
        ))}
      </div>
    )}

    {/* Collapsible Structured Filter Bar */}
    {filtersOpen && (
      <div className="flex flex-wrap items-center gap-2.5 pt-1">
        {mode === "players" && (
          <div
            className="inline-flex bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-white/10 rounded-xl p-0.5"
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
                onClick={() => onDivisionChange(opt.id)}
                className={cn(
                  "min-h-[44px] px-3 rounded-lg text-xs font-display font-bold uppercase tracking-wider transition-colors cursor-pointer",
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

        {mode === "players" ? (
          <select
            aria-label="Filter by belt or badge"
            value={beltFilter}
            onChange={(e) => onBeltChange(e.target.value)}
            className="min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 text-base outline-none focus:border-zinc-500 cursor-pointer"
          >
            <option value="">All Belts & Badges</option>
            <option value="foundations">Foundations 26/26 Earned</option>
            {PROGRESSION_LEVELS.map((lvl) => {
              const cfg = getLevelConfig(lvl);
              return (
                <option key={lvl} value={String(lvl)}>
                  {lvl === 0
                    ? `${cfg.emoji} ${cfg.label} (LVL 0)`
                    : `${cfg.emoji} ${cfg.label}+ (LVL ${lvl}+)`}
                </option>
              );
            })}
          </select>
        ) : (
          <select
            aria-label="Filter by certification"
            value={certFilter}
            onChange={(e) => onCertChange(e.target.value)}
            className="min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 text-base outline-none focus:border-zinc-500 cursor-pointer"
          >
            <option value="">All Certifications</option>
            <option value="any">Any Certified (1+)</option>
            <option value="l1">LVL 1 Certified (100%)</option>
            <option value="strength">Strength Certified (100%)</option>
            <option value="speed">Speed Certified (100%)</option>
            <option value="l2">LVL 2 Certified (100%)</option>
            <option value="foundations">Foundations 26/26 Earned</option>
          </select>
        )}

        {availableCountries.length > 0 && (
          <select
            aria-label="Filter by country"
            value={countryFilter}
            onChange={(e) => onCountryChange(e.target.value)}
            className="min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 text-base outline-none focus:border-zinc-500 cursor-pointer max-w-[220px]"
          >
            <option value="">All Countries</option>
            {availableCountries.map((country) => (
              <option key={country} value={country}>
                {country}
              </option>
            ))}
          </select>
        )}
      </div>
    )}

    {/* Mobile Sort Selector */}
    <div className="sm:hidden flex items-center justify-between gap-2 pt-1">
      <span className="font-display text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
        Sort by
      </span>
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
        {mode === "players"
          ? (
              [
                { id: "total", label: "Total" },
                { id: "speed", label: "Speed" },
                { id: "skill", label: "Skill" },
                { id: "style", label: "Style" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onPlayerSortChange(opt.id)}
                className={cn(
                  "min-h-[44px] px-3 rounded-lg text-[11px] font-display font-bold uppercase tracking-wider transition-colors cursor-pointer shrink-0",
                  playerSort === opt.id
                    ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-950"
                    : "bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400",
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
                onClick={() => onCoachSortChange(opt.id)}
                className={cn(
                  "min-h-[44px] px-3 rounded-lg text-[11px] font-display font-bold uppercase tracking-wider transition-colors cursor-pointer shrink-0",
                  coachSort === opt.id
                    ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-950"
                    : "bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400",
                )}
              >
                {opt.label}
              </button>
            ))}
      </div>
    </div>
  </div>
);
