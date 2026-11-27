import React from "react";
import { CheckCircle2, Circle } from "lucide-react";
import { cn } from "../../../lib/apw-utils";
import type { Athlete } from "../../../types";
import { DetailSkeletonRows, ProofButton } from "./ProofButton";

interface PassportFoundationsTabProps {
  athlete: Athlete;
  detailsPending: boolean;
  onOpenVideo: (url: string, title: string) => void;
}

export const PassportFoundationsTab: React.FC<PassportFoundationsTabProps> = ({
  athlete,
  detailsPending,
  onOpenVideo,
}) => {
  const foundations = athlete.foundations;
  if (!foundations) return null;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-zinc-200 dark:border-white/10">
        <p className="text-xs text-zinc-600 dark:text-zinc-400">
          {foundations.completedCount} of {foundations.totalCount} assignments verified with video proof.
        </p>
        <span
          className={cn(
            "font-mono text-xs font-bold tabular-nums",
            foundations.earned
              ? "text-emerald-600 dark:text-emerald-400"
              : "text-zinc-600 dark:text-zinc-400",
          )}
        >
          {foundations.earned
            ? "Earned (26/26)"
            : `${foundations.completedCount}/${foundations.totalCount}`}
        </span>
      </div>

      {detailsPending && foundations.assignments.length === 0 && foundations.totalCount > 0 ? (
        <DetailSkeletonRows count={5} />
      ) : (
        <ul className="divide-y divide-zinc-100 dark:divide-white/[0.06] rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/40 overflow-hidden">
          {foundations.assignments.map((item) => (
            <li
              key={item.number}
              className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {item.completed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" aria-hidden="true" />
                ) : (
                  <Circle className="w-4 h-4 text-zinc-400 dark:text-zinc-600 shrink-0" aria-hidden="true" />
                )}
                <span
                  className={cn(
                    "leading-snug break-words",
                    item.completed
                      ? "text-zinc-900 dark:text-zinc-100 font-medium"
                      : "text-zinc-600 dark:text-zinc-400",
                  )}
                >
                  {item.title}
                </span>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                {item.date && (
                  <span className="hidden sm:inline font-mono text-[11px] text-zinc-600 dark:text-zinc-400 tabular-nums">
                    {item.date}
                  </span>
                )}
                {item.completed && item.videoUrl ? (
                  <ProofButton
                    onClick={() =>
                      onOpenVideo(item.videoUrl!, `${athlete.name} — ${item.title}`)
                    }
                  />
                ) : item.checkedWithoutProof ? (
                  <span className="font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
                    No link
                  </span>
                ) : (
                  <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">—</span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
