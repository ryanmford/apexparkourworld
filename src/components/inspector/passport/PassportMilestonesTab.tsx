import React, { useMemo, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import {
  cn,
  formatEntityFlags,
  getLevelConfig,
  getTrackTextColor,
  parseUtcDateTimestamp,
} from "../../../lib/apw-utils";
import type { OpenVideoOptions, VideoPlaylistItem } from "../../../store/useAppStore";
import type { Athlete, AuditMilestone } from "../../../types";
import { APWEmptyState } from "../../common/APWEmptyState";
import { LevelMark } from "../../common/LevelMark";
import { DetailSkeletonRows, ProofButton, ProofSlotSpacer } from "./ProofButton";

const TRACK_DISPLAY_LABEL: Record<AuditMilestone["track"], string> = {
  SPE: "Speed",
  SKI: "Skill",
  FRE: "Free",
};

interface PassportMilestonesTabProps {
  athlete: Athlete;
  detailsPending: boolean;
  detailError?: string | null;
  onRetryDetail?: () => void;
  onOpenVideo: (url: string, title: string, options?: OpenVideoOptions) => void;
}

export const PassportMilestonesTab: React.FC<PassportMilestonesTabProps> = ({
  athlete,
  detailsPending,
  detailError,
  onRetryDetail,
  onOpenVideo,
}) => {
  const [expandedAudit, setExpandedAudit] = useState<string | null>(null);

  const sortedAudits = useMemo(() => {
    return [...athlete.audits].sort((a, b) => {
      const da = a.timestamp ?? parseUtcDateTimestamp(a.date);
      const db = b.timestamp ?? parseUtcDateTimestamp(b.date);
      if (da === db) return b.level - a.level;
      return db - da;
    });
  }, [athlete.audits]);

  const anyAuditHasProof = useMemo(
    () => sortedAudits.some((a) => a.courses.some((c) => Boolean(c.videoUrl))),
    [sortedAudits],
  );

  return (
    <div className="space-y-2.5">
      <p className="text-xs text-zinc-600 dark:text-zinc-400">
        Logged at run #1 and every 10th run per track. Select a milestone to audit its runs.
      </p>
      {detailsPending && sortedAudits.length === 0 ? (
        <DetailSkeletonRows count={3} />
      ) : detailError && sortedAudits.length === 0 ? (
        <APWEmptyState
          title="Unable to load milestones"
          description={detailError}
          actionLabel={onRetryDetail ? "Retry" : undefined}
          onAction={onRetryDetail}
        />
      ) : (
        sortedAudits.map((audit, idx) => {
          const cfg = getLevelConfig(audit.level);
          const id = `${audit.track}-${audit.level}-${idx}`;
          const isExpanded = expandedAudit === id;

          return (
            <div
              key={id}
              className="rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/40 overflow-hidden"
            >
              <button
                type="button"
                aria-expanded={isExpanded}
                onClick={() => setExpandedAudit(isExpanded ? null : id)}
                className="w-full min-h-[48px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-zinc-100/70 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 font-mono text-xs sm:text-sm">
                  <LevelMark level={audit.level} size="sm" title={cfg.label} />
                  <span className={cn("font-bold tabular-nums w-[4.25rem] shrink-0", cfg.textColor)}>
                    LVL {audit.level}
                  </span>
                  <span className={cn("font-sans font-semibold w-12 shrink-0", getTrackTextColor(audit.track))}>
                    {TRACK_DISPLAY_LABEL[audit.track] ?? audit.track}
                  </span>
                  <span className="text-zinc-700 dark:text-zinc-300 tabular-nums">
                    {audit.date}
                  </span>
                </div>
                <div className="text-zinc-500 dark:text-zinc-400 shrink-0">
                  {isExpanded ? (
                    <ChevronUp className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-4 h-4" aria-hidden="true" />
                  )}
                </div>
              </button>

              {isExpanded && audit.courses.length > 0 && (
                <div className="px-4 pb-3 pt-2 border-t border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950/60">
                  <ul className="divide-y divide-zinc-100 dark:divide-white/5 text-xs">
                    {audit.courses.map((c, i) => {
                      const runNumber =
                        audit.level === 1
                          ? 1
                          : Math.max(1, audit.level - audit.courses.length + i + 1);
                      return (
                      <li
                        key={`${c.name}-${i}`}
                        className="py-2 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono text-zinc-500 dark:text-zinc-400 w-7 text-right shrink-0 tabular-nums">
                            #{runNumber}
                          </span>
                          {c.flag && (
                            <span className="emoji-font text-sm shrink-0">
                              {formatEntityFlags(c.flag)}
                            </span>
                          )}
                          <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate">
                            {c.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono text-[11px] text-zinc-600 dark:text-zinc-400 tabular-nums text-right whitespace-nowrap">
                            {c.date}
                          </span>
                          {c.videoUrl ? (
                            <ProofButton
                              onClick={() => {
                                const auditPlaylist: VideoPlaylistItem[] = [];
                                let initialIndex = -1;
                                audit.courses.forEach((courseItem, courseIdx) => {
                                  if (!courseItem.videoUrl) return;
                                  const num =
                                    audit.level === 1
                                      ? 1
                                      : Math.max(
                                          1,
                                          audit.level - audit.courses.length + courseIdx + 1,
                                        );
                                  if (courseIdx === i) {
                                    initialIndex = auditPlaylist.length;
                                  }
                                  auditPlaylist.push({
                                    url: courseItem.videoUrl,
                                    title: `${athlete.name} — ${courseItem.name}`,
                                    subtitle: `#${num} · ${courseItem.date}`,
                                    badge: `#${num} ${courseItem.name}`,
                                  });
                                });
                                onOpenVideo(
                                  c.videoUrl!,
                                  `${athlete.name} — ${c.name}`,
                                  auditPlaylist.length > 1 && initialIndex >= 0
                                    ? { playlist: auditPlaylist, initialIndex }
                                    : undefined,
                                );
                              }}
                            />
                          ) : (
                            anyAuditHasProof && <ProofSlotSpacer />
                          )}
                        </div>
                      </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
};
