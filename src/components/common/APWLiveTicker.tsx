import React, { useEffect, useMemo, useRef, useState } from "react";
import { MapPin } from "lucide-react";
import { useDataStore } from "../../store/useDataStore";
import { cancelPrefetchAthleteDetail, prefetchAthleteDetail } from "../../hooks/useAPWData";
import {
  cn,
  formatEntityFlags,
  getEventMilestoneLevel,
  getLevelConfig,
  getTrackLevelBadge,
} from "../../lib/apw-utils";
import { LevelMark, FoundationsMark } from "./LevelMark";
import type { ProfileSection, TickerEvent } from "../../types";

interface APWLiveTickerProps {
  onSelectSlug: (slug: string, preferredSection?: ProfileSection) => void;
  onSelectSpot?: (spotId: string, options?: { setterSlug?: string; isMultiSpot?: boolean }) => void;
}

const MIN_ITEMS = 12;
const TARGET_PX_PER_SEC = 62;

const getTickerExtraLabel = (subtitle: string): { badge: string | null; isMultiSpot: boolean } => {
  const moreMatch = subtitle.match(/\(\+(\d+) more (spots?|runs?)\)/i);
  const coLeadMatch = subtitle.match(/\+(\d+) co-lead/i);
  const isMultiSpot = Boolean(moreMatch && /^spots?$/i.test(moreMatch[2]));
  if (moreMatch) {
    return { badge: `+${moreMatch[1]} more`, isMultiSpot };
  }
  if (coLeadMatch) {
    return { badge: `+${coLeadMatch[1]} co-lead`, isMultiSpot: false };
  }
  return { badge: null, isMultiSpot: false };
};

