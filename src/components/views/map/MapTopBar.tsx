import React, { useEffect, useState } from "react";
import { CheckCircle2, ChevronDown, Globe, List, ListChecks, LocateFixed, Map as MapIcon, MapPin, Pin, X } from "lucide-react";
import { cn, formatEntityFlags, resolveCountryFlag } from "../../../lib/apw-utils";
import { APWSearchInput } from "../../common/APWSearchInput";
import type { Athlete, ProfileSection } from "../../../types";
import type { ClearedFilter, GeoCoords, MapDisplayMode, TrackFilter } from "./map-utils";

interface MapTopBarProps {
  topBarRef: React.RefObject<HTMLDivElement | null>;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  trackFilter: TrackFilter;
  onTrackChange: (next: TrackFilter) => void;
  viewMode: MapDisplayMode;
  onViewModeChange: (next: MapDisplayMode) => void;
  canUseInteractiveMap: boolean;
  counts: {
    all: number;
    speed: number;
    skill: number;
    cleared: number;
    uncleared: number;
  };
  totalSpotsCount?: number;
  filteredCount: number;
  setterParam: string;
  activeSetter: Athlete | null;
  onSelectAthlete: (athlete: Athlete, preferredSection?: ProfileSection) => void;
  onClearSetter: () => void;
  availableCountries: Array<[string, number]>;
  countryBaseTotal: number;
  countryFilter: string;
  onCountryChange: (country: string) => void;
  onClearCountry: () => void;
  cityFilter: string;
  onClearCity: () => void;
  userCoords: GeoCoords | null;
  onClearNearMe: () => void;
  pinnedAthlete: Athlete | null;
  onUnpinAthlete?: () => void;
  clearedFilter: ClearedFilter;
  onClearedFilterChange: (next: ClearedFilter) => void;
  geoError: string | null;
  onDismissGeoError: () => void;
  sessionQueueCount?: number;
  sessionCircuitTitle?: string;
  isSessionQueueOpen?: boolean;
  onToggleSessionQueue?: () => void;
  circuitOnly?: boolean;
  onClearCircuitOnly?: () => void;
}

