import React, { useEffect, useMemo, useRef } from "react";
import { useDataStore } from "../../store/useDataStore";
import {
  cn,
  getEventMilestoneLevel,
  getLevelConfig,
  getTrackBelt,
} from "../../lib/apw-utils";
import type { TickerEvent } from "../../types";

interface APWLiveTickerProps {
  onSelectSlug: (slug: string) => void;
}

const MIN_ITEMS = 16;
const SPEED_PX_PER_SEC = 32;

export const APWLiveTicker: React.FC<APWLiveTickerProps> = ({ onSelectSlug }) => {
  const recentEvents = useDataStore((s) => s.recentEvents);
  const bySlug = useDataStore((s) => s.bySlug);
  const viewportRef = useRef<HTMLDivElement>(null);
  const firstTrackRef = useRef<HTMLDivElement>(null);
  const posRef = useRef(0);
  const loopWidthRef = useRef(0);
  const hoveredRef = useRef(false);

  const items = useMemo<TickerEvent[]>(() => {
    if (!recentEvents.length) return [];
    let extended = [...recentEvents.slice(0, 20)];
    while (extended.length > 0 && extended.length < MIN_ITEMS) {
      extended = [...extended, ...recentEvents.slice(0, 20)];
    }
    return extended;
  }, [recentEvents]);

  useEffect(() => {
    if (!items.length) return;
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;

    const viewport = viewportRef.current;
    const firstTrack = firstTrackRef.current;
    if (!viewport || !firstTrack) return;

    const measure = () => {
      const w = firstTrack.offsetWidth;
      if (w > 0) {
        loopWidthRef.current = w;
        if (posRef.current >= w) posRef.current = posRef.current % w;
      }
    };
    measure();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(measure);
      ro.observe(firstTrack);
    }

    let rafId = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      if (!hoveredRef.current && loopWidthRef.current > 0) {
        posRef.current = (posRef.current + SPEED_PX_PER_SEC * dt) % loopWidthRef.current;
        viewport.scrollLeft = Math.floor(posRef.current);
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, [items]);

  if (!items.length) return null;

  const renderGroup = (suffix: string) => (
    <div
      ref={suffix === "a" ? firstTrackRef : undefined}
      className="flex items-center shrink-0"
    >
      {items.map((ev, idx) => {
        const athlete = bySlug[ev.athleteSlug];
        const trackBadge = athlete ? getTrackBelt(athlete, ev.track) : null;
        const milestoneLevel = getEventMilestoneLevel(ev);
        const milestoneCfg = milestoneLevel ? getLevelConfig(milestoneLevel) : null;

        return (
          <button
            key={`${ev.id}-${suffix}-${idx}`}
            type="button"
            onClick={() => onSelectSlug(ev.athleteSlug)}
            className="inline-flex items-center gap-2 px-4 py-1.5 text-xs whitespace-nowrap text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer"
          >
            <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-600">
              {ev.date}
            </span>
            <span className="font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-[0.35em]">
              {ev.athleteFlag && (
                <span className="emoji-font text-xs leading-none">
                  {ev.athleteFlag.split(" ")[0]}
                </span>
              )}
              <span>{ev.athleteName}</span>
              {trackBadge && (
                <span
                  className="emoji-font text-[11px] leading-none"
                  title={`${trackBadge.trackLabel}: ${trackBadge.config.label} (Lvl ${trackBadge.level})`}
                >
                  {trackBadge.config.emoji}
                </span>
              )}
            </span>
            <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
              ·
            </span>
            {milestoneCfg ? (
              <span className={cn("font-semibold", milestoneCfg.textColor)}>
                {milestoneCfg.emoji} {ev.title}
              </span>
            ) : ev.type === "foundations" ? (
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                {ev.title}
              </span>
            ) : (
              <span>{ev.title}</span>
            )}
            <span aria-hidden="true" className="ml-2 text-zinc-200 dark:text-zinc-800">
              /
            </span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div
      className="w-full border-b border-zinc-200/70 dark:border-white/[0.06] bg-zinc-50/90 dark:bg-zinc-950/90"
      onMouseEnter={() => {
        hoveredRef.current = true;
      }}
      onMouseLeave={() => {
        hoveredRef.current = false;
      }}
    >
      <div
        ref={viewportRef}
        className="w-full overflow-x-auto no-scrollbar ticker-edge-mask flex items-center"
      >
        {renderGroup("a")}
        {renderGroup("b")}
      </div>
    </div>
  );
};
