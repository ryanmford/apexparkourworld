import React from "react";
import { ArrowRight, Check, MapPin, Medal, Plus } from "lucide-react";
import { cn, getCoachCertPalette, getNextLevelTarget } from "../../../lib/apw-utils";
import type { CoachCertSummary } from "../../../lib/apw-utils";
import { useAppStore } from "../../../store/useAppStore";
import { APWActivityChart } from "../APWActivityChart";
import { APWLocationsCard } from "../APWLocationsCard";
import { LevelMark, FoundationsMark } from "../../common/LevelMark";
import { StatHintPopout } from "../../common/StatHintPopout";
import { PassportGoalPlanner } from "./PassportGoalPlanner";
import type { Athlete, Track } from "../../../types";

interface PassportOverviewTabProps {
  athlete: Athlete;
  coachSummary: CoachCertSummary | null;
  hasRuns: boolean;
  hasMappedSpots?: boolean;
  isPinned?: boolean;
  detailsPending: boolean;
  detailError?: string | null;
  onRetryDetail?: () => void;
  onSelectTab: (tab: "foundations" | "sets" | "coaching") => void;
  onInspectTrack?: (track: Track) => void;
  onInspectMonth?: (monthKey: string) => void;
  onInspectLocation: (filter: { country?: string; city?: string; source?: "runs" | "sets" }) => void;
  onViewOnMap?: (params: {
    setterSlug?: string;
    spotId?: string;
    country?: string;
    city?: string;
    query?: string;
    track?: "speed" | "skill";
    cleared?: "cleared" | "uncleared";
  }) => void;
}

