import React, { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Award,
  CalendarCheck,
  Compass,
  Flame,
  Layers,
  MapPin,
  Trophy,
  Video,
} from "lucide-react";
import { useDataStore } from "../../store/useDataStore";
import { cancelPrefetchAthleteDetail, prefetchAthleteDetail } from "../../hooks/useAPWData";
import { useOnlineStatus } from "../../hooks/useOnlineStatus";
import {
  FOUNDATIONS_REQUIRED_CLIPS,
  cn,
  compareCoachesByCredentials,
  compareSettersByRecord,
  formatCoachCredentials,
  formatEntityFlags,
  getAllRounderFloor,
  getAthleteDefaultSection,
  getAthleteFoundationsClips,
  getAthleteTotalClips,
  getCoachCertSummary,
  getEarnedPlayerLevels,
  getExplorerScore,
  getLevelConfig,
  scrollIntoViewSmooth,
} from "../../lib/apw-utils";
import { preloadRouteChunk } from "../../lib/route-preload";
import { LeaderboardSkeleton } from "../common/Skeletons";
import { APWEmptyState } from "../common/APWEmptyState";
import { LevelMark, FoundationsMark } from "../common/LevelMark";
import { CompactPromoFooter } from "../common/CompactPromoFooter";
import type { Athlete, ProfileSection } from "../../types";

interface HOFViewProps {
  onSelectAthlete: (athlete: Athlete, section?: ProfileSection) => void;
}

interface HOFBoardItem {
  athlete: Athlete;
  rankKey: string | number;
  metric: string;
  metricColor?: string;
  metricLevel?: number;
  detail?: string;
}

interface HOFBoardSpec {
  id: string;
  title: string;
  subtitle: string;
  icon?: React.ComponentType<{ className?: string }>;
  isFoundations?: boolean;
  isEther?: boolean;
  iconColor: string;
  section: ProfileSection | "auto";
  badgeCategory: ProfileSection | "auto";
  unranked?: boolean;
  items: HOFBoardItem[];
}

const DEFAULT_BOARD_LIMIT = 10;
const EXPANDED_BOARD_LIMIT = 25;

function computeBoardRanks(items: HOFBoardItem[]): number[] {
  const ranks: number[] = [];
  for (let i = 0; i < items.length; i++) {
    if (i === 0) {
      ranks.push(1);
    } else if (items[i].rankKey === items[i - 1].rankKey) {
      ranks.push(ranks[i - 1]);
    } else {
      ranks.push(i + 1);
    }
  }
  return ranks;
}

