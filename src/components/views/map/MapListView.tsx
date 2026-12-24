import React, { useLayoutEffect, useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { CheckCircle2, ChevronDown, Compass, ListChecks, ListPlus, LocateFixed, WifiOff, X } from "lucide-react";
import { cn, formatEntityFlags } from "../../../lib/apw-utils";
import { MAX_SESSION_QUEUE_SPOTS, useSessionQueueStore } from "../../../store/useSessionQueueStore";
import { APWEmptyState } from "../../common/APWEmptyState";
import type { Athlete, SpotRecord } from "../../../types";
import {
  HAS_VALID_MAPBOX_TOKEN,
  formatCourseLength,
  formatDistance,
  type GeoCoords,
  type ListSortKey,
} from "./map-utils";

interface MapListViewProps {
  isHidden?: boolean;
  topBarHeight: number;
  sortedListSpots: SpotRecord[];
  selectedSpotId: string | null;
  clearedSpotIdSet: Set<string>;
  clearerCountBySpotId: Map<string, number>;
  pinnedAthlete: Athlete | null;
  distanceBySpotId: Map<string, number> | null;
  listSort: ListSortKey;
  onListSortChange: (sort: ListSortKey) => void;
  userCoords: GeoCoords | null;
  isLocating: boolean;
  onNearMe: () => void;
  onClearNearMe: () => void;
  hasActiveFilters: boolean;
  onResetAllFilters: () => void;
  mapUnavailableReason: string | null;
  isOnline: boolean;
  mapInitError: string | null;
  canUseInteractiveMap: boolean;
  onRetryMap: () => void;
  onSelectSpot: (spot: SpotRecord) => void;
  onFocusPinFromList: (spot: SpotRecord) => void;
}

export const MapListView: React.FC<MapListViewProps> = ({
  isHidden = false,
  topBarHeight,
  sortedListSpots,
  selectedSpotId,
  clearedSpotIdSet,
  clearerCountBySpotId,
  pinnedAthlete,
  distanceBySpotId,
  listSort,
  onListSortChange,
  userCoords,
  isLocating,
  onNearMe,
  onClearNearMe,
  hasActiveFilters,
  onResetAllFilters,
  mapUnavailableReason,
  isOnline,
  mapInitError,
  canUseInteractiveMap,
  onRetryMap,
  onSelectSpot,
  onFocusPinFromList,
}) => {
  const listScrollRef = useRef<HTMLDivElement>(null);
  const savedScrollTopRef = useRef(0);
  const queuedSpotIds = useSessionQueueStore((s) => s.spotIds);
  const toggleQueueSpot = useSessionQueueStore((s) => s.toggleSpot);

  const listVirtualizer = useVirtualizer({
    count: sortedListSpots.length,
    getScrollElement: () => listScrollRef.current,
    estimateSize: () => 84,
    overscan: 10,
  });

  useLayoutEffect(() => {
    if (!isHidden && listScrollRef.current) {
      listVirtualizer.measure();
      if (savedScrollTopRef.current > 0) {
        listScrollRef.current.scrollTop = savedScrollTopRef.current;
      }
    }
  }, [isHidden, listVirtualizer]);

  return (
    <div
      ref={listScrollRef}
      data-apw-allow-page-zoom="true"
      aria-hidden={isHidden || undefined}
      onScroll={() => {
        if (!isHidden && listScrollRef.current) {
          savedScrollTopRef.current = listScrollRef.current.scrollTop;
        }
      }}
      className={cn(
        "absolute inset-0 z-10 overflow-y-auto bg-[#fafafa] dark:bg-[#030303] pb-[calc(6rem+var(--safe-bottom))] md:pb-12 px-3 sm:px-6",
        isHidden && "hidden",
      )}
      style={{ paddingTop: topBarHeight + 12 }}
    >
      <div className="max-w-5xl mx-auto space-y-3">
        {/* Compact Offline / Map Unavailable Banner */}
        {mapUnavailableReason && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-white/[0.09] bg-white dark:bg-[#09090b] text-xs text-zinc-600 dark:text-zinc-400">
            <div className="flex items-center gap-2 min-w-0">
              <WifiOff className="w-4 h-4 shrink-0 text-zinc-500" aria-hidden="true" />
              <span>{mapUnavailableReason}</span>
            </div>
            {HAS_VALID_MAPBOX_TOKEN && isOnline && mapInitError && (
              <button
                type="button"
                onClick={onRetryMap}
                className="min-h-[44px] px-3 rounded-lg text-xs font-semibold text-zinc-950 dark:text-white underline cursor-pointer"
              >
                Retry map
              </button>
            )}
          </div>
        )}

        {/* List View Controls: Sort, Near Me */}
        <div className="flex flex-wrap items-center gap-2">

          <div className="relative inline-flex items-center">
            <select
              aria-label="Sort spots"
              value={listSort}
              onChange={(e) => {
                const next = e.target.value as ListSortKey;
                if (next === "nearest" && !userCoords) {
                  onNearMe();
                } else {
                  onListSortChange(next);
                }
              }}
              className="appearance-none min-h-[44px] pl-3.5 pr-9 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#09090b] apw-input-text text-zinc-900 dark:text-zinc-100 font-medium cursor-pointer"
            >
              <option value="newest">Sort: Newest set</option>
              <option value="cleared">Sort: Most cleared</option>
              <option value="name">Sort: Name A–Z</option>
              <option value="country">Sort: Country</option>
              <option value="nearest">Sort: Nearest to me</option>
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-2.5 w-4 h-4 text-zinc-500 dark:text-zinc-400"
              aria-hidden="true"
            />
          </div>

          {userCoords ? (
            <div className="inline-flex items-center rounded-xl border border-zinc-900/35 dark:border-white/25 bg-zinc-100/90 dark:bg-white/10 text-zinc-950 dark:text-white overflow-hidden">
              <button
                type="button"
                onClick={onNearMe}
                disabled={isLocating}
                className="inline-flex items-center gap-1.5 min-h-[44px] pl-3.5 pr-2 text-xs font-semibold hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <LocateFixed
                  className={cn("w-4 h-4", isLocating && "animate-pulse")}
                  aria-hidden="true"
                />
                <span>{isLocating ? "Locating..." : "Near me"}</span>
              </button>
              <button
                type="button"
                onClick={onClearNearMe}
                aria-label="Clear near me location"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center border-l border-zinc-300 dark:border-white/15 hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onNearMe}
              disabled={isLocating}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#09090b] text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 text-xs font-semibold transition-colors cursor-pointer"
            >
              <LocateFixed
                className={cn("w-4 h-4", isLocating && "animate-pulse")}
                aria-hidden="true"
              />
              <span>{isLocating ? "Locating..." : "Near me"}</span>
            </button>
          )}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={onResetAllFilters}
              className="ml-auto min-h-[44px] px-3 rounded-xl text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
            >
              Reset filters
            </button>
          )}
        </div>

        {sortedListSpots.length === 0 ? (
          <APWEmptyState
            title="No spots match your filters"
            description="Clear your search, country, discipline, or setter filter to view all verified spots."
            actionLabel="Reset filters"
            onAction={onResetAllFilters}
          />
        ) : (
          <div className="rounded-2xl border border-zinc-200 dark:border-white/[0.09] bg-white dark:bg-[#09090b] overflow-hidden">
            <div
              className="relative w-full"
              style={{ height: `${listVirtualizer.getTotalSize()}px` }}
            >
              {listVirtualizer.getVirtualItems().map((virtualRow) => {
                const spot = sortedListSpots[virtualRow.index];
                if (!spot) return null;
                const isCleared = clearedSpotIdSet.has(spot.id);
                const clearerCount = clearerCountBySpotId.get(spot.id) ?? 0;
                const isSelected = spot.id === selectedSpotId;
                const distKm = distanceBySpotId?.get(spot.id);
                const locationText = [spot.city, spot.state, spot.country]
                  .filter(Boolean)
                  .join(", ");

                return (
                  <div
                    key={spot.id}
                    data-index={virtualRow.index}
                    ref={listVirtualizer.measureElement}
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      width: "100%",
                      transform: `translateY(${virtualRow.start}px)`,
                    }}
                    className={cn(
                      "flex items-center justify-between gap-3 px-4 py-3 border-b border-zinc-100 dark:border-white/[0.06] transition-colors",
                      isSelected
                        ? "bg-zinc-100/90 dark:bg-white/[0.08]"
                        : "hover:bg-zinc-50 dark:hover:bg-white/[0.03]",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectSpot(spot)}
                      className="flex-1 min-w-0 min-h-[44px] text-left space-y-0.5 cursor-pointer py-0.5"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={cn(
                            "w-2.5 h-2.5 rounded-full shrink-0",
                            spot.track === "speed" ? "bg-[#f4792f]" : "bg-blue-500",
                          )}
                          aria-hidden="true"
                        />
                        <span className="font-display text-sm font-bold text-zinc-950 dark:text-white truncate">
                          {spot.name}
                        </span>
                        {typeof distKm === "number" && (
                          <span className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
                            {formatDistance(distKm)}
                          </span>
                        )}
                        {isCleared && (
                          <span
                            className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 shrink-0"
                            title={`Cleared by ${pinnedAthlete?.name}`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span className="hidden sm:inline">Cleared</span>
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-600 dark:text-zinc-400 pl-[18px]">
                        {spot.flag && (
                          <span className="emoji-font leading-none">
                            {formatEntityFlags(spot.flag)}
                          </span>
                        )}
                        <span>{locationText || "Location on record"}</span>
                        {clearerCount > 0 && (
                          <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                            · {clearerCount} cleared
                          </span>
                        )}
                        {spot.lengthMeters ? (
                          <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                            · {formatCourseLength(spot.lengthMeters)}
                          </span>
                        ) : null}
                        {spot.dateSet && (
                          <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                            · {spot.dateSet}
                          </span>
                        )}
                        {spot.leadNames.length > 0 && (
                          <span className="text-zinc-500 dark:text-zinc-400 truncate">
                            · Set by {spot.leadNames.join(", ")}
                          </span>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        aria-disabled={
                          !queuedSpotIds.includes(spot.id) &&
                          queuedSpotIds.length >= MAX_SESSION_QUEUE_SPOTS
                        }
                        onClick={() => toggleQueueSpot(spot.id)}
                        aria-pressed={queuedSpotIds.includes(spot.id)}
                        aria-label={
                          queuedSpotIds.includes(spot.id)
                            ? `Remove ${spot.name} from session queue`
                            : `Add ${spot.name} to session queue`
                        }
                        title={
                          queuedSpotIds.includes(spot.id)
                            ? "Queued in session"
                            : !queuedSpotIds.includes(spot.id) &&
                                queuedSpotIds.length >= MAX_SESSION_QUEUE_SPOTS
                              ? `Session queue limit (${MAX_SESSION_QUEUE_SPOTS} spots) reached`
                              : "Add to session queue"
                        }
                        className={cn(
                          "inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] px-2.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer",
                          queuedSpotIds.includes(spot.id)
                            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold"
                            : queuedSpotIds.length >= MAX_SESSION_QUEUE_SPOTS
                              ? "border-zinc-200 dark:border-white/10 text-zinc-300 dark:text-zinc-700"
                              : "border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10",
                        )}
                      >
                        {queuedSpotIds.includes(spot.id) ? (
                          <>
                            <ListChecks className="w-3.5 h-3.5" aria-hidden="true" />
                            <span className="hidden md:inline">Queued</span>
                          </>
                        ) : (
                          <>
                            <ListPlus className="w-3.5 h-3.5" aria-hidden="true" />
                            <span className="hidden md:inline">Queue</span>
                          </>
                        )}
                      </button>

                      {canUseInteractiveMap && (
                        <button
                          type="button"
                          onClick={() => onFocusPinFromList(spot)}
                          aria-label={`Show ${spot.name} on map`}
                          className="inline-flex items-center gap-1.5 min-w-[44px] min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
                        >
                          <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                          <span className="hidden sm:inline">Map</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
