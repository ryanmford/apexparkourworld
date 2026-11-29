import React from "react";
import { MapPin } from "lucide-react";
import { cancelPrefetchAthleteDetail, prefetchAthleteDetail } from "../../../hooks/useAPWData";
import {
  cn,
  getEventMilestoneLevel,
  getLevelConfig,
  getTrackLevelBadge,
} from "../../../lib/apw-utils";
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

export const HomeRecentFeed: React.FC<HomeRecentFeedProps> = ({
  recentEvents,
  bySlug,
  onSelectSlug,
  onSelectSpot,
  onExploreLeaderboard,
}) => {
  if (recentEvents.length === 0) return null;

  return (
    <section aria-label="Recent public record activity" className="space-y-3.5">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
          Latest Public Record
        </h2>
        <button
          type="button"
          onClick={onExploreLeaderboard}
          className="min-h-[44px] -my-2.5 inline-flex items-center text-xs font-medium text-zinc-900 dark:text-white hover:opacity-80 transition-opacity cursor-pointer"
        >
          Leaderboard →
        </button>
      </div>
      <div className="rounded-2xl border border-zinc-200 dark:border-white/[0.09] bg-white dark:bg-[#09090b] divide-y divide-zinc-100 dark:divide-white/[0.05] overflow-hidden">
        {recentEvents.slice(0, 6).map((ev) => {
          const athlete = bySlug[ev.athleteSlug];
          const trackBadge = athlete ? getTrackLevelBadge(athlete, ev.track) : null;
          const milestoneLevel = getEventMilestoneLevel(ev);
          const milestoneCfg = milestoneLevel ? getLevelConfig(milestoneLevel) : null;
          const isSpotEvent = ev.type === "spot";
          const { badge: extraBadge, isMultiSpot } = getEventExtraLabel(ev.subtitle || "");

          return (
            <button
              key={ev.id}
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
              className="w-full min-h-[48px] px-4 sm:px-5 py-3 flex items-center justify-between gap-4 text-left hover:bg-zinc-50 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-[0.35em] min-w-0 text-sm">
                {ev.athleteFlag && (
                  <span className="emoji-font text-sm leading-none shrink-0">
                    {ev.athleteFlag.split(" ")[0]}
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
                        ? "text-purple-600 dark:text-purple-400"
                        : "text-blue-600 dark:text-blue-400",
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
          );
        })}
      </div>
    </section>
  );
};
