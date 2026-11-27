import React, { useMemo } from "react";
import { Compass, Crown, Flame, Layers, Medal, Trophy, Video } from "lucide-react";
import { useDataStore } from "../../store/useDataStore";
import { cancelPrefetchAthleteDetail, prefetchAthleteDetail } from "../../hooks/useAPWData";
import {
  cn,
  compareCoachesByCredentials,
  formatCoachCredentials,
  getAllRounderFloor,
  getAthleteDefaultSection,
  getAthleteFoundationsClips,
  getAthleteTotalClips,
  getCoachCertSummary,
  getEarnedPlayerBelts,
  getLevelConfig,
} from "../../lib/apw-utils";
import { LeaderboardSkeleton } from "../common/Skeletons";
import { APWEmptyState } from "../common/APWEmptyState";
import type { Athlete } from "../../types";

interface HOFViewProps {
  onSelectAthlete: (athlete: Athlete, section?: "players" | "coaches") => void;
}

interface HOFBoardSpec {
  id: string;
  title: string;
  subtitle: string;
  icon?: React.ComponentType<{ className?: string }>;
  emoji?: string;
  iconColor: string;
  section: "players" | "coaches" | "auto";
  badgeCategory: "players" | "coaches" | "auto";
  items: Array<{
    athlete: Athlete;
    metric: string;
    metricColor?: string;
    metricEmoji?: string;
    detail: string;
  }>;
}

