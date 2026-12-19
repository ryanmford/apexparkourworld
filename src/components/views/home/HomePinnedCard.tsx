import React, { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeftRight, ArrowRight, MapPin, Navigation, Pin, Plus, X } from "lucide-react";
import { cancelPrefetchAthleteDetail, prefetchAthleteDetail } from "../../../hooks/useAPWData";
import { preloadRouteChunk } from "../../../lib/route-preload";
import { useAppStore } from "../../../store/useAppStore";
import { useDataStore } from "../../../store/useDataStore";
import {
  FOUNDATIONS_REQUIRED_CLIPS,
  cn,
  formatCoachCredentials,
  formatEntityFlags,
  getAthleteDefaultSection,
  getAthleteTotalClips,
  getCollidingSpotNameKeys,
  getEarnedPlayerLevels,
  getNextLevelTarget,
  hasAthleteClearedSpot,
} from "../../../lib/apw-utils";
import { formatDistance, haversineKm, loadCoarseHomeAnchor } from "../map/map-utils";
import { LevelMark, FoundationsMark } from "../../common/LevelMark";
import type { Athlete, ProfileSection, SpotRecord } from "../../../types";

interface HomePinnedCardProps {
  athlete: Athlete;
  onSelectAthlete: (athlete: Athlete, section?: ProfileSection) => void;
  onCompareAthlete?: (athlete: Athlete, section?: ProfileSection) => void;
  onFindSpots?: (track: "speed" | "skill") => void;
  onUnpin?: () => void;
}

