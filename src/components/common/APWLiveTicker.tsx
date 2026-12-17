import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { MapPin, Play } from "lucide-react";
import { useDataStore } from "../../store/useDataStore";
import { useAppStore } from "../../store/useAppStore";
import { cancelPrefetchAthleteDetail, prefetchAthleteDetail } from "../../hooks/useAPWData";
import {
  cn,
  formatEntityFlags,
  getEventMilestoneLevel,
  getLevelConfig,
  getTrackLevelBadge,
  isSafeHttpUrl,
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
  const location = useLocation();
  const recentEvents = useDataStore((s) => s.recentEvents);
  const bySlug = useDataStore((s) => s.bySlug);
  const isLoading = useDataStore((s) => s.isLoading);

  const openVideo = useAppStore((s) => s.openVideo);
  const isVideoModalOpen = useAppStore((s) => Boolean(s.playingVideoUrl));
  const isSearchOpen = useAppStore((s) => s.isSearchOpen);
  const isSubmitModalOpen = useAppStore((s) => s.isSubmitModalOpen);
  const isOnboardingOpen = useAppStore((s) => s.isOnboardingOpen);
  const isFoundationsModalOpen = useAppStore((s) => s.isFoundationsModalOpen);
  const isCompareOpen = useAppStore((s) => s.isCompareOpen);
  const hasInspectorOverlay = Boolean(
    (location.state as { backgroundLocation?: unknown } | null)?.backgroundLocation,
  );

  const regionRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const firstGroupRef = useRef<HTMLDivElement>(null);
  const lastMeasuredWidthRef = useRef<number>(0);
  const touchResumeTimerRef = useRef<number | null>(null);

  const [isTouchPaused, setIsTouchPaused] = useState(false);
  const [isOffscreen, setIsOffscreen] = useState(false);
  const [isPageHidden, setIsPageHidden] = useState<boolean>(
    () => typeof document !== "undefined" && document.visibilityState !== "visible",
  );
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    if (typeof window === "undefined" || !window.matchMedia) return false;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });

  const triggerTouchPause = useCallback(() => {
    setIsTouchPaused(true);
    if (touchResumeTimerRef.current !== null) {
      window.clearTimeout(touchResumeTimerRef.current);
    }
    touchResumeTimerRef.current = window.setTimeout(() => {
      touchResumeTimerRef.current = null;
      setIsTouchPaused(false);
    }, 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (touchResumeTimerRef.current !== null) {
        window.clearTimeout(touchResumeTimerRef.current);
      }
    };
  }, []);

  const { items, uniqueCount, entriesSignature } = useMemo<{
    items: TickerEvent[];
    uniqueCount: number;
    entriesSignature: string;
  }>(() => {
    if (!recentEvents.length) return { items: [], uniqueCount: 0, entriesSignature: "" };
    const base = recentEvents.slice(0, 20);
    let extended = [...base];
    while (extended.length > 0 && extended.length < MIN_ITEMS) {
      extended = [...extended, ...base];
    }
    const sig = base
      .map((e) => `${e.id}:${e.title}:${e.subtitle || ""}:${Boolean(e.videoUrl)}`)
      .join("|");
    return { items: extended, uniqueCount: base.length, entriesSignature: sig };
  }, [recentEvents]);

  useEffect(() => {
    const mq =
      typeof window !== "undefined" && window.matchMedia
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    const handleMotion = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq?.addEventListener?.("change", handleMotion);

    const handleVisibility = () => {
      setIsPageHidden(document.visibilityState !== "visible");
    };
    document.addEventListener("visibilitychange", handleVisibility);

    let io: IntersectionObserver | null = null;
    const regionEl = regionRef.current;
    if (regionEl && typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (entry) {
            setIsOffscreen(!entry.isIntersecting);
          }
        },
        { threshold: 0 },
      );
      io.observe(regionEl);
    }

    return () => {
      mq?.removeEventListener?.("change", handleMotion);
      document.removeEventListener("visibilitychange", handleVisibility);
      io?.disconnect();
    };
  }, []);

  useEffect(() => {
    lastMeasuredWidthRef.current = 0;
  }, [entriesSignature]);

  useEffect(() => {
    if (reducedMotion || !entriesSignature) return;
    const track = trackRef.current;
    const el = firstGroupRef.current;
    if (!track || !el) return;

    const measure = () => {
      const next = Math.round(el.getBoundingClientRect().width);
      if (next <= 0) return;
      if (lastMeasuredWidthRef.current > 0 && Math.abs(next - lastMeasuredWidthRef.current) < 4) {
        return;
      }
      lastMeasuredWidthRef.current = next;
      const durationSec = Math.max(20, Math.round((next / TARGET_PX_PER_SEC) * 10) / 10);
      track.style.setProperty("--apw-marquee-duration", `${durationSec}s`);
    };

    measure();
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(measure);
      ro.observe(el);
    }
    let cancelled = false;
    if (typeof document !== "undefined" && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) measure();
      });
    }
    return () => {
      cancelled = true;
      ro?.disconnect();
    };
  }, [entriesSignature, reducedMotion]);

  if (!items.length) {
    if (!isLoading) return null;
    return (
      <div
        ref={regionRef}
        aria-hidden="true"
        className="w-full h-11 border-b border-zinc-200/70 dark:border-white/[0.06] bg-zinc-50/90 dark:bg-zinc-950/90"
      />
    );
  }

  const fallbackDurationSec = Math.max(32, Math.round(items.length * 3.4));
  const isOverlayOpen =
    isVideoModalOpen ||
    isSearchOpen ||
    isSubmitModalOpen ||
    isOnboardingOpen ||
    isFoundationsModalOpen ||
    isCompareOpen ||
    hasInspectorOverlay;
  const isMarqueePaused =
    reducedMotion || isPageHidden || isOffscreen || isTouchPaused || isOverlayOpen;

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
        const hasVideo = Boolean(ev.videoUrl && isSafeHttpUrl(ev.videoUrl));

        return (
          <div
            key={`${ev.id}-${suffix}-${idx}`}
            aria-hidden={isFillerDuplicate || undefined}
            className="inline-flex items-center h-11 shrink-0 text-xs leading-none whitespace-nowrap"
          >
            <button
              type="button"
              tabIndex={isFillerDuplicate ? -1 : 0}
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
              className={cn(
                "inline-flex items-center gap-2 min-h-[44px] h-11 pl-4 text-xs leading-none whitespace-nowrap text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer",
                hasVideo ? "pr-1.5" : "pr-3",
              )}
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
                      ? "text-blue-600 dark:text-blue-400"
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
            </button>

            {hasVideo && ev.videoUrl && (
              <button
                type="button"
                tabIndex={isFillerDuplicate ? -1 : 0}
                onClick={(e) => {
                  e.stopPropagation();
                  openVideo(ev.videoUrl!, `${ev.athleteName} · ${ev.title}`);
                }}
                aria-label={`Watch video proof for ${ev.athleteName} — ${ev.title}`}
                title="Watch video proof"
                className="inline-flex items-center justify-center gap-1 min-w-[44px] min-h-[44px] h-11 px-2 text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer"
              >
                <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-600">
                  ·
                </span>
                <Play className="w-3 h-3 fill-current shrink-0" aria-hidden="true" />
              </button>
            )}

            <span aria-hidden="true" className="pr-1 text-zinc-200 dark:text-zinc-700 leading-none select-none">
              /
            </span>
          </div>
        );
      })}
    </div>
  );

  return (
    <div
      ref={regionRef}
      role="region"
      aria-label="Recent public progression activity"
      onTouchStart={triggerTouchPause}
      className="apw-marquee-root w-full h-11 flex items-center border-b border-zinc-200/70 dark:border-white/[0.06] bg-zinc-50/90 dark:bg-zinc-950/90 overflow-clip"
    >
      <div className="w-full h-11 overflow-clip ticker-edge-mask flex items-center">
        <div
          ref={trackRef}
          className="apw-marquee-track items-center h-11"
          style={{
            ["--apw-marquee-duration" as string]: `${fallbackDurationSec}s`,
            animationPlayState: isMarqueePaused ? "paused" : undefined,
          }}
        >
          {renderGroup("a", false)}
          {renderGroup("b", true)}
        </div>
      </div>
    </div>
  );
};
