import React from "react";
import { CheckCircle2, Globe, List, Map as MapIcon, MapPin, X } from "lucide-react";
import { cn, resolveCountryFlag } from "../../../lib/apw-utils";
import { APWSearchInput } from "../../common/APWSearchInput";
import type { Athlete, ProfileSection } from "../../../types";
import type { ClearedFilter, MapDisplayMode, TrackFilter } from "./map-utils";

interface MapTopBarProps {
  topBarRef: React.RefObject<HTMLDivElement | null>;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  trackFilter: TrackFilter;
  onTrackChange: (next: TrackFilter) => void;
  viewMode: MapDisplayMode;
  onViewModeChange: (next: MapDisplayMode) => void;
  counts: {
    all: number;
    speed: number;
    skill: number;
    cleared: number;
    uncleared: number;
  };
  filteredCount: number;
  setterParam: string;
  activeSetter: Athlete | null;
  onSelectAthlete: (athlete: Athlete, preferredSection?: ProfileSection) => void;
  onClearSetter: () => void;
  countryFilter: string;
  onClearCountry: () => void;
  pinnedAthlete: Athlete | null;
  clearedFilter: ClearedFilter;
  onClearedFilterChange: (next: ClearedFilter) => void;
  geoError: string | null;
  onDismissGeoError: () => void;
}