export const HOFView: React.FC<HOFViewProps> = ({ onSelectAthlete }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const isOnline = useOnlineStatus();
  const players = useDataStore((s) => s.players);
  const setters = useDataStore((s) => s.setters);
  const coaches = useDataStore((s) => s.coaches);
  const allAthletes = useDataStore((s) => s.allAthletes);
  const isLoading = useDataStore((s) => s.isLoading);
  const hasError = useDataStore((s) => s.hasError);
  const errorMessage = useDataStore((s) => s.errorMessage);
  const triggerRefresh = useDataStore((s) => s.triggerRefresh);
  const [expandedBoards, setExpandedBoards] = useState<Record<string, boolean>>({});
  const [activeWindowOverride, setActiveWindowOverride] = useState<"30d" | "year" | null>(null);
  const roleTabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const { has30dActivity, hasYearActivity } = useMemo(
    () => ({
      has30dActivity: allAthletes.some((a) => (a.clips30d || 0) > 0),
      hasYearActivity: allAthletes.some((a) => (a.clipsYear || 0) > 0),
    }),
    [allAthletes],
  );
  const activeWindow: "30d" | "year" = activeWindowOverride ?? (has30dActivity ? "30d" : "year");
  const currentUtcYear = new Date().getUTCFullYear();

  const boards = useMemo<HOFBoardSpec[]>(() => {
    const mostActive = [...allAthletes]
      .map((athlete) => ({
        athlete,
        windowCount: activeWindow === "30d" ? athlete.clips30d || 0 : athlete.clipsYear || 0,
      }))
      .filter((item) => item.windowCount > 0)
      .sort(
        (a, b) =>
          b.windowCount - a.windowCount ||
          (b.athlete.currentMonthStreak || 0) - (a.athlete.currentMonthStreak || 0) ||
          getAthleteTotalClips(b.athlete) - getAthleteTotalClips(a.athlete),
      )
      .slice(0, EXPANDED_BOARD_LIMIT)
      .map(({ athlete, windowCount }) => {
        const streak = athlete.currentMonthStreak || 0;
        const yearClips = athlete.clipsYear || 0;
        const c30d = athlete.clips30d || 0;
        const detail =
          activeWindow === "30d"
            ? `${yearClips} in ${currentUtcYear}${streak > 0 ? ` · ${streak} mo streak` : ""}`
            : `${c30d > 0 ? `${c30d} in 30d · ` : ""}${streak > 0 ? `${streak} mo streak` : `${getAthleteTotalClips(athlete)} lifetime`}`;
        return {
          athlete,
          rankKey: windowCount,
          metric: `${windowCount}`,
          metricColor: "text-zinc-950 dark:text-white",
          detail,
        };
      });

    const mostConsistent = [...allAthletes]
      .filter((a) => (a.activeMonths || 0) > 0)
      .sort(
        (a, b) =>
          (b.bestMonthStreak || 0) - (a.bestMonthStreak || 0) ||
          (b.currentMonthStreak || 0) - (a.currentMonthStreak || 0) ||
          (b.activeMonths || 0) - (a.activeMonths || 0) ||
          getAthleteTotalClips(b) - getAthleteTotalClips(a),
      )
      .slice(0, EXPANDED_BOARD_LIMIT)
      .map((athlete) => {
        const best = athlete.bestMonthStreak || 0;
        const current = athlete.currentMonthStreak || 0;
        const activeMo = athlete.activeMonths || 0;
        return {
          athlete,
          rankKey: `${best}:${activeMo}`,
          metric: `${best} mo`,
          metricColor:
            current > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-zinc-950 dark:text-white",
          detail: `Active ${activeMo} mo${current > 0 ? ` · ${current} mo current` : ""}`,
        };
      });
    const mostTotal = [...allAthletes]
      .filter((a) => getAthleteTotalClips(a) > 0)
      .sort((a, b) => getAthleteTotalClips(b) - getAthleteTotalClips(a) || b.totalRuns - a.totalRuns)
      .slice(0, EXPANDED_BOARD_LIMIT)
      .map((athlete) => {
        const totalClips = getAthleteTotalClips(athlete);
        const fndClips = getAthleteFoundationsClips(athlete);
        return {
          athlete,
          rankKey: totalClips,
          metric: `${totalClips}`,
          detail: `Speed ${athlete.speedRuns} · Skill ${athlete.skillRuns}${athlete.freeRuns > 0 ? ` · Free ${athlete.freeRuns}` : ""}${fndClips > 0 ? ` · Foundations ${fndClips}` : ""}`,
        };
      });

    // Balanced multi-discipline mastery: highest level reached across at least 2 categories (Speed, Skill, Free)
    const mostComplete = [...players]
      .filter((p) => getAllRounderFloor(p) > 0)
      .sort((a, b) => {
        const floorDiff = getAllRounderFloor(b) - getAllRounderFloor(a);
        if (floorDiff !== 0) return floorDiff;
        const thirdDiff =
          Math.min(b.speedLevel, b.skillLevel, b.freeLevel) -
          Math.min(a.speedLevel, a.skillLevel, a.freeLevel);
        if (thirdDiff !== 0) return thirdDiff;
        return b.totalRuns - a.totalRuns;
      })
      .slice(0, EXPANDED_BOARD_LIMIT)
      .map((athlete) => {
        const floorLevel = getAllRounderFloor(athlete);
        const cfg = getLevelConfig(floorLevel);
        const activeTracks = [
          athlete.speedRuns > 0 ? `Speed ${athlete.speedRuns}` : null,
          athlete.skillRuns > 0 ? `Skill ${athlete.skillRuns}` : null,
          athlete.freeRuns > 0 ? `Free ${athlete.freeRuns}` : null,
        ].filter(Boolean);
        return {
          athlete,
          rankKey: floorLevel,
          metric: `${floorLevel}`,
          metricColor: cfg.textColor,
          metricLevel: floorLevel,
          detail: activeTracks.join(" · "),
        };
      });

    const topExplorers = [...players]
      .filter((p) => getExplorerScore(p) > 0)
      .sort(
        (a, b) =>
          getExplorerScore(b) - getExplorerScore(a) ||
          b.uniqueCountries - a.uniqueCountries ||
          b.uniqueCities - a.uniqueCities ||
          b.totalRuns - a.totalRuns,
      )
      .slice(0, EXPANDED_BOARD_LIMIT)
      .map((athlete) => {
        const score = getExplorerScore(athlete);
        return {
          athlete,
          rankKey: score,
          metric: `${score}`,
          metricColor: "text-zinc-950 dark:text-white",
          detail: `${athlete.uniqueCities} ${athlete.uniqueCities === 1 ? "city" : "cities"} · ${athlete.uniqueCountries} ${athlete.uniqueCountries === 1 ? "country" : "countries"}`,
        };
      });

    const topSetters = [...setters]
      .filter((s) => (s.setterStats?.totalSets || 0) > 0)
      .sort(compareSettersByRecord)
      .slice(0, EXPANDED_BOARD_LIMIT)
      .map((athlete) => {
        const s = athlete.setterStats!;
        return {
          athlete,
          rankKey: `${s.totalSets}:${s.leadSets}`,
          metric: `${s.totalSets} ${s.totalSets === 1 ? "set" : "sets"}`,
          metricColor: "text-zinc-950 dark:text-white",
          detail: `Speed ${s.speedSets} · Skill ${s.skillSets} · ${s.leadSets} lead${s.assistSets > 0 ? ` · ${s.assistSets} assist` : ""}${s.uniqueCities > 0 ? ` · ${s.uniqueCities} ${s.uniqueCities === 1 ? "city" : "cities"}` : ""}`,
        };
      });

    const topCoaches = [...coaches]
      .filter((c) => Boolean(c.coaching && c.coaching.total > 0))
      .sort((a, b) => compareCoachesByCredentials(a.coaching!, b.coaching!))
      .slice(0, EXPANDED_BOARD_LIMIT)
      .map((athlete) => {
        const summary = getCoachCertSummary(athlete.coaching);
        const earnedCount = summary?.earnedCount || 0;
        const highestActive = summary?.inProgress.reduce(
          (best, cur) => (cur.value > best.value ? cur : best),
          summary.inProgress[0],
        );
        return {
          athlete,
          rankKey: `${earnedCount}:${athlete.coaching?.total || 0}`,
          metric:
            earnedCount > 0
              ? `${earnedCount} ${earnedCount === 1 ? "cert" : "certs"}`
              : highestActive
                ? `${highestActive.value}%`
                : "—",
          metricColor:
            earnedCount > 0 ? "text-sky-600 dark:text-sky-400" : undefined,
          detail: formatCoachCredentials(athlete.coaching, { includeInProgress: true }),
        };
      });

    const topVideoProofs = [...allAthletes]
      .map((athlete) => {
        const foundationsProofs = athlete.foundations?.videoProofCount || 0;
        const totalProofs =
          typeof athlete.videoProofCount === "number"
            ? athlete.videoProofCount
            : athlete.runs.filter((r) => Boolean(r.videoUrl)).length + foundationsProofs;
        const runProofs = Math.max(0, totalProofs - foundationsProofs);
        return {
          athlete,
          runProofs,
          foundationsProofs,
          totalProofs,
        };
      })
      .filter((item) => item.totalProofs > 0)
      .sort((a, b) => b.totalProofs - a.totalProofs || b.athlete.totalRuns - a.athlete.totalRuns)
      .slice(0, EXPANDED_BOARD_LIMIT)
      .map(({ athlete, runProofs, foundationsProofs, totalProofs }) => ({
        athlete,
        rankKey: totalProofs,
        metric: `${totalProofs}`,
        metricColor: "text-zinc-950 dark:text-white",
        detail:
          runProofs > 0 && foundationsProofs > 0
            ? `${runProofs} discipline · ${foundationsProofs} Foundations`
            : foundationsProofs > 0
              ? `${foundationsProofs} Foundations clips`
              : `${runProofs} verified clips`,
      }));

    const etherClub = [...allAthletes]
      .filter((a) => getAthleteTotalClips(a) >= 100)
      .sort(
        (a, b) =>
          getAthleteTotalClips(b) - getAthleteTotalClips(a) ||
          b.totalRuns - a.totalRuns ||
          Math.max(b.speedLevel, b.skillLevel, b.freeLevel) -
            Math.max(a.speedLevel, a.skillLevel, a.freeLevel),
      )
      .map((athlete) => {
        const totalClips = getAthleteTotalClips(athlete);
        const fndClips = getAthleteFoundationsClips(athlete);
        const cfg = getLevelConfig(totalClips);
        const activeTracks = [
          athlete.speedLevel > 0 ? `Speed ${athlete.speedLevel}` : null,
          athlete.skillLevel > 0 ? `Skill ${athlete.skillLevel}` : null,
          athlete.freeLevel > 0 ? `Free ${athlete.freeLevel}` : null,
          fndClips > 0 ? `Foundations ${fndClips}` : null,
        ].filter(Boolean);
        return {
          athlete,
          rankKey: totalClips,
          metric: `LVL ${totalClips}`,
          metricColor: cfg.textColor,
          metricLevel: totalClips,
          detail: activeTracks.join(" · "),
        };
      });

    const foundationsGrads = [...allAthletes]
      .filter((a) => a.foundations?.earned)
      .sort(
        (a, b) =>
          getAthleteTotalClips(b) - getAthleteTotalClips(a) ||
          b.totalRuns - a.totalRuns ||
          a.name.localeCompare(b.name),
      )
      .map((athlete) => ({
        athlete,
        rankKey: athlete.foundations?.completedCount ?? FOUNDATIONS_REQUIRED_CLIPS,
        metric: `${athlete.foundations?.completedCount ?? FOUNDATIONS_REQUIRED_CLIPS}/${athlete.foundations?.totalCount ?? FOUNDATIONS_REQUIRED_CLIPS}`,
        metricColor: "text-emerald-600 dark:text-emerald-400",
      }));

    return [
      ...(foundationsGrads.length > 0
        ? [
            {
              id: "foundations",
              title: "Foundations Club",
              subtitle: `Verified video proof on all ${FOUNDATIONS_REQUIRED_CLIPS} beginner curriculum assignments.`,
              isFoundations: true,
              iconColor: "text-emerald-500",
              section: "players" as const,
              badgeCategory: "players" as const,
              unranked: true,
              items: foundationsGrads,
            },
          ]
        : []),
      ...(etherClub.length > 0
        ? [
            {
              id: "ether",
              title: "Ether Tier (100+)",
              subtitle: "Unranked milestone club for athletes with 100+ verified clips across Speed, Skill, Free, and Foundations.",
              isEther: true,
              iconColor: "text-sky-500",
              section: "players" as const,
              badgeCategory: "players" as const,
              unranked: true,
              items: etherClub,
            },
          ]
        : []),
      ...(has30dActivity || hasYearActivity
        ? [
            {
              id: "active",
              title: "Most Active",
              subtitle:
                activeWindow === "30d"
                  ? "Verified clips logged in the last 30 days — a fresh slate anyone can climb."
                  : `Verified clips logged in ${currentUtcYear} across Speed, Skill, Free, and Foundations.`,
              icon: Flame,
              iconColor: "text-orange-500/90 dark:text-orange-400/90",
              section: "auto" as const,
              badgeCategory: "players" as const,
              items: mostActive,
            },
          ]
        : []),
      ...(mostConsistent.length > 0
        ? [
            {
              id: "consistent",
              title: "Most Consistent",
              subtitle: "Longest consecutive-month streak logging at least one verified clip.",
              icon: CalendarCheck,
              iconColor: "text-emerald-600/80 dark:text-emerald-400/80",
              section: "auto" as const,
              badgeCategory: "players" as const,
              items: mostConsistent,
            },
          ]
        : []),
      ...(mostComplete.length > 0
        ? [
            {
              id: "complete",
              title: "Most Well-Rounded",
              subtitle: "Highest balanced level across at least two categories (Speed, Skill, Free).",
              icon: Layers,
              iconColor: "text-zinc-400 dark:text-zinc-500",
              section: "players" as const,
              badgeCategory: "players" as const,
              items: mostComplete,
            },
          ]
        : []),
      {
        id: "volume",
        title: "Most Clips",
        subtitle: "Combined verified clips across Speed, Skill, Free, and Foundations.",
        icon: Trophy,
        iconColor: "text-zinc-400 dark:text-zinc-500",
        section: "auto",
        badgeCategory: "players",
        items: mostTotal,
      },
      ...(topSetters.length > 0
        ? [
            {
              id: "setters",
              title: "Most Sets",
              subtitle: "Most Speed and Skill courses set across the global network.",
              icon: MapPin,
              iconColor: "text-zinc-400 dark:text-zinc-500",
              section: "setters" as const,
              badgeCategory: "auto" as const,
              items: topSetters,
            },
          ]
        : []),
      {
        id: "coaches",
        title: "Top Coaches",
        subtitle: "Ranked by standalone certifications completed across LVL 1, Strength, Speed, and LVL 2.",
        icon: Award,
        iconColor: "text-sky-600/80 dark:text-sky-400/80",
        section: "coaches",
        badgeCategory: "coaches",
        items: topCoaches,
      },
      {
        id: "explorers",
        title: "Top Explorers",
        subtitle: "Ranked by explorer score (unique cities + countries logged).",
        icon: Compass,
        iconColor: "text-zinc-400 dark:text-zinc-500",
        section: "players",
        badgeCategory: "players",
        items: topExplorers,
      },
      ...(topVideoProofs.length > 0
        ? [
            {
              id: "proofs",
              title: "Most Video Proofs",
              subtitle: "Publicly linked video clips across Speed, Skill, Free, and Foundations.",
              icon: Video,
              iconColor: "text-zinc-400 dark:text-zinc-500",
              section: "auto" as const,
              badgeCategory: "auto" as const,
              items: topVideoProofs,
            },
          ]
        : []),
    ];
  }, [players, setters, coaches, allAthletes, activeWindow, currentUtcYear, has30dActivity, hasYearActivity]);

  useEffect(() => {
    const hashId = location.hash.replace(/^#/, "");
    if (!hashId || boards.length === 0) return;
    const timer = window.setTimeout(() => {
      const target = document.getElementById(hashId);
      if (target) {
        scrollIntoViewSmooth(target, { block: "start" });
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [location.hash, boards.length]);

  const roleTabs: Array<{ id: ProfileSection | "hof"; label: string; count?: number }> = [
    { id: "players", label: "Players", count: players.length },
    { id: "setters", label: "Setters", count: setters.length },
    { id: "coaches", label: "Coaches", count: coaches.length },
    { id: "hof", label: "HOF" },
  ];

  const handleRoleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIndex: number | null = null;
    if (e.key === "ArrowRight") nextIndex = (idx + 1) % roleTabs.length;
    else if (e.key === "ArrowLeft") nextIndex = (idx - 1 + roleTabs.length) % roleTabs.length;
    else if (e.key === "Home") nextIndex = 0;
    else if (e.key === "End") nextIndex = roleTabs.length - 1;
    if (nextIndex === null) return;
    e.preventDefault();
    const nextTab = roleTabs[nextIndex];
    roleTabRefs.current[nextIndex]?.focus();
    if (nextTab.id !== "hof") {
      navigate(`/${nextTab.id}`);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6 sm:space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <h1 className="font-display text-xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-white">
            Hall of Fame
          </h1>
          <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400">
            Cross-discipline progression records across Speed, Skill, Free, Course Setters, Coaching, video proofs, and global travel.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Leaderboard roles"
          className="flex bg-zinc-100 dark:bg-zinc-900/80 border border-zinc-200 dark:border-white/10 rounded-xl p-1 w-full sm:w-auto shrink-0"
        >
          {roleTabs.map((tab, idx) => {
            const active = tab.id === "hof";
            const isHof = tab.id === "hof";
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  roleTabRefs.current[idx] = el;
                }}
                type="button"
                role="tab"
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                onPointerEnter={() => preloadRouteChunk(isHof ? "hof" : "rankings")}
                onFocus={() => preloadRouteChunk(isHof ? "hof" : "rankings")}
                onKeyDown={(e) => handleRoleTabKeyDown(e, idx)}
                onClick={() => {
                  if (!isHof) navigate(`/${tab.id}`);
                }}
                className={cn(
                  "grow sm:grow-0 min-h-[44px] sm:min-h-[38px] px-2 sm:px-3.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap inline-flex items-center justify-center gap-1 sm:gap-1.5",
                  active
                    ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm"
                    : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200",
                )}
              >
                <span>{tab.label}</span>
                {typeof tab.count === "number" && tab.count > 0 && (
                  <span className="hidden sm:inline font-mono text-[11px] font-medium tabular-nums text-zinc-400 dark:text-zinc-500">
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {!isLoading && allAthletes.length > 0 && boards.length > 1 && (
        <nav
          aria-label="Jump to Hall of Fame board"
          className="sticky top-[calc(3.5rem+var(--safe-top))] z-20 -mx-4 px-4 py-2 bg-[#fafafa]/95 dark:bg-[#030303]/95 border-b border-zinc-200/70 dark:border-white/[0.06] sm:static sm:mx-0 sm:px-0 sm:py-0 sm:bg-transparent sm:dark:bg-transparent sm:border-0 flex items-center gap-1.5 overflow-x-auto overflow-y-hidden overscroll-x-contain no-scrollbar"
        >
          {boards.map((board) => (
            <button
              key={board.id}
              type="button"
              onClick={() => {
                const target = document.getElementById(board.id);
                if (target) {
                  scrollIntoViewSmooth(target, { block: "start" });
                }
                if (typeof window !== "undefined") {
                  window.history.replaceState(null, "", `#${board.id}`);
                }
              }}
              className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#09090b] hover:border-zinc-400 dark:hover:border-white/25 hover:bg-zinc-50 dark:hover:bg-white/[0.05] text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              {board.isFoundations ? (
                <FoundationsMark size="xs" />
              ) : board.isEther ? (
                <LevelMark level={100} size="xs" />
              ) : board.icon ? (
                <board.icon className={cn("w-3.5 h-3.5 shrink-0", board.iconColor)} />
              ) : null}
              <span>{board.title}</span>
            </button>
          ))}
        </nav>
      )}

      {!isOnline && allAthletes.length === 0 ? (
        <APWEmptyState
          title="You're offline"
          description="Reconnect to load the Hall of Fame."
          actionLabel="Retry sync"
          onAction={triggerRefresh}
        />
      ) : hasError && allAthletes.length === 0 ? (
        <APWEmptyState
          title="Unable to sync Hall of Fame"
          description={errorMessage || "Check your connection and retry."}
          actionLabel="Retry sync"
          onAction={triggerRefresh}
        />
      ) : isLoading && allAthletes.length === 0 ? (
        <LeaderboardSkeleton />
      ) : (
        <>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {boards.map((board) => {
              const Icon = board.icon;
              const isExpanded = Boolean(expandedBoards[board.id]);
              const canExpand = board.items.length > DEFAULT_BOARD_LIMIT;
              const visibleItems =
                canExpand && !isExpanded
                  ? board.items.slice(0, DEFAULT_BOARD_LIMIT)
                  : board.items;

              const ranks = computeBoardRanks(board.items);

              return (
                <section
                  key={board.id}
                  id={board.id}
                  className="scroll-mt-36 sm:scroll-mt-24 rounded-2xl border border-zinc-200 dark:border-white/[0.09] bg-white dark:bg-[#09090b] overflow-hidden flex flex-col"
                >
                  <div className="px-5 py-4 border-b border-zinc-200 dark:border-white/[0.08] flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="font-display text-base font-bold text-zinc-950 dark:text-white">
                        {board.title}
                      </h2>
                      <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                        {board.subtitle}
                      </p>
                    </div>
                    {board.id === "active" ? (
                      <div
                        className="inline-flex items-center p-0.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-white/10 shrink-0"
                        role="group"
                        aria-label="Activity window"
                      >
                        {(
                          [
                            { id: "30d", label: "30d" },
                            { id: "year", label: `${currentUtcYear}` },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            aria-pressed={activeWindow === opt.id}
                            onClick={() => setActiveWindowOverride(opt.id)}
                            className={cn(
                              "min-h-[44px] sm:min-h-[36px] px-3 sm:px-2.5 rounded-lg font-mono text-[11px] font-semibold transition-colors cursor-pointer",
                              activeWindow === opt.id
                                ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm"
                                : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
                            )}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    ) : board.isFoundations ? (
                      <FoundationsMark size="sm" className="mt-0.5" />
                    ) : board.isEther ? (
                      <LevelMark level={100} size="sm" className="mt-0.5" />
                    ) : (
                      Icon && <Icon className={cn("w-4 h-4 shrink-0 mt-1", board.iconColor)} />
                    )}
                  </div>

                  <div className="divide-y divide-zinc-100 dark:divide-white/[0.05]">
                    {visibleItems.length === 0 ? (
                      <div className="px-5 py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
                        No verified clips logged in this window yet.
                      </div>
                    ) : visibleItems.map((entry, idx) => {
                      const rank = ranks[idx] ?? idx + 1;
                      const earnedLevels =
                        board.badgeCategory === "coaches" ? [] : getEarnedPlayerLevels(entry.athlete);
                      const targetSection =
                        board.section === "auto"
                          ? getAthleteDefaultSection(entry.athlete)
                          : board.section;

                      return (
                        <button
                          key={`${board.id}-${entry.athlete.id}`}
                          type="button"
                          onMouseEnter={() => prefetchAthleteDetail(entry.athlete.slug)}
                          onMouseLeave={() => cancelPrefetchAthleteDetail(entry.athlete.slug)}
                          onFocus={() => prefetchAthleteDetail(entry.athlete.slug)}
                          onClick={() => onSelectAthlete(entry.athlete, targetSection)}
                          className={cn(
                            "w-full px-5 flex items-center justify-between gap-3 text-left hover:bg-zinc-50 dark:hover:bg-white/[0.03] transition-colors cursor-pointer",
                            entry.detail ? "min-h-[52px] py-3" : "min-h-[46px] py-2",
                          )}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {board.unranked ? (
                              <span className="w-5 flex items-center justify-center shrink-0">
                                {board.isEther ? (
                                  <LevelMark level={100} size="xs" />
                                ) : (
                                  <FoundationsMark size="xs" />
                                )}
                              </span>
                            ) : (
                              <span
                                className={cn(
                                  "font-mono text-xs font-bold tabular-nums w-5 text-right shrink-0",
                                  rank === 1
                                    ? "text-amber-600 dark:text-amber-400"
                                    : rank === 2 || rank === 3
                                      ? "text-zinc-700 dark:text-zinc-200"
                                      : "text-zinc-400 dark:text-zinc-500",
                                )}
                              >
                                {rank}
                              </span>
                            )}
                            <div className="flex items-center gap-[0.35em] min-w-0 text-sm">
                              {entry.athlete.flag && (
                                <span className="emoji-font text-base leading-none shrink-0">
                                  {formatEntityFlags(entry.athlete.flag)}
                                </span>
                              )}
                              <div className="min-w-0">
                                <div className="flex items-center gap-[0.35em] min-w-0">
                                  <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                                    {entry.athlete.name}
                                  </span>
                                  {earnedLevels.length > 0 && (
                                    <span className="inline-flex items-center gap-1 shrink-0">
                                      {earnedLevels.map((badge) => (
                                        <LevelMark
                                          key={badge.trackLabel}
                                          level={badge.level}
                                          size="xs"
                                          title={`${badge.trackLabel}: ${badge.config.label} (LVL ${badge.level})`}
                                        />
                                      ))}
                                    </span>
                                  )}
                                </div>
                                {entry.detail ? (
                                  <div className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums truncate">
                                    {entry.detail}
                                  </div>
                                ) : null}
                              </div>
                            </div>
                          </div>
                          <span
                            className={cn(
                              "inline-flex items-center gap-1.5 font-mono text-sm font-bold tabular-nums shrink-0",
                              entry.metricColor || "text-zinc-950 dark:text-white",
                            )}
                          >
                            {typeof entry.metricLevel === "number" && (
                              <LevelMark level={entry.metricLevel} size="xs" />
                            )}
                            <span>{entry.metric}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {canExpand && (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedBoards((prev) => ({ ...prev, [board.id]: !prev[board.id] }))
                      }
                      className="w-full min-h-[44px] px-5 border-t border-zinc-200 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-zinc-900/50 hover:bg-zinc-100/80 dark:hover:bg-white/[0.05] text-xs font-medium text-zinc-700 dark:text-zinc-300 transition-colors cursor-pointer"
                    >
                      {isExpanded
                        ? `Show top ${DEFAULT_BOARD_LIMIT}`
                        : `Show all (${board.items.length})`}
                    </button>
                  )}
                </section>
              );
            })}
        </div>
        <CompactPromoFooter scope="page" pageKind="hof" entityKey="hof" />
        </>
      )}
    </div>
  );
};
