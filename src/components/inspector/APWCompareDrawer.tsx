import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import {
  ArrowLeftRight,
  ArrowRight,
  Check,
  Download,
  Link2,
  ListChecks,
  ListPlus,
  Map as MapIcon,
  Pin,
  X,
} from "lucide-react";
import { useDataStore } from "../../store/useDataStore";
import { useAppStore } from "../../store/useAppStore";
import {
  MAX_SESSION_QUEUE_SPOTS,
  useSessionQueueStore,
} from "../../store/useSessionQueueStore";
import { fetchAthleteDetail } from "../../hooks/useAPWData";
import {
  FOUNDATIONS_REQUIRED_CLIPS,
  buildHeadToHeadCourseMatrix,
  buildHeadToHeadSetterMatrix,
  buildPassTargetSummary,
  cn,
  formatEntityFlags,
  getAthleteTotalClips,
  getCoachCertPalette,
  getCoachCertSummary,
  getEarnedCoachCertCount,
  isAthleteDetailsHydrated,
  getEarnedPlayerLevels,
  getLevelConfig,
  matchesSingleCharAthletePrefix,
  normalizeForSearch,
  normalizeSpotKey,
  rankSearchMatch,
  shareOrCopyUrl,
} from "../../lib/apw-utils";
import { resolveAthleteLookup } from "../../lib/apw-meta";
import { APWSearchInput } from "../common/APWSearchInput";
import { LevelMark } from "../common/LevelMark";
import { StatHintPopout } from "../common/StatHintPopout";
import { getCompareRowHintKey } from "../../lib/stat-definitions";
import type { Athlete, ProfileSection, SpotRecord } from "../../types";

const StoryCardPreviewModal = lazy(() =>
  import("./passport/StoryCardPreviewModal").then((m) => ({
    default: m.StoryCardPreviewModal,
  })),
);

interface APWCompareDrawerProps {
  athlete: Athlete;
  section?: ProfileSection;
  onSelectOpponentProfile: (opponent: Athlete) => void;
  onSwapComparison?: (nextPrimary: Athlete, nextOpponentSlug: string) => void;
  onViewOnMap?: (params: {
    setterSlug?: string;
    spotId?: string;
    country?: string;
    city?: string;
    query?: string;
    track?: "speed" | "skill";
    cleared?: "cleared" | "uncleared";
    openQueue?: boolean;
  }) => void;
}

