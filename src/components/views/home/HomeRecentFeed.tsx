import React, { useMemo, useState } from "react";
import { ArrowRight, MapPin, Play } from "lucide-react";
import { cancelPrefetchAthleteDetail, prefetchAthleteDetail } from "../../../hooks/useAPWData";
import {
  cn,
  formatEntityFlags,
  getEventMilestoneLevel,
  getLevelConfig,
  getTrackLevelBadge,
  isSafeHttpUrl,
} from "../../../lib/apw-utils";
import { preloadRouteChunk } from "../../../lib/route-preload";
import { useAppStore, type VideoPlaylistItem } from "../../../store/useAppStore";
import { LevelMark, FoundationsMark } from "../../common/LevelMark";
import type { Athlete, ProfileSection, TickerEvent } from "../../../types";

interface HomeRecentFeedProps {
  recentEvents: TickerEvent[];
  bySlug: Record<string, Athlete>;
  onSelectSlug: (slug: string, preferredSection?: ProfileSection) => void;
  onSelectSpot?: (spotId: string, options?: { setterSlug?: string; isMultiSpot?: boolean }) => void;
  onExploreLeaderboard: () => void;
}

const getEventExtraLabel = (subtitle: string): { badge: string | null; isMultiSpot: boolean } => {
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

type FeedFilter = "all" | "speed" | "skill" | "free" | "spot";

const FEED_FILTER_OPTIONS: Array<{ id: FeedFilter; label: string; dotClass?: string }> = [
  { id: "all", label: "All" },
  { id: "speed", label: "Speed", dotClass: "bg-[#f4792f]" },
  { id: "skill", label: "Skill", dotClass: "bg-blue-500" },
  { id: "free", label: "Free", dotClass: "bg-purple-500" },
  { id: "spot", label: "Spots", dotClass: "bg-zinc-400 dark:bg-zinc-500" },
];

export const HomeRecentFeed: React.FC<HomeRecentFeedProps> = ({
  recentEvents,
  bySlug,
  onSelectSlug,
  onSelectSpot,
  onExploreLeaderboard,
}) => {
  const [feedFilter, setFeedFilter] = useState<FeedFilter>("all");
  const openVideo = useAppStore((s) => s.openVideo);

  const availableFilters = useMemo(() => {
    const present = new Set<FeedFilter>(["all"]);
    for (const ev of recentEvents) {
      if (ev.type === "spot") {
        present.add("spot");
      } else if (ev.track === "speed" || ev.track === "skill" || ev.track === "free") {
        present.add(ev.track);
      }
    }
    return FEED_FILTER_OPTIONS.filter((opt) => present.has(opt.id));
  }, [recentEvents]);

  const effectiveFilter: FeedFilter = availableFilters.some((f) => f.id === feedFilter)
    ? feedFilter
    : "all";

  const visibleEvents = useMemo(() => {
    const filtered =
      effectiveFilter === "all"
        ? recentEvents
        : effectiveFilter === "spot"
          ? recentEvents.filter((ev) => ev.type === "spot")
          : recentEvents.filter((ev) => ev.type !== "spot" && ev.track === effectiveFilter);
    return filtered.slice(0, 6);
  }, [effectiveFilter, recentEvents]);

  const feedPlaylist = useMemo<VideoPlaylistItem[]>(() => {
    const items: VideoPlaylistItem[] = [];
    for (const ev of visibleEvents) {
      if (!ev.videoUrl || !isSafeHttpUrl(ev.videoUrl)) continue;
      items.push({
        url: ev.videoUrl,
        title: `${ev.athleteName} — ${ev.title}`,
        subtitle: ev.date,
        badge: ev.athleteName,
      });
    }
    return items;
  }, [visibleEvents]);

  if (recentEvents.length === 0) return null;

  return (
    <section aria-label="Recent public record activity" className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
            Latest Public Record
          </h2>
          {availableFilters.length > 2 && (
            <div
              role="group"
              aria-label="Filter recent activity"
              className="inline-flex items-center p-0.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-white/10"
            >
              {availableFilters.map((opt) => {
                const active = effectiveFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFeedFilter(opt.id)}
                    className={cn(
                      "inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[32px] px-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer",
                      active
                        ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm font-semibold"
                        : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
                    )}
                  >
                    {opt.dotClass && (
                      <span
                        className={cn("w-1.5 h-1.5 rounded-full shrink-0", opt.dotClass)}
                        aria-hidden="true"
                      />
                    )}
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onExploreLeaderboard}
          className="min-h-[44px] sm:min-h-[32px] inline-flex items-center gap-1 text-xs font-medium text-zinc-900 dark:text-white hover:opacity-80 transition-opacity cursor-pointer"
        >
          <span>Leaderboard</span>
          <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        </button>
      </div>
      <div className="rounded-2xl border border-zinc-200 dark:border-white/[0.09] bg-white dark:bg-[#09090b] divide-y divide-zinc-100 dark:divide-white/[0.05] overflow-hidden">
        {visibleEvents.map((ev) => {
          const athlete = bySlug[ev.athleteSlug];
          const trackBadge = athlete ? getTrackLevelBadge(athlete, ev.track) : null;
          const milestoneLevel = getEventMilestoneLevel(ev);
          const milestoneCfg = milestoneLevel ? getLevelConfig(milestoneLevel) : null;
          const isSpotEvent = ev.type === "spot";
          const { badge: extraBadge, isMultiSpot } = getEventExtraLabel(ev.subtitle || "");
          const hasSafeVideo = Boolean(ev.videoUrl && isSafeHttpUrl(ev.videoUrl));

          return (
            <div
              key={ev.id}
              className="flex items-center justify-between gap-2 px-4 sm:px-5 hover:bg-zinc-50 dark:hover:bg-white/[0.03] transition-colors"
            >
              <button
                type="button"
                onMouseEnter={() => {
                  if (!isSpotEvent || !ev.spotId) prefetchAthleteDetail(ev.athleteSlug);
                }}
                onMouseLeave={() => {
                  if (!isSpotEvent || !ev.spotId) cancelPrefetchAthleteDetail(ev.athleteSlug);
                }}
                onFocus={() => {
                  if (!isSpotEvent || !ev.spotId) prefetchAthleteDetail(ev.athleteSlug);
                }}
                onClick={() => {
                  if (isSpotEvent && ev.spotId && onSelectSpot) {
                    onSelectSpot(ev.spotId, { setterSlug: ev.athleteSlug, isMultiSpot });
                  } else {
                    onSelectSlug(ev.athleteSlug, isSpotEvent ? "setters" : undefined);
                  }
                }}
                className="flex-1 min-w-0 min-h-[48px] py-3 flex items-center justify-between gap-3 text-left cursor-pointer"
              >
                <div className="flex items-center gap-[0.35em] min-w-0 text-sm">
                  {ev.athleteFlag && (
                    <span className="emoji-font text-sm leading-none shrink-0">
                      {formatEntityFlags(ev.athleteFlag)}
                    </span>
                  )}
                  <span className="font-medium text-zinc-900 dark:text-zinc-100 max-w-[52%] sm:max-w-none truncate shrink-0">
                    {ev.athleteName}
                  </span>
                  {!isSpotEvent && !milestoneCfg && trackBadge && (
                    <LevelMark
                      level={trackBadge.level}
                      size="xs"
                      title={`${trackBadge.trackLabel}: ${trackBadge.config.label} (LVL ${trackBadge.level})`}
                    />
                  )}
                  <span aria-hidden="true" className="text-zinc-400 dark:text-zinc-500 shrink-0">
                    ·
                  </span>
                  {milestoneCfg && milestoneLevel ? (
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 font-semibold truncate",
                        milestoneCfg.textColor,
                      )}
                    >
                      <LevelMark level={milestoneLevel} size="xs" />
                      <span className="truncate">{ev.title}</span>
                    </span>
                  ) : ev.type === "foundations" ? (
                    <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400 truncate">
                      <FoundationsMark size="xs" />
                      <span className="truncate">{ev.title}</span>
                    </span>
                  ) : isSpotEvent ? (
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 font-semibold truncate",
                        ev.track === "skill"
                          ? "text-blue-600 dark:text-blue-400"
                          : "text-orange-600 dark:text-orange-400",
                      )}
                    >
                      <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{ev.title}</span>
                    </span>
                  ) : (
                    <span className="font-normal text-zinc-600 dark:text-zinc-300 truncate">
                      {ev.title}
                    </span>
                  )}
                  {extraBadge && (
                    <span className="hidden sm:inline text-xs tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
                      {extraBadge}
                    </span>
                  )}
                </div>
                <span className="font-mono text-xs text-zinc-600 dark:text-zinc-400 tabular-nums shrink-0">
                  {ev.date}
                </span>
              </button>

              {hasSafeVideo && ev.videoUrl && (
                <button
                  type="button"
                  onMouseEnter={() => preloadRouteChunk("video")}
                  onFocus={() => preloadRouteChunk("video")}
                  onClick={() => {
                    const idx = feedPlaylist.findIndex((item) => item.url === ev.videoUrl);
                    openVideo(
                      ev.videoUrl!,
                      `${ev.athleteName} — ${ev.title}`,
                      feedPlaylist.length > 1 && idx >= 0
                        ? { playlist: feedPlaylist, initialIndex: idx }
                        : undefined,
                    );
                  }}
                  title="Watch verified video proof"
                  aria-label={`Watch verified video proof for ${ev.athleteName} — ${ev.title}`}
                  className="min-w-[44px] min-h-[44px] -mr-2 rounded-xl inline-flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
