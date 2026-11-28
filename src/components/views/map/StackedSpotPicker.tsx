import React, { useEffect, useRef } from "react";
import { CheckCircle2, X } from "lucide-react";
import { cn } from "../../../lib/apw-utils";
import type { SpotRecord } from "../../../types";

interface StackedSpotPickerProps {
  stackedSpots: SpotRecord[];
  clearedSpotIdSet: Set<string>;
  onSelectFromStack: (spot: SpotRecord) => void;
  onClose: () => void;
}

export const StackedSpotPicker: React.FC<StackedSpotPickerProps> = ({
  stackedSpots,
  clearedSpotIdSet,
  onSelectFromStack,
  onClose,
}) => {
  const panelRef = useRef<HTMLElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);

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
      className={cn(
        "apw-sheet-in fixed md:absolute inset-x-0 bottom-0 md:inset-x-auto md:left-4 md:bottom-4 z-50",
        "md:w-[384px] max-h-[70dvh] md:max-h-[calc(100%-8.5rem)]",
        "rounded-t-2xl md:rounded-2xl border-t md:border border-zinc-200 dark:border-white/12",
        "bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-2xl shadow-black/25 dark:shadow-black/70",
        "flex flex-col overflow-hidden focus:outline-none",
      )}
    >
      <div className="md:hidden flex justify-center pt-2.5 pb-1 shrink-0" aria-hidden="true">
        <span className="w-9 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
      </div>

      <div className="flex items-center justify-between gap-3 px-4 sm:px-5 pt-2 md:pt-4 pb-2 border-b border-zinc-200/80 dark:border-white/10 shrink-0">
        <div>
          <div className="font-display text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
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
          className="min-w-[44px] min-h-[44px] -mr-2 rounded-full flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="overflow-y-auto overscroll-contain divide-y divide-zinc-100 dark:divide-white/[0.06] pb-[calc(1rem+var(--safe-bottom))] md:pb-3">
        {stackedSpots.map((spot) => {
          const isCleared = clearedSpotIdSet.has(spot.id);
          return (
            <button
              key={spot.id}
              type="button"
              onClick={() => onSelectFromStack(spot)}
              className="w-full min-h-[56px] px-4 sm:px-5 py-3 text-left flex items-center justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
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
                  <span className="uppercase font-display font-bold text-[10px] tracking-wider">
                    {spot.track === "speed" ? "Speed" : "Skill"}
                  </span>
                  {spot.dateSet && (
                    <span className="font-mono text-[11px] tabular-nums">· {spot.dateSet}</span>
                  )}
                  {typeof spot.points === "number" && spot.points > 0 && (
                    <span className="font-mono text-[11px] tabular-nums">
                      · {spot.points} pts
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
          );
        })}
      </div>
    </aside>
  );
};