export const APWCompareDrawer: React.FC<APWCompareDrawerProps> = ({
  athlete,
  section,
  onSelectOpponentProfile,
  onSwapComparison,
  onViewOnMap,
}) => {
  const allAthletes = useDataStore((s) => s.allAthletes);
  const bySlug = useDataStore((s) => s.bySlug);
  const spots = useDataStore((s) => s.spots);
  const detailLoadingSlugs = useDataStore((s) => s.detailLoadingSlugs);
  const isOpen = useAppStore((s) => s.isCompareOpen);
  const setIsOpen = useAppStore((s) => s.setIsCompareOpen);
  const opponentSlug = useAppStore((s) => s.compareOpponentSlug);
  const setOpponentSlug = useAppStore((s) => s.setCompareOpponentSlug);
  const pinnedAthleteSlug = useAppStore((s) => s.pinnedAthleteSlug);
  const openSubmitModal = useAppStore((s) => s.openSubmitModal);
  const queuedSpotIds = useSessionQueueStore((s) => s.spotIds);
  const toggleQueueSpot = useSessionQueueStore((s) => s.toggleSpot);
  const addQueueSpot = useSessionQueueStore((s) => s.addSpot);
  const location = useLocation();
  const [, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const [matrixTab, setMatrixTab] = useState<"shared" | "onlyA" | "onlyB">("shared");
  const [matrixExpanded, setMatrixExpanded] = useState(false);
  const [isVsStoryOpen, setIsVsStoryOpen] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "shared" | "failed">("idle");
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const resolvedOpponent = useMemo(
    () => (opponentSlug ? resolveAthleteLookup(opponentSlug, allAthletes, bySlug) : null),
    [allAthletes, bySlug, opponentSlug],
  );
  const opponent =
    resolvedOpponent && resolvedOpponent.slug !== athlete.slug ? resolvedOpponent : null;

  // Hydrate opponent full run/setter history on demand so the Shared / Only A / Only B matrix is accurate
  useEffect(() => {
    if (!isOpen || !opponent) return;
    if (!isAthleteDetailsHydrated(opponent)) {
      void fetchAthleteDetail(opponent.slug, false);
    }
  }, [isOpen, opponent]);

  useEffect(() => {
    setMatrixTab("shared");
    setMatrixExpanded(false);
    setIsVsStoryOpen(false);
  }, [athlete.slug, opponentSlug]);

  const updateCompareParam = (slug: string | null) => {
    setOpponentSlug(slug);
    setCopyState("idle");
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (!slug) {
          next.delete("compare");
        } else {
          next.set("compare", slug);
        }
        return next;
      },
      { replace: true, state: location.state },
    );
  };

  const handleClose = () => {
    setIsOpen(false);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("compare");
        return next;
      },
      { replace: true, state: location.state },
    );
  };

  const handleCopyMatchupLink = async () => {
    const shareUrl = (() => {
      try {
        const u = new URL(window.location.href);
        if (opponent) {
          u.searchParams.set("compare", opponent.slug);
        }
        return u.toString();
      } catch {
        return window.location.href;
      }
    })();
    const result = await shareOrCopyUrl({
      title: opponent
        ? `${athlete.name} vs ${opponent.name} | APEX PARKOUR WORLD`
        : `${athlete.name} | APEX PARKOUR WORLD`,
      url: shareUrl,
    });
    if (result === "copied" || result === "shared") {
      setCopyState(result);
    } else if (result === "failed") {
      setCopyState("failed");
    } else {
      return;
    }
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => setCopyState("idle"), 2000);
  };

  const isSetterContext =
    (section === "setters" && Boolean(athlete.setterStats && athlete.setterStats.totalSets > 0)) ||
    (athlete.totalRuns === 0 && Boolean(athlete.setterStats && athlete.setterStats.totalSets > 0));

  const isCoachContext =
    (section === "coaches" && Boolean(athlete.coaching)) ||
    (athlete.totalRuns === 0 && !isSetterContext && Boolean(athlete.coaching));

  const resolvedPinned = useMemo(
    () => (pinnedAthleteSlug ? resolveAthleteLookup(pinnedAthleteSlug, allAthletes, bySlug) : null),
    [allAthletes, bySlug, pinnedAthleteSlug],
  );
  const pinnedCandidate =
    resolvedPinned && resolvedPinned.slug !== athlete.slug ? resolvedPinned : null;

  const candidates = useMemo<Array<{ athlete: Athlete; sharedCount: number }>>(() => {
    if (!isOpen) return [];
    const norm = normalizeForSearch(query);
    const pool = allAthletes.filter((a) => a.slug !== athlete.slug);
    const selfIdSet = new Set<number>(
      isSetterContext ? athlete.setterCourseIds || [] : athlete.courseIds || [],
    );

    const countShared = (cand: Athlete): number => {
      if (selfIdSet.size === 0) return 0;
      const ids = isSetterContext ? cand.setterCourseIds : cand.courseIds;
      if (!ids || ids.length === 0) return 0;
      let shared = 0;
      for (let i = 0; i < ids.length; i++) {
        if (selfIdSet.has(ids[i])) shared += 1;
      }
      return shared;
    };

    if (!norm) {
      if (isCoachContext) {
        const coachPool = pool.filter((a) => Boolean(a.coaching));
        const selfCerts = getEarnedCoachCertCount(athlete.coaching);
        const selfTotal = athlete.coaching?.total || 0;
        return coachPool
          .map((cand) => ({ athlete: cand, sharedCount: countShared(cand) }))
          .sort((a, b) => {
            const distA =
              Math.abs(getEarnedCoachCertCount(a.athlete.coaching) - selfCerts) * 100 +
              Math.abs((a.athlete.coaching?.total || 0) - selfTotal);
            const distB =
              Math.abs(getEarnedCoachCertCount(b.athlete.coaching) - selfCerts) * 100 +
              Math.abs((b.athlete.coaching?.total || 0) - selfTotal);
            return (
              distA - distB ||
              (b.athlete.coaching?.total || 0) - (a.athlete.coaching?.total || 0) ||
              a.athlete.name.localeCompare(b.athlete.name)
            );
          })
          .slice(0, 6);
      }
      if (isSetterContext) {
        const setterPool = pool.filter((a) => a.setterStats && a.setterStats.totalSets > 0);
        const selfSets = athlete.setterStats?.totalSets || 0;
        return setterPool
          .map((cand) => ({ athlete: cand, sharedCount: countShared(cand) }))
          .sort((a, b) => {
            if ((a.sharedCount > 0) !== (b.sharedCount > 0)) {
              return b.sharedCount > 0 ? 1 : -1;
            }
            const distA = Math.abs((a.athlete.setterStats?.totalSets || 0) - selfSets) - a.sharedCount * 4;
            const distB = Math.abs((b.athlete.setterStats?.totalSets || 0) - selfSets) - b.sharedCount * 4;
            return (
              distA - distB ||
              b.sharedCount - a.sharedCount ||
              (b.athlete.setterStats?.totalSets || 0) - (a.athlete.setterStats?.totalSets || 0)
            );
          })
          .slice(0, 6);
      }
      // Overlap-aware rival suggestions: shared courses cleared + composite score proximity
      const selfScore =
        getAthleteTotalClips(athlete) +
        (athlete.coaching?.total || 0) +
        (athlete.setterStats?.totalSets || 0) * 5;
      return pool
        .map((cand) => ({ athlete: cand, sharedCount: countShared(cand) }))
        .sort((a, b) => {
          const scoreA =
            getAthleteTotalClips(a.athlete) +
            (a.athlete.coaching?.total || 0) +
            (a.athlete.setterStats?.totalSets || 0) * 5;
          const scoreB =
            getAthleteTotalClips(b.athlete) +
            (b.athlete.coaching?.total || 0) +
            (b.athlete.setterStats?.totalSets || 0) * 5;
          const rankA = Math.abs(scoreA - selfScore) - Math.min(a.sharedCount, 12) * 3;
          const rankB = Math.abs(scoreB - selfScore) - Math.min(b.sharedCount, 12) * 3;
          return rankA - rankB || b.sharedCount - a.sharedCount;
        })
        .slice(0, 6);
    }
    const terms = norm.split(/\s+/).filter(Boolean);
    const isSingleCharQuery = norm.length === 1;
    return pool
      .filter((a) =>
        isSingleCharQuery
          ? matchesSingleCharAthletePrefix(a, norm)
          : terms.every((t) => a.searchKey.includes(t)) ||
            Boolean(a.setterSearchKey && terms.every((t) => a.setterSearchKey!.includes(t))) ||
            Boolean(a.coachSearchKey && terms.every((t) => a.coachSearchKey!.includes(t))),
      )
      .sort((a, b) => {
        const rankDiff = rankSearchMatch(a.name, norm) - rankSearchMatch(b.name, norm);
        if (rankDiff !== 0) return rankDiff;
        const scoreA =
          a.totalRuns +
          (a.setterStats?.totalSets || 0) * 5 +
          getEarnedCoachCertCount(a.coaching) * 100 +
          (a.coaching?.total || 0);
        const scoreB =
          b.totalRuns +
          (b.setterStats?.totalSets || 0) * 5 +
          getEarnedCoachCertCount(b.coaching) * 100 +
          (b.coaching?.total || 0);
        return scoreB - scoreA || a.name.localeCompare(b.name);
      })
      .slice(0, 8)
      .map((cand) => ({ athlete: cand, sharedCount: countShared(cand) }));
  }, [allAthletes, athlete, isCoachContext, isOpen, isSetterContext, query]);

  const passSummary = useMemo(
    () => (isOpen && opponent ? buildPassTargetSummary(athlete, opponent, { isSetterContext }) : []),
    [athlete, isOpen, isSetterContext, opponent],
  );

  const courseMatrix = useMemo(
    () =>
      isOpen && opponent && !isSetterContext
        ? buildHeadToHeadCourseMatrix(athlete, opponent)
        : null,
    [athlete, isOpen, isSetterContext, opponent],
  );

  const setterMatrix = useMemo(
    () =>
      isOpen && opponent && isSetterContext
        ? buildHeadToHeadSetterMatrix(athlete, opponent)
        : null,
    [athlete, isOpen, isSetterContext, opponent],
  );

  const spotLookup = useMemo(() => {
    const byId = new Map<string, SpotRecord>();
    const byTrackAndName = new Map<string, SpotRecord>();
    if (!isOpen) return { byId, byTrackAndName };
    for (const spot of spots) {
      byId.set(spot.id, spot);
      const key = `${spot.track}:${normalizeSpotKey(spot.name)}`;
      if (!byTrackAndName.has(key)) {
        byTrackAndName.set(key, spot);
      }
    }
    return { byId, byTrackAndName };
  }, [isOpen, spots]);

  if (!isOpen) return null;

  const athleteLevels = getEarnedPlayerLevels(athlete);
  const opponentLevels = opponent ? getEarnedPlayerLevels(opponent) : [];

  const foundationsDenom = Math.max(
    athlete.foundations?.totalCount || 0,
    opponent?.foundations?.totalCount || 0,
    FOUNDATIONS_REQUIRED_CLIPS,
  );

  type CompareRow = {
    label: string;
    aVal: number;
    bVal: number;
    suffix?: string;
    scaleMax?: number;
    isLevel?: boolean;
    isCert?: boolean;
  };

  const hasAnyRuns = Boolean(opponent && (athlete.totalRuns > 0 || opponent.totalRuns > 0));
  const hasAnySets = Boolean(
    opponent &&
      ((athlete.setterStats?.totalSets || 0) > 0 || (opponent.setterStats?.totalSets || 0) > 0),
  );

  const playerRows: CompareRow[] =
    opponent && hasAnyRuns
      ? [
          { label: "Speed Level", aVal: athlete.speedLevel, bVal: opponent.speedLevel, isLevel: true },
          { label: "Skill Level", aVal: athlete.skillLevel, bVal: opponent.skillLevel, isLevel: true },
          ...(athlete.freeLevel > 0 || opponent.freeLevel > 0
            ? [{ label: "Free Level", aVal: athlete.freeLevel, bVal: opponent.freeLevel, isLevel: true }]
            : []),
          { label: "Total Runs", aVal: athlete.totalRuns, bVal: opponent.totalRuns },
          ...((athlete.foundations?.completedCount || 0) > 0 ||
          (opponent.foundations?.completedCount || 0) > 0
            ? [
                {
                  label: "Total Clips",
                  aVal: getAthleteTotalClips(athlete),
                  bVal: getAthleteTotalClips(opponent),
                },
              ]
            : []),
          { label: "Countries", aVal: athlete.uniqueCountries, bVal: opponent.uniqueCountries },
          { label: "Cities", aVal: athlete.uniqueCities, bVal: opponent.uniqueCities },
        ]
      : [];

  const setterRows: CompareRow[] =
    opponent && hasAnySets
      ? [
          {
            label: "Courses Set",
            aVal: athlete.setterStats?.totalSets || 0,
            bVal: opponent.setterStats?.totalSets || 0,
          },
          {
            label: "Lead Sets",
            aVal: athlete.setterStats?.leadSets || 0,
            bVal: opponent.setterStats?.leadSets || 0,
          },
          {
            label: "Speed Sets",
            aVal: athlete.setterStats?.speedSets || 0,
            bVal: opponent.setterStats?.speedSets || 0,
          },
          {
            label: "Skill Sets",
            aVal: athlete.setterStats?.skillSets || 0,
            bVal: opponent.setterStats?.skillSets || 0,
          },
          {
            label: "Cities Set",
            aVal: athlete.setterStats?.uniqueCities || 0,
            bVal: opponent.setterStats?.uniqueCities || 0,
          },
          {
            label: "Countries Set",
            aVal: athlete.setterStats?.uniqueCountries || 0,
            bVal: opponent.setterStats?.uniqueCountries || 0,
          },
        ]
      : [];

  const rows: CompareRow[] = opponent
    ? [
        ...(isSetterContext ? [...setterRows, ...playerRows] : [...playerRows, ...setterRows]),
        ...(athlete.coaching || opponent.coaching
          ? [
              {
                label: "Certs Earned",
                aVal: getEarnedCoachCertCount(athlete.coaching),
                bVal: getEarnedCoachCertCount(opponent.coaching),
                scaleMax: 4,
              },
              ...[
                {
                  label: "Coach LVL 1",
                  aVal: athlete.coaching?.l1 || 0,
                  bVal: opponent.coaching?.l1 || 0,
                },
                {
                  label: "Coach Strength",
                  aVal: athlete.coaching?.strength || 0,
                  bVal: opponent.coaching?.strength || 0,
                },
                {
                  label: "Coach Speed",
                  aVal: athlete.coaching?.speed || 0,
                  bVal: opponent.coaching?.speed || 0,
                },
                {
                  label: "Coach LVL 2",
                  aVal: athlete.coaching?.l2 || 0,
                  bVal: opponent.coaching?.l2 || 0,
                },
              ]
                .filter((row) => row.aVal > 0 || row.bVal > 0)
                .map((row) => ({ ...row, suffix: "%", scaleMax: 100, isCert: true })),
            ]
          : []),
        ...(athlete.foundations || opponent.foundations
          ? [
              {
                label: "Foundations Proofs",
                aVal: athlete.foundations?.completedCount || 0,
                bVal: opponent.foundations?.completedCount || 0,
                suffix: `/${foundationsDenom}`,
                scaleMax: foundationsDenom,
              },
            ]
          : []),
      ]
    : [];

  return (
    <div className="rounded-2xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-900/70 p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ArrowLeftRight className="w-4 h-4 text-zinc-600 dark:text-zinc-400" />
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-900 dark:text-white">
            Side-by-Side Compare
          </h3>
        </div>
        <div className="flex items-center gap-1">
          {opponent && (
            <>
              <button
                type="button"
                onClick={() => setIsVsStoryOpen(true)}
                aria-label="Preview and download 9:16 Head-to-Head VS Story Card"
                className="inline-flex items-center gap-1.5 min-h-[44px] px-2.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>VS Story</span>
              </button>
              <button
                type="button"
                onClick={handleCopyMatchupLink}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-2.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                {copyState === "copied" || copyState === "shared" ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span className="text-emerald-600 dark:text-emerald-400">
                      {copyState === "shared" ? "Shared" : "Copied"}
                    </span>
                  </>
                ) : copyState === "failed" ? (
                  <span className="text-red-600 dark:text-red-400">Copy failed</span>
                ) : (
                  <>
                    <Link2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Copy compare link</span>
                    <span className="sm:hidden">Link</span>
                  </>
                )}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close comparison"
            className="min-w-[44px] min-h-[44px] -mr-2 rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {!opponent ? (
        <div className="space-y-3">
          {pinnedCandidate && !query.trim() && (
            <button
              type="button"
              onClick={() => {
                updateCompareParam(pinnedCandidate.slug);
                setQuery("");
              }}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-zinc-300 dark:border-white/20 bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 flex items-center justify-between gap-2 text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <Pin className="w-3.5 h-3.5 shrink-0" fill="currentColor" aria-hidden="true" />
                <span className="truncate">Compare vs {pinnedCandidate.name} (Pinned)</span>
              </span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </button>
          )}
          <APWSearchInput
            value={query}
            onValueChange={setQuery}
            placeholder="search an athlete, setter, or coach to compare..."
            aria-label="Search athlete to compare"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {candidates.map(({ athlete: cand, sharedCount }) => {
              const candLevels = getEarnedPlayerLevels(cand);
              const candCoachSummary = getCoachCertSummary(cand.coaching);
              const candCertCount = candCoachSummary?.earnedCount || 0;
              const candHighestActive = candCoachSummary?.inProgress.reduce(
                (best, cur) => (cur.value > best.value ? cur : best),
                candCoachSummary.inProgress[0],
              );
              const candClips = getAthleteTotalClips(cand);
              const candSets = cand.setterStats?.totalSets || 0;
              const candMetricLabel =
                isSetterContext && candSets > 0
                  ? `${candSets} ${candSets === 1 ? "set" : "sets"}`
                  : cand.totalRuns > 0
                    ? `${cand.totalRuns} ${cand.totalRuns === 1 ? "run" : "runs"}`
                    : candClips > 0
                      ? `${candClips} ${candClips === 1 ? "clip" : "clips"}`
                      : candSets > 0 && !cand.coaching
                        ? `${candSets} ${candSets === 1 ? "set" : "sets"}`
                        : candCertCount > 0
                          ? `${candCertCount} ${candCertCount === 1 ? "cert" : "certs"}`
                          : candHighestActive
                            ? `${candHighestActive.value}%`
                            : candSets > 0
                              ? `${candSets} ${candSets === 1 ? "set" : "sets"}`
                              : "Coach";

              return (
                <button
                  key={cand.id}
                  type="button"
                  onClick={() => {
                    updateCompareParam(cand.slug);
                    setQuery("");
                  }}
                  className="flex items-center justify-between gap-2 min-h-[44px] px-3 py-2.5 rounded-xl border border-zinc-200 dark:border-white/[0.09] bg-white dark:bg-[#09090b] hover:border-zinc-400 dark:hover:border-white/25 text-left transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <span className="inline-flex items-center gap-[0.35em] text-xs sm:text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate max-w-full">
                      {cand.flag && (
                        <span className="emoji-font leading-none shrink-0">
                          {formatEntityFlags(cand.flag)}
                        </span>
                      )}
                      <span className="truncate">{cand.name}</span>
                      {candLevels.length > 0 && (
                        <span className="inline-flex items-center gap-1 shrink-0">
                          {candLevels.map((b) => (
                            <LevelMark
                              key={b.trackLabel}
                              level={b.level}
                              size="xs"
                              title={`${b.trackLabel}: ${b.config.label} (LVL ${b.level})`}
                            />
                          ))}
                        </span>
                      )}
                    </span>
                    {sharedCount > 0 && (
                      <div className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                        {sharedCount} shared{" "}
                        {isSetterContext
                          ? sharedCount === 1
                            ? "spot"
                            : "spots"
                          : sharedCount === 1
                            ? "course"
                            : "courses"}
                      </div>
                    )}
                  </div>
                  <span className="font-mono text-xs text-zinc-600 dark:text-zinc-400 tabular-nums shrink-0">
                    {candMetricLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
            <span className="inline-flex items-center gap-[0.35em] font-bold text-zinc-950 dark:text-white truncate min-w-0">
              {athlete.flag && (
                <span className="emoji-font leading-none shrink-0">
                  {formatEntityFlags(athlete.flag)}
                </span>
              )}
              <span className="truncate">{athlete.name}</span>
              {athleteLevels.length > 0 && (
                <span className="inline-flex items-center gap-1 shrink-0">
                  {athleteLevels.map((b) => (
                    <LevelMark
                      key={b.trackLabel}
                      level={b.level}
                      size="xs"
                      title={`${b.trackLabel}: ${b.config.label} (LVL ${b.level})`}
                    />
                  ))}
                </span>
              )}
            </span>
            {onSwapComparison ? (
              <button
                type="button"
                onClick={() => onSwapComparison(opponent, athlete.slug)}
                aria-label={`Swap comparison to view ${opponent.name} vs ${athlete.name}`}
                title="Swap primary & opponent"
                className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            ) : (
              <ArrowLeftRight
                className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 shrink-0"
                aria-hidden="true"
              />
            )}
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                onClick={() => onSelectOpponentProfile(opponent)}
                className="min-h-[44px] px-1.5 font-bold text-zinc-950 dark:text-white hover:underline truncate inline-flex items-center gap-[0.35em] cursor-pointer"
              >
                {opponent.flag && (
                  <span className="emoji-font leading-none shrink-0">
                    {formatEntityFlags(opponent.flag)}
                  </span>
                )}
                <span className="truncate">{opponent.name}</span>
                {opponentLevels.length > 0 && (
                  <span className="inline-flex items-center gap-1 shrink-0">
                    {opponentLevels.map((b) => (
                      <LevelMark
                        key={b.trackLabel}
                        level={b.level}
                        size="xs"
                        title={`${b.trackLabel}: ${b.config.label} (LVL ${b.level})`}
                      />
                    ))}
                  </span>
                )}
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => updateCompareParam(null)}
                className="min-h-[44px] px-2 text-xs text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white underline shrink-0 cursor-pointer"
              >
                Change
              </button>
            </div>
          </div>

          {/* To Pass / To Tie Callout Strip */}
          {passSummary.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {passSummary.slice(0, 4).map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-zinc-200/80 dark:border-white/[0.08] bg-white/80 dark:bg-[#09090b]/80 text-xs"
                >
                  <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                    {m.label}
                  </span>
                  <span
                    className={cn(
                      "font-mono text-[11px] tabular-nums font-semibold",
                      m.status === "ahead"
                        ? "text-emerald-600 dark:text-emerald-400"
                        : m.status === "behind"
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-zinc-500 dark:text-zinc-400",
                    )}
                  >
                    {m.summary}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="divide-y divide-zinc-200/80 dark:divide-white/8">
            {rows.map((r) => {
              const aWins = r.aVal > r.bVal;
              const bWins = r.bVal > r.aVal;
              const delta = r.aVal - r.bVal;
              const maxVal = r.scaleMax ? Math.max(r.scaleMax, r.aVal, r.bVal) : Math.max(1, r.aVal, r.bVal);
              const aPct = Math.min(100, Math.round((r.aVal / maxVal) * 100));
              const bPct = Math.min(100, Math.round((r.bVal / maxVal) * 100));
              const aCfg = r.isLevel ? getLevelConfig(r.aVal) : null;
              const bCfg = r.isLevel ? getLevelConfig(r.bVal) : null;
              const aCertCfg = r.isCert ? getCoachCertPalette(r.aVal) : null;
              const bCertCfg = r.isCert ? getCoachCertPalette(r.bVal) : null;
              const aCertified = Boolean(r.isCert && r.aVal >= 100);
              const bCertified = Boolean(r.isCert && r.bVal >= 100);

              return (
                <div key={r.label} className="py-2.5 space-y-1.5">
                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                    <span
                      className={cn(
                        "inline-flex items-center gap-[0.35em] font-mono text-sm tabular-nums",
                        aCfg
                          ? cn(aCfg.textColor, aWins ? "font-bold" : "font-medium opacity-80")
                          : aCertCfg
                            ? cn(aCertCfg.text, aWins || aCertified ? "font-bold" : "font-medium opacity-85")
                            : aWins
                              ? "font-bold text-zinc-950 dark:text-white"
                              : "font-medium text-zinc-500 dark:text-zinc-400",
                      )}
                    >
                      {r.isLevel && aCfg && (
                        <LevelMark level={r.aVal} size="xs" title={aCfg.label} />
                      )}
                      {aCertified && (
                        <Check
                          className="w-3.5 h-3.5 stroke-[2.5] text-emerald-600 dark:text-emerald-400 shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <span>
                        {r.isCert && r.aVal === 0
                          ? "—"
                          : aCertified
                            ? "Certified"
                            : `${r.aVal}${r.suffix || ""}`}
                      </span>
                    </span>

                    <div className="flex items-center gap-1 justify-center">
                      <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400 text-center">
                        {r.label}
                      </span>
                      {(() => {
                        const hintKey = getCompareRowHintKey(r.label);
                        return hintKey ? <StatHintPopout statKey={hintKey} /> : null;
                      })()}
                      <span
                        className={cn(
                          "font-mono text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded",
                          delta > 0
                            ? "bg-zinc-900/10 dark:bg-white/12 text-zinc-950 dark:text-white"
                            : "bg-zinc-200/70 dark:bg-white/[0.06] text-zinc-500 dark:text-zinc-400",
                        )}
                      >
                        {delta > 0 ? `+${delta}` : delta === 0 ? "=" : `${delta}`}
                      </span>
                    </div>

                    <span
                      className={cn(
                        "inline-flex items-center justify-end gap-[0.35em] font-mono text-sm tabular-nums text-right",
                        bCfg
                          ? cn(bCfg.textColor, bWins ? "font-bold" : "font-medium opacity-80")
                          : bCertCfg
                            ? cn(bCertCfg.text, bWins || bCertified ? "font-bold" : "font-medium opacity-85")
                            : bWins
                              ? "font-bold text-zinc-950 dark:text-white"
                              : "font-medium text-zinc-500 dark:text-zinc-400",
                      )}
                    >
                      <span>
                        {r.isCert && r.bVal === 0
                          ? "—"
                          : bCertified
                            ? "Certified"
                            : `${r.bVal}${r.suffix || ""}`}
                      </span>
                      {bCertified && (
                        <Check
                          className="w-3.5 h-3.5 stroke-[2.5] text-emerald-600 dark:text-emerald-400 shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      {r.isLevel && bCfg && (
                        <LevelMark level={r.bVal} size="xs" title={bCfg.label} />
                      )}
                    </span>
                  </div>

                  {/* Proportional head-to-head bars */}
                  <div className="grid grid-cols-2 gap-1.5" aria-hidden="true">
                    <div className="h-1.5 rounded-full bg-zinc-200/80 dark:bg-zinc-800 overflow-hidden flex justify-end">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all duration-300",
                          aCertCfg && r.aVal > 0
                            ? aCertCfg.bar
                            : aWins
                              ? "bg-zinc-900 dark:bg-white"
                              : "bg-zinc-300 dark:bg-zinc-700",
                        )}
                        style={{ width: `${aPct}%` }}
                      />
                    </div>
                    <div className="h-1.5 rounded-full bg-zinc-200/80 dark:bg-zinc-800 overflow-hidden">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all duration-300",
                          bCertCfg && r.bVal > 0
                            ? bCertCfg.bar
                            : bWins
                              ? "bg-zinc-900 dark:bg-white"
                              : "bg-zinc-300 dark:bg-zinc-700",
                        )}
                        style={{ width: `${bPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 3-Tab Shared / Only A / Only B Matrix */}
          {(hasAnyRuns || hasAnySets) && (() => {
            const isHydrating =
              athlete.detailsLoaded === false ||
              opponent.detailsLoaded === false ||
              Boolean(detailLoadingSlugs[athlete.slug]) ||
              Boolean(detailLoadingSlugs[opponent.slug]);

            const firstNameA = athlete.name.split(/\s+/)[0] || athlete.name;
            const firstNameB = opponent.name.split(/\s+/)[0] || opponent.name;

            const activeList = isSetterContext
              ? setterMatrix
                ? setterMatrix[matrixTab]
                : []
              : courseMatrix
                ? courseMatrix[matrixTab]
                : [];

            const counts = isSetterContext
              ? {
                  shared: setterMatrix?.shared.length ?? 0,
                  onlyA: setterMatrix?.onlyA.length ?? 0,
                  onlyB: setterMatrix?.onlyB.length ?? 0,
                }
              : {
                  shared: courseMatrix?.shared.length ?? 0,
                  onlyA: courseMatrix?.onlyA.length ?? 0,
                  onlyB: courseMatrix?.onlyB.length ?? 0,
                };

            const totalItems = counts.shared + counts.onlyA + counts.onlyB;
            const visibleItems = matrixExpanded ? activeList : activeList.slice(0, 8);

            return (
              <div className="pt-3 border-t border-zinc-200/80 dark:border-white/10 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
                    {isSetterContext ? "Courses Set Overlap" : "Course Overlap Matrix"}
                  </span>
                  <div className="inline-flex items-center p-0.5 rounded-xl bg-zinc-200/70 dark:bg-white/[0.06] max-w-full overflow-x-auto overflow-y-hidden overscroll-x-contain no-scrollbar">
                    {(
                      [
                        { id: "shared", label: `Shared (${counts.shared})` },
                        { id: "onlyA", label: `Only ${firstNameA} (${counts.onlyA})` },
                        { id: "onlyB", label: `Only ${firstNameB} (${counts.onlyB})` },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setMatrixTab(tab.id);
                          setMatrixExpanded(false);
                        }}
                        className={cn(
                          "min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer",
                          matrixTab === tab.id
                            ? "bg-white dark:bg-zinc-900 text-zinc-950 dark:text-white shadow-sm"
                            : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
                        )}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                {matrixTab === "onlyB" && visibleItems.length > 0 && onViewOnMap && (() => {
                  const mappedOnlyBSpots: SpotRecord[] = [];
                  const seenIds = new Set<string>();
                  for (const item of activeList) {
                    const title = "course" in item ? item.course : item.name;
                    const resolved =
                      "spotId" in item && typeof item.spotId === "string"
                        ? spotLookup.byId.get(item.spotId) ||
                          spotLookup.byTrackAndName.get(`${item.track}:${normalizeSpotKey(title)}`)
                        : item.track === "speed" || item.track === "skill"
                          ? spotLookup.byTrackAndName.get(`${item.track}:${normalizeSpotKey(title)}`)
                          : undefined;
                    if (resolved && !seenIds.has(resolved.id)) {
                      seenIds.add(resolved.id);
                      mappedOnlyBSpots.push(resolved);
                    }
                  }
                  const unqueuedMapped = mappedOnlyBSpots.filter(
                    (s) => !queuedSpotIds.includes(s.id),
                  );
                  const anyQueuedFromBucket = mappedOnlyBSpots.some((s) =>
                    queuedSpotIds.includes(s.id),
                  );

                  return (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        {isSetterContext
                          ? `Spots ${firstNameB} has set that ${firstNameA} hasn't yet.`
                          : `Next reps to unlock: courses ${firstNameB} has cleared that ${firstNameA} hasn't yet.`}
                      </p>
                      <div className="flex items-center gap-1.5">
                        {unqueuedMapped.length >= 2 &&
                          queuedSpotIds.length < MAX_SESSION_QUEUE_SPOTS && (
                            <button
                              type="button"
                              onClick={() => {
                                for (const s of unqueuedMapped) {
                                  addQueueSpot(s.id);
                                }
                              }}
                              className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-white/10 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 transition-colors cursor-pointer"
                            >
                              <ListPlus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              <span>Queue mapped ({unqueuedMapped.length})</span>
                            </button>
                          )}
                        {anyQueuedFromBucket && (
                          <button
                            type="button"
                            onClick={() => onViewOnMap({ openQueue: true })}
                            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15 transition-colors cursor-pointer"
                          >
                            <ListChecks className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Open session ({queuedSpotIds.length})</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {isHydrating && totalItems === 0 ? (
                  <div className="space-y-2 animate-pulse">
                    <div className="h-9 rounded-lg bg-zinc-200/70 dark:bg-zinc-800/70" />
                    <div className="h-9 rounded-lg bg-zinc-200/70 dark:bg-zinc-800/70" />
                  </div>
                ) : visibleItems.length === 0 ? (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 py-2">
                    {matrixTab === "shared"
                      ? `No overlapping ${isSetterContext ? "courses set" : "courses cleared"} yet.`
                      : `No exclusive ${isSetterContext ? "sets" : "courses"} in this bucket.`}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {visibleItems.map((item) => {
                      const dotColor =
                        item.track === "speed"
                          ? "bg-[#f4792f]"
                          : item.track === "skill"
                            ? "bg-blue-500"
                            : "bg-purple-500";
                      const title = "course" in item ? item.course : item.name;
                      const matchedSpot =
                        "spotId" in item && typeof item.spotId === "string"
                          ? spotLookup.byId.get(item.spotId) ||
                            spotLookup.byTrackAndName.get(
                              `${item.track}:${normalizeSpotKey(title)}`,
                            )
                          : item.track === "speed" || item.track === "skill"
                            ? spotLookup.byTrackAndName.get(
                                `${item.track}:${normalizeSpotKey(title)}`,
                              )
                            : undefined;

                      const metricText =
                        "aCount" in item
                          ? matrixTab === "shared"
                            ? `${item.aCount}× · ${item.bCount}×`
                            : matrixTab === "onlyA"
                              ? `${item.aCount}×`
                              : `${item.bCount}×`
                          : matrixTab === "shared"
                            ? `${item.aRole === "lead" ? "Lead" : "Assist"} / ${item.bRole === "lead" ? "Lead" : "Assist"}`
                            : (item.aRole || item.bRole) === "lead"
                              ? "Lead"
                              : "Assist";

                      const canVerifyUnlock =
                        matrixTab === "onlyB" && !isSetterContext && "course" in item;
                      const handleVerifyUnlock = () => {
                        if (!("course" in item)) return;
                        openSubmitModal({
                          category: item.track,
                          targetName: item.course,
                          location: item.location || undefined,
                        });
                      };

                      if (matchedSpot && onViewOnMap) {
                        const isSpotQueued = queuedSpotIds.includes(matchedSpot.id);
                        const queueLimitReached =
                          !isSpotQueued && queuedSpotIds.length >= MAX_SESSION_QUEUE_SPOTS;
                        return (
                          <div
                            key={item.key}
                            className="w-full min-h-[44px] flex items-center justify-between gap-1.5 px-3 py-1.5 rounded-xl border border-zinc-200/70 dark:border-white/[0.06] bg-white/80 dark:bg-[#09090b]/70 hover:border-zinc-400 dark:hover:border-white/25 hover:bg-white dark:hover:bg-zinc-900 text-xs transition-colors"
                          >
                            <button
                              type="button"
                              onClick={() => onViewOnMap({ spotId: matchedSpot.id })}
                              className="flex-1 min-h-[44px] sm:min-h-[36px] flex items-center justify-between gap-2 text-left min-w-0 cursor-pointer group"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={cn("w-1.5 h-1.5 rounded-full shrink-0", dotColor)}
                                  aria-hidden="true"
                                />
                                <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate group-hover:underline">
                                  {title}
                                </span>
                                {item.location && (
                                  <span className="hidden sm:inline text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                                    · {item.location}
                                  </span>
                                )}
                              </div>
                              <span className="inline-flex items-center gap-2 shrink-0">
                                <span className="font-mono text-[11px] tabular-nums text-zinc-600 dark:text-zinc-400">
                                  {metricText}
                                </span>
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 group-hover:text-zinc-950 dark:group-hover:text-white">
                                  <MapIcon className="w-3 h-3" aria-hidden="true" />
                                  <span className="hidden sm:inline">Map</span>
                                </span>
                              </span>
                            </button>
                            {matrixTab === "onlyB" && (
                              <button
                                type="button"
                                aria-disabled={queueLimitReached}
                                onClick={() => toggleQueueSpot(matchedSpot.id)}
                                aria-pressed={isSpotQueued}
                                title={
                                  queueLimitReached
                                    ? `Session queue limit (${MAX_SESSION_QUEUE_SPOTS}) reached`
                                    : isSpotQueued
                                      ? "Remove from session queue"
                                      : "Add to map session queue"
                                }
                                className={cn(
                                  "min-h-[44px] sm:min-h-[36px] px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 transition-colors",
                                  queueLimitReached
                                    ? "border-zinc-200 dark:border-white/10 text-zinc-400 dark:text-zinc-600 cursor-not-allowed"
                                    : isSpotQueued
                                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 cursor-pointer"
                                      : "border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-white/10 text-zinc-700 dark:text-zinc-200 cursor-pointer",
                                )}
                              >
                                {isSpotQueued ? (
                                  <ListChecks className="w-3.5 h-3.5" aria-hidden="true" />
                                ) : (
                                  <ListPlus className="w-3.5 h-3.5" aria-hidden="true" />
                                )}
                                <span className="hidden sm:inline">
                                  {isSpotQueued ? "Queued" : "Queue"}
                                </span>
                              </button>
                            )}
                            {canVerifyUnlock && (
                              <button
                                type="button"
                                onClick={handleVerifyUnlock}
                                className="min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-950 hover:text-white dark:hover:bg-white dark:hover:text-zinc-950 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 transition-colors shrink-0 cursor-pointer"
                              >
                                Verify
                              </button>
                            )}
                          </div>
                        );
                      }

                      return (
                        <div
                          key={item.key}
                          className="min-h-[44px] flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl border border-zinc-200/70 dark:border-white/[0.06] bg-white/80 dark:bg-[#09090b]/70 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={cn("w-1.5 h-1.5 rounded-full shrink-0", dotColor)}
                              aria-hidden="true"
                            />
                            <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                              {title}
                            </span>
                            {item.location && (
                              <span className="hidden sm:inline text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                                · {item.location}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono text-[11px] tabular-nums text-zinc-600 dark:text-zinc-400">
                              {metricText}
                            </span>
                            {canVerifyUnlock && (
                              <button
                                type="button"
                                onClick={handleVerifyUnlock}
                                className="min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-950 hover:text-white dark:hover:bg-white dark:hover:text-zinc-950 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 transition-colors cursor-pointer"
                              >
                                Verify
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {activeList.length > 8 && (
                      <button
                        type="button"
                        onClick={() => setMatrixExpanded((v) => !v)}
                        className="w-full min-h-[44px] rounded-xl border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors cursor-pointer"
                      >
                        {matrixExpanded
                          ? "Show fewer"
                          : `Show all ${activeList.length} ${isSetterContext ? "sets" : "courses"}`}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {opponent && isVsStoryOpen && (
        <Suspense fallback={null}>
          <StoryCardPreviewModal
            isOpen={isVsStoryOpen}
            onClose={() => setIsVsStoryOpen(false)}
            athlete={athlete}
            opponent={opponent}
            initialSection={
              isCoachContext ? "coaches" : isSetterContext ? "setters" : "players"
            }
          />
        </Suspense>
      )}
    </div>
  );
};
