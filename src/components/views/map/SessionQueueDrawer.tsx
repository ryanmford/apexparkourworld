import React, { useMemo } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Circle,
  Compass,
  Filter,
  ListChecks,
  Navigation,
  Play,
  Plus,
  RotateCcw,
  Route as RouteIcon,
  Share,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import {
  MAX_WALKING_ROUTE_STOPS,
  buildSessionWalkingRouteUrl,
  computeSessionQueueProjection,
  isSafeHttpUrl,
} from "../../../lib/apw-utils";
import { cn } from "../../../lib/cn";
import { preloadRouteChunk } from "../../../lib/route-preload";
import { useShareAction } from "../../../hooks/useShareAction";
import {
  useAppStore,
  type VideoPlaylistItem,
} from "../../../store/useAppStore";
import { APWMapSheet } from "./APWMapSheet";
import {
  MAX_CIRCUIT_TITLE_LENGTH,
  cleanCircuitTitle,
  useSessionQueueStore,
} from "../../../store/useSessionQueueStore";
import { LevelMark } from "../../common/LevelMark";
import type { Athlete, SpotRecord } from "../../../types";
import {
  buildSessionShareUrl,
  computeSessionCircuitDistanceKm,
  formatDistance,
  haversineKm,
  optimizeNearestNeighborCircuit,
  resolveSpotPreviewVideo,
  type CircuitElevationStats,
  type GeoCoords,
} from "./map-utils";

interface SessionQueueDrawerProps {
  queuedSpots: SpotRecord[];
  pinnedAthlete: Athlete | null;
  collidingSpotKeys: Set<string>;
  clearedSpotIdSet: Set<string>;
  userCoords: GeoCoords | null;
  circuitElevation?: CircuitElevationStats | null;
  canUseInteractiveMap: boolean;
  onSelectSpot: (spot: SpotRecord) => void;
  onFitQueue: (spots: SpotRecord[]) => void;
  onClose: () => void;
}