export const APWLiveTicker: React.FC<APWLiveTickerProps> = ({
  onSelectSlug,
  onSelectSpot,
}) => {
  const recentEvents = useDataStore((s) => s.recentEvents);
  const bySlug = useDataStore((s) => s.bySlug);
  const isLoading = useDataStore((s) => s.isLoading);
  const firstGroupRef = useRef<HTMLDivElement>(null);
  const [measuredWidth, setMeasuredWidth] = useState(0);
  const [isTouchPaused, setIsTouchPaused] = useState(false);

  const { items, uniqueCount } = useMemo<{ items: TickerEvent[]; uniqueCount: number }>(() => {
    if (!recentEvents.length) return { items: [], uniqueCount: 0 };
    const base = recentEvents.slice(0, 20);
    let extended = [...base];
    while (extended.length > 0 && extended.length < MIN_ITEMS) {
      extended = [...extended, ...base];
    }
    return { items: extended, uniqueCount: base.length };
  }, [recentEvents]);

  useEffect(() => {
    const el = firstGroupRef.current;
    if (!el || items.length === 0) return;

    const measure = () => {
      const next = Math.round(el.getBoundingClientRect().width);
      if (next > 0) {
        setMeasuredWidth((prev) => (Math.abs(prev - next) >= 4 ? next : prev));
      }
    };

    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [items]);

  if (!items.length) {
    if (!isLoading) return null;
    return (
      <div
        aria-hidden="true"
        className="w-full h-11 border-b border-zinc-200/70 dark:border-white/[0.06] bg-zinc-50/90 dark:bg-zinc-950/90"
      />
    );
  }

  const durationSeconds =
    measuredWidth > 0
      ? Math.max(20, Math.round((measuredWidth / TARGET_PX_PER_SEC) * 10) / 10)
      : Math.max(32, Math.round(items.length * 3.4));

  const renderGroup = (suffix: string, duplicate: boolean) => (
    <div
      ref={duplicate ? undefined : firstGroupRef}
      aria-hidden={duplicate || undefined}
      className="flex items-center h-11 shrink-0"
    >
      {items.map((ev, idx) => {
        const isFillerDuplicate = duplicate || idx >= uniqueCount;
        const athlete = bySlug[ev.athleteSlug];
        const trackBadge = athlete ? getTrackLevelBadge(athlete, ev.track) : null;
        const milestoneLevel = getEventMilestoneLevel(ev);
        const milestoneCfg = milestoneLevel ? getLevelConfig(milestoneLevel) : null;
        const isSpotEvent = ev.type === "spot";
        const { badge: extraBadge, isMultiSpot } = getTickerExtraLabel(ev.subtitle || "");

        return (
          <button
            key={`${ev.id}-${suffix}-${idx}`}
            type="button"
            tabIndex={isFillerDuplicate ? -1 : 0}
            aria-hidden={isFillerDuplicate || undefined}
            onMouseEnter={() => {
              if (!isSpotEvent || !ev.spotId) prefetchAthleteDetail(ev.athleteSlug);
            }}
            onMouseLeave={() => {
              if (!isSpotEvent || !ev.spotId) cancelPrefetchAthleteDetail(ev.athleteSlug);
            }}
            onFocus={() => {
              if (!isSpotEvent || !ev.spotId) prefetchAthleteDetail(ev.athleteSlug);
            }}
            onBlur={() => {
              if (!isSpotEvent || !ev.spotId) cancelPrefetchAthleteDetail(ev.athleteSlug);
            }}
            onClick={() => {
              if (isSpotEvent && ev.spotId && onSelectSpot) {
                onSelectSpot(ev.spotId, { setterSlug: ev.athleteSlug, isMultiSpot });
              } else {
                onSelectSlug(ev.athleteSlug, isSpotEvent ? "setters" : undefined);
              }
            }}
            className="inline-flex items-center gap-2 h-11 px-4 text-xs leading-none whitespace-nowrap text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer"
          >
            <span className="font-mono text-xs leading-none tabular-nums text-zinc-500 dark:text-zinc-400">
              {ev.date}
            </span>
            <span className="font-medium leading-none text-zinc-900 dark:text-zinc-100 inline-flex items-center gap-[0.35em]">
              {ev.athleteFlag && (
                <span className="emoji-font text-xs leading-none">
                  {formatEntityFlags(ev.athleteFlag)}
                </span>
              )}
              <span>{ev.athleteName}</span>
              {!isSpotEvent && !milestoneCfg && trackBadge && (
                <span
                  className="inline-flex items-center"
                  title={`${trackBadge.trackLabel}: ${trackBadge.config.label} (LVL ${trackBadge.level})`}
                >
                  <LevelMark level={trackBadge.level} size="xs" />
                </span>
              )}
            </span>
            <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-600 leading-none">
              ·
            </span>
            {milestoneCfg && milestoneLevel ? (
              <span className={cn("font-semibold leading-none inline-flex items-center gap-1.5", milestoneCfg.textColor)}>
                <LevelMark level={milestoneLevel} size="xs" />
                <span>{ev.title}</span>
              </span>
            ) : ev.type === "foundations" ? (
              <span className="font-semibold leading-none text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1.5">
                <FoundationsMark size="xs" />
                <span>{ev.title}</span>
              </span>
            ) : isSpotEvent ? (
              <span
                className={cn(
                  "font-semibold leading-none inline-flex items-center gap-1.5",
                  ev.track === "skill"
                    ? "text-purple-600 dark:text-purple-400"
                    : "text-orange-600 dark:text-orange-400",
                )}
              >
                <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{ev.title}</span>
              </span>
            ) : (
              <span className="leading-none">{ev.title}</span>
            )}
            {extraBadge && (
              <span className="text-xs leading-none tabular-nums text-zinc-500 dark:text-zinc-400">
                {extraBadge}
              </span>
            )}
            <span aria-hidden="true" className="ml-2 text-zinc-200 dark:text-zinc-700 leading-none">
              /
            </span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div
      role="region"
      aria-label="Recent public progression activity"
      onTouchStart={() => setIsTouchPaused(true)}
      onTouchEnd={() => setIsTouchPaused(false)}
      onTouchCancel={() => setIsTouchPaused(false)}
      className="apw-marquee-root w-full h-11 flex items-center border-b border-zinc-200/70 dark:border-white/[0.06] bg-zinc-50/90 dark:bg-zinc-950/90 overflow-hidden"
    >
      <div className="w-full h-11 overflow-hidden ticker-edge-mask flex items-center">
        <div
          className="apw-marquee-track items-center h-11"
          style={{
            ["--apw-marquee-duration" as string]: `${durationSeconds}s`,
            animationPlayState: isTouchPaused ? "paused" : undefined,
          }}
        >
          {renderGroup("a", false)}
          {renderGroup("b", true)}
        </div>
      </div>
    </div>
  );
};
