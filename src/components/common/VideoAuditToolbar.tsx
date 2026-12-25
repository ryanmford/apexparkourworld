import React from "react";
import { Check, Link2, RotateCcw, SlidersHorizontal } from "lucide-react";
import type { ShareActionStatus } from "../../hooks/useShareAction";
import { cn, formatMediaTimestamp } from "../../lib/apw-utils";

export const VIDEO_PLAYBACK_RATES = [0.25, 0.5, 1, 1.5] as const;
export type VideoPlaybackRate = (typeof VIDEO_PLAYBACK_RATES)[number];

interface VideoAuditToolbarProps {
  currentTime: number;
  isYoutubeIframe: boolean;
  hasYtTelemetry: boolean;
  startSeconds?: number;
  loopA: number | null;
  loopB: number | null;
  playbackRate: VideoPlaybackRate;
  timestampCopyStatus: ShareActionStatus;
  isAuditOpen: boolean;
  onToggleAuditOpen: () => void;
  onReplay: () => void;
  onCopyTimestamp: () => void;
  onSetLoopA: () => void;
  onSetLoopB: () => void;
  onClearLoop: () => void;
  onStepFrame: (direction: -1 | 1) => void;
  onSetPlaybackRate: (rate: VideoPlaybackRate) => void;
  orientationToggle?: React.ReactNode;
}

