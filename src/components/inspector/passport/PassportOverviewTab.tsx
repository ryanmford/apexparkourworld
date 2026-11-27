import React from "react";
import { Check, Medal } from "lucide-react";
import { cn, getLevelConfig, getNextBeltTarget } from "../../../lib/apw-utils";
import type { CoachCertSummary } from "../../../lib/apw-utils";
import { APWActivityChart } from "../APWActivityChart";
import { APWLocationsCard } from "../APWLocationsCard";
import type { Athlete } from "../../../types";

interface PassportOverviewTabProps {
  athlete: Athlete;
  coachSummary: CoachCertSummary | null;
  hasRuns: boolean;
  detailsPending: boolean;
  detailError?: string | null;
  onRetryDetail?: () => void;
  onSelectTab: (tab: "foundations" | "coaching") => void;
  onInspectLocation: (filter: { country?: string; city?: string }) => void;
}

export const PassportOverviewTab: React.FC<PassportOverviewTabProps> = ({
  athlete,
  coachSummary,
  hasRuns,
  detailsPending,
  detailError,
  onRetryDetail,
  onSelectTab,
  onInspectLocation,
}) => {
  const foundations = athlete.foundations;
  const coaching = athlete.coaching;

  const trackProgress = [
    { label: "Speed", level: athlete.speedLevel, target: getNextBeltTarget(athlete.speedLevel) },
    { label: "Skill", level: athlete.skillLevel, target: getNextBeltTarget(athlete.skillLevel) },
    { label: "Style", level: athlete.styleLevel, target: getNextBeltTarget(athlete.styleLevel) },
  ];

  return (
    <div className="space-y-5">
      {/* Credentials & Milestones */}
      {(hasRuns || foundations || coaching) && (
        <div className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/40 p-4 sm:p-5 space-y-4">
          <h3 className="font-display text-xs font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
            {coachSummary && coachSummary.earnedCount > 0
              ? "Credentials & Milestones"
              : "Next Milestones"}
          </h3>

          <div className="space-y-3.5">
            {hasRuns && (
              <>
                {trackProgress.map(({ label, level, target }) => {
                  const isUnstartedStyle = label === "Style" && level === 0;
                  return (
                    <div
                      key={label}
                      className={cn("space-y-1.5", isUnstartedStyle && "opacity-75")}
                    >
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="inline-flex items-center gap-1.5 font-medium text-zinc-800 dark:text-zinc-200">
                          <span className="emoji-font text-sm leading-none">
                            {target.currentTier.emoji}
                          </span>
                          <span>{label}</span>
                          <span aria-hidden="true" className="text-zinc-400">
                            ·
                          </span>
                          <span className={cn("font-semibold", target.currentTier.textColor)}>
                            {target.currentTier.label}
                          </span>
                        </span>
                        <span className="font-mono tabular-nums text-zinc-600 dark:text-zinc-400 inline-flex items-center gap-1">
                          {isUnstartedStyle ? (
                            <span className="font-sans text-zinc-500 dark:text-zinc-400">
                              Log first Style line
                            </span>
                          ) : target.isMax ? (
                            <span className={cn("font-semibold", target.currentTier.textColor)}>
                              {target.currentTier.emoji} Ether achieved
                            </span>
                          ) : (
                            <>
                              <span>{target.remaining} to</span>
                              <span className={cn("font-semibold", target.nextTier.textColor)}>
                                {target.nextTier.emoji} {target.nextTier.label}
                              </span>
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
                    </div>
                  );
                })}
              </>
            )}

            {foundations && (
              <button
                type="button"
                onClick={() => onSelectTab("foundations")}
                className="w-full text-left space-y-1.5 group cursor-pointer"
              >
                <div className="flex items-center justify-between text-xs gap-2">
                  <span className="inline-flex items-center gap-1.5 font-medium text-zinc-800 dark:text-zinc-200 group-hover:text-zinc-950 dark:group-hover:text-white transition-colors">
                    <span className="emoji-font text-xs leading-none shrink-0" aria-hidden="true">
                      ✅
                    </span>
                    <span>Foundations Badge</span>
                  </span>
                  <span
                    className={cn(
                      "font-mono tabular-nums",
                      foundations.earned
                        ? "font-semibold text-green-600 dark:text-green-400"
                        : "text-zinc-600 dark:text-zinc-400",
                    )}
                  >
                    {foundations.earned
                      ? `${foundations.completedCount}/${foundations.totalCount} Verified`
                      : `${foundations.totalCount - foundations.completedCount} proofs remaining`}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-green-500 rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.round(
                        (foundations.completedCount / Math.max(1, foundations.totalCount)) * 100,
                      )}%`,
                    }}
                  />
                </div>
              </button>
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
                        <span>Earned Coaching Certifications</span>
                      </span>
                      <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 group-hover:text-zinc-900 dark:group-hover:text-white transition-colors">
                        View details →
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {coachSummary.earned.map((track) => {
                        const certCfg = getLevelConfig(100);
                        return (
                          <span
                            key={track.id}
                            className={cn(
                              "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-display font-bold tracking-wide",
                              certCfg.color,
                            )}
                          >
                            <Check
                              className="w-3.5 h-3.5 stroke-[2.5] text-zinc-900 dark:text-white opacity-80 shrink-0"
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
                  const cfg = getLevelConfig(track.value);
                  return (
                    <button
                      key={track.id}
                      type="button"
                      onClick={() => onSelectTab("coaching")}
                      className="w-full text-left space-y-1.5 group cursor-pointer"
                    >
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="inline-flex items-center gap-1.5 font-medium text-zinc-800 dark:text-zinc-200 group-hover:text-zinc-950 dark:group-hover:text-white transition-colors">
                          <span>Coach {track.shortLabel}</span>
                          <span aria-hidden="true" className="text-zinc-400">
                            ·
                          </span>
                          <span className={cn("font-semibold font-mono tabular-nums", cfg.textColor)}>
                            {track.value}%
                          </span>
                        </span>
                        <span className="font-mono tabular-nums text-zinc-600 dark:text-zinc-400">
                          {100 - track.value}% to Certified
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
                      <span>Coaching Certifications</span>
                    </span>
                    <span className="font-mono">No tracks started yet →</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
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
                className="min-h-[44px] px-4 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 font-display text-xs font-bold uppercase tracking-wider hover:opacity-90 transition-opacity cursor-pointer"
              >
                Retry
              </button>
            )}
          </div>
        ) : (
          <APWActivityChart runs={athlete.runs} foundations={athlete.foundations} />
        ))}

      {/* Recorded Geography — Passport Stamps & Ranked Cities */}
      {(athlete.countries.length > 0 || athlete.cities.length > 0) && (
        <APWLocationsCard
          athleteSlug={athlete.slug}
          runs={athlete.runs}
          countries={athlete.countries}
          cities={athlete.cities}
          onInspectLocation={onInspectLocation}
        />
      )}
    </div>
  );
};
