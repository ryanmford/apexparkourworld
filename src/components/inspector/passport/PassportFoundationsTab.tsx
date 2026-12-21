import React, { useMemo } from "react";
import { Circle } from "lucide-react";
import { cn, isSafeHttpUrl } from "../../../lib/apw-utils";
import {
  useAppStore,
  type OpenVideoOptions,
  type VideoPlaylistItem,
} from "../../../store/useAppStore";
import type { Athlete } from "../../../types";
import { APWEmptyState } from "../../common/APWEmptyState";
import { FoundationsMark } from "../../common/LevelMark";
import { DetailSkeletonRows, PROOF_SLOT_CLASS, ProofButton } from "./ProofButton";

interface PassportFoundationsTabProps {
  athlete: Athlete;
  detailsPending: boolean;
  detailError?: string | null;
  onRetryDetail?: () => void;
  onOpenVideo: (url: string, title: string, options?: OpenVideoOptions) => void;
}

export const PassportFoundationsTab: React.FC<PassportFoundationsTabProps> = ({
  athlete,
  detailsPending,
  detailError,
  onRetryDetail,
  onOpenVideo,
}) => {
  const openSubmitModal = useAppStore((s) => s.openSubmitModal);
  const pinnedAthleteSlug = useAppStore((s) => s.pinnedAthleteSlug);
  const foundations = athlete.foundations;

  const foundationsPlaylist = useMemo<VideoPlaylistItem[]>(() => {
    if (!foundations?.assignments?.length) return [];
    const list: VideoPlaylistItem[] = [];
    for (const item of foundations.assignments) {
      if (!isSafeHttpUrl(item.videoUrl)) continue;
      list.push({
        url: item.videoUrl,
        title: `${athlete.name} — ${item.title}`,
        subtitle: item.date || `#${item.number}`,
        badge: `#${item.number}`,
      });
    }
    return list;
  }, [athlete.name, foundations]);

  if (!foundations) return null;

  const isPinned = pinnedAthleteSlug === athlete.slug;
  const isViewingOtherAthlete = Boolean(pinnedAthleteSlug && !isPinned);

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
      ) : foundations.assignments.length === 0 && foundations.totalCount > 0 ? (
        <APWEmptyState
          title="Assignments not loaded yet"
          description="Load the full curriculum record to inspect all 24 Foundations assignments and video proofs."
          actionLabel={onRetryDetail ? "Load assignments" : undefined}
          onAction={onRetryDetail}
        />
      ) : (
        <ul className="divide-y divide-zinc-100 dark:divide-white/[0.06] rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/40 overflow-hidden">
          {foundations.assignments.map((item) => {
            const hasSafeVideo = isSafeHttpUrl(item.videoUrl);
            return (
              <li
                key={item.number}
                className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {item.completed ? (
                    <FoundationsMark size="sm" decorative={false} />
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
                    {hasSafeVideo ? (
                      <ProofButton
                        videoUrl={item.videoUrl}
                        label={item.completed ? "Proof" : "Clip"}
                        onClick={() => {
                          const title = `${athlete.name} — ${item.title}`;
                          const idx = foundationsPlaylist.findIndex(
                            (p) => p.url === item.videoUrl && p.title === title,
                          );
                          onOpenVideo(
                            item.videoUrl!,
                            title,
                            foundationsPlaylist.length > 1 && idx >= 0
                              ? { playlist: foundationsPlaylist, initialIndex: idx }
                              : undefined,
                          );
                        }}
                      />
                    ) : !isViewingOtherAthlete ? (
                      <button
                        type="button"
                        onClick={() =>
                          openSubmitModal({
                            category: "foundations",
                            athleteName: isPinned ? athlete.name : undefined,
                            targetName: `#${item.number} — ${item.title.replace(/^\d+\.\s+/, "")}`,
                          })
                        }
                        title={
                          item.checkedWithoutProof
                            ? "Submit video proof link for this assignment"
                            : `Verify assignment #${item.number}`
                        }
                        className="min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-zinc-900 hover:bg-zinc-950 hover:text-white dark:hover:bg-white dark:hover:text-zinc-950 text-xs font-semibold text-zinc-700 dark:text-zinc-200 transition-colors cursor-pointer"
                      >
                        Verify
                      </button>
                    ) : (
                      <span className="font-mono text-xs text-zinc-400 dark:text-zinc-500">
                        {item.checkedWithoutProof ? "No link" : "—"}
                      </span>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