export const MapTopBar: React.FC<MapTopBarProps> = ({
  topBarRef,
  searchQuery,
  onSearchChange,
  trackFilter,
  onTrackChange,
  viewMode,
  onViewModeChange,
  counts,
  filteredCount,
  setterParam,
  activeSetter,
  onSelectAthlete,
  onClearSetter,
  countryFilter,
  onClearCountry,
  pinnedAthlete,
  clearedFilter,
  onClearedFilterChange,
  geoError,
  onDismissGeoError,
}) => {
  const countryFlag = countryFilter !== "all" ? resolveCountryFlag(countryFilter) : "";

  return (
    <div
      ref={topBarRef}
      className="pointer-events-none absolute top-0 inset-x-0 z-[450] p-3 sm:p-4"
    >
      <div className="max-w-5xl mx-auto space-y-2">
        <div className="pointer-events-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-2 rounded-2xl border border-zinc-200/90 dark:border-white/12 bg-white/95 dark:bg-zinc-950/92 backdrop-blur-md p-2 shadow-lg shadow-black/5 dark:shadow-black/40">
          <APWSearchInput
            value={searchQuery}
            onValueChange={onSearchChange}
            placeholder="search spots, cities, or setters..."
            aria-label="Search spots, cities, or setters"
            containerClassName="flex-1 min-w-0"
            className="h-11 bg-zinc-50 dark:bg-zinc-900 border-zinc-200/80 dark:border-white/10"
          />

          <div className="flex items-center justify-between sm:justify-end gap-2">
            {/* Discipline segmented filter */}
            <div
              className="inline-flex items-center p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/80 dark:border-white/10"
              role="group"
              aria-label="Filter spots by discipline"
            >
              {(
                [
                  { id: "all", label: "All", count: counts.all },
                  { id: "speed", label: "Speed", count: counts.speed, dot: "bg-blue-500" },
                  { id: "skill", label: "Skill", count: counts.skill, dot: "bg-purple-500" },
                ] as const
              ).map((item) => {
                const active = trackFilter === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onTrackChange(item.id)}
                    aria-pressed={active}
                    className={cn(
                      "inline-flex items-center gap-1.5 min-h-[44px] px-2.5 sm:px-3 rounded-lg font-display text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap",
                      active
                        ? "bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 shadow-sm"
                        : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
                    )}
                  >
                    {"dot" in item && (
                      <span
                        className={cn("w-2 h-2 rounded-full shrink-0", item.dot)}
                        aria-hidden="true"
                      />
                    )}
                    <span>{item.label}</span>
                    <span
                      className={cn(
                        "font-mono text-[11px] tabular-nums",
                        active ? "opacity-75" : "text-zinc-500 dark:text-zinc-500",
                      )}
                    >
                      {item.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Map / List toggle for accessibility & offline resilience */}
            <div
              className="inline-flex items-center p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/80 dark:border-white/10 shrink-0"
              role="group"
              aria-label="Map display mode"
            >
              <button
                type="button"
                onClick={() => onViewModeChange("map")}
                aria-pressed={viewMode === "map"}
                aria-label="Map view"
                className={cn(
                  "inline-flex items-center justify-center gap-1 min-w-[44px] min-h-[44px] px-2.5 rounded-lg font-display text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer",
                  viewMode === "map"
                    ? "bg-zinc-950 text-white dark:bg-white dark:text-zinc-950"
                    : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
                )}
              >
                <MapIcon className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden md:inline">Map</span>
              </button>
              <button
                type="button"
                onClick={() => onViewModeChange("list")}
                aria-pressed={viewMode === "list"}
                aria-label="List view"
                className={cn(
                  "inline-flex items-center justify-center gap-1 min-w-[44px] min-h-[44px] px-2.5 rounded-lg font-display text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer",
                  viewMode === "list"
                    ? "bg-zinc-950 text-white dark:bg-white dark:text-zinc-950"
                    : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
                )}
              >
                <List className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden md:inline">List</span>
              </button>
            </div>
          </div>
        </div>

        {/* Secondary Status / Filter Row (Setter, Country, Pinned Athlete Cleared overlay, Count) */}
        <div className="flex flex-wrap items-center gap-2">
          {setterParam && (
            <div className="pointer-events-auto inline-flex items-center gap-1.5 min-h-[44px] pl-3 pr-1 rounded-xl border border-zinc-300 dark:border-white/15 bg-white/95 dark:bg-zinc-950/92 backdrop-blur-md shadow-sm text-xs">
              <MapPin
                className="w-3.5 h-3.5 text-zinc-700 dark:text-zinc-300 shrink-0"
                aria-hidden="true"
              />
              <span className="text-zinc-500 dark:text-zinc-400">Setter:</span>
              {activeSetter ? (
                <button
                  type="button"
                  onClick={() => onSelectAthlete(activeSetter, "setters")}
                  className="inline-flex items-center gap-1 min-h-[44px] font-semibold text-zinc-950 dark:text-white hover:underline cursor-pointer"
                >
                  {activeSetter.flag && (
                    <span className="emoji-font leading-none">
                      {activeSetter.flag.split(" ")[0]}
                    </span>
                  )}
                  <span>{activeSetter.name}</span>
                </button>
              ) : (
                <span className="font-semibold text-zinc-950 dark:text-white">
                  {setterParam}
                </span>
              )}
              <span className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
                ({filteredCount})
              </span>
              <button
                type="button"
                onClick={onClearSetter}
                aria-label="Clear setter filter"
                className="min-w-[44px] min-h-[44px] -my-1 rounded-lg flex items-center justify-center text-zinc-500 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {countryFilter !== "all" && (
            <div className="pointer-events-auto inline-flex items-center gap-1.5 min-h-[44px] pl-3 pr-1 rounded-xl border border-zinc-300 dark:border-white/15 bg-white/95 dark:bg-zinc-950/92 backdrop-blur-md shadow-sm text-xs">
              {countryFlag ? (
                <span className="emoji-font text-sm leading-none" aria-hidden="true">
                  {countryFlag}
                </span>
              ) : (
                <Globe
                  className="w-3.5 h-3.5 text-zinc-700 dark:text-zinc-300 shrink-0"
                  aria-hidden="true"
                />
              )}
              <span className="font-semibold text-zinc-950 dark:text-white">
                {countryFilter}
              </span>
              <span className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
                ({filteredCount})
              </span>
              <button
                type="button"
                onClick={onClearCountry}
                aria-label={`Clear ${countryFilter} country filter`}
                className="min-w-[44px] min-h-[44px] -my-1 rounded-lg flex items-center justify-center text-zinc-500 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {pinnedAthlete && (
            <div
              className="pointer-events-auto inline-flex items-center gap-1 p-1 rounded-xl border border-zinc-200/90 dark:border-white/12 bg-white/95 dark:bg-zinc-950/92 backdrop-blur-md shadow-sm"
              role="group"
              aria-label="Filter by pinned athlete progress"
            >
              {(
                [
                  { id: "all", label: "All" },
                  { id: "cleared", label: `Cleared ${counts.cleared}` },
                  { id: "uncleared", label: `Uncleared ${counts.uncleared}` },
                ] as const
              ).map((opt) => {
                const active = clearedFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onClearedFilterChange(opt.id)}
                    aria-pressed={active}
                    className={cn(
                      "inline-flex items-center gap-1 min-h-[44px] px-2.5 rounded-lg font-mono text-[11px] font-semibold tabular-nums transition-colors cursor-pointer",
                      active
                        ? opt.id === "cleared"
                          ? "bg-emerald-600 text-white"
                          : "bg-zinc-950 text-white dark:bg-white dark:text-zinc-950"
                        : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
                    )}
                  >
                    {opt.id === "cleared" && (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="pointer-events-auto ml-auto hidden sm:inline-flex items-center gap-2 px-3 min-h-[44px] rounded-xl border border-zinc-200/80 dark:border-white/10 bg-white/90 dark:bg-zinc-950/88 backdrop-blur-md text-[11px] font-mono tabular-nums text-zinc-600 dark:text-zinc-400 shadow-sm">
            <span>
              {filteredCount} {filteredCount === 1 ? "spot" : "spots"}
            </span>
            {pinnedAthlete && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                  <span
                    className="w-2 h-2 rounded-full ring-2 ring-emerald-500 bg-transparent"
                    aria-hidden="true"
                  />
                  <span>Cleared ring</span>
                </span>
              </>
            )}
          </div>
        </div>

        {/* Non-blocking Geolocation Error Toast */}
        {geoError && (
          <div className="pointer-events-auto inline-flex items-center gap-2 pl-3 pr-1 min-h-[44px] rounded-xl border border-amber-500/30 bg-amber-50/95 dark:bg-amber-950/85 text-amber-900 dark:text-amber-200 text-xs shadow-sm">
            <span>{geoError}</span>
            <button
              type="button"
              onClick={onDismissGeoError}
              aria-label="Dismiss location message"
              className="min-w-[44px] min-h-[44px] -my-1 rounded-lg flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
