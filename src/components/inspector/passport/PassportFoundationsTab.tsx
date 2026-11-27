import React from "react";
import { Circle } from "lucide-react";
import { cn } from "../../../lib/apw-utils";
import type { Athlete } from "../../../types";
import { APWEmptyState } from "../../common/APWEmptyState";
import { DetailSkeletonRows, PROOF_SLOT_CLASS, ProofButton } from "./ProofButton";

interface PassportFoundationsTabProps {
  athlete: Athlete;
  detailsPending: boolean;
  detailError?: string | null;
  onRetryDetail?: () => void;
  onOpenVideo: (url: string, title: string) => void;
}

export const PassportFoundationsTab: React.FC<PassportFoundationsTabProps> = ({
  athlete,
  detailsPending,
  detailError,
  onRetryDetail,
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
              ? "text-green-600 dark:text-green-400"
              : "text-zinc-600 dark:text-zinc-400",
          )}
        >
          {foundations.earned
            ? `Earned (${foundations.completedCount}/${foundations.totalCount})`
            : `${foundations.completedCount}/${foundations.totalCount}`}
        </span>
      </div>

      {detailsPending && foundations.assignments.length === 0 && foundations.totalCount > 0 ? (
        <DetailSkeletonRows count={5} />
      ) : detailError && foundations.assignments.length === 0 && foundations.totalCount > 0 ? (
        <APWEmptyState
          title="Unable to load assignments"
          description={detailError}
          actionLabel={onRetryDetail ? "Retry" : undefined}
          onAction={onRetryDetail}
        />
      ) : (
        <ul className="divide-y divide-zinc-100 dark:divide-white/[0.06] rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/40 overflow-hidden">
          {foundations.assignments.map((item) => (
            <li
              key={item.number}
              className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {item.completed ? (
                  <span
                    className="inline-flex items-center justify-center w-4 h-4 emoji-font text-sm leading-none shrink-0"
                    role="img"
                    aria-label="Verified"
                  >
                    ✅
                  </span>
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
                  <span className="hidden sm:inline font-mono text-[11px] text-zinc-600 dark:text-zinc-400 tabular-nums text-right whitespace-nowrap">
                    {item.date}
                  </span>
                )}
                <div className={PROOF_SLOT_CLASS}>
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
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