export const PassportOverviewTab: React.FC<PassportOverviewTabProps> = ({
  athlete,
  coachSummary,
  hasRuns,
  hasMappedSpots = false,
  isPinned = false,
  detailsPending,
  detailError,
  onRetryDetail,
  onSelectTab,
  onInspectTrack,
  onInspectMonth,
  onInspectLocation,
  onViewOnMap,
}) => {
  const openSubmitModal = useAppStore((s) => s.openSubmitModal);
  const pinnedAthleteSlug = useAppStore((s) => s.pinnedAthleteSlug);
  const isViewingOtherAthlete = Boolean(pinnedAthleteSlug && !isPinned);
  const foundations = athlete.foundations;
  const coaching = athlete.coaching;
  const setterStats = athlete.setterStats;
  const hasSets = Boolean(setterStats && setterStats.totalSets > 0);

  const trackProgress: Array<{
    id: Track;
    label: string;
    level: number;
    target: ReturnType<typeof getNextLevelTarget>;
  }> = [
    { id: "speed", label: "Speed", level: athlete.speedLevel, target: getNextLevelTarget(athlete.speedLevel) },
    { id: "skill", label: "Skill", level: athlete.skillLevel, target: getNextLevelTarget(athlete.skillLevel) },
    { id: "free", label: "Free", level: athlete.freeLevel, target: getNextLevelTarget(athlete.freeLevel) },
  ];

  return (
    <div className="space-y-5">
      {/* Credentials & Milestones */}
      {(hasRuns || foundations || coaching || hasSets) && (
        <div className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/40 p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-1.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
              {(coachSummary && coachSummary.earnedCount > 0) || hasSets
                ? "Credentials & Milestones"
                : "Next Milestones"}
            </h3>
            <StatHintPopout statKey="levelUpSystem" />
          </div>

          <div className="space-y-3.5">
            {foundations && (
              <button
                type="button"
                onClick={() => onSelectTab("foundations")}
                className="w-full text-left space-y-1.5 group cursor-pointer"
              >
                <div className="flex items-center justify-between text-xs gap-2">
                  <span className="inline-flex items-center gap-1.5 font-medium text-zinc-800 dark:text-zinc-200 group-hover:text-zinc-950 dark:group-hover:text-white transition-colors">
                    <FoundationsMark size="xs" />
                    <span>Foundations</span>
                  </span>
                  <span
                    className={cn(
                      "font-mono tabular-nums",
                      foundations.earned
                        ? "font-semibold text-emerald-600 dark:text-emerald-400"
                        : "text-zinc-600 dark:text-zinc-400",
                    )}
                  >
                    {foundations.completedCount}/{foundations.totalCount}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.round(
                        (foundations.completedCount / Math.max(1, foundations.totalCount)) * 100,
                      )}%`,
                    }}
                  />
                </div>
              </button>
            )}

            {hasRuns && (
              <>
                {trackProgress.map(({ id, label, level, target }) => {
                  const isUnstartedFree = id === "free" && level === 0;
                  const canInspect = level > 0 && Boolean(onInspectTrack);
                  const rowContent = (
                    <>
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="inline-flex items-center gap-1.5 font-medium text-zinc-800 dark:text-zinc-200 group-hover:text-zinc-950 dark:group-hover:text-white transition-colors">
                          <LevelMark level={level} size="xs" title={target.currentTier.label} />
                          <span>{label}</span>
                          <span
                            className={cn(
                              "font-mono tabular-nums font-semibold",
                              target.currentTier.textColor,
                            )}
                          >
                            ({level})
                          </span>
                        </span>
                        <span className="font-mono tabular-nums text-zinc-600 dark:text-zinc-400 inline-flex items-center gap-1.5">
                          {target.isMax ? (
                            <>
                              <LevelMark level={100} size="xs" title={target.currentTier.label} />
                              <span className={cn("font-semibold", target.currentTier.textColor)}>
                                (100+)
                              </span>
                            </>
                          ) : (
                            <>
                              <LevelMark
                                level={target.nextThreshold}
                                size="xs"
                                title={target.nextTier.label}
                              />
                              <span>({target.nextThreshold})</span>
                            </>
                          )}
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                        <div
                          className={cn(
                            "h-full rounded-full transition-all duration-300",
                            level > 0 ? target.currentTier.accentBg : target.nextTier.accentBg,
                          )}
                          style={{ width: `${target.progressPct}%` }}
                        />
                      </div>
                    </>
                  );

                  if (canInspect) {
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onInspectTrack!(id)}
                        className="w-full text-left space-y-1.5 group cursor-pointer"
                      >
                        {rowContent}
                      </button>
                    );
                  }

                  if (isUnstartedFree) {
                    return (
                      <div key={id} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs gap-2">
                          <span className="inline-flex items-center gap-1.5 font-medium text-zinc-700 dark:text-zinc-300">
                            <LevelMark level={level} size="xs" title={target.currentTier.label} />
                            <span>{label}</span>
                            <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                              (0)
                            </span>
                          </span>
                          {!isViewingOtherAthlete ? (
                            <button
                              type="button"
                              onClick={() =>
                                openSubmitModal({
                                  category: "free",
                                  athleteName: isPinned ? athlete.name : undefined,
                                })
                              }
                              className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[32px] px-2 -mr-2 rounded-lg text-xs font-semibold text-purple-600 dark:text-purple-400 hover:bg-purple-500/10 transition-colors cursor-pointer"
                            >
                              <Plus className="w-3 h-3" aria-hidden="true" />
                              <span>Verify Free clip</span>
                            </button>
                          ) : (
                            <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                              —
                            </span>
                          )}
                        </div>
                        <div className="w-full h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden opacity-75" />
                      </div>
                    );
                  }

                  return (
                    <div key={id} className="space-y-1.5">
                      {rowContent}
                    </div>
                  );
                })}
              </>
            )}

            {hasSets && setterStats && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-zinc-200/70 dark:border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => onSelectTab("sets")}
                  className="text-left space-y-0.5 group cursor-pointer py-1"
                >
                  <div className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 group-hover:text-zinc-950 dark:group-hover:text-white transition-colors">
                    <MapPin className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                    <span>
                      Course Setter ·{" "}
                      <span className="font-mono font-bold tabular-nums">
                        {setterStats.totalSets} {setterStats.totalSets === 1 ? "set" : "sets"}
                      </span>
                    </span>
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 pl-5">
                    <span className="text-orange-600 dark:text-orange-400">Speed {setterStats.speedSets}</span>
                    {" · "}
                    <span className="text-blue-600 dark:text-blue-400">Skill {setterStats.skillSets}</span>
                    {" · "}
                    {setterStats.leadSets} lead
                    {setterStats.assistSets > 0 ? ` · ${setterStats.assistSets} assist` : ""}
                  </div>
                </button>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onSelectTab("sets")}
                    className="inline-flex items-center gap-1 min-h-[44px] px-2.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <span>View sets</span>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  </button>
                  {onViewOnMap && hasMappedSpots && (
                    <button
                      type="button"
                      onClick={() => onViewOnMap({ setterSlug: athlete.slug })}
                      className="inline-flex items-center gap-1 min-h-[44px] px-2.5 rounded-lg text-xs font-semibold text-zinc-900 dark:text-white hover:bg-zinc-200/60 dark:hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <span>Map</span>
                      <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {coachSummary && (
              <div className="space-y-3">
                {coachSummary.earned.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onSelectTab("coaching")}
                    className="w-full text-left space-y-2 group cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="inline-flex items-center gap-1.5 font-medium text-zinc-800 dark:text-zinc-200 group-hover:text-zinc-950 dark:group-hover:text-white transition-colors">
                        <Medal className="w-3.5 h-3.5 text-sky-500 dark:text-sky-400" aria-hidden="true" />
                        <span>Coaching</span>
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 dark:text-zinc-400 group-hover:text-zinc-900 dark:group-hover:text-white transition-colors">
                        <span>Details</span>
                        <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {coachSummary.earned.map((track) => {
                        const certCfg = getCoachCertPalette(100);
                        return (
                          <span
                            key={track.id}
                            className={cn(
                              "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold",
                              certCfg.badgeColor,
                            )}
                          >
                            <Check
                              className="w-3.5 h-3.5 stroke-[2.5] text-emerald-700 dark:text-emerald-300 shrink-0"
                              aria-hidden="true"
                            />
                            <span>{track.shortLabel} Certified</span>
                          </span>
                        );
                      })}
                    </div>
                  </button>
                )}

                {coachSummary.inProgress.map((track) => {
                  const cfg = getCoachCertPalette(track.value);
                  return (
                    <button
                      key={track.id}
                      type="button"
                      onClick={() => onSelectTab("coaching")}
                      className="w-full text-left space-y-1.5 group cursor-pointer"
                    >
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="font-medium text-zinc-800 dark:text-zinc-200 group-hover:text-zinc-950 dark:group-hover:text-white transition-colors">
                          Coach {track.shortLabel}
                        </span>
                        <span className={cn("font-semibold font-mono tabular-nums", cfg.textColor)}>
                          {track.value}%
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                        <div
                          className={cn("h-full rounded-full transition-all duration-300", cfg.accentBg)}
                          style={{ width: `${track.value}%` }}
                        />
                      </div>
                    </button>
                  );
                })}

                {coachSummary.earned.length === 0 && coachSummary.inProgress.length === 0 && (
                  <button
                    type="button"
                    onClick={() => onSelectTab("coaching")}
                    className="w-full flex items-center justify-between min-h-[44px] text-xs text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <Medal className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Coaching</span>
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium">
                      <span>Not started</span>
                      <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Interactive Level-Up & Cert Planner */}
      {(hasRuns || coaching) && (
        <PassportGoalPlanner
          athlete={athlete}
          coachSummary={coachSummary}
          isPinned={isPinned}
          onViewOnMap={onViewOnMap}
        />
      )}

      {/* Monthly Activity Chart */}
      {(hasRuns || (foundations && foundations.completedCount > 0)) &&
        (detailsPending &&
        athlete.runs.length === 0 &&
        (foundations?.assignments.length ?? 0) === 0 ? (
          <div className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/40 p-4 sm:p-5 space-y-3 animate-pulse">
            <div className="h-3.5 w-36 rounded bg-zinc-200 dark:bg-zinc-800" />
            <div className="h-24 w-full rounded-lg bg-zinc-200/70 dark:bg-zinc-800/70" />
          </div>
        ) : detailError &&
          athlete.runs.length === 0 &&
          (foundations?.assignments.length ?? 0) === 0 ? (
          <div className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/40 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-zinc-600 dark:text-zinc-400">{detailError}</p>
            {onRetryDetail && (
              <button
                type="button"
                onClick={onRetryDetail}
                className="min-h-[44px] px-4 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
              >
                Retry
              </button>
            )}
          </div>
        ) : (
          <APWActivityChart
            runs={athlete.runs}
            foundations={athlete.foundations}
            onInspectMonth={onInspectMonth}
          />
        ))}

      {/* Recorded Geography — Passport Stamps & Ranked Cities */}
      {(athlete.countries.length > 0 ||
        athlete.cities.length > 0 ||
        Boolean(athlete.homeCountry) ||
        Boolean(setterStats && (setterStats.uniqueCountries > 0 || setterStats.uniqueCities > 0))) && (
        <APWLocationsCard
          athleteSlug={athlete.slug}
          runs={athlete.runs}
          countries={athlete.countries}
          cities={athlete.cities}
          homeCountry={athlete.homeCountry}
          setterCourses={athlete.setterCourses}
          setterCountries={setterStats?.countries}
          setterCities={setterStats?.cities}
          hasRuns={hasRuns}
          hasSets={hasSets}
          onInspectLocation={onInspectLocation}
        />
      )}
    </div>
  );
};
