import React from "react";
import { Check, Swords } from "lucide-react";
import {
  cn,
  formatCoachCredentials,
  getCoachCertSummary,
} from "../../../lib/apw-utils";
import {
  cancelPrefetchAthleteDetail,
  prefetchAthleteDetail,
} from "../../../hooks/useAPWData";
import { FoundationsMark } from "../../common/BeltMark";
import type { Athlete, SetterStats } from "../../../types";
import {
  MobileStatChip,
  StatCircle,
  type CoachSortColumn,
  type LeaderboardMode,
  type PlayerSortColumn,
  type SetterRoleFilter,
  type SetterSortColumn,
  type SetterTrackFilter,
} from "./LeaderboardShared";

interface LeaderboardRowProps {
  athlete: Athlete;
  mode: LeaderboardMode;
  playerSort: PlayerSortColumn;
  setterSort: SetterSortColumn;
  isExplicitSetterSort?: boolean;
  setterTrackFilter?: SetterTrackFilter;
  setterRoleFilter?: SetterRoleFilter;
  scopedSetterStats?: SetterStats;
  coachSort: CoachSortColumn;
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
    playerSort,
    setterSort,
    isExplicitSetterSort,
    setterTrackFilter = "all",
    setterRoleFilter = "all",
    scopedSetterStats,
    coachSort,
    rank,
    isPinned,
    isLastVisible,
    showRoundedBottom,
    onSelectAthlete,
    onCompareAthlete,
  }) => {
    const coachSummary = mode === "coaches" ? getCoachCertSummary(athlete.coaching) : null;
    const earnedCertCount = coachSummary?.earnedCount || 0;
    const setter = scopedSetterStats ?? athlete.setterStats;
    const displayedSpeedSets =
      setterRoleFilter === "lead" ? setter?.speedLeadSets || 0 : setter?.speedSets || 0;
    const displayedSkillSets =
      setterRoleFilter === "lead" ? setter?.skillLeadSets || 0 : setter?.skillSets || 0;
    const displayedLeadSets =
      setterTrackFilter === "speed"
        ? setter?.speedLeadSets || 0
        : setterTrackFilter === "skill"
          ? setter?.skillLeadSets || 0
          : setter?.leadSets || 0;
    const displayedAssistSets =
      setterRoleFilter === "lead"
        ? 0
        : setterTrackFilter === "speed"
          ? Math.max(0, (setter?.speedSets || 0) - (setter?.speedLeadSets || 0))
          : setterTrackFilter === "skill"
            ? Math.max(0, (setter?.skillSets || 0) - (setter?.skillLeadSets || 0))
            : setter?.assistSets || 0;
    const displayedSetterTotal =
      setterTrackFilter === "speed" && setterRoleFilter === "lead"
        ? setter?.speedLeadSets || 0
        : setterTrackFilter === "skill" && setterRoleFilter === "lead"
          ? setter?.skillLeadSets || 0
          : setterTrackFilter === "speed"
            ? setter?.speedSets || 0
            : setterTrackFilter === "skill"
              ? setter?.skillSets || 0
              : setterRoleFilter === "lead"
                ? setter?.leadSets || 0
                : setter?.totalSets || 0;
    const isSingleTrackMobile =
      (mode === "players" && playerSort !== "total") ||
      (mode === "setters" && (isExplicitSetterSort ?? setterSort !== "total")) ||
      (mode === "coaches" && coachSort !== "certs");
    const singleTrackValue =
      mode === "players"
        ? playerSort === "speed"
          ? athlete.speedRuns
          : playerSort === "skill"
            ? athlete.skillRuns
            : athlete.styleRuns
        : mode === "setters"
          ? setterSort === "leads"
            ? displayedLeadSets
            : setterSort === "speed"
              ? displayedSpeedSets
              : setterSort === "skill"
                ? displayedSkillSets
                : setterSort === "countries"
                  ? setter?.uniqueCountries || 0
                  : setter?.uniqueCities || 0
          : coachSort === "l1"
            ? athlete.coaching?.l1 || 0
            : coachSort === "strength"
              ? athlete.coaching?.strength || 0
              : coachSort === "speed"
                ? athlete.coaching?.speed || 0
                : athlete.coaching?.l2 || 0;
    const setterSingleTrackSuffix =
      setterSort === "leads"
        ? "lead"
        : setterSort === "speed"
          ? setterRoleFilter === "lead"
            ? "spd lead"
            : "spd"
          : setterSort === "skill"
            ? setterRoleFilter === "lead"
              ? "skl lead"
              : "skl"
            : setterSort === "countries"
              ? singleTrackValue === 1
                ? "country"
                : "countries"
              : singleTrackValue === 1
                ? "city"
                : "cities";
    const totalColor =
      mode === "players" || mode === "setters" || earnedCertCount > 0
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

    const setterRoleSplit = setter ? `${displayedLeadSets} / ${displayedAssistSets}` : "—";

    return (
      <div
        className={cn(
          "group flex items-stretch transition-colors",
          isSingleTrackMobile ? "h-[52px] sm:h-[56px]" : "sm:h-[56px]",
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
          className="flex-1 min-w-0 h-full text-left cursor-pointer"
        >
          {/* Mobile layout */}
          <div
            className={cn(
              "sm:hidden px-4",
              isSingleTrackMobile ? "h-full flex items-center" : "py-3 flex flex-col gap-1.5",
            )}
          >
            <div
              className={cn(
                "flex items-center justify-between gap-2 w-full",
                !isSingleTrackMobile && "h-6",
              )}
            >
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
                  <FoundationsMark size="xs" decorative={false} />
                )}
              </div>
              {isSingleTrackMobile ? (
                mode === "setters" ? (
                  <span className="font-mono text-xs font-bold tabular-nums text-zinc-900 dark:text-white shrink-0">
                    {singleTrackValue}{" "}
                    <span className="text-[10px] font-normal uppercase text-zinc-500 dark:text-zinc-400">
                      {setterSingleTrackSuffix}
                    </span>
                  </span>
                ) : (
                  <StatCircle value={singleTrackValue} isPercent={mode === "coaches"} />
                )
              ) : (
                <span
                  className={cn(
                    "font-mono font-bold tabular-nums text-sm shrink-0",
                    totalColor,
                  )}
                >
                  {mode === "players"
                    ? athlete.totalRuns
                    : mode === "setters"
                      ? displayedSetterTotal
                      : earnedCertCount > 0
                        ? `${earnedCertCount} ${earnedCertCount === 1 ? "cert" : "certs"}`
                        : coachSummary && coachSummary.inProgress.length > 0
                          ? "In progress"
                          : "—"}
                </span>
              )}
            </div>

            {!isSingleTrackMobile && (
              <div className="flex flex-wrap items-center gap-1.5 pl-8 min-h-[24px]">
                {mode === "players" ? (
                  <>
                    <MobileStatChip label="Spd" value={athlete.speedRuns} />
                    <MobileStatChip label="Skl" value={athlete.skillRuns} />
                    {athlete.styleRuns > 0 && (
                      <MobileStatChip label="Stl" value={athlete.styleRuns} />
                    )}
                  </>
                ) : mode === "setters" && setter ? (
                  <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-[11px] font-mono tabular-nums text-zinc-600 dark:text-zinc-400">
                    <span className="text-blue-600 dark:text-blue-400 font-semibold">
                      Spd {displayedSpeedSets}
                    </span>
                    <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                      ·
                    </span>
                    <span className="text-purple-600 dark:text-purple-400 font-semibold">
                      Skl {displayedSkillSets}
                    </span>
                    <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                      ·
                    </span>
                    <span>{setterRoleSplit}</span>
                    {setter.uniqueCountries > 0 && (
                      <>
                        <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                          ·
                        </span>
                        <span>
                          {setter.uniqueCountries}{" "}
                          {setter.uniqueCountries === 1 ? "country" : "countries"}
                        </span>
                      </>
                    )}
                    {setter.uniqueCities > 0 && (
                      <>
                        <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                          ·
                        </span>
                        <span>
                          {setter.uniqueCities} {setter.uniqueCities === 1 ? "city" : "cities"}
                        </span>
                      </>
                    )}
                  </div>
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
            )}
          </div>

          {/* Desktop tabular row */}
          <div
            className={cn(
              "hidden sm:grid items-center h-full",
              mode === "players"
                ? "grid-cols-[1fr_80px_80px_80px_84px]"
                : mode === "setters"
                  ? "grid-cols-[1fr_64px_64px_108px_96px_68px_72px]"
                  : "grid-cols-[1fr_76px_84px_76px_76px_84px]",
            )}
          >
            <div className="flex items-center gap-3 pl-6 pr-2 h-full min-w-0">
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
                  <FoundationsMark size="xs" decorative={false} />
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
                    "text-right pr-6 font-mono font-bold tabular-nums text-base",
                    totalColor,
                  )}
                >
                  {athlete.totalRuns}
                </div>
              </>
            ) : mode === "setters" ? (
              <>
                <div className="flex justify-center">
                  <span
                    className={cn(
                      "font-mono text-sm font-bold tabular-nums",
                      displayedSpeedSets > 0
                        ? "text-blue-600 dark:text-blue-400"
                        : "text-zinc-300 dark:text-zinc-700",
                    )}
                  >
                    {displayedSpeedSets}
                  </span>
                </div>
                <div className="flex justify-center">
                  <span
                    className={cn(
                      "font-mono text-sm font-bold tabular-nums",
                      displayedSkillSets > 0
                        ? "text-purple-600 dark:text-purple-400"
                        : "text-zinc-300 dark:text-zinc-700",
                    )}
                  >
                    {displayedSkillSets}
                  </span>
                </div>
                <div
                  title={
                    setter
                      ? `${displayedLeadSets} lead · ${displayedAssistSets} assist`
                      : undefined
                  }
                  className="text-center font-mono text-xs font-semibold tabular-nums text-zinc-600 dark:text-zinc-400"
                >
                  {setterRoleSplit}
                </div>
                <div className="text-center font-mono text-xs font-semibold tabular-nums text-zinc-600 dark:text-zinc-400">
                  {setter?.uniqueCountries || 0}
                </div>
                <div className="text-center font-mono text-xs font-semibold tabular-nums text-zinc-600 dark:text-zinc-400">
                  {setter?.uniqueCities || 0}
                </div>
                <div
                  className={cn(
                    "text-right pr-6 font-mono font-bold tabular-nums text-base",
                    totalColor,
                  )}
                >
                  {displayedSetterTotal}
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
                    "text-right pr-6 font-mono font-bold tabular-nums text-base inline-flex items-center justify-end gap-1",
                    totalColor,
                  )}
                >
                  {earnedCertCount > 0 ? (
                    <>
                      <span>{earnedCertCount}</span>
                      <Check
                        className="w-3.5 h-3.5 stroke-[2.5] text-zinc-900 dark:text-white opacity-75 shrink-0"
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
          <div className="hidden sm:flex items-center justify-center w-11 shrink-0 pr-2">
            <button
              type="button"
              onClick={() => onCompareAthlete(athlete, mode)}
              aria-label={`Compare ${athlete.name}`}
              title={`Compare ${athlete.name} head-to-head`}
              className="w-8 h-8 rounded-full inline-flex items-center justify-center text-zinc-400 dark:text-zinc-500 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-all cursor-pointer"
            >
              <Swords className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    );
  },
);
