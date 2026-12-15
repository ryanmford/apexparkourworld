import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowUpDown, CheckCircle2, ListChecks, ListPlus, Navigation, X } from "lucide-react";
import { cn } from "../../../lib/apw-utils";
import { useSwipeSheet } from "../../../hooks/useSwipeSheet";
import { MAX_SESSION_QUEUE_SPOTS, useSessionQueueStore } from "../../../store/useSessionQueueStore";
import type { SpotRecord } from "../../../types";

interface StackedSpotPickerProps {
  stackedSpots: SpotRecord[];
  clearedSpotIdSet: Set<string>;
  clearerCountBySpotId?: Map<string, number>;
  onSelectFromStack: (spot: SpotRecord) => void;
  onClose: () => void;
}

type StackFilter = "all" | "speed" | "skill" | "uncleared";

export const StackedSpotPicker: React.FC<StackedSpotPickerProps> = ({
  stackedSpots,
  clearedSpotIdSet,
  clearerCountBySpotId,
  onSelectFromStack,
  onClose,
}) => {
  const panelRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const [filter, setFilter] = useState<StackFilter>("all");
  const [sortPopular, setSortPopular] = useState(false);
  const [capRejectedSpotId, setCapRejectedSpotId] = useState<string | null>(null);
  const queuedSpotIds = useSessionQueueStore((s) => s.spotIds);
  const toggleQueueSpot = useSessionQueueStore((s) => s.toggleSpot);

  const swipeHandlers = useSwipeSheet({
    panelRef,
    scrollRef,
    enabled: stackedSpots.length > 1,
    maxWidthPx: 768,
    dismissDistancePx: 90,
    dismissVelocityPxPerMs: 0.45,
    onDismiss: onClose,
  });

  useEffect(() => {
    openerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panelRef.current?.focus({ preventScroll: true });
    return () => {
      if (openerRef.current && openerRef.current.isConnected) {
        openerRef.current.focus({ preventScroll: true });
      }
    };
  }, []);

  useEffect(() => {
    setFilter("all");
    setSortPopular(false);
    setCapRejectedSpotId(null);
  }, [stackedSpots]);

  useEffect(() => {
    if (!capRejectedSpotId) return;
    if (queuedSpotIds.length < MAX_SESSION_QUEUE_SPOTS) {
      setCapRejectedSpotId(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setCapRejectedSpotId(null);
    }, 2400);
    return () => window.clearTimeout(timer);
  }, [capRejectedSpotId, queuedSpotIds.length]);

  const { speedCount, skillCount, unclearedCount, hasClearedContext } = useMemo(() => {
    let spd = 0;
    let skl = 0;
    let unc = 0;
    for (const s of stackedSpots) {
      if (s.track === "speed") spd += 1;
      else skl += 1;
      if (!clearedSpotIdSet.has(s.id)) unc += 1;
    }
    return {
      speedCount: spd,
      skillCount: skl,
      unclearedCount: unc,
      hasClearedContext: clearedSpotIdSet.size > 0 && unc > 0 && unc < stackedSpots.length,
    };
  }, [clearedSpotIdSet, stackedSpots]);

  const visibleSpots = useMemo(() => {
    const base = stackedSpots.filter((spot) => {
      if (filter === "speed") return spot.track === "speed";
      if (filter === "skill") return spot.track === "skill";
      if (filter === "uncleared") return !clearedSpotIdSet.has(spot.id);
      return true;
    });
    if (!sortPopular) return base;
    return [...base].sort((a, b) => {
      const aClearers = clearerCountBySpotId?.get(a.id) ?? a.clearerCount ?? 0;
      const bClearers = clearerCountBySpotId?.get(b.id) ?? b.clearerCount ?? 0;
      return bClearers - aClearers || a.name.localeCompare(b.name);
    });
  }, [clearedSpotIdSet, clearerCountBySpotId, filter, sortPopular, stackedSpots]);

  if (stackedSpots.length <= 1 || typeof document === "undefined") return null;

  const showToolbar = stackedSpots.length >= 4;

  return createPortal(
    <aside
      ref={panelRef}
      tabIndex={-1}
      aria-label="Multiple spots at this location"
      {...swipeHandlers}
      className={cn(
        "apw-sheet-in fixed inset-x-0 bottom-0 md:inset-x-auto md:left-4 md:bottom-4 z-50",
        "md:w-[384px] max-h-[70dvh] md:max-h-[calc(100dvh-12.5rem-var(--safe-top))]",
        "rounded-t-2xl md:rounded-2xl border-t md:border border-zinc-200 dark:border-white/12",
        "bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-2xl shadow-black/25 dark:shadow-black/70",
        "flex flex-col overflow-hidden focus:outline-none",
      )}
    >
      <div data-swipe-handle="true" className="shrink-0 touch-none">
        <div className="md:hidden flex justify-center pt-2.5 pb-1" aria-hidden="true">
          <span className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
        </div>

        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 pt-2 md:pt-4 pb-2 border-b border-zinc-200/80 dark:border-white/10">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
              <span>Co-located spots</span>
              {capRejectedSpotId && (
                <span
                  role="status"
                  aria-live="polite"
                  className="font-mono normal-case tracking-normal text-amber-600 dark:text-amber-400"
                >
                  · Queue full ({MAX_SESSION_QUEUE_SPOTS}/{MAX_SESSION_QUEUE_SPOTS})
                </span>
              )}
            </div>
            <h2 className="font-display text-base font-bold text-zinc-950 dark:text-white">
              {stackedSpots.length} spots right here
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close co-located spots list"
            className="min-w-[44px] min-h-[44px] -mr-2 rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {showToolbar && (
          <div className="flex items-center justify-between gap-1.5 px-4 sm:px-5 py-2 border-b border-zinc-200/70 dark:border-white/[0.08] overflow-x-auto overflow-y-hidden overscroll-x-contain no-scrollbar">
            <div className="inline-flex items-center gap-1 shrink-0" role="group" aria-label="Filter co-located spots">
              {(
                [
                  { id: "all" as const, label: `All ${stackedSpots.length}`, show: true },
                  {
                    id: "speed" as const,
                    label: `Speed ${speedCount}`,
                    show: speedCount > 0 && skillCount > 0,
                  },
                  {
                    id: "skill" as const,
                    label: `Skill ${skillCount}`,
                    show: speedCount > 0 && skillCount > 0,
                  },
                  {
                    id: "uncleared" as const,
                    label: `Uncleared ${unclearedCount}`,
                    show: hasClearedContext,
                  },
                ]
              )
                .filter((opt) => opt.show)
                .map((opt) => {
                  const active = filter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setFilter(opt.id)}
                      className={cn(
                        "min-h-[44px] sm:min-h-[34px] px-2.5 rounded-lg text-xs font-medium tabular-nums transition-colors cursor-pointer whitespace-nowrap",
                        active
                          ? "bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 font-semibold"
                          : "bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
                      )}
                    >
                      {opt.label}
                    </button>
                  );
                })}
            </div>

            <button
              type="button"
              aria-pressed={sortPopular}
              onClick={() => setSortPopular((v) => !v)}
              className={cn(
                "inline-flex items-center gap-1 min-h-[44px] sm:min-h-[34px] px-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0",
                sortPopular
                  ? "bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 font-semibold"
                  : "bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
              )}
            >
              <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
              <span>Popular</span>
            </button>
          </div>
        )}
      </div>

      <div
        ref={scrollRef}
        className="overflow-y-auto overscroll-contain divide-y divide-zinc-100 dark:divide-white/[0.06] pb-[calc(1rem+var(--safe-bottom))] md:pb-3"
      >
        {visibleSpots.map((spot) => {
          const isCleared = clearedSpotIdSet.has(spot.id);
          const clearers = clearerCountBySpotId?.get(spot.id) ?? spot.clearerCount ?? 0;
          const hasCoords = Number.isFinite(spot.lat) && Number.isFinite(spot.lng);
          const directionsUrl = hasCoords
            ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${spot.lat},${spot.lng}`)}&travelmode=walking`
            : null;
          const isQueued = queuedSpotIds.includes(spot.id);
          const queueFull = !isQueued && queuedSpotIds.length >= MAX_SESSION_QUEUE_SPOTS;
          const isCapRejectedRow = queueFull && capRejectedSpotId === spot.id;
          return (
            <div
              key={spot.id}
              className="w-full flex items-center hover:bg-zinc-50 dark:hover:bg-white/[0.04] transition-colors"
            >
              <button
                type="button"
                onClick={() => onSelectFromStack(spot)}
                className="flex-1 min-w-0 min-h-[56px] pl-4 sm:pl-5 pr-2 py-3 text-left flex items-center justify-between gap-3 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-zinc-900 dark:focus-visible:ring-white"
              >
                <div className="min-w-0 space-y-0.5">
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
                  </div>
                  <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 pl-[18px]">
                    <span className="font-medium text-xs">
                      {spot.track === "speed" ? "Speed" : "Skill"}
                    </span>
                    {spot.dateSet && (
                      <span className="font-mono text-[11px] tabular-nums">· {spot.dateSet}</span>
                    )}
                    {clearers > 0 && (
                      <span className="font-mono text-[11px] tabular-nums">
                        · {clearers} {clearers === 1 ? "clearer" : "clearers"}
                      </span>
                    )}
                  </div>
                </div>
                {isCleared && (
                  <CheckCircle2
                    className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0"
                    aria-label="Cleared"
                  />
                )}
              </button>
              <button
                type="button"
                aria-disabled={queueFull}
                onClick={() => {
                  if (queueFull) {
                    setCapRejectedSpotId(spot.id);
                  }
                  toggleQueueSpot(spot.id);
                }}
                aria-pressed={isQueued}
                aria-label={
                  isQueued
                    ? `Remove ${spot.name} from session queue`
                    : queueFull
                      ? `Session queue full at ${MAX_SESSION_QUEUE_SPOTS} spots`
                      : `Add ${spot.name} to session queue`
                }
                title={
                  isQueued
                    ? "Queued in session"
                    : queueFull
                      ? `Session queue capped at ${MAX_SESSION_QUEUE_SPOTS} spots`
                      : "Add to session queue"
                }
                className={cn(
                  "min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center shrink-0 transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-white",
                  isCapRejectedRow && "px-2 bg-amber-500/12 text-amber-600 dark:text-amber-400",
                  !directionsUrl && "mr-2 sm:mr-3",
                  !isCapRejectedRow &&
                    (queueFull
                      ? "text-zinc-300 dark:text-zinc-700"
                      : isQueued
                        ? "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10"
                        : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10"),
                )}
              >
                {isCapRejectedRow ? (
                  <span className="font-mono text-[11px] font-bold tabular-nums whitespace-nowrap">
                    {MAX_SESSION_QUEUE_SPOTS}/{MAX_SESSION_QUEUE_SPOTS}
                  </span>
                ) : isQueued ? (
                  <ListChecks className="w-4 h-4" />
                ) : (
                  <ListPlus className="w-4 h-4" />
                )}
              </button>
              {directionsUrl && (
                <a
                  href={directionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Walking directions to ${spot.name}`}
                  title="Walking directions in Google Maps"
                  className="min-w-[44px] min-h-[44px] mr-2 sm:mr-3 rounded-xl flex items-center justify-center shrink-0 text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-white"
                >
                  <Navigation className="w-4 h-4" />
                </a>
              )}
            </div>
          );
        })}
      </div>
    </aside>,
    document.body,
  );
};