export const VideoAuditToolbar: React.FC<VideoAuditToolbarProps> = ({
  currentTime,
  isYoutubeIframe,
  hasYtTelemetry,
  startSeconds,
  loopA,
  loopB,
  playbackRate,
  timestampCopyStatus,
  isAuditOpen,
  onToggleAuditOpen,
  onReplay,
  onCopyTimestamp,
  onSetLoopA,
  onSetLoopB,
  onClearLoop,
  onStepFrame,
  onSetPlaybackRate,
  orientationToggle,
}) => {
  const hasActiveLoop = loopA !== null && loopB !== null && loopB > loopA;
  const hasAuditModifier = hasActiveLoop || playbackRate !== 1 || loopA !== null;

  return (
    <div className="border-t border-white/10 bg-zinc-950 text-[11px] text-zinc-300 shrink-0">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className="inline-flex items-center gap-1.5 font-mono text-xs font-bold tabular-nums text-white px-2 py-1 rounded-md bg-white/[0.07]"
            aria-label="Current video timestamp"
          >
            {isYoutubeIframe && !hasYtTelemetry && (
              <span
                className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse"
                title="Syncing YouTube player telemetry"
              />
            )}
            <span>{currentTime.toFixed(2)}s</span>
          </span>
          <button
            type="button"
            onClick={onReplay}
            title="Replay clip (R)"
            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[32px] px-2.5 rounded-lg font-mono tabular-nums text-zinc-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3 h-3 text-zinc-400 shrink-0" aria-hidden="true" />
            <span>
              {hasActiveLoop
                ? `Loop ${loopA.toFixed(1)}–${loopB.toFixed(1)}s`
                : startSeconds !== undefined
                  ? `Replay ${formatMediaTimestamp(startSeconds)}`
                  : "Replay"}
            </span>
          </button>
          <button
            type="button"
            onClick={onCopyTimestamp}
            title="Copy video link at current timestamp"
            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[32px] px-2.5 rounded-lg font-mono tabular-nums text-zinc-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
          >
            {timestampCopyStatus === "copied" || timestampCopyStatus === "shared" ? (
              <>
                <Check className="w-3 h-3 text-emerald-400 shrink-0" aria-hidden="true" />
                <span className="text-emerald-400 font-semibold">Copied</span>
              </>
            ) : timestampCopyStatus === "failed" ? (
              <span className="text-red-400 font-semibold">Copy failed</span>
            ) : (
              <>
                <Link2 className="w-3 h-3 text-zinc-400 shrink-0" aria-hidden="true" />
                <span>Copy @ {formatMediaTimestamp(Math.floor(currentTime))}</span>
              </>
            )}
          </button>
          {orientationToggle}
        </div>

        {/* Mobile Audit Bay Toggle (keeps <640px clean while keeping frame-step/loop/speed 1 tap away) */}
        <button
          type="button"
          onClick={onToggleAuditOpen}
          aria-expanded={isAuditOpen}
          aria-label="Toggle frame step, loop, and playback speed tools"
          className={cn(
            "sm:hidden inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg border font-medium text-xs transition-colors cursor-pointer whitespace-nowrap ml-auto",
            isAuditOpen || hasAuditModifier
              ? "border-white/25 bg-white/15 text-white font-semibold"
              : "border-white/10 bg-white/[0.04] text-zinc-300 hover:text-white",
          )}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Audit{playbackRate !== 1 ? ` · ${playbackRate}×` : ""}</span>
        </button>

        {/* Desktop inline Audit Bay + Mobile collapsible Audit Bay */}
        <div
          className={cn(
            "w-full sm:w-auto sm:ml-auto flex-wrap items-center justify-between sm:justify-end gap-1.5 pt-1 sm:pt-0 border-t border-white/[0.08] sm:border-t-0",
            isAuditOpen ? "flex" : "hidden sm:flex",
          )}
        >
          {/* A/B Segment Loop Audit Controls */}
          <div
            className="inline-flex items-center rounded-lg border border-white/10 bg-white/[0.04] p-0.5"
            role="group"
            aria-label="A/B segment loop controls"
          >
            <button
              type="button"
              onClick={onSetLoopA}
              aria-pressed={loopA !== null}
              title="Set loop start A ([)"
              className={cn(
                "min-w-[44px] min-h-[44px] sm:min-w-[34px] sm:min-h-[32px] px-2 rounded-md font-mono text-[11px] font-semibold tabular-nums transition-colors cursor-pointer whitespace-nowrap",
                loopA !== null
                  ? "bg-white/20 text-white"
                  : "text-zinc-300 hover:text-white hover:bg-white/10",
              )}
            >
              {loopA !== null ? `A ${loopA.toFixed(1)}` : "A"}
            </button>
            <button
              type="button"
              onClick={onSetLoopB}
              aria-pressed={loopB !== null}
              title="Set loop end B (])"
              className={cn(
                "min-w-[44px] min-h-[44px] sm:min-w-[34px] sm:min-h-[32px] px-2 rounded-md font-mono text-[11px] font-semibold tabular-nums transition-colors cursor-pointer whitespace-nowrap",
                hasActiveLoop
                  ? "bg-white text-zinc-950 font-bold"
                  : "text-zinc-300 hover:text-white hover:bg-white/10",
              )}
            >
              {loopB !== null ? `B ${loopB.toFixed(1)}` : "B"}
            </button>
            {(loopA !== null || loopB !== null) && (
              <button
                type="button"
                onClick={onClearLoop}
                title="Clear A/B loop (\)"
                aria-label="Clear A/B loop"
                className="min-w-[44px] min-h-[44px] sm:min-w-[30px] sm:min-h-[32px] px-1.5 rounded-md font-mono text-[11px] text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                ×
              </button>
            )}
          </div>

          <div
            className="inline-flex items-center rounded-lg border border-white/10 bg-white/[0.04] p-0.5"
            role="group"
            aria-label="Frame step controls"
          >
            <button
              type="button"
              onClick={() => onStepFrame(-1)}
              title="Step back 1 frame (,)"
              aria-label="Step back 1 frame"
              className="min-w-[44px] min-h-[44px] sm:min-w-[38px] sm:min-h-[32px] px-2 rounded-md font-mono text-[11px] font-semibold text-zinc-200 hover:text-white hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
            >
              -1F
            </button>
            <button
              type="button"
              onClick={() => onStepFrame(1)}
              title="Step forward 1 frame (.)"
              aria-label="Step forward 1 frame"
              className="min-w-[44px] min-h-[44px] sm:min-w-[38px] sm:min-h-[32px] px-2 rounded-md font-mono text-[11px] font-semibold text-zinc-200 hover:text-white hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
            >
              +1F
            </button>
          </div>

          <div
            className="inline-flex items-center rounded-lg border border-white/10 bg-white/[0.04] p-0.5"
            role="group"
            aria-label="Playback speed"
          >
            {VIDEO_PLAYBACK_RATES.map((rate) => {
              const active = playbackRate === rate;
              return (
                <button
                  key={rate}
                  type="button"
                  onClick={() => onSetPlaybackRate(rate)}
                  aria-pressed={active}
                  title={rate === 0.5 ? "0.5× slow motion (S)" : `${rate}× playback speed`}
                  className={cn(
                    "min-h-[44px] sm:min-h-[32px] px-2 rounded-md font-mono text-[11px] tabular-nums transition-colors cursor-pointer whitespace-nowrap",
                    active
                      ? "bg-white text-zinc-950 font-bold"
                      : "text-zinc-300 hover:text-white hover:bg-white/10",
                  )}
                >
                  {rate}×
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