export const HomePinnedCard: React.FC<HomePinnedCardProps> = ({
  athlete,
  onSelectAthlete,
  onCompareAthlete,
  onFindSpots,
  onUnpin,
}) => {
  const navigate = useNavigate();
  const userLocation = useAppStore((s) => s.userLocation);
  const openSubmitModal = useAppStore((s) => s.openSubmitModal);
  const setIsFoundationsModalOpen = useAppStore((s) => s.setIsFoundationsModalOpen);
  const spots = useDataStore((s) => s.spots);

  const nextTrack = useMemo(() => {
    if (athlete.totalRuns === 0) return null;
    const candidates: Array<{
      key: "speed" | "skill" | "free";
      label: string;
      level: number;
      target: ReturnType<typeof getNextLevelTarget>;
    }> = [
      { key: "speed" as const, label: "Speed", level: athlete.speedLevel, target: getNextLevelTarget(athlete.speedLevel) },
      { key: "skill" as const, label: "Skill", level: athlete.skillLevel, target: getNextLevelTarget(athlete.skillLevel) },
      ...(athlete.freeLevel > 0
        ? [
            {
              key: "free" as const,
              label: "Free",
              level: athlete.freeLevel,
              target: getNextLevelTarget(athlete.freeLevel),
            },
          ]
        : []),
    ].filter((c) => !c.target.isMax);
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.target.remaining - b.target.remaining);
    return candidates[0];
  }, [athlete]);

  const mapSpotTrack: "speed" | "skill" | null =
    nextTrack?.key === "speed" || nextTrack?.key === "skill" ? nextTrack.key : null;

  const nearestUncleared = useMemo<{
    spot: SpotRecord;
    distanceKm: number;
    isApproximate: boolean;
  } | null>(() => {
    const coarseAnchor = userLocation ? null : loadCoarseHomeAnchor();
    const anchor = userLocation
      ? { lat: userLocation.lat, lng: userLocation.lng }
      : coarseAnchor;
    if (!anchor || spots.length === 0) return null;

    const collidingKeys = getCollidingSpotNameKeys(spots);
    let bestPreferred: { spot: SpotRecord; distanceKm: number } | null = null;
    let bestAny: { spot: SpotRecord; distanceKm: number } | null = null;

    for (const spot of spots) {
      if (hasAthleteClearedSpot(athlete, spot, collidingKeys)) continue;
      const dist = haversineKm(anchor, { lat: spot.lat, lng: spot.lng });
      if (!bestAny || dist < bestAny.distanceKm) {
        bestAny = { spot, distanceKm: dist };
      }
      if (mapSpotTrack && spot.track === mapSpotTrack) {
        if (!bestPreferred || dist < bestPreferred.distanceKm) {
          bestPreferred = { spot, distanceKm: dist };
        }
      }
    }

    const best = bestPreferred || bestAny;
    return best ? { ...best, isApproximate: !userLocation } : null;
  }, [athlete, mapSpotTrack, spots, userLocation]);

  const earnedLevels = getEarnedPlayerLevels(athlete);
  const totalClips = getAthleteTotalClips(athlete);
  const defaultSection = getAthleteDefaultSection(athlete);

  const primaryStats: string[] = [];
  if (athlete.totalRuns > 0) {
    primaryStats.push(
      `Speed ${athlete.speedLevel} · Skill ${athlete.skillLevel}${
        athlete.freeLevel > 0 ? ` · Free ${athlete.freeLevel}` : ""
      } · ${athlete.totalRuns} ${athlete.totalRuns === 1 ? "run" : "runs"}`,
    );
  } else if (totalClips > 0) {
    primaryStats.push(`${totalClips} ${totalClips === 1 ? "clip" : "clips"}`);
  }
  if (athlete.setterStats && athlete.setterStats.totalSets > 0) {
    primaryStats.push(
      `${athlete.setterStats.totalSets} ${athlete.setterStats.totalSets === 1 ? "set" : "sets"}`,
    );
  }
  const coachSummaryText = athlete.coaching
    ? formatCoachCredentials(athlete.coaching, {
        compact: true,
        includeInProgress: true,
      })
    : "";

  const hasMomentumRow =
    (athlete.currentMonthStreak ?? 0) > 0 || (athlete.clips30d ?? 0) > 0 || Boolean(nextTrack);

  return (
    <section aria-label="Your pinned record">
      <div className="relative rounded-2xl border border-zinc-900/25 dark:border-white/25 bg-zinc-900/[0.03] dark:bg-white/[0.04] hover:border-zinc-900/45 dark:hover:border-white/45 hover:bg-zinc-900/[0.05] dark:hover:bg-white/[0.06] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 sm:p-5">
        <button
          type="button"
          onMouseEnter={() => prefetchAthleteDetail(athlete.slug)}
          onMouseLeave={() => cancelPrefetchAthleteDetail(athlete.slug)}
          onFocus={() => prefetchAthleteDetail(athlete.slug)}
          onClick={() => onSelectAthlete(athlete, defaultSection)}
          className="group flex-1 text-left space-y-1.5 min-w-0 cursor-pointer focus-visible:outline-none after:content-[''] after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-zinc-900 dark:focus-visible:after:ring-white"
        >
          <div className="inline-flex items-center gap-1.5 pr-11 sm:pr-0 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-600 dark:text-zinc-400">
            <Pin
              className="w-3 h-3 text-zinc-900 dark:text-white"
              fill="currentColor"
              aria-hidden="true"
            />
            <span>Your Pinned Record</span>
          </div>
          <div className="flex items-center gap-[0.35em] flex-wrap pr-11 sm:pr-0 text-lg sm:text-xl">
            {athlete.flag && (
              <span className="emoji-font text-xl leading-none shrink-0">
                {formatEntityFlags(athlete.flag)}
              </span>
            )}
            <span className="font-display font-bold text-zinc-950 dark:text-white truncate group-hover:underline">
              {athlete.name}
            </span>
            {earnedLevels.length > 0 && (
              <span className="inline-flex items-center gap-1 shrink-0">
                {earnedLevels.map((b) => (
                  <LevelMark
                    key={b.trackLabel}
                    level={b.level}
                    size="sm"
                    title={`${b.trackLabel}: ${b.config.label} (LVL ${b.level})`}
                  />
                ))}
              </span>
            )}
            {athlete.foundations?.earned && (
              <FoundationsMark size="sm" decorative={false} />
            )}
          </div>
          <div className="space-y-0.5 text-xs font-mono tabular-nums text-zinc-600 dark:text-zinc-400">
            {(primaryStats.length > 0 || coachSummaryText) && (
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                {primaryStats.length > 0 && <span>{primaryStats.join(" · ")}</span>}
                {coachSummaryText && (
                  <span className="text-zinc-500 dark:text-zinc-400">{coachSummaryText}</span>
                )}
              </div>
            )}
            {hasMomentumRow && (
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                {(athlete.currentMonthStreak ?? 0) > 0 && (
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                    {athlete.currentMonthStreak} mo streak
                  </span>
                )}
                {(athlete.clips30d ?? 0) > 0 && <span>{athlete.clips30d} in 30d</span>}
                {nextTrack && (
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 font-semibold",
                      nextTrack.target.nextTier.textColor,
                    )}
                  >
                    <span>
                      {nextTrack.target.remaining} {nextTrack.label} to
                    </span>
                    <LevelMark level={nextTrack.target.nextThreshold} size="xs" />
                    <span>{nextTrack.target.nextTier.label}</span>
                  </span>
                )}
              </div>
            )}
          </div>
        </button>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {nearestUncleared && (
            <button
              type="button"
              onClick={() => navigate(`/map/${encodeURIComponent(nearestUncleared.spot.slug)}`)}
              title={`Open nearest uncleared spot: ${nearestUncleared.spot.name}`}
              className="relative z-10 inline-flex items-center gap-1.5 min-h-[44px] max-w-[240px] px-3.5 rounded-xl border border-zinc-300 dark:border-white/15 bg-white/80 dark:bg-white/[0.04] hover:bg-zinc-100 dark:hover:bg-white/10 active:scale-[0.98] text-xs font-medium text-zinc-800 dark:text-zinc-200 transition-all cursor-pointer"
            >
              <Navigation
                className={cn(
                  "w-3.5 h-3.5 shrink-0",
                  nearestUncleared.spot.track === "speed"
                    ? "text-orange-600 dark:text-orange-400"
                    : "text-blue-600 dark:text-blue-400",
                )}
                aria-hidden="true"
              />
              <span className="truncate">{nearestUncleared.spot.name}</span>
              <span className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
                {nearestUncleared.isApproximate ? "~" : ""}
                {formatDistance(nearestUncleared.distanceKm)}
              </span>
            </button>
          )}
          {!nearestUncleared && onFindSpots && mapSpotTrack && (
            <button
              type="button"
              onClick={() => onFindSpots(mapSpotTrack)}
              title={`Find uncleared ${mapSpotTrack === "speed" ? "Speed" : "Skill"} spots on map`}
              className="relative z-10 inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-zinc-300 dark:border-white/15 bg-white/80 dark:bg-white/[0.04] hover:bg-zinc-100 dark:hover:bg-white/10 active:scale-[0.98] text-xs font-medium text-zinc-800 dark:text-zinc-200 transition-all cursor-pointer"
            >
              <MapPin
                className={cn(
                  "w-3.5 h-3.5",
                  mapSpotTrack === "speed"
                    ? "text-orange-600 dark:text-orange-400"
                    : "text-blue-600 dark:text-blue-400",
                )}
                aria-hidden="true"
              />
              <span>Find spots</span>
            </button>
          )}
          {nextTrack?.key === "free" && (
            <button
              type="button"
              onClick={() =>
                openSubmitModal({
                  category: "free",
                  athleteName: athlete.name,
                })
              }
              title="Submit a Free Run clip for verification"
              className="relative z-10 inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-purple-500/35 bg-purple-500/[0.08] hover:bg-purple-500/[0.14] active:scale-[0.98] text-xs font-medium text-purple-700 dark:text-purple-300 transition-all cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Verify Free</span>
            </button>
          )}
          {!athlete.foundations?.earned &&
            ((athlete.foundations?.completedCount ?? 0) > 0 || athlete.totalRuns < 10) && (
              <button
                type="button"
                onMouseEnter={() => preloadRouteChunk("foundations")}
                onFocus={() => preloadRouteChunk("foundations")}
                onClick={() => setIsFoundationsModalOpen(true)}
                title="Open 24-assignment Foundations curriculum"
                className="relative z-10 inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-emerald-500/35 bg-emerald-500/[0.07] hover:bg-emerald-500/[0.14] active:scale-[0.98] text-xs font-medium text-emerald-800 dark:text-emerald-300 transition-all cursor-pointer"
              >
                <FoundationsMark size="xs" />
                <span className="font-mono tabular-nums">
                  {(athlete.foundations?.completedCount ?? 0) > 0
                    ? `Foundations ${athlete.foundations!.completedCount}/${athlete.foundations!.totalCount || FOUNDATIONS_REQUIRED_CLIPS}`
                    : `Foundations (${FOUNDATIONS_REQUIRED_CLIPS})`}
                </span>
              </button>
            )}
          {onCompareAthlete && (
            <button
              type="button"
              onClick={() => onCompareAthlete(athlete, defaultSection)}
              className="relative z-10 inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-zinc-300 dark:border-white/15 bg-white/80 dark:bg-white/[0.04] hover:bg-zinc-100 dark:hover:bg-white/10 active:scale-[0.98] text-xs font-medium text-zinc-800 dark:text-zinc-200 transition-all cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Compare</span>
            </button>
          )}
          <span
            aria-hidden="true"
            className="pointer-events-none inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold"
          >
            <span>Passport</span>
            <ArrowRight className="w-4 h-4" />
          </span>
          {onUnpin && (
            <button
              type="button"
              onClick={onUnpin}
              aria-label={`Unpin ${athlete.name}`}
              title={`Unpin ${athlete.name} (resets Map & Compare defaults)`}
              className="absolute top-2 right-2 sm:relative sm:top-auto sm:right-auto z-10 inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-xl text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 active:scale-[0.96] transition-all cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </section>
  );
};