export const HOFView: React.FC<HOFViewProps> = ({ onSelectAthlete }) => {
  const players = useDataStore((s) => s.players);
  const coaches = useDataStore((s) => s.coaches);
  const allAthletes = useDataStore((s) => s.allAthletes);
  const isLoading = useDataStore((s) => s.isLoading);
  const hasError = useDataStore((s) => s.hasError);
  const errorMessage = useDataStore((s) => s.errorMessage);
  const triggerRefresh = useDataStore((s) => s.triggerRefresh);

  const boards = useMemo<HOFBoardSpec[]>(() => {
    const mostTotal = [...allAthletes]
      .filter((a) => getAthleteTotalClips(a) > 0)
      .sort((a, b) => getAthleteTotalClips(b) - getAthleteTotalClips(a) || b.totalRuns - a.totalRuns)
      .slice(0, 10)
      .map((athlete) => {
        const totalClips = getAthleteTotalClips(athlete);
        const fndClips = getAthleteFoundationsClips(athlete);
        return {
          athlete,
          metric: `${totalClips}`,
          detail: `Spd ${athlete.speedRuns} · Skl ${athlete.skillRuns}${athlete.styleRuns > 0 ? ` · Stl ${athlete.styleRuns}` : ""}${fndClips > 0 ? ` · Fnd ${fndClips}` : ""}`,
        };
      });

    // Balanced multi-discipline mastery: highest minimum across Speed, Skill, and Style
    const mostComplete = [...players]
      .filter((p) => getAllRounderFloor(p) > 0)
      .sort((a, b) => getAllRounderFloor(b) - getAllRounderFloor(a) || b.totalRuns - a.totalRuns)
      .slice(0, 10)
      .map((athlete) => {
        const floorLevel = getAllRounderFloor(athlete);
        const cfg = getLevelConfig(floorLevel);
        return {
          athlete,
          metric: `${floorLevel}`,
          metricColor: cfg.textColor,
          metricEmoji: cfg.emoji,
          detail: `Spd ${athlete.speedRuns} · Skl ${athlete.skillRuns} · Stl ${athlete.styleRuns}`,
        };
      });

    const topExplorers = [...players]
      .filter((p) => p.uniqueCountries > 0)
      .sort(
        (a, b) =>
          b.uniqueCountries - a.uniqueCountries ||
          b.uniqueCities - a.uniqueCities ||
          b.totalRuns - a.totalRuns,
      )
      .slice(0, 10)
      .map((athlete) => ({
        athlete,
        metric: `${athlete.uniqueCountries}c`,
        metricColor: "text-emerald-600 dark:text-emerald-400",
        detail: `${athlete.uniqueCities} cities`,
      }));

    const topCoaches = [...coaches]
      .filter((c) => Boolean(c.coaching))
      .sort((a, b) => compareCoachesByCredentials(a.coaching!, b.coaching!))
      .slice(0, 10)
      .map((athlete) => {
        const summary = getCoachCertSummary(athlete.coaching);
        const earnedCount = summary?.earnedCount || 0;
        const highestActive = summary?.inProgress.reduce(
          (best, cur) => (cur.value > best.value ? cur : best),
          summary.inProgress[0],
        );
        return {
          athlete,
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

    const styleLeaders = [...players]
      .filter((p) => p.styleRuns > 0)
      .sort((a, b) => b.styleRuns - a.styleRuns || b.totalRuns - a.totalRuns)
      .slice(0, 10)
      .map((athlete) => {
        const cfg = getLevelConfig(athlete.styleLevel);
        return {
          athlete,
          metric: `LVL ${athlete.styleLevel}`,
          metricColor: cfg.textColor,
          metricEmoji: cfg.emoji,
          detail: `${athlete.styleRuns} Style lines · ${getAthleteTotalClips(athlete)} total clips`,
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
      .slice(0, 10)
      .map(({ athlete, runProofs, foundationsProofs, totalProofs }) => ({
        athlete,
        metric: `${totalProofs}`,
        metricColor: "text-zinc-900 dark:text-white",
        detail:
          runProofs > 0 && foundationsProofs > 0
            ? `${runProofs} discipline · ${foundationsProofs} Foundations`
            : foundationsProofs > 0
              ? `${foundationsProofs} Foundations clips`
              : `${runProofs} verified clips`,
      }));

    const etherClub = [...players]
      .filter((p) => p.speedLevel >= 100 || p.skillLevel >= 100 || p.styleLevel >= 100)
      .sort(
        (a, b) =>
          Math.max(b.speedLevel, b.skillLevel, b.styleLevel) -
            Math.max(a.speedLevel, a.skillLevel, a.styleLevel) || b.totalRuns - a.totalRuns,
      )
      .map((athlete) => {
        const maxBand = Math.max(athlete.speedLevel, athlete.skillLevel, athlete.styleLevel);
        const cfg = getLevelConfig(maxBand);
        return {
          athlete,
          metric: `LVL ${maxBand}`,
          metricColor: cfg.textColor,
          metricEmoji: cfg.emoji,
          detail: `Spd ${athlete.speedLevel} · Skl ${athlete.skillLevel}${athlete.styleLevel > 0 ? ` · Stl ${athlete.styleLevel}` : ""}`,
        };
      });

    const foundationsGrads = [...allAthletes]
      .filter((a) => a.foundations?.earned)
      .sort(
        (a, b) =>
          b.totalRuns + (b.coaching?.total || 0) - (a.totalRuns + (a.coaching?.total || 0)),
      )
      .map((athlete) => ({
        athlete,
        metric: `${athlete.foundations?.completedCount ?? 26}/${athlete.foundations?.totalCount ?? 26}`,
        metricColor: "text-green-600 dark:text-green-400",
        detail: athlete.coaching
          ? formatCoachCredentials(athlete.coaching, { compact: true })
          : `${getAthleteTotalClips(athlete)} clips`,
      }));

    return [
      ...(mostComplete.length > 0
        ? [
            {
              id: "complete",
              title: "All-Rounders",
              subtitle: "Ranked by balanced floor across Speed, Skill, and Style.",
              icon: Layers,
              iconColor: "text-zinc-900 dark:text-white",
              section: "players" as const,
              badgeCategory: "players" as const,
              items: mostComplete,
            },
          ]
        : []),
      {
        id: "volume",
        title: "All-Time Total Clips",
        subtitle: "Combined verified clips across Speed, Skill, Style, and Foundations.",
        icon: Trophy,
        iconColor: "text-amber-500",
        section: "auto",
        badgeCategory: "players",
        items: mostTotal,
      },
      {
        id: "coaches",
        title: "Top Certified Coaches",
        subtitle: "Ranked by standalone certifications completed across LVL 1, Strength, Speed, and LVL 2.",
        icon: Medal,
        iconColor: "text-sky-500",
        section: "coaches",
        badgeCategory: "coaches",
        items: topCoaches,
      },
      {
        id: "explorers",
        title: "Global Explorers",
        subtitle: "Most countries and cities logged on the public record.",
        icon: Compass,
        iconColor: "text-emerald-500",
        section: "players",
        badgeCategory: "players",
        items: topExplorers,
      },
      ...(styleLeaders.length > 0
        ? [
            {
              id: "style",
              title: "Style Line Leaders",
              subtitle: "Highest verified progression on the Style track.",
              icon: Flame,
              iconColor: "text-orange-500",
              section: "players" as const,
              badgeCategory: "players" as const,
              items: styleLeaders,
            },
          ]
        : []),
      ...(topVideoProofs.length > 0
        ? [
            {
              id: "proofs",
              title: "Most Video Proofs",
              subtitle: "Publicly linked video clips across Speed, Skill, Style, and Foundations.",
              icon: Video,
              iconColor: "text-zinc-900 dark:text-white",
              section: "auto" as const,
              badgeCategory: "auto" as const,
              items: topVideoProofs,
            },
          ]
        : []),
      ...(etherClub.length > 0
        ? [
            {
              id: "ether",
              title: "Ether Tier (100+) Club",
              subtitle: "Athletes who crossed the 100+ level threshold.",
              icon: Crown,
              iconColor: "text-sky-500 dark:text-sky-400",
              section: "players" as const,
              badgeCategory: "players" as const,
              items: etherClub,
            },
          ]
        : []),
      ...(foundationsGrads.length > 0
        ? [
            {
              id: "foundations",
              title: "Foundations 26/26 Graduates",
              subtitle: "Verified video proof on all 26 beginner curriculum assignments.",
              emoji: "✅",
              iconColor: "text-green-500",
              section: "auto" as const,
              badgeCategory: "auto" as const,
              items: foundationsGrads,
            },
          ]
        : []),
    ];
  }, [players, coaches, allAthletes]);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
      <div className="space-y-2 max-w-2xl">
        <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-zinc-950 dark:text-white">
          Hall of Fame
        </h1>
        <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-400">
          Cross-discipline progression records across Speed, Skill, Style, Coaching, video proofs, and global travel.
        </p>
      </div>

      {hasError && allAthletes.length === 0 ? (
        <APWEmptyState
          title="Unable to sync Hall of Fame"
          description={errorMessage || "Check your connection and retry."}
          actionLabel="Retry sync"
          onAction={triggerRefresh}
        />
      ) : isLoading && allAthletes.length === 0 ? (
        <LeaderboardSkeleton />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {boards.map((board) => {
            const Icon = board.icon;
            return (
              <section
                key={board.id}
                className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/60 overflow-hidden flex flex-col"
              >
                <div className="px-5 py-4 border-b border-zinc-200 dark:border-white/10 flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-bold text-zinc-950 dark:text-white">
                      {board.title}
                    </h2>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                      {board.subtitle}
                    </p>
                  </div>
                  {board.emoji ? (
                    <span
                      className="emoji-font text-base leading-none shrink-0 mt-0.5"
                      aria-hidden="true"
                    >
                      {board.emoji}
                    </span>
                  ) : (
                    Icon && <Icon className={cn("w-4 h-4 shrink-0 mt-1", board.iconColor)} />
                  )}
                </div>

                <div className="divide-y divide-zinc-100 dark:divide-white/[0.05]">
                  {board.items.map((entry, idx) => {
                    const rank = idx + 1;
                    const earnedBelts =
                      board.badgeCategory === "coaches" ? [] : getEarnedPlayerBelts(entry.athlete);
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
                        className="w-full min-h-[52px] px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-zinc-50 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={cn(
                              "font-mono text-xs font-bold tabular-nums w-5 text-right shrink-0",
                              rank === 1
                                ? "text-amber-500 dark:text-amber-400"
                                : rank === 2
                                  ? "text-slate-500 dark:text-slate-300"
                                  : rank === 3
                                    ? "text-orange-600 dark:text-orange-400"
                                    : "text-zinc-500 dark:text-zinc-400",
                            )}
                          >
                            {rank}
                          </span>
                          <div className="flex items-center gap-[0.35em] min-w-0 text-sm">
                            {entry.athlete.flag && (
                              <span className="emoji-font text-base leading-none shrink-0">
                                {entry.athlete.flag.split(" ")[0]}
                              </span>
                            )}
                            <div className="min-w-0">
                              <div className="flex items-center gap-[0.35em] min-w-0">
                                <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                                  {entry.athlete.name}
                                </span>
                                {earnedBelts.length > 0 && (
                                  <span className="inline-flex items-center gap-[0.35em] shrink-0">
                                    {earnedBelts.map((badge) => (
                                      <span
                                        key={badge.trackLabel}
                                        className="emoji-font text-xs leading-none"
                                        title={`${badge.trackLabel}: ${badge.config.label} (LVL ${badge.level})`}
                                      >
                                        {badge.config.emoji}
                                      </span>
                                    ))}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] font-mono text-zinc-600 dark:text-zinc-400 truncate">
                                {entry.detail}
                              </div>
                            </div>
                          </div>
                        </div>
                        <span
                          className={cn(
                            "inline-flex items-center gap-[0.35em] font-mono text-sm font-bold tabular-nums shrink-0",
                            entry.metricColor || "text-zinc-950 dark:text-white",
                          )}
                        >
                          {entry.metricEmoji && (
                            <span className="emoji-font text-xs leading-none">
                              {entry.metricEmoji}
                            </span>
                          )}
                          <span>{entry.metric}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
