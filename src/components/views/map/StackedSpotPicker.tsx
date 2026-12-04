import React, { useEffect, useRef } from "react";
import { CheckCircle2, Navigation, X } from "lucide-react";
import { cn } from "../../../lib/apw-utils";
import { useSwipeSheet } from "../../../hooks/useSwipeSheet";
import type { SpotRecord } from "../../../types";

interface StackedSpotPickerProps {
  stackedSpots: SpotRecord[];
  clearedSpotIdSet: Set<string>;
  clearerCountBySpotId?: Map<string, number>;
  onSelectFromStack: (spot: SpotRecord) => void;
  onClose: () => void;
}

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

  if (stackedSpots.length <= 1) return null;

  return (
    <aside
      ref={panelRef}
      tabIndex={-1}
      aria-label="Multiple spots at this location"
      {...swipeHandlers}
      className={cn(
        "apw-sheet-in fixed md:absolute inset-x-0 bottom-0 md:inset-x-auto md:left-4 md:bottom-4 z-50",
        "md:w-[384px] max-h-[70dvh] md:max-h-[calc(100%-8.5rem)]",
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
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
              Co-located spots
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
      </div>

      <div
        ref={scrollRef}
        className="overflow-y-auto overscroll-contain divide-y divide-zinc-100 dark:divide-white/[0.06] pb-[calc(1rem+var(--safe-bottom))] md:pb-3"
      >
        {stackedSpots.map((spot) => {
          const isCleared = clearedSpotIdSet.has(spot.id);
          const clearers = clearerCountBySpotId?.get(spot.id) ?? 0;
          const hasCoords = Number.isFinite(spot.lat) && Number.isFinite(spot.lng);
          const directionsUrl = hasCoords
            ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${spot.lat},${spot.lng}`)}&travelmode=walking`
            : null;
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
                        spot.track === "speed" ? "bg-blue-500" : "bg-purple-500",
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
    </aside>
  );
};