export const MapTopBar: React.FC<MapTopBarProps> = ({
  topBarRef,
  searchQuery,
  onSearchChange,
  trackFilter,
  onTrackChange,
  viewMode,
  onViewModeChange,
  canUseInteractiveMap,
  counts,
  totalSpotsCount = 0,
  filteredCount,
  setterParam,
  activeSetter,
  onSelectAthlete,
  onClearSetter,
  availableCountries,
  countryBaseTotal,
  countryFilter,
  onCountryChange,
  onClearCountry,
  cityFilter,
  onClearCity,
  userCoords,
  onClearNearMe,
  pinnedAthlete,
  onUnpinAthlete,
  clearedFilter,
  onClearedFilterChange,
  geoError,
  onDismissGeoError,
  sessionQueueCount = 0,
  sessionCircuitTitle = "",
  isSessionQueueOpen = false,
  onToggleSessionQueue,
  circuitOnly = false,
  onClearCircuitOnly,
}) => {
  const countryFlag = countryFilter !== "all" ? resolveCountryFlag(countryFilter) : "";
  const [confirmingUnpin, setConfirmingUnpin] = useState(false);

  useEffect(() => {
    setConfirmingUnpin(false);
  }, [pinnedAthlete?.slug]);

  useEffect(() => {
    if (!confirmingUnpin) return;
    const timer = window.setTimeout(() => {
      setConfirmingUnpin(false);
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [confirmingUnpin]);

  return (
    <div
      ref={topBarRef}
      className="pointer-events-none absolute top-0 inset-x-0 z-30 p-3 sm:p-4"
    >
      <div className="max-w-5xl mx-auto space-y-2">
        <div className="pointer-events-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-2 rounded-2xl border border-zinc-200/90 dark:border-white/12 bg-white/95 dark:bg-zinc-950/95 p-2 shadow-lg shadow-black/5 dark:shadow-black/40">
          <APWSearchInput
            value={searchQuery}
            onValueChange={onSearchChange}
            placeholder={
              totalSpotsCount > 0
                ? `search ${totalSpotsCount.toLocaleString()} spots, cities, or setters...`
                : "search spots, cities, or setters..."
            }
            aria-label="Search spots, cities, or setters"
            containerClassName="flex-1 min-w-0"
          />

          <div className="flex items-center justify-between sm:justify-end gap-2 min-w-0">
            {/* Discipline segmented filter */}
            <div
              className="inline-flex items-center p-0.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/80 dark:border-white/10 min-w-0 overflow-x-auto overflow-y-hidden overscroll-x-contain no-scrollbar"
              role="group"
              aria-label="Filter spots by discipline"
            >
              {(
                [
                  { id: "all", label: "All", count: counts.all },
                  { id: "speed", label: "Speed", count: counts.speed, dot: "bg-[#f4792f]" },
                  { id: "skill", label: "Skill", count: counts.skill, dot: "bg-blue-500" },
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
                      "inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-2.5 sm:px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0",
                      active
                        ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white font-semibold shadow-sm"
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
                        active ? "text-zinc-500 dark:text-zinc-300" : "text-zinc-400 dark:text-zinc-500",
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
              className="inline-flex items-center p-0.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/80 dark:border-white/10 shrink-0"
              role="group"
              aria-label="Map display mode"
            >
              <button
                type="button"
                disabled={!canUseInteractiveMap}
                onClick={() => onViewModeChange("map")}
                aria-pressed={viewMode === "map"}
                aria-label={
                  canUseInteractiveMap ? "Map view" : "Map view unavailable right now"
                }
                title={
                  canUseInteractiveMap ? "Map view" : "Interactive map unavailable right now"
                }
                className={cn(
                  "inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] sm:min-h-[38px] px-2.5 rounded-lg text-xs font-medium transition-colors",
                  !canUseInteractiveMap
                    ? "opacity-40 cursor-not-allowed text-zinc-500 dark:text-zinc-500"
                    : viewMode === "map"
                      ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white font-semibold shadow-sm cursor-pointer"
                      : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white cursor-pointer",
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
                  "inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] sm:min-h-[38px] px-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer",
                  viewMode === "list"
                    ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white font-semibold shadow-sm"
                    : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
                )}
              >
                <List className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden md:inline">List</span>
              </button>
            </div>
          </div>
        </div>

        {/* Secondary Status / Filter Row (single-row horizontal scroll rail on mobile, wrap on desktop) */}
        <div className="flex items-center gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain no-scrollbar flex-nowrap sm:flex-wrap -mx-3 px-3 py-0.5 sm:mx-0 sm:px-0">
          {setterParam && (
            <div className="pointer-events-auto shrink-0 inline-flex items-center gap-1.5 min-h-[44px] pl-3 pr-1 rounded-xl border border-zinc-300 dark:border-white/15 bg-white/95 dark:bg-zinc-950/95 shadow-sm text-xs">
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
                      {formatEntityFlags(activeSetter.flag)}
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
                className="min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center text-zinc-500 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {availableCountries.length > 1 && (
            <div className="pointer-events-auto shrink-0 inline-flex items-center rounded-xl border border-zinc-200/90 dark:border-white/12 bg-white/95 dark:bg-zinc-950/95 shadow-sm overflow-hidden">
              <div className="relative inline-flex items-center">
                <select
                  aria-label="Filter spots by country"
                  value={
                    countryFilter !== "all" &&
                    availableCountries.some(([c]) => c === countryFilter)
                      ? countryFilter
                      : "all"
                  }
                  onChange={(e) => onCountryChange(e.target.value)}
                  className="appearance-none min-h-[44px] max-w-[216px] pl-3.5 pr-9 bg-transparent apw-input-text text-zinc-900 dark:text-zinc-100 font-medium cursor-pointer"
                >
                  <option value="all">All countries ({countryBaseTotal})</option>
                  {availableCountries.map(([country, count]) => (
                    <option key={country} value={country}>
                      {country} ({count})
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-2.5 w-4 h-4 text-zinc-500 dark:text-zinc-400"
                  aria-hidden="true"
                />
              </div>
              {countryFilter !== "all" &&
                availableCountries.some(([c]) => c === countryFilter) && (
                  <button
                    type="button"
                    onClick={onClearCountry}
                    aria-label={`Clear ${countryFilter} country filter`}
                    className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center border-l border-zinc-200/80 dark:border-white/10 text-zinc-500 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
            </div>
          )}

          {countryFilter !== "all" &&
            (availableCountries.length <= 1 ||
              !availableCountries.some(([c]) => c === countryFilter)) && (
              <div className="pointer-events-auto shrink-0 inline-flex items-center gap-1.5 min-h-[44px] pl-3 pr-1 rounded-xl border border-zinc-300 dark:border-white/15 bg-white/95 dark:bg-zinc-950/95 shadow-sm text-xs">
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
                  className="min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center text-zinc-500 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

          {cityFilter !== "all" && (
            <div className="pointer-events-auto shrink-0 inline-flex items-center gap-1.5 min-h-[44px] pl-3 pr-1 rounded-xl border border-zinc-300 dark:border-white/15 bg-white/95 dark:bg-zinc-950/95 shadow-sm text-xs">
              <MapPin
                className="w-3.5 h-3.5 text-zinc-700 dark:text-zinc-300 shrink-0"
                aria-hidden="true"
              />
              <span className="text-zinc-500 dark:text-zinc-400">City:</span>
              <span className="font-semibold text-zinc-950 dark:text-white">{cityFilter}</span>
              <span className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
                ({filteredCount})
              </span>
              <button
                type="button"
                onClick={onClearCity}
                aria-label={`Clear ${cityFilter} city filter`}
                className="min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center text-zinc-500 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {userCoords && (
            <div className="pointer-events-auto shrink-0 inline-flex items-center gap-1.5 min-h-[44px] pl-3 pr-1 rounded-xl border border-[#4285F4]/35 dark:border-[#4285F4]/40 bg-white/95 dark:bg-zinc-950/95 shadow-sm text-xs text-zinc-950 dark:text-white">
              <LocateFixed
                className="w-3.5 h-3.5 text-[#1A73E8] dark:text-[#4285F4] shrink-0"
                aria-hidden="true"
              />
              <span className="font-semibold">Near me</span>
              <button
                type="button"
                onClick={onClearNearMe}
                aria-label="Clear near me location"
                className="min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center text-zinc-500 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {pinnedAthlete && (
            <div
              className="pointer-events-auto shrink-0 inline-flex items-center gap-0.5 p-0.5 rounded-xl border border-zinc-200/90 dark:border-white/12 bg-zinc-100/95 dark:bg-zinc-900/95 shadow-sm"
              role="group"
              aria-label={`Filter by pinned athlete ${pinnedAthlete.name}`}
            >
              <button
                type="button"
                onClick={() => onSelectAthlete(pinnedAthlete)}
                title={`Open ${pinnedAthlete.name}'s Passport`}
                className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[38px] pl-2.5 pr-2 rounded-lg text-xs font-semibold text-zinc-900 dark:text-zinc-100 hover:bg-white/70 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Pin className="w-3 h-3 shrink-0" fill="currentColor" aria-hidden="true" />
                <span className="truncate max-w-[110px] sm:max-w-[140px]">
                  {pinnedAthlete.name}
                </span>
              </button>
              <span
                aria-hidden="true"
                className="h-4 w-px bg-zinc-300/80 dark:bg-white/12 shrink-0"
              />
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
                      "inline-flex items-center gap-1 min-h-[44px] sm:min-h-[38px] px-2.5 rounded-lg text-xs font-medium tabular-nums transition-colors cursor-pointer",
                      active
                        ? opt.id === "cleared"
                          ? "bg-white dark:bg-zinc-800 text-emerald-700 dark:text-emerald-400 font-semibold shadow-sm"
                          : "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white font-semibold shadow-sm"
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
              {onUnpinAthlete && (
                <button
                  type="button"
                  onClick={() => {
                    if (confirmingUnpin) {
                      setConfirmingUnpin(false);
                      onUnpinAthlete();
                    } else {
                      setConfirmingUnpin(true);
                    }
                  }}
                  aria-label={
                    confirmingUnpin
                      ? `Confirm unpin ${pinnedAthlete.name}`
                      : `Unpin ${pinnedAthlete.name}`
                  }
                  title={
                    confirmingUnpin
                      ? `Tap again to unpin ${pinnedAthlete.name}`
                      : `Unpin ${pinnedAthlete.name}`
                  }
                  className={cn(
                    "inline-flex items-center justify-center min-h-[44px] sm:min-h-[38px] rounded-lg transition-colors cursor-pointer whitespace-nowrap",
                    confirmingUnpin
                      ? "px-2.5 bg-red-500/12 text-red-600 dark:text-red-400 text-xs font-semibold"
                      : "min-w-[44px] sm:min-w-[38px] text-zinc-500 hover:text-zinc-950 dark:hover:text-white hover:bg-white/70 dark:hover:bg-white/10",
                  )}
                >
                  {confirmingUnpin ? (
                    <span>Unpin?</span>
                  ) : (
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
              )}
            </div>
          )}

          {sessionQueueCount > 0 && onToggleSessionQueue && (
            <button
              type="button"
              onClick={onToggleSessionQueue}
              aria-pressed={isSessionQueueOpen}
              className={cn(
                "pointer-events-auto shrink-0 inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border text-xs font-semibold shadow-sm transition-colors cursor-pointer",
                isSessionQueueOpen
                  ? "border-zinc-900 dark:border-white bg-zinc-950 text-white dark:bg-white dark:text-zinc-950"
                  : "border-emerald-500/40 bg-white/95 dark:bg-zinc-950/95 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10",
              )}
            >
              <ListChecks className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate max-w-[140px] sm:max-w-[180px]">
                {sessionCircuitTitle || "Session"}
              </span>
              <span className="font-mono text-[11px] tabular-nums">({sessionQueueCount})</span>
            </button>
          )}

          {circuitOnly && sessionQueueCount > 0 && onClearCircuitOnly && (
            <div className="pointer-events-auto shrink-0 inline-flex items-center gap-1.5 min-h-[44px] pl-3 pr-1 rounded-xl border border-zinc-300 dark:border-white/15 bg-white/95 dark:bg-zinc-950/95 shadow-sm text-xs">
              <span className="font-semibold text-zinc-950 dark:text-white">Circuit only</span>
              <span className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
                ({filteredCount})
              </span>
              <button
                type="button"
                onClick={onClearCircuitOnly}
                aria-label="Exit circuit-only filter"
                className="min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center text-zinc-500 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="pointer-events-auto ml-auto hidden sm:inline-flex items-center gap-2 px-3 min-h-[44px] rounded-xl border border-zinc-200/80 dark:border-white/10 bg-white/95 dark:bg-zinc-950/95 text-xs tabular-nums text-zinc-600 dark:text-zinc-400 shadow-sm">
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
              className="min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
