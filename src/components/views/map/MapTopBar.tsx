import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Globe,
  List,
  ListChecks,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Pin,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { cn, formatEntityFlags, resolveCountryFlag } from "../../../lib/apw-utils";
import { SetterIcon } from "../../../lib/apw-icons";
import { APWSearchInput } from "../../common/APWSearchInput";
import { APWSegmentedControl } from "../../common/APWSegmentedControl";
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
  inViewCount: number;
  setterParam: string;
  activeSetter: Athlete | null;
  onSelectAthlete: (athlete: Athlete, preferredSection?: ProfileSection) => void;
  onClearSetter: () => void;
  countryFilter: string;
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
  inViewCount,
  setterParam,
  activeSetter,
  onSelectAthlete,
  onClearSetter,
  countryFilter,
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
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const displayedSpotCount = viewMode === "map" ? inViewCount : filteredCount;

  const activeSecondaryFilterCount =
    (setterParam ? 1 : 0) +
    (countryFilter !== "all" ? 1 : 0) +
    (cityFilter !== "all" ? 1 : 0) +
    (userCoords ? 1 : 0) +
    (pinnedAthlete && clearedFilter !== "all" ? 1 : 0) +
    (circuitOnly && sessionQueueCount > 0 ? 1 : 0);

  const hasSecondaryControls =
    Boolean(setterParam) ||
    countryFilter !== "all" ||
    cityFilter !== "all" ||
    Boolean(userCoords) ||
    Boolean(pinnedAthlete) ||
    (circuitOnly && sessionQueueCount > 0);

  useEffect(() => {
    if (!hasSecondaryControls && mobileFiltersOpen) {
      setMobileFiltersOpen(false);
    }
  }, [hasSecondaryControls, mobileFiltersOpen]);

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
        <div className="pointer-events-auto transform-gpu backface-hidden flex flex-col sm:flex-row items-stretch sm:items-center gap-2 rounded-2xl border border-zinc-200/90 dark:border-white/12 bg-white/95 dark:bg-zinc-950/95 p-2 shadow-lg shadow-black/5 dark:shadow-black/40">
          <APWSearchInput
            value={searchQuery}
            onValueChange={onSearchChange}
            placeholder={
              totalSpotsCount > 0
                ? `search ${totalSpotsCount.toLocaleString()} ${totalSpotsCount === 1 ? "spot" : "spots"}...`
                : "search spots..."
            }
            aria-label="Search spots"
            containerClassName="flex-1 min-w-0"
          />

          <div className="flex items-center justify-between sm:justify-end gap-1.5 sm:gap-2 min-w-0">
            {/* Discipline segmented filter (unified WAI-ARIA tablist, zero mobile scroll) */}
            <APWSegmentedControl
              ariaLabel="Filter spots by discipline"
              equalWidth={false}
              value={trackFilter}
              onChange={onTrackChange}
              className="flex-1 sm:flex-initial justify-between sm:justify-start p-0.5 sm:p-1"
              buttonClassName="flex-1 sm:flex-initial min-w-0 sm:min-w-[36px] px-1.5 sm:px-3.5 text-[11px] sm:text-xs"
              countClassName="text-[10px] sm:text-[11px]"
              options={[
                {
                  value: "all" as const,
                  label: "All",
                  count: counts.all,
                  showCountOnMobile: true,
                },
                {
                  value: "speed" as const,
                  label: (
                    <>
                      <span
                        className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-[#f4792f] shrink-0"
                        aria-hidden="true"
                      />
                      <span>Speed</span>
                    </>
                  ),
                  count: counts.speed,
                  showCountOnMobile: true,
                },
                {
                  value: "skill" as const,
                  label: (
                    <>
                      <span
                        className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-blue-500 shrink-0"
                        aria-hidden="true"
                      />
                      <span>Skill</span>
                    </>
                  ),
                  count: counts.skill,
                  showCountOnMobile: true,
                },
              ]}
            />

            {/* Map / List toggle for accessibility & offline resilience */}
            <APWSegmentedControl
              ariaLabel="Map display mode"
              value={viewMode}
              onChange={onViewModeChange}
              className="p-0.5 sm:p-1"
              buttonClassName="px-2 sm:px-3.5"
              options={[
                {
                  value: "map",
                  disabled: !canUseInteractiveMap,
                  ariaLabel: canUseInteractiveMap ? "Map view" : "Map view unavailable right now",
                  title: canUseInteractiveMap
                    ? "Map view"
                    : "Interactive map unavailable right now",
                  label: (
                    <>
                      <MapIcon className="w-3.5 h-3.5" aria-hidden="true" />
                      <span className="hidden md:inline">Map</span>
                    </>
                  ),
                },
                {
                  value: "list",
                  ariaLabel: "List view",
                  label: (
                    <>
                      <List className="w-3.5 h-3.5" aria-hidden="true" />
                      <span className="hidden md:inline">List</span>
                    </>
                  ),
                },
              ]}
            />
          </div>
        </div>

        {/* Mobile Compact Trigger & Dynamic In-View Count Row */}
        <div className="sm:hidden flex items-center gap-2">
          {hasSecondaryControls && (
            <button
              type="button"
              aria-expanded={mobileFiltersOpen}
              onClick={() => setMobileFiltersOpen((open) => !open)}
              className={cn(
                "pointer-events-auto inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border text-xs font-semibold shadow-sm transition-colors cursor-pointer whitespace-nowrap",
                mobileFiltersOpen || activeSecondaryFilterCount > 0
                  ? "border-zinc-900 dark:border-white bg-zinc-950 text-white dark:bg-white dark:text-zinc-950"
                  : "border-zinc-200/90 dark:border-white/12 bg-white/95 dark:bg-zinc-950/95 text-zinc-800 dark:text-zinc-200",
              )}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Filters</span>
              {activeSecondaryFilterCount > 0 && (
                <span className="font-mono text-[11px] tabular-nums opacity-85">
                  · {activeSecondaryFilterCount}
                </span>
              )}
            </button>
          )}

          {sessionQueueCount > 0 && onToggleSessionQueue && (
            <button
              type="button"
              onClick={onToggleSessionQueue}
              aria-pressed={isSessionQueueOpen}
              className={cn(
                "pointer-events-auto inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border text-xs font-semibold shadow-sm transition-colors cursor-pointer min-w-0",
                isSessionQueueOpen
                  ? "border-zinc-900 dark:border-white bg-zinc-950 text-white dark:bg-white dark:text-zinc-950"
                  : "border-emerald-500/40 bg-white/95 dark:bg-zinc-950/95 text-emerald-700 dark:text-emerald-300",
              )}
            >
              <ListChecks className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate max-w-[128px]">{sessionCircuitTitle || "Session"}</span>
              <span className="font-mono text-[11px] tabular-nums shrink-0">
                ({sessionQueueCount})
              </span>
            </button>
          )}

          <div className="pointer-events-auto ml-auto inline-flex items-center px-2.5 min-h-[44px] rounded-xl border border-zinc-200/80 dark:border-white/10 bg-white/95 dark:bg-zinc-950/95 text-[11px] font-mono tabular-nums text-zinc-600 dark:text-zinc-400 shadow-sm whitespace-nowrap">
            {displayedSpotCount} {displayedSpotCount === 1 ? "spot" : "spots"}
          </div>
        </div>

        {/* Secondary Status / Filter Row (collapsible on mobile, always inline on sm+) */}
        <div
          className={cn(
            "items-center gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain no-scrollbar flex-nowrap sm:flex-wrap -mx-3 px-3 py-0.5 sm:mx-0 sm:px-0",
            mobileFiltersOpen ? "flex" : "hidden sm:flex",
          )}
        >
          {setterParam && (
            <div className="pointer-events-auto shrink-0 inline-flex items-center gap-1.5 min-h-[44px] pl-3 pr-1 rounded-xl border border-zinc-300 dark:border-white/15 bg-white/95 dark:bg-zinc-950/95 shadow-sm text-xs">
              <SetterIcon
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

          {countryFilter !== "all" && (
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
            <div className="pointer-events-auto shrink-0 inline-flex items-center gap-0.5 p-0.5 rounded-xl border border-zinc-200/90 dark:border-white/12 bg-zinc-100/95 dark:bg-zinc-900/95 shadow-sm">
              <button
                type="button"
                onClick={() => onSelectAthlete(pinnedAthlete)}
                title={`Open ${pinnedAthlete.name}'s Passport`}
                className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] pl-2.5 pr-2 rounded-lg text-xs font-semibold text-zinc-900 dark:text-zinc-100 hover:bg-white/70 dark:hover:bg-white/10 transition-colors cursor-pointer"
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
              <APWSegmentedControl
                ariaLabel={`Filter by pinned athlete ${pinnedAthlete.name}`}
                equalWidth={false}
                size="xs"
                value={clearedFilter}
                onChange={onClearedFilterChange}
                className="border-0 bg-transparent dark:bg-transparent p-0"
                options={[
                  { value: "all" as const, label: "All" },
                  {
                    value: "cleared" as const,
                    label: (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Cleared</span>
                      </>
                    ),
                    count: counts.cleared,
                    showCountOnMobile: true,
                    activeClassName: "text-emerald-700 dark:text-emerald-400",
                  },
                  {
                    value: "uncleared" as const,
                    label: "Uncleared",
                    count: counts.uncleared,
                    showCountOnMobile: true,
                  },
                ]}
              />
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
                    "inline-flex items-center justify-center min-h-[44px] sm:min-h-[36px] rounded-lg transition-colors cursor-pointer whitespace-nowrap",
                    confirmingUnpin
                      ? "px-2.5 bg-red-500/12 text-red-600 dark:text-red-400 text-xs font-semibold"
                      : "min-w-[44px] sm:min-w-[36px] text-zinc-500 hover:text-zinc-950 dark:hover:text-white hover:bg-white/70 dark:hover:bg-white/10",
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
                "pointer-events-auto hidden sm:inline-flex shrink-0 items-center gap-1.5 min-h-[44px] px-3 rounded-xl border text-xs font-semibold shadow-sm transition-colors cursor-pointer",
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

          <div className="pointer-events-auto ml-auto hidden sm:inline-flex items-center gap-2 px-3 min-h-[44px] rounded-xl border border-zinc-200/80 dark:border-white/10 bg-white/95 dark:bg-zinc-950/95 text-xs font-mono tabular-nums text-zinc-600 dark:text-zinc-400 shadow-sm">
            <span>
              {displayedSpotCount} {displayedSpotCount === 1 ? "spot" : "spots"}
            </span>
            {pinnedAthlete && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-sans text-emerald-600 dark:text-emerald-400">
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
