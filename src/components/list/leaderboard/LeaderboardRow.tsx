import React from "react";
import { Award, Check, Swords } from "lucide-react";
import {
  cn,
  formatCoachCredentials,
  getCoachCertSummary,
} from "../../../lib/apw-utils";
import {
  cancelPrefetchAthleteDetail,
  prefetchAthleteDetail,
} from "../../../hooks/useAPWData";
import type { Athlete } from "../../../types";
import {
  MobileStatChip,
  StatCircle,
  type LeaderboardMode,
} from "./LeaderboardShared";

interface LeaderboardRowProps {
  athlete: Athlete;
  mode: LeaderboardMode;
  rank: number;
  isPinned: boolean;
  isLastVisible: boolean;
  showRoundedBottom: boolean;
  onSelectAthlete: (athlete: Athlete, mode: LeaderboardMode) => void;
  onCompareAthlete?: (athlete: Athlete, mode: LeaderboardMode) => void;
}

export const LeaderboardRow: React.FC<LeaderboardRowProps> = React.memo(
  ({
    athlete,
    mode,
    rank,
    isPinned,
    isLastVisible,
    showRoundedBottom,
    onSelectAthlete,
    onCompareAthlete,
  }) => {
    const coachSummary = mode === "coaches" ? getCoachCertSummary(athlete.coaching) : null;
    const earnedCertCount = coachSummary?.earnedCount || 0;
    const totalColor =
      mode === "players" || earnedCertCount > 0
        ? "text-zinc-950 dark:text-white"
        : "text-zinc-500 dark:text-zinc-400";
    const rankColor =
      rank === 1
        ? "text-amber-500 dark:text-amber-400"
        : rank === 2
          ? "text-slate-500 dark:text-slate-300"
          : rank === 3
            ? "text-orange-600 dark:text-orange-400"
            : "text-zinc-500 dark:text-zinc-400";

    return (
      <div
        className={cn(
          "group flex items-stretch transition-colors",
          isPinned
            ? "bg-zinc-900/[0.05] dark:bg-white/[0.07] hover:bg-zinc-900/[0.08] dark:hover:bg-white/[0.11]"
            : "hover:bg-zinc-50 dark:hover:bg-[#141418]",
          !isLastVisible && "border-b border-zinc-100 dark:border-white/[0.05]",
          showRoundedBottom && "rounded-b-2xl",
        )}
      >
        <button
          type="button"
          onClick={() => onSelectAthlete(athlete, mode)}
          onMouseEnter={() => prefetchAthleteDetail(athlete.slug)}
          onMouseLeave={() => cancelPrefetchAthleteDetail(athlete.slug)}
          onFocus={() => prefetchAthleteDetail(athlete.slug)}
          className="flex-1 min-w-0 text-left cursor-pointer"
        >
          {/* Mobile 2-line zero-overflow layout */}
          <div className="sm:hidden px-4 py-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={cn(
                    "w-6 font-mono text-xs font-bold tabular-nums text-right shrink-0",
                    rankColor,
                  )}
                >
                  {rank}
                </span>
                {athlete.flag && (
                  <span className="emoji-font text-base leading-none shrink-0">
                    {athlete.flag.split(" ")[0]}
                  </span>
                )}
                <span className="font-medium text-sm text-zinc-900 dark:text-zinc-100 truncate">
                  {athlete.name}
                </span>
                {isPinned && (
                  <span className="font-display text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 shrink-0">
                    You
                  </span>
                )}
                {athlete.foundations?.earned && (
                  <Award
                    className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0"
                    aria-label="Foundations 26/26 Earned"
                  />
                )}
              </div>
              <span
                className={cn(
                  "font-mono font-bold tabular-nums text-sm shrink-0",
                  totalColor,
                )}
              >
                {mode === "players"
                  ? athlete.totalRuns
                  : earnedCertCount > 0
                    ? `${earnedCertCount} ${earnedCertCount === 1 ? "cert" : "certs"}`
                    : coachSummary && coachSummary.inProgress.length > 0
                      ? "In progress"
                      : "—"}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pl-8">
              {mode === "players" ? (
                <>
                  <MobileStatChip label="Spd" value={athlete.speedRuns} />
                  <MobileStatChip label="Skl" value={athlete.skillRuns} />
                  {athlete.styleRuns > 0 && (
                    <MobileStatChip label="Stl" value={athlete.styleRuns} />
                  )}
                </>
              ) : coachSummary &&
                (coachSummary.earned.length > 0 || coachSummary.inProgress.length > 0) ? (
                <>
                  {coachSummary.earned.map((track) => (
                    <MobileStatChip
                      key={track.id}
                      label={track.compactLabel}
                      value={track.value}
                      isPercent
                    />
                  ))}
                  {coachSummary.inProgress.map((track) => (
                    <MobileStatChip
                      key={track.id}
                      label={track.compactLabel}
                      value={track.value}
                      isPercent
                    />
                  ))}
                </>
              ) : (
                <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                  No certifications started
                </span>
              )}
            </div>
          </div>

          {/* Desktop tabular row */}
          <div
            className={cn(
              "hidden sm:grid items-center min-h-[56px]",
              mode === "players"
                ? "grid-cols-[1fr_80px_80px_80px_84px]"
                : "grid-cols-[1fr_76px_84px_76px_76px_84px]",
            )}
          >
            <div className="flex items-center gap-3 pl-6 pr-2 min-h-[56px] min-w-0">
              <span
                className={cn(
                  "w-8 font-mono text-sm font-bold tabular-nums text-center shrink-0",
                  rankColor,
                )}
              >
                {rank}
              </span>

              <div className="flex items-center gap-[0.35em] min-w-0 text-[15px]">
                {athlete.flag && (
                  <span className="emoji-font text-lg leading-none shrink-0">
                    {athlete.flag.split(" ")[0]}
                  </span>
                )}
                <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                  {athlete.name}
                </span>
                {isPinned && (
                  <span className="font-display text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 shrink-0">
                    You
                  </span>
                )}
                {athlete.foundations?.earned && (
                  <Award
                    className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0"
                    aria-label="Foundations 26/26 Earned"
                  />
                )}
              </div>
            </div>

            {mode === "players" ? (
              <>
                <div className="flex justify-center">
                  <StatCircle value={athlete.speedRuns} />
                </div>
                <div className="flex justify-center">
                  <StatCircle value={athlete.skillRuns} />
                </div>
                <div className="flex justify-center">
                  <StatCircle value={athlete.styleRuns} />
                </div>
                <div
                  className={cn(
                    "text-right pr-4 font-mono font-bold tabular-nums text-base",
                    totalColor,
                  )}
                >
                  {athlete.totalRuns}
                </div>
              </>
            ) : (
              <>
                <div className="flex justify-center">
                  <StatCircle value={athlete.coaching?.l1 || 0} isPercent />
                </div>
                <div className="flex justify-center">
                  <StatCircle value={athlete.coaching?.strength || 0} isPercent />
                </div>
                <div className="flex justify-center">
                  <StatCircle value={athlete.coaching?.speed || 0} isPercent />
                </div>
                <div className="flex justify-center">
                  <StatCircle value={athlete.coaching?.l2 || 0} isPercent />
                </div>
                <div
                  title={formatCoachCredentials(athlete.coaching, { includeInProgress: true })}
                  className={cn(
                    "text-right pr-4 font-mono font-bold tabular-nums text-base inline-flex items-center justify-end gap-1",
                    totalColor,
                  )}
                >
                  {earnedCertCount > 0 ? (
                    <>
                      <span>{earnedCertCount}</span>
                      <Check
                        className="w-3.5 h-3.5 text-sky-500 dark:text-sky-400 stroke-[2.75] shrink-0"
                        aria-hidden="true"
                      />
                    </>
                  ) : (
                    "—"
                  )}
                </div>
              </>
            )}
          </div>
        </button>

        {onCompareAthlete && (
          <div className="hidden sm:flex w-13 shrink-0 items-center justify-center pr-2">
            <button
              type="button"
              onClick={() => onCompareAthlete(athlete, mode)}
              aria-label={`Compare ${athlete.name}`}
              title={`Compare ${athlete.name}`}
              className="min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center text-zinc-400 dark:text-zinc-500 opacity-0 [@media(hover:none)]:opacity-60 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-all cursor-pointer"
            >
              <Swords className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    );
  },
);