export const SessionQueueDrawer: React.FC<SessionQueueDrawerProps> = ({
  queuedSpots,
  pinnedAthlete,
  collidingSpotKeys,
  clearedSpotIdSet,
  userCoords,
  circuitElevation,
  canUseInteractiveMap,
  onSelectSpot,
  onFitQueue,
  onClose,
}) => {
  const removeSpot = useSessionQueueStore((s) => s.removeSpot);
  const moveSpot = useSessionQueueStore((s) => s.moveSpot);
  const setSpotIds = useSessionQueueStore((s) => s.setSpotIds);
  const clearQueue = useSessionQueueStore((s) => s.clearQueue);
  const circuitTitle = useSessionQueueStore((s) => s.circuitTitle);
  const setCircuitTitle = useSessionQueueStore((s) => s.setCircuitTitle);
  const circuitOnly = useSessionQueueStore((s) => s.circuitOnly);
  const setCircuitOnly = useSessionQueueStore((s) => s.setCircuitOnly);
  const fieldMode = useSessionQueueStore((s) => s.fieldMode);
  const setFieldMode = useSessionQueueStore((s) => s.setFieldMode);
  const activeFieldStopId = useSessionQueueStore((s) => s.activeFieldStopId);
  const setActiveFieldStopId = useSessionQueueStore((s) => s.setActiveFieldStopId);
  const completedSpotIds = useSessionQueueStore((s) => s.completedSpotIds);
  const toggleSpotCompleted = useSessionQueueStore((s) => s.toggleSpotCompleted);
  const resetCompletedSpots = useSessionQueueStore((s) => s.resetCompletedSpots);

  const openSubmitModal = useAppStore((s) => s.openSubmitModal);
  const openVideo = useAppStore((s) => s.openVideo);

  const { status: shareState, triggerShare } = useShareAction();

  const cleanedTitle = useMemo(() => cleanCircuitTitle(circuitTitle), [circuitTitle]);

  const completedSet = useMemo(() => new Set(completedSpotIds), [completedSpotIds]);

  const completedInQueueCount = useMemo(
    () => queuedSpots.reduce((acc, s) => acc + (completedSet.has(s.id) ? 1 : 0), 0),
    [completedSet, queuedSpots],
  );

  const activeFieldStopEntry = useMemo(() => {
    if (activeFieldStopId) {
      const explicitIdx = queuedSpots.findIndex((s) => s.id === activeFieldStopId);
      if (explicitIdx !== -1) {
        return { spot: queuedSpots[explicitIdx], index: explicitIdx };
      }
    }
    for (let i = 0; i < queuedSpots.length; i++) {
      if (!completedSet.has(queuedSpots[i].id)) {
        return { spot: queuedSpots[i], index: i };
      }
    }
    return null;
  }, [activeFieldStopId, completedSet, queuedSpots]);

  const handleToggleActiveStopDone = () => {
    if (!activeFieldStopEntry) return;
    const currentId = activeFieldStopEntry.spot.id;
    const wasCompleted = completedSet.has(currentId);
    toggleSpotCompleted(currentId);
    if (wasCompleted) {
      setActiveFieldStopId(currentId);
      return;
    }
    const nextUncompleted =
      queuedSpots.find(
        (s, idx) =>
          idx > activeFieldStopEntry.index && s.id !== currentId && !completedSet.has(s.id),
      ) || queuedSpots.find((s) => s.id !== currentId && !completedSet.has(s.id));
    setActiveFieldStopId(nextUncompleted?.id ?? null);
    if (nextUncompleted && canUseInteractiveMap) {
      onSelectSpot(nextUncompleted);
    }
  };

  const handleShareSession = async () => {
    const url = buildSessionShareUrl(queuedSpots, undefined, { title: cleanedTitle });
    const countLabel = `${queuedSpots.length} ${queuedSpots.length === 1 ? "spot" : "spots"}`;
    await triggerShare({
      title: cleanedTitle
        ? `${cleanedTitle} (${countLabel}) — APEX PARKOUR WORLD`
        : `Spot Circuit (${countLabel}) — APEX PARKOUR WORLD`,
      text: queuedSpots.map((s, idx) => `${idx + 1}. ${s.name}`).join(" · "),
      url,
    });
  };

  const projection = useMemo(
    () => computeSessionQueueProjection(queuedSpots, pinnedAthlete, collidingSpotKeys),
    [collidingSpotKeys, pinnedAthlete, queuedSpots],
  );

  const walkingRouteUrl = useMemo(
    () => buildSessionWalkingRouteUrl(queuedSpots, userCoords),
    [queuedSpots, userCoords],
  );

  const circuitDistanceKm = useMemo(
    () => computeSessionCircuitDistanceKm(queuedSpots, userCoords),
    [queuedSpots, userCoords],
  );

  const clearedInQueueCount = useMemo(
    () => queuedSpots.reduce((acc, s) => acc + (clearedSpotIdSet.has(s.id) ? 1 : 0), 0),
    [clearedSpotIdSet, queuedSpots],
  );

  const canOptimizeOrder = userCoords ? queuedSpots.length >= 2 : queuedSpots.length >= 3;

  const handleOptimizeNearestOrder = () => {
    if (!canOptimizeOrder) return;
    const ordered = optimizeNearestNeighborCircuit(queuedSpots, userCoords);
    setSpotIds(ordered.map((s) => s.id));
  };

  const circuitVideoData = useMemo(() => {
    const playlist: VideoPlaylistItem[] = [];
    const bySpotId = new Map<
      string,
      { url: string; label: string; modalTitle: string; index: number }
    >();
    queuedSpots.forEach((spot, idx) => {
      const preview = resolveSpotPreviewVideo(spot);
      if (!preview) return;
      const modalTitle = `${spot.name} — ${preview.label}`;
      const itemIndex = playlist.length;
      playlist.push({
        url: preview.url,
        title: modalTitle,
        subtitle: `Stop ${idx + 1}/${queuedSpots.length}${spot.city ? ` · ${spot.city}` : ""}`,
        badge: spot.track === "speed" ? "Speed" : "Skill",
      });
      bySpotId.set(spot.id, {
        url: preview.url,
        label: preview.label,
        modalTitle,
        index: itemIndex,
      });
    });
    return { playlist, bySpotId };
  }, [queuedSpots]);

  if (queuedSpots.length === 0) return null;

  const activeFieldSpot = activeFieldStopEntry?.spot ?? null;
  const isActiveFieldSpotDone = Boolean(activeFieldSpot && completedSet.has(activeFieldSpot.id));
  const activeFieldDistKm =
    activeFieldSpot && userCoords
      ? haversineKm(userCoords, { lat: activeFieldSpot.lat, lng: activeFieldSpot.lng })
      : null;
  const activeFieldDirectionsUrl = activeFieldSpot
    ? buildSessionWalkingRouteUrl([activeFieldSpot], userCoords) ||
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        `${activeFieldSpot.lat},${activeFieldSpot.lng}`,
      )}`
    : null;
  const activeFieldHasRules = Boolean(
    activeFieldSpot?.rulesUrl && isSafeHttpUrl(activeFieldSpot.rulesUrl),
  );
  const activeFieldVideo = activeFieldSpot
    ? circuitVideoData.bySpotId.get(activeFieldSpot.id) ?? null
    : null;
  const remainingAfterActive = queuedSpots.length - completedInQueueCount - (isActiveFieldSpotDone ? 0 : 1);

  const headerNode = (
    <div className="flex items-center justify-between gap-3 px-4 sm:px-5 pt-2 md:pt-4 pb-2.5 border-b border-zinc-200/80 dark:border-white/10">
      <div className="min-w-0">
        <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
          Spot Circuit
        </div>
        <h2 className="font-display text-base sm:text-lg font-bold text-zinc-950 dark:text-white truncate">
          {cleanedTitle || `${queuedSpots.length} ${queuedSpots.length === 1 ? "spot" : "spots"} planned`}
        </h2>
        <div className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400 truncate">
          {cleanedTitle && (
            <span>
              {queuedSpots.length} {queuedSpots.length === 1 ? "spot" : "spots"}
              {queuedSpots.length >= 2 && circuitDistanceKm > 0 ? " · " : ""}
            </span>
          )}
          {queuedSpots.length >= 2 && circuitDistanceKm > 0 && (
            <span>
              {formatDistance(circuitDistanceKm)} circuit
              {userCoords ? " from you" : " from stop 1"}
            </span>
          )}
          {queuedSpots.length >= 2 &&
            circuitElevation &&
            (circuitElevation.gainMeters > 0 || circuitElevation.lossMeters > 0) && (
              <span title="Estimated terrain elevation gain and descent across this circuit">
                {" · "}↑{circuitElevation.gainMeters}m ↓{circuitElevation.lossMeters}m
              </span>
            )}
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {canOptimizeOrder && (
          <button
            type="button"
            onClick={handleOptimizeNearestOrder}
            title={
              userCoords
                ? "Sort stops by walking proximity from your location"
                : "Find the shortest walking circuit across all stops"
            }
            className="inline-flex items-center gap-1.5 min-h-[44px] px-2.5 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-white/10 text-xs font-medium text-zinc-800 dark:text-zinc-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RouteIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Nearest order</span>
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close session queue"
          className="min-w-[44px] min-h-[44px] -mr-2 rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );

  const footerNode = (
    <div className="shrink-0 px-4 sm:px-5 pt-2.5 pb-[calc(1rem+var(--safe-bottom))] md:pb-4 border-t border-zinc-200/80 dark:border-white/10 bg-white dark:bg-zinc-950 space-y-2">
      <div className="flex items-center gap-1.5">
        {walkingRouteUrl && (
          <a
            href={walkingRouteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity"
          >
            <Navigation className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {queuedSpots.length > MAX_WALKING_ROUTE_STOPS
                ? `Walking route (first ${MAX_WALKING_ROUTE_STOPS})`
                : "Walking route"}
            </span>
          </a>
        )}

        {canUseInteractiveMap && (
          <button
            type="button"
            onClick={() => onFitQueue(queuedSpots)}
            title="Fit queued pins on map"
            aria-label="Fit queued pins on map"
            className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-white/10 text-xs font-semibold text-zinc-800 dark:text-zinc-200 inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <Compass className="w-4 h-4 shrink-0" aria-hidden="true" />
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            void handleShareSession();
          }}
          title="Share session queue link"
          aria-label="Share session queue link"
          className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-white/10 text-xs font-semibold text-zinc-800 dark:text-zinc-200 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {shareState === "copied" || shareState === "shared" ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              <span className="text-emerald-600 dark:text-emerald-400">
                {shareState === "shared" ? "Shared" : "Copied"}
              </span>
            </>
          ) : shareState === "failed" ? (
            <span className="text-amber-600 dark:text-amber-400">Copy failed</span>
          ) : (
            <Share className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={clearQueue}
          className="min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-white/10 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white inline-flex items-center justify-center transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          Clear
        </button>
      </div>
    </div>
  );

  return (
    <APWMapSheet
      isOpen={queuedSpots.length > 0}
      onClose={onClose}
      ariaLabel="Session queue planner"
      desktopWidthClass="md:w-[392px]"
      header={headerNode}
      footer={footerNode}
      bodyClassName="px-4 sm:px-5 py-3.5 space-y-3.5"
    >
        {/* Circuit Title & Mode Toggles */}
        <div className="space-y-2">
          <div className="relative min-w-0">
            <input
              type="text"
              value={circuitTitle}
              maxLength={MAX_CIRCUIT_TITLE_LENGTH}
              onChange={(e) => setCircuitTitle(e.target.value)}
              onBlur={() => setCircuitTitle(cleanCircuitTitle(circuitTitle))}
              placeholder="Name this spot circuit..."
              aria-label="Spot circuit name"
              className="w-full min-h-[44px] pl-3 pr-11 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50/90 dark:bg-zinc-900/70 apw-input-text text-zinc-950 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-900/20 dark:focus:ring-white/25 transition-shadow"
            />
            {circuitTitle.length > 0 && (
              <button
                type="button"
                onClick={() => setCircuitTitle("")}
                aria-label="Clear circuit name"
                className="absolute right-0 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] rounded-xl inline-flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setFieldMode(!fieldMode)}
              aria-pressed={fieldMode}
              title="Step-by-step on-location checklist with 1-tap directions, walkthrough, and run verification"
              className={cn(
                "inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap",
                fieldMode
                  ? "border-zinc-950 dark:border-white bg-zinc-950 text-white dark:bg-white dark:text-zinc-950"
                  : "border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10",
              )}
            >
              <ListChecks className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Field mode</span>
            </button>

            <button
              type="button"
              onClick={() => setCircuitOnly(!circuitOnly)}
              aria-pressed={circuitOnly}
              title="Show only these circuit stops on the map and list"
              className={cn(
                "inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap",
                circuitOnly
                  ? "border-zinc-950 dark:border-white bg-zinc-950 text-white dark:bg-white dark:text-zinc-950"
                  : "border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10",
              )}
            >
              <Filter className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Circuit only</span>
            </button>
          </div>
        </div>

        {/* Outdoor Field Mode Active Stop Card */}
        {fieldMode && (
          <div className="rounded-xl border border-zinc-300 dark:border-white/18 bg-white dark:bg-zinc-900/90 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-mono font-semibold tabular-nums text-zinc-600 dark:text-zinc-300">
                {completedInQueueCount === queuedSpots.length && !activeFieldStopEntry
                  ? `Circuit complete · ${queuedSpots.length}/${queuedSpots.length} done`
                  : activeFieldStopEntry
                    ? `Stop ${activeFieldStopEntry.index + 1} of ${queuedSpots.length} · ${completedInQueueCount} done`
                    : `Circuit complete · ${queuedSpots.length}/${queuedSpots.length} done`}
              </div>
              {completedInQueueCount > 0 && (
                <button
                  type="button"
                  onClick={resetCompletedSpots}
                  className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[32px] px-2 rounded-lg text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            {queuedSpots.length > 1 && (
              <div
                role="group"
                aria-label="Jump to circuit stop"
                className="flex flex-wrap items-center gap-1"
              >
                {queuedSpots.map((spot, idx) => {
                  const isCurrent = activeFieldStopEntry?.spot.id === spot.id;
                  const isDone = completedSet.has(spot.id);
                  return (
                    <button
                      key={spot.id}
                      type="button"
                      onClick={() => {
                        setActiveFieldStopId(spot.id);
                        if (canUseInteractiveMap) {
                          onSelectSpot(spot);
                        }
                      }}
                      aria-current={isCurrent ? "step" : undefined}
                      aria-label={`Jump to stop ${idx + 1}: ${spot.name}${isDone ? " (completed)" : ""}`}
                      title={`${idx + 1}. ${spot.name}`}
                      className={cn(
                        "min-w-[36px] min-h-[36px] px-2 rounded-lg border font-mono text-[11px] font-bold tabular-nums inline-flex items-center justify-center gap-1 transition-colors cursor-pointer",
                        isCurrent
                          ? "border-zinc-950 dark:border-white bg-zinc-950 text-white dark:bg-white dark:text-zinc-950"
                          : isDone
                            ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
                            : "border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-950 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10",
                      )}
                    >
                      {isDone && <Check className="w-3 h-3 shrink-0" aria-hidden="true" />}
                      <span>{idx + 1}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {activeFieldSpot ? (
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => onSelectSpot(activeFieldSpot)}
                  className="w-full text-left space-y-0.5 cursor-pointer group"
                >
                  <div className="font-display text-sm sm:text-base font-bold text-zinc-950 dark:text-white group-hover:underline truncate">
                    {activeFieldSpot.name}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                    <span
                      className={cn(
                        "font-semibold",
                        activeFieldSpot.track === "speed"
                          ? "text-orange-600 dark:text-orange-400"
                          : "text-blue-600 dark:text-blue-400",
                      )}
                    >
                      {activeFieldSpot.track === "speed" ? "Speed" : "Skill"}
                    </span>
                    {activeFieldSpot.city && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{activeFieldSpot.city}</span>
                      </>
                    )}
                    {activeFieldDistKm !== null && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatDistance(activeFieldDistKm)}
                        </span>
                      </>
                    )}
                  </div>
                </button>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={handleToggleActiveStopDone}
                    className={cn(
                      "col-span-2 min-h-[44px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-opacity cursor-pointer whitespace-nowrap",
                      isActiveFieldSpotDone
                        ? "border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:opacity-90"
                        : "bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 hover:opacity-90",
                    )}
                  >
                    <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {isActiveFieldSpotDone
                        ? "Completed · Tap to mark incomplete"
                        : remainingAfterActive > 0
                          ? "Mark done · Next stop"
                          : "Mark final stop done"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onPointerEnter={() => preloadRouteChunk("submit")}
                    onFocus={() => preloadRouteChunk("submit")}
                    onClick={() =>
                      openSubmitModal({
                        category: activeFieldSpot.track,
                        athleteName: pinnedAthlete?.name,
                        targetName: activeFieldSpot.name,
                        location:
                          [activeFieldSpot.city, activeFieldSpot.country]
                            .filter(Boolean)
                            .join(", ") || undefined,
                      })
                    }
                    className="min-h-[44px] px-2.5 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-950 hover:bg-zinc-100 dark:hover:bg-white/10 text-xs font-semibold text-zinc-900 dark:text-zinc-100 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Verify run</span>
                  </button>

                  {activeFieldDirectionsUrl && (
                    <a
                      href={activeFieldDirectionsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[44px] px-2.5 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-950 hover:bg-zinc-100 dark:hover:bg-white/10 text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Navigation className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Directions</span>
                    </a>
                  )}

                  {activeFieldVideo && (
                    <button
                      type="button"
                      onMouseEnter={() => preloadRouteChunk("video")}
                      onFocus={() => preloadRouteChunk("video")}
                      onClick={() =>
                        openVideo(
                          activeFieldVideo.url,
                          activeFieldVideo.modalTitle,
                          circuitVideoData.playlist.length > 1
                            ? {
                                playlist: circuitVideoData.playlist,
                                initialIndex: activeFieldVideo.index,
                              }
                            : undefined,
                        )
                      }
                      className="col-span-2 min-h-[44px] px-2.5 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-950 hover:bg-zinc-100 dark:hover:bg-white/10 text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true" />
                      <span>{activeFieldHasRules ? "Watch walkthrough" : "Watch spot clip"}</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                All {queuedSpots.length} {queuedSpots.length === 1 ? "stop" : "stops"} checked off. Submit any unlogged clips to level up your public record.
              </div>
            )}
          </div>
        )}

        {/* Level-Up System Session Projection */}
        <div className="rounded-xl border border-zinc-200/90 dark:border-white/12 bg-zinc-50/80 dark:bg-zinc-900/60 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
            <span>
              {pinnedAthlete ? `${pinnedAthlete.name} · Level-Up Projection` : "Session Level-Up Value"}
            </span>
            <span className="font-mono tabular-nums normal-case tracking-normal text-zinc-700 dark:text-zinc-300">
              {projection.unclearedCount > 0
                ? `+${projection.unclearedCount} LVL`
                : "PR repeat"}
            </span>
          </div>

          {pinnedAthlete ? (
            <>
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-600 dark:text-zinc-400">
                  <span>Circuit progress</span>
                  <span className="font-mono font-semibold tabular-nums text-zinc-900 dark:text-zinc-200">
                    {clearedInQueueCount} / {queuedSpots.length} cleared
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-label="Cleared stops in circuit"
                  aria-valuemin={0}
                  aria-valuemax={queuedSpots.length}
                  aria-valuenow={clearedInQueueCount}
                  className="h-1.5 w-full rounded-full bg-zinc-200/90 dark:bg-white/10 overflow-hidden"
                >
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-[width] duration-200"
                    style={{
                      width: `${Math.round((clearedInQueueCount / queuedSpots.length) * 100)}%`,
                    }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-orange-500/20 bg-orange-500/[0.06] px-2.5 py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-orange-700 dark:text-orange-300">
                      Speed
                    </div>
                    <div className="font-mono text-xs font-bold tabular-nums text-zinc-950 dark:text-white">
                      {projection.speedGain > 0
                        ? `LVL ${projection.baseSpeedLevel} → ${projection.projectedSpeedLevel}`
                        : `LVL ${projection.baseSpeedLevel}`}
                    </div>
                  </div>
                  <LevelMark level={projection.projectedSpeedLevel} size="xs" />
                </div>

                <div className="rounded-lg border border-blue-500/20 bg-blue-500/[0.06] px-2.5 py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                      Skill
                    </div>
                    <div className="font-mono text-xs font-bold tabular-nums text-zinc-950 dark:text-white">
                      {projection.skillGain > 0
                        ? `LVL ${projection.baseSkillLevel} → ${projection.projectedSkillLevel}`
                        : `LVL ${projection.baseSkillLevel}`}
                    </div>
                  </div>
                  <LevelMark level={projection.projectedSkillLevel} size="xs" />
                </div>
              </div>

              {(projection.speedTierUp || projection.skillTierUp) && (
                <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 pt-0.5">
                  <TrendingUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {projection.speedTierUp && projection.skillTierUp
                      ? `Unlocks ${projection.speedTierAfter.label} in Speed and ${projection.skillTierAfter.label} in Skill.`
                      : projection.speedTierUp
                        ? `Unlocks ${projection.speedTierAfter.label} tier in Speed.`
                        : `Unlocks ${projection.skillTierAfter.label} tier in Skill.`}
                  </span>
                </div>
              )}

              {projection.alreadyClearedCount > 0 && (
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {projection.alreadyClearedCount}{" "}
                  {projection.alreadyClearedCount === 1 ? "stop is" : "stops are"} already cleared
                  and count toward PR repeats.
                </p>
              )}
            </>
          ) : (
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-zinc-800 dark:text-zinc-200">
                {projection.speedGain > 0 && (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#f4792f]" aria-hidden="true" />
                    <span className="font-mono tabular-nums">+{projection.speedGain}</span>
                    <span>Speed</span>
                  </span>
                )}
                {projection.skillGain > 0 && (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-blue-500" aria-hidden="true" />
                    <span className="font-mono tabular-nums">+{projection.skillGain}</span>
                    <span>Skill</span>
                  </span>
                )}
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Pin your profile on Home to preview exact level-up tiers.
              </p>
            </div>
          )}
        </div>

        {/* Ordered Session Stops */}
        <div className="divide-y divide-zinc-100 dark:divide-white/[0.06] rounded-xl border border-zinc-200/80 dark:border-white/10 overflow-hidden bg-white dark:bg-[#09090b]">
          {queuedSpots.map((spot, idx) => {
            const isCleared = clearedSpotIdSet.has(spot.id);
            const isFieldDone = fieldMode && completedSet.has(spot.id);
            const stopVideo = circuitVideoData.bySpotId.get(spot.id) ?? null;
            const distKm = userCoords
              ? haversineKm(userCoords, { lat: spot.lat, lng: spot.lng })
              : null;
            return (
              <div
                key={spot.id}
                className={cn(
                  "flex items-center gap-1 pr-1.5 py-1.5 hover:bg-zinc-50 dark:hover:bg-white/[0.03] transition-colors",
                  fieldMode ? "pl-1.5" : "pl-3",
                )}
              >
                {fieldMode && (
                  <button
                    type="button"
                    aria-pressed={isFieldDone}
                    aria-label={isFieldDone ? `Mark ${spot.name} incomplete` : `Mark ${spot.name} done`}
                    onClick={() => toggleSpotCompleted(spot.id)}
                    className="min-w-[44px] min-h-[44px] rounded-xl inline-flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
                  >
                    {isFieldDone ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    ) : (
                      <Circle className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onSelectSpot(spot)}
                  className="flex-1 min-w-0 min-h-[44px] text-left flex items-center gap-2.5 cursor-pointer py-1"
                >
                  <span className="w-5 h-5 rounded-md bg-zinc-100 dark:bg-zinc-800 font-mono text-[11px] font-bold tabular-nums text-zinc-700 dark:text-zinc-300 inline-flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={cn(
                          "w-2 h-2 rounded-full shrink-0",
                          spot.track === "speed" ? "bg-[#f4792f]" : "bg-blue-500",
                        )}
                        aria-hidden="true"
                      />
                      <span
                        className={cn(
                          "font-display text-xs sm:text-sm font-bold text-zinc-950 dark:text-white truncate",
                          isFieldDone && "line-through opacity-60",
                        )}
                      >
                        {spot.name}
                      </span>
                      {isCleared && (
                        <CheckCircle2
                          className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0"
                          aria-label="Cleared"
                        />
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400 min-w-0 overflow-hidden">
                      <span className="shrink-0">{spot.track === "speed" ? "Speed" : "Skill"}</span>
                      {spot.city && <span className="truncate">· {spot.city}</span>}
                      {distKm !== null && (
                        <span className="font-mono tabular-nums shrink-0">· {formatDistance(distKm)}</span>
                      )}
                    </div>
                  </div>
                </button>

                {stopVideo && (
                  <button
                    type="button"
                    onMouseEnter={() => preloadRouteChunk("video")}
                    onFocus={() => preloadRouteChunk("video")}
                    onClick={() =>
                      openVideo(
                        stopVideo.url,
                        stopVideo.modalTitle,
                        circuitVideoData.playlist.length > 1
                          ? {
                              playlist: circuitVideoData.playlist,
                              initialIndex: stopVideo.index,
                            }
                          : undefined,
                      )
                    }
                    aria-label={`Play ${stopVideo.label.toLowerCase()} video for ${spot.name}`}
                    title={`Play ${stopVideo.label.toLowerCase()}`}
                    className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] rounded-lg inline-flex items-center justify-center text-zinc-500 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                  </button>
                )}

                {queuedSpots.length > 1 && (
                  <div className="flex items-center shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveSpot(spot.id, -1)}
                      aria-label={`Move ${spot.name} earlier`}
                      className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] rounded-lg inline-flex items-center justify-center text-zinc-500 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === queuedSpots.length - 1}
                      onClick={() => moveSpot(spot.id, 1)}
                      aria-label={`Move ${spot.name} later`}
                      className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] rounded-lg inline-flex items-center justify-center text-zinc-500 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => removeSpot(spot.id)}
                  aria-label={`Remove ${spot.name} from session queue`}
                  className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] rounded-lg inline-flex items-center justify-center text-zinc-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </APWMapSheet>
  );
};
