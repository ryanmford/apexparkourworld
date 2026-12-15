import React from "react";
import { Check } from "lucide-react";
import { cn, getCoachCertPalette } from "../../../lib/apw-utils";
import type { CoachCertSummary } from "../../../lib/apw-utils";
import { useAppStore } from "../../../store/useAppStore";
import { StatHintPopout } from "../../common/StatHintPopout";

interface PassportCoachingTabProps {
  coachSummary: CoachCertSummary;
  athleteName?: string;
  isPinned?: boolean;
}

export const PassportCoachingTab: React.FC<PassportCoachingTabProps> = ({
  coachSummary,
  athleteName,
  isPinned = false,
}) => {
  const openSubmitModal = useAppStore((s) => s.openSubmitModal);
  const pinnedAthleteSlug = useAppStore((s) => s.pinnedAthleteSlug);
  const isViewingOtherAthlete = Boolean(pinnedAthleteSlug && !isPinned);
  const earnedPalette = getCoachCertPalette(100);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
        <span>
          Each coaching certification is a standalone credential earned independently at 100%.
        </span>
        <StatHintPopout statKey="coachingCerts" />
      </div>

      {coachSummary.earned.length > 0 && (
        <div className="space-y-2.5">
          <h4 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-emerald-600 dark:text-emerald-400">
            Earned Certifications ({coachSummary.earned.length})
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {coachSummary.earned.map((track) => (
              <div
                key={track.id}
                className={cn(
                  "rounded-xl border p-4 space-y-1.5",
                  earnedPalette.badgeColor,
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-bold">
                    {track.label}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold shrink-0">
                    <Check
                      className="w-3.5 h-3.5 stroke-[2.5] text-emerald-700 dark:text-emerald-300 shrink-0"
                      aria-hidden="true"
                    />
                    <span>Certified</span>
                  </span>
                </div>
                <p className="text-xs opacity-85 leading-snug">
                  {track.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {coachSummary.inProgress.length > 0 && (
        <div className="space-y-2.5">
          <h4 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
            In Progress ({coachSummary.inProgress.length})
          </h4>
          <div className="space-y-2.5">
            {coachSummary.inProgress.map((track) => {
              const cfg = getCoachCertPalette(track.value);
              return (
                <div
                  key={track.id}
                  className="rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/40 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-display text-sm font-bold text-zinc-950 dark:text-white">
                        {track.label}
                      </div>
                      <div className="text-xs text-zinc-600 dark:text-zinc-400">
                        {track.description}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className={cn("font-mono text-sm font-bold tabular-nums", cfg.textColor)}>
                        {track.value}%
                      </div>
                      {!isViewingOtherAthlete && (
                        <button
                          type="button"
                          onClick={() =>
                            openSubmitModal({
                              category: "coaching",
                              athleteName: isPinned ? athleteName : undefined,
                              targetName: track.label,
                            })
                          }
                          className="min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-zinc-900 hover:bg-zinc-950 hover:text-white dark:hover:bg-white dark:hover:text-zinc-950 text-xs font-semibold text-zinc-700 dark:text-zinc-200 transition-colors cursor-pointer"
                        >
                          Verify
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="w-full h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                    <div
                      className={cn("h-full rounded-full transition-all duration-300", cfg.accentBg)}
                      style={{ width: `${track.value}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {coachSummary.notStarted.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
            Other Available Certifications
          </h4>
          <ul className="divide-y divide-zinc-200/70 dark:divide-white/[0.06] rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50/50 dark:bg-zinc-900/20 overflow-hidden">
            {coachSummary.notStarted.map((track) => (
              <li
                key={track.id}
                className="px-3.5 py-2.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                    {track.label}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    {track.description}
                  </div>
                </div>
                {!isViewingOtherAthlete ? (
                  <button
                    type="button"
                    onClick={() =>
                      openSubmitModal({
                        category: "coaching",
                        athleteName: isPinned ? athleteName : undefined,
                        targetName: track.label,
                      })
                    }
                    className="min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-zinc-900 hover:bg-zinc-950 hover:text-white dark:hover:bg-white dark:hover:text-zinc-950 text-xs font-semibold text-zinc-700 dark:text-zinc-200 transition-colors shrink-0 cursor-pointer"
                  >
                    Verify
                  </button>
                ) : (
                  <span className="font-mono text-xs text-zinc-400 dark:text-zinc-500 shrink-0">
                    —
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
