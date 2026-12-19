import React from "react";
import { useNavigate } from "react-router-dom";
import { ChevronDown, Crosshair, SlidersHorizontal, X } from "lucide-react";
import {
  FOUNDATIONS_REQUIRED_CLIPS,
  PROGRESSION_LEVELS,
  cn,
  getLevelConfig,
} from "../../../lib/apw-utils";
import { preloadRouteChunk } from "../../../lib/route-preload";
import { APWSearchInput } from "../../common/APWSearchInput";
import { APWSegmentedControl } from "../../common/APWSegmentedControl";
import { LevelMark, FoundationsMark } from "../../common/LevelMark";
import type {
  LeaderboardMode,
  PlayerSortColumn,
  SetterRoleFilter,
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
  canJumpToPinned: boolean;
  hasAnyFilter: boolean;
  searchInput: string;
  filtersOpen: boolean;
  activeFilterCount: number;
  activeFilterChips: ActiveFilterChip[];
  levelFilter: string;
  setterTrackFilter: SetterTrackFilter;
  setterRoleFilter: SetterRoleFilter;
  certFilter: string;
  countryFilter: string;
  availableCountries: string[];
  playerSort: PlayerSortColumn;
  onModeChange: (mode: LeaderboardMode) => void;
  onJumpToPinned: () => void;
  onOpenFoundations?: () => void;
  onResetFilters: () => void;
  onSearchChange: (value: string) => void;
  onToggleFilters: () => void;
  onLevelChange: (level: string) => void;
  onSetterTrackChange: (track: SetterTrackFilter) => void;
  onSetterRoleChange: (role: SetterRoleFilter) => void;
  onCertChange: (cert: string) => void;
  onCountryChange: (country: string) => void;
}

export const LeaderboardToolbar: React.FC<LeaderboardToolbarProps> = ({
  toolbarRef,
  mode,
  playersCount,
  settersCount,
  coachesCount,
  filteredCount,
  pinnedRank,
  canJumpToPinned,
  hasAnyFilter,
  searchInput,
  filtersOpen,
  activeFilterCount,
  activeFilterChips,
  levelFilter,
  setterTrackFilter,
  setterRoleFilter,
  certFilter,
  countryFilter,
  availableCountries,
  playerSort,
  onModeChange,
  onJumpToPinned,
  onOpenFoundations,
  onResetFilters,
  onSearchChange,
  onToggleFilters,
  onLevelChange,
  onSetterTrackChange,
  onSetterRoleChange,
  onCertChange,
  onCountryChange,
}) => {
  const title =
    mode === "players"
      ? "Players Leaderboard"
      : mode === "setters"
        ? "Setters Leaderboard"
        : "Coaches Leaderboard";

  const searchPlaceholder =
    mode === "players"
      ? playersCount > 0
        ? `search ${playersCount.toLocaleString()} players...`
        : "search players..."
      : mode === "setters"
        ? settersCount > 0
          ? `search ${settersCount.toLocaleString()} setters...`
          : "search setters..."
        : coachesCount > 0
          ? `search ${coachesCount.toLocaleString()} coaches...`
          : "search coaches...";

  const searchAriaLabel =
    mode === "players"
      ? "Search players"
      : mode === "setters"
        ? "Search setters"
        : "Search coaches";

  const navigate = useNavigate();
  const modeOptions = [
    {
      value: "players" as const,
      label: "Players",
      count: playersCount,
      onPrefetch: () => preloadRouteChunk("rankings"),
    },
    {
      value: "setters" as const,
      label: "Setters",
      count: settersCount,
      onPrefetch: () => preloadRouteChunk("rankings"),
    },
    {
      value: "coaches" as const,
      label: "Coaches",
      count: coachesCount,
      onPrefetch: () => preloadRouteChunk("rankings"),
    },
    {
      value: "hof" as const,
      label: "HOF",
      onPrefetch: () => preloadRouteChunk("hof"),
    },
  ];

  const selectRoleTab = (target: LeaderboardMode | "hof") => {
    if (target === "hof") {
      navigate("/hof");
    } else {
      onModeChange(target);
    }
  };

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
            {canJumpToPinned && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={onJumpToPinned}
                  className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[32px] font-semibold text-zinc-900 dark:text-white hover:underline cursor-pointer"
                >
                  <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {pinnedRank !== null ? `Jump to my rank (#${pinnedRank})` : "Jump to my rank"}
                  </span>
                </button>
              </>
            )}
            {mode === "players" && onOpenFoundations && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onMouseEnter={() => preloadRouteChunk("foundations")}
                  onFocus={() => preloadRouteChunk("foundations")}
                  onClick={onOpenFoundations}
                  className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[32px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  <FoundationsMark size="xs" />
                  <span>Foundations ({FOUNDATIONS_REQUIRED_CLIPS})</span>
                </button>
              </>
            )}
            {hasAnyFilter && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="min-h-[44px] sm:min-h-[32px] inline-flex items-center font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white underline underline-offset-2 cursor-pointer"
                >
                  Clear filters
                </button>
              </>
            )}
          </div>
        </div>

        <APWSegmentedControl
          ariaLabel="Leaderboard roles"
          value={mode}
          onChange={selectRoleTab}
          options={modeOptions}
          equalWidth={false}
          fullWidthOnMobile
        />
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
          {mode === "setters" && (
            <>
              <APWSegmentedControl
                ariaLabel="Setter discipline filter"
                value={setterTrackFilter}
                onChange={onSetterTrackChange}
                options={[
                  { value: "all", label: "All" },
                  { value: "speed", label: "Speed" },
                  { value: "skill", label: "Skill" },
                ]}
              />

              <APWSegmentedControl
                ariaLabel="Setter role filter"
                value={setterRoleFilter}
                onChange={onSetterRoleChange}
                options={[
                  { value: "all", label: "All Roles" },
                  { value: "lead", label: "Leads Only" },
                ]}
              />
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
                      : playerSort === "free"
                        ? "All Free Tiers"
                        : "All Level-Up Tiers"}
                </option>
                <option value="foundations">
                  Foundations ({FOUNDATIONS_REQUIRED_CLIPS}/{FOUNDATIONS_REQUIRED_CLIPS})
                </option>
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
                <option value="foundations">
                  Foundations {FOUNDATIONS_REQUIRED_CLIPS}/{FOUNDATIONS_REQUIRED_CLIPS} Earned
                </option>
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
    </div>
  );
};
