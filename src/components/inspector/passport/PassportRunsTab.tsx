import React, { useMemo } from "react";
import { Video } from "lucide-react";
import {
  cn,
  getTrackTextColor,
  normalizeForSearch,
  parseUtcDateTimestamp,
} from "../../../lib/apw-utils";
import { APWSearchInput } from "../../common/APWSearchInput";
import type { Athlete } from "../../../types";
import { DetailSkeletonRows, ProofButton } from "./ProofButton";

export const RUNS_PAGE_SIZE = 60;

interface PassportRunsTabProps {
  athlete: Athlete;
  detailsPending: boolean;
  runTrackFilter: "all" | "speed" | "skill" | "style";
  runQuery: string;
  proofOnly: boolean;
  visibleRunsCount: number;
  onTrackFilterChange: (track: "all" | "speed" | "skill" | "style") => void;
  onRunQueryChange: (query: string) => void;
  onToggleProofOnly: () => void;
  onShowMore: () => void;
  onOpenVideo: (url: string, title: string) => void;
}

export const PassportRunsTab: React.FC<PassportRunsTabProps> = ({
  athlete,
  detailsPending,
  runTrackFilter,
  runQuery,
  proofOnly,
  visibleRunsCount,
  onTrackFilterChange,
  onRunQueryChange,
  onToggleProofOnly,
  onShowMore,
  onOpenVideo,
}) => {
  const activeRunTracks = [
    ...(athlete.speedRuns > 0 ? (["speed"] as const) : []),
    ...(athlete.skillRuns > 0 ? (["skill"] as const) : []),
    ...(athlete.styleRuns > 0 ? (["style"] as const) : []),
  ];

  const runsWithProofCount = useMemo(
    () => athlete.runs.filter((r) => Boolean(r.videoUrl)).length,
    [athlete.runs],
  );

  const filteredRuns = useMemo(() => {
    const norm = normalizeForSearch(runQuery);
    const terms = norm ? norm.split(/\s+/).filter(Boolean) : [];
    const list = athlete.runs.filter((r) => {
      if (runTrackFilter !== "all" && r.track !== runTrackFilter) return false;
      if (proofOnly && !r.videoUrl) return false;
      if (terms.length > 0) {
        const hay = normalizeForSearch(`${r.course} ${r.city} ${r.country} ${r.date}`);
        if (!terms.every((t) => hay.includes(t))) return false;
      }
      return true;
    });
    return [...list].sort((a, b) => {
      const ta = a.timestamp ?? parseUtcDateTimestamp(a.date);
      const tb = b.timestamp ?? parseUtcDateTimestamp(b.date);
      return tb - ta;
    });
  }, [athlete.runs, runTrackFilter, proofOnly, runQuery]);

  const visibleRuns = useMemo(
    () => filteredRuns.slice(0, visibleRunsCount),
    [filteredRuns, visibleRunsCount],
  );

  return (
    <div className="space-y-3">
      {detailsPending && athlete.runs.length === 0 ? (
        <DetailSkeletonRows count={5} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            {activeRunTracks.length > 1 ? (
              <div className="inline-flex bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-white/10 rounded-lg p-0.5">
                {(["all", ...activeRunTracks] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => onTrackFilterChange(t)}
                    className={cn(
                      "min-h-[44px] px-3 py-1.5 rounded-md text-xs font-display font-bold uppercase tracking-wider transition-colors cursor-pointer",
                      runTrackFilter === t
                        ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm"
                        : "text-zinc-600 dark:text-zinc-400",
                    )}
                  >
                    {t}
                  </button>
                ))}
              </div>
            ) : (
              <span className="font-display text-xs font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                {activeRunTracks[0] ? `${activeRunTracks[0]} runs` : "Runs"}
              </span>
            )}

            <div className="flex items-center gap-2">
              {runsWithProofCount > 0 && (
                <button
                  type="button"
                  onClick={onToggleProofOnly}
                  aria-pressed={proofOnly}
                  className={cn(
                    "inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg border text-xs font-display font-bold uppercase tracking-wider transition-colors cursor-pointer",
                    proofOnly
                      ? "border-zinc-900 dark:border-white bg-zinc-900 text-white dark:bg-white dark:text-zinc-950"
                      : "border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5",
                  )}
                >
                  <Video className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Proof only ({runsWithProofCount})</span>
                </button>
              )}
              <span className="font-mono text-xs text-zinc-600 dark:text-zinc-400 tabular-nums">
                {filteredRuns.length} logged
              </span>
            </div>
          </div>

          {/* Run course/location search (16px text-base prevents iOS Safari zoom; keep lowercase placeholder) */}
          {(athlete.runs.length >= 6 || Boolean(runQuery)) && (
            <APWSearchInput
              value={runQuery}
              onValueChange={onRunQueryChange}
              clearLabel="Clear run filter"
              placeholder="search runs..."
              aria-label="Filter athlete runs"
            />
          )}

          {visibleRuns.length === 0 ? (
            <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/40 px-4 py-8 text-center text-xs text-zinc-600 dark:text-zinc-400">
              No runs match the current filters.
            </div>
          ) : (
            <ul className="divide-y divide-zinc-100 dark:divide-white/[0.06] rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/40 overflow-hidden">
              {visibleRuns.map((run) => (
                <li
                  key={run.id}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {run.flag && (
                        <span className="emoji-font text-sm shrink-0">
                          {run.flag.split(" ")[0]}
                        </span>
                      )}
                      <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {run.course}
                      </span>
                      {run.repeatIndex && run.repeatIndex > 1 && (
                        <span
                          title={`Updated submission #${run.repeatIndex} on this course`}
                          className="font-mono text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-zinc-200/80 dark:bg-white/10 text-zinc-700 dark:text-zinc-300 shrink-0"
                        >
                          PR #{run.repeatIndex}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate">
                      <span className={cn("font-semibold", getTrackTextColor(run.track))}>
                        {run.track.toUpperCase()}
                      </span>
                      {run.location && run.location !== "Unknown Location"
                        ? ` · ${run.location}`
                        : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-[11px] text-zinc-600 dark:text-zinc-400 tabular-nums">
                      {run.date}
                    </span>
                    {run.videoUrl && (
                      <ProofButton
                        onClick={() =>
                          onOpenVideo(run.videoUrl!, `${athlete.name} — ${run.course}`)
                        }
                      />
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {filteredRuns.length > visibleRuns.length && (
            <button
              type="button"
              onClick={onShowMore}
              className="w-full min-h-[44px] rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/50 hover:bg-zinc-100 dark:hover:bg-zinc-900 font-display text-xs font-bold uppercase tracking-wider text-zinc-800 dark:text-zinc-200 transition-colors cursor-pointer"
            >
              Show more ({filteredRuns.length - visibleRuns.length} remaining)
            </button>
          )}
        </>
      )}
    </div>
  );
};
