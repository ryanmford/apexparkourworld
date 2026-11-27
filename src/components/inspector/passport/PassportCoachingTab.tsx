import React from "react";
import { Check } from "lucide-react";
import { cn, getLevelConfig } from "../../../lib/apw-utils";
import type { CoachCertSummary } from "../../../lib/apw-utils";

interface PassportCoachingTabProps {
  coachSummary: CoachCertSummary;
}

export const PassportCoachingTab: React.FC<PassportCoachingTabProps> = ({
  coachSummary,
}) => (
  <div className="space-y-5">
    <p className="text-xs text-zinc-600 dark:text-zinc-400">
      Each coaching certification is a standalone credential earned independently at 100%.
    </p>

    {coachSummary.earned.length > 0 && (
      <div className="space-y-2.5">
        <h4 className="font-display text-[11px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
          Earned Certifications ({coachSummary.earned.length})
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {coachSummary.earned.map((track) => {
            const certCfg = getLevelConfig(100);
            return (
              <div
                key={track.id}
                className={cn(
                  "rounded-xl border p-4 space-y-1.5",
                  certCfg.color,
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-bold">
                    {track.label}
                  </span>
                  <span className="inline-flex items-center gap-1 font-display text-[11px] font-bold uppercase tracking-wider shrink-0">
                    <Check
                      className="w-3.5 h-3.5 stroke-[2.5] text-zinc-900 dark:text-white opacity-80 shrink-0"
                      aria-hidden="true"
                    />
                    <span>Certified</span>
                  </span>
                </div>
                <p className="text-xs opacity-85 leading-snug">
                  {track.description}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    )}

    {coachSummary.inProgress.length > 0 && (
      <div className="space-y-2.5">
        <h4 className="font-display text-[11px] font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
          In Progress ({coachSummary.inProgress.length})
        </h4>
        <div className="space-y-2.5">
          {coachSummary.inProgress.map((track) => {
            const cfg = getLevelConfig(track.value);
            return (
              <div
                key={track.id}
                className="rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/40 p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 font-display text-sm font-bold text-zinc-950 dark:text-white">
                      <span>{track.label}</span>
                      <span className={cn("text-xs font-semibold", cfg.textColor)}>
                        · {cfg.label}
                      </span>
                    </div>
                    <div className="text-xs text-zinc-600 dark:text-zinc-400">
                      {track.description}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className={cn("font-mono text-sm font-bold tabular-nums", cfg.textColor)}>
                      {track.value}%
                    </div>
                    <div className="font-mono text-[10px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                      {100 - track.value}% left
                    </div>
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
        <h4 className="font-display text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          Other Available Certifications
        </h4>
        <ul className="divide-y divide-zinc-200/70 dark:divide-white/[0.06] rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50/50 dark:bg-zinc-900/20 overflow-hidden">
          {coachSummary.notStarted.map((track) => (
            <li
              key={track.id}
              className="px-3.5 py-2.5 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="font-display text-xs sm:text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                  {track.label}
                </div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400">
                  {track.description}
                </div>
              </div>
              <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-500 shrink-0">
                Optional
              </span>
            </li>
          ))}
        </ul>
      </div>
    )}
  </div>
);
