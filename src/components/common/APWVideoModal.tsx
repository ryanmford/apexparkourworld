import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  Play,
  RotateCcw,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useAppStore } from "../../store/useAppStore";
import { useModalBehavior, useModalHistoryEntry } from "../../hooks/useModalBehavior";
import { useSwipeSheet } from "../../hooks/useSwipeSheet";
import {
  cn,
  copyTextWithFallback,
  formatMediaTimestamp,
  isSafeHttpUrl,
  resolveVideoEmbed,
  resolveVideoThumbnailUrl,
} from "../../lib/apw-utils";

const FRAME_STEP_SECONDS = 1 / 30;
const PLAYBACK_RATES = [0.25, 0.5, 1, 1.5] as const;
const YOUTUBE_POSTMESSAGE_ORIGINS = new Set([
  "https://www.youtube-nocookie.com",
  "https://www.youtube.com",
]);

function detectEmbeddedCrossOriginFrame(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (window.self === window.top) return false;
    void window.top?.location.origin;
    return false;
  } catch {
    return true;
  }
}

function buildTimestampedUrl(rawUrl: string, seconds: number): string {
  const wholeSeconds = Math.max(0, Math.floor(seconds));
  try {
    const parsed = new URL(rawUrl);
    if (wholeSeconds > 0) {
      parsed.searchParams.set("t", `${wholeSeconds}s`);
    } else {
      parsed.searchParams.delete("t");
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

function buildYoutubeJsApiEmbedSrc(rawSrc: string): string {
  try {
    const parsed = new URL(rawSrc);
    parsed.searchParams.set("enablejsapi", "1");
    if (typeof window !== "undefined" && /^https?:\/\//i.test(window.location?.origin || "")) {
      parsed.searchParams.set("origin", window.location.origin);
    }
    return parsed.toString();
  } catch {
    return rawSrc;
  }
}

export const APWVideoModal: React.FC = () => {
  const url = useAppStore((s) => s.playingVideoUrl);
  const title = useAppStore((s) => s.playingVideoTitle);
  const closeVideo = useAppStore((s) => s.closeVideo);
  const [isFrameLoaded, setIsFrameLoaded] = useState(false);
  const [frameTimedOut, setFrameTimedOut] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [forceInlinePreview, setForceInlinePreview] = useState(false);
  const [replayNonce, setReplayNonce] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<(typeof PLAYBACK_RATES)[number]>(1);
  const [loopA, setLoopA] = useState<number | null>(null);
  const [loopB, setLoopB] = useState<number | null>(null);
  const [copiedTimestamp, setCopiedTimestamp] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);
  const [isAuditOpen, setIsAuditOpen] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth >= 640 : true,
  );
  const [isEmbeddedFrame] = useState<boolean>(() => detectEmbeddedCrossOriginFrame());

  const titleId = useId();
  const modalHistoryId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const youtubeDurationRef = useRef<number>(Number.POSITIVE_INFINITY);
  const youtubePlayerStateRef = useRef<number>(-1);
  const ytHandshakeTimerRef = useRef<number | null>(null);

  const safeUrl = isSafeHttpUrl(url) ? url : null;
  const isOpen = Boolean(safeUrl);
  const embed = safeUrl ? resolveVideoEmbed(safeUrl) : null;
  const embedKind = embed?.kind;
  const embedSrc = embed?.src;
  const isYoutubeIframe = embedKind === "iframe" && embed?.provider === "youtube";

  const activeIframeSrc = useMemo(() => {
    if (!embedSrc) return "";
    return isYoutubeIframe ? buildYoutubeJsApiEmbedSrc(embedSrc) : embedSrc;
  }, [embedSrc, isYoutubeIframe]);

  const resolveYoutubeTargetOrigin = useCallback((src: string): string | null => {
    try {
      const parsedOrigin = new URL(src).origin;
      return YOUTUBE_POSTMESSAGE_ORIGINS.has(parsedOrigin) ? parsedOrigin : null;
    } catch {
      return null;
    }
  }, []);

  const postYoutubeCommand = useCallback(
    (func: string, args: unknown[] = []) => {
      const iframe = iframeRef.current;
      if (!iframe?.contentWindow) return;
      const targetOrigin = resolveYoutubeTargetOrigin(iframe.src);
      if (!targetOrigin) return;
      iframe.contentWindow.postMessage(
        JSON.stringify({ event: "command", func, args }),
        targetOrigin,
      );
    },
    [resolveYoutubeTargetOrigin],
  );

  const sendYoutubeListeningHandshake = useCallback(() => {
    const iframe = iframeRef.current;
    if (!iframe?.contentWindow) return;
    const targetOrigin = resolveYoutubeTargetOrigin(iframe.src);
    if (!targetOrigin) return;
    iframe.contentWindow.postMessage(
      JSON.stringify({ event: "listening", id: 1, channel: "widget" }),
      targetOrigin,
    );
    postYoutubeCommand("addEventListener", ["onReady"]);
    postYoutubeCommand("addEventListener", ["onStateChange"]);
  }, [postYoutubeCommand, resolveYoutubeTargetOrigin]);

  const handleClose = useCallback(() => {
    closeVideo();
  }, [closeVideo]);

  useModalBehavior(isOpen, handleClose, dialogRef);
  useModalHistoryEntry(isOpen, modalHistoryId, closeVideo, { kind: "video" });

  const swipeHandlers = useSwipeSheet({
    panelRef: dialogRef,
    backdropRef,
    enabled: isOpen,
    maxWidthPx: 768,
    dismissDistancePx: 90,
    dismissVelocityPxPerMs: 0.45,
    onDismiss: handleClose,
  });

  useEffect(() => {
    setReplayNonce(0);
    setCurrentTime(embed?.startSeconds ?? 0);
    setPlaybackRate(1);
    setLoopA(null);
    setLoopB(null);
    setCopiedTimestamp(false);
    setCopiedLink(false);
    setPosterFailed(false);
    setForceInlinePreview(false);
    youtubeDurationRef.current = Number.POSITIVE_INFINITY;
    youtubePlayerStateRef.current = -1;
  }, [safeUrl, embedSrc, embed?.startSeconds]);

  useEffect(() => {
    return () => {
      if (ytHandshakeTimerRef.current !== null) {
        window.clearTimeout(ytHandshakeTimerRef.current);
      }
    };
  }, []);

  // Listen to YouTube IFrame JS API telemetry for currentTime, duration, playbackRate, and A/B loop enforcement
  useEffect(() => {
    if (!isOpen || !isYoutubeIframe || typeof window === "undefined") return;

    const onMessage = (e: MessageEvent) => {
      if (!YOUTUBE_POSTMESSAGE_ORIGINS.has(e.origin)) return;
      if (iframeRef.current?.contentWindow && e.source !== iframeRef.current.contentWindow) {
        return;
      }
      if (typeof e.data !== "string" || !e.data.startsWith("{")) return;

      try {
        const parsed = JSON.parse(e.data) as {
          event?: string;
          info?: {
            currentTime?: number;
            duration?: number;
            playbackRate?: number;
            playerState?: number;
          };
        };

        if (parsed.event === "infoDelivery" && parsed.info) {
          const { info } = parsed;
          if (typeof info.duration === "number" && Number.isFinite(info.duration) && info.duration > 0) {
            youtubeDurationRef.current = info.duration;
          }
          if (typeof info.playerState === "number") {
            youtubePlayerStateRef.current = info.playerState;
          }
          if (
            typeof info.playbackRate === "number" &&
            (info.playbackRate === 0.25 ||
              info.playbackRate === 0.5 ||
              info.playbackRate === 1 ||
              info.playbackRate === 1.5)
          ) {
            setPlaybackRate(info.playbackRate);
          }
          if (typeof info.currentTime === "number" && Number.isFinite(info.currentTime)) {
            const t = Math.max(0, info.currentTime);
            if (loopA !== null && loopB !== null && loopB > loopA && t >= loopB) {
              postYoutubeCommand("seekTo", [loopA, true]);
              postYoutubeCommand("playVideo");
              setCurrentTime(loopA);
              return;
            }
            setCurrentTime(t);
          }
        }
      } catch {
        // Ignore malformed cross-origin messages
      }
    };

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [isOpen, isYoutubeIframe, loopA, loopB, postYoutubeCommand]);

  useEffect(() => {
    if (!copiedTimestamp) return;
    const timer = window.setTimeout(() => setCopiedTimestamp(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copiedTimestamp]);

  useEffect(() => {
    if (!copiedLink) return;
    const timer = window.setTimeout(() => setCopiedLink(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copiedLink]);

  const stepVideoFrame = useCallback(
    (direction: -1 | 1) => {
      if (embedKind === "video") {
        const video = videoRef.current;
        if (!video) return;
        video.pause();
        const maxTime =
          Number.isFinite(video.duration) && video.duration > 0
            ? video.duration
            : Number.POSITIVE_INFINITY;
        const next = Math.max(
          0,
          Math.min(maxTime, video.currentTime + direction * FRAME_STEP_SECONDS),
        );
        video.currentTime = next;
        setCurrentTime(next);
        return;
      }

      if (isYoutubeIframe) {
        postYoutubeCommand("pauseVideo");
        const maxTime = youtubeDurationRef.current;
        const next = Math.max(
          0,
          Math.min(maxTime, currentTime + direction * FRAME_STEP_SECONDS),
        );
        postYoutubeCommand("seekTo", [next, true]);
        setCurrentTime(next);
      }
    },
    [currentTime, embedKind, isYoutubeIframe, postYoutubeCommand],
  );

  const handleSetPlaybackRate = useCallback(
    (rate: (typeof PLAYBACK_RATES)[number]) => {
      setPlaybackRate(rate);
      if (embedKind === "video" && videoRef.current) {
        videoRef.current.playbackRate = rate;
      } else if (isYoutubeIframe) {
        postYoutubeCommand("setPlaybackRate", [rate]);
      }
    },
    [embedKind, isYoutubeIframe, postYoutubeCommand],
  );

  const handleSetLoopA = useCallback(() => {
    const t =
      embedKind === "video" && videoRef.current ? videoRef.current.currentTime : currentTime;
    setLoopA(t);
    setLoopB((prevB) => (prevB !== null && t >= prevB - 0.05 ? null : prevB));
  }, [currentTime, embedKind]);

  const handleSetLoopB = useCallback(() => {
    const video = embedKind === "video" ? videoRef.current : null;
    const t = video ? video.currentTime : currentTime;
    const baseA = loopA ?? embed?.startSeconds ?? 0;
    if (t <= baseA + 0.05) return;
    if (loopA === null) {
      setLoopA(baseA);
    }
    setLoopB(t);
    if (video) {
      video.currentTime = baseA;
      setCurrentTime(baseA);
      void video.play().catch(() => {});
    } else if (isYoutubeIframe) {
      postYoutubeCommand("seekTo", [baseA, true]);
      postYoutubeCommand("playVideo");
      setCurrentTime(baseA);
    }
  }, [currentTime, embed?.startSeconds, embedKind, isYoutubeIframe, loopA, postYoutubeCommand]);

  const handleClearLoop = useCallback(() => {
    setLoopA(null);
    setLoopB(null);
  }, []);

  const handleReplayMedia = useCallback(() => {
    const target = loopA ?? embed?.startSeconds ?? 0;
    if (embedKind === "video") {
      const video = videoRef.current;
      if (!video) return;
      video.currentTime = target;
      setCurrentTime(target);
      void video.play().catch(() => {});
      return;
    }
    if (isYoutubeIframe) {
      postYoutubeCommand("seekTo", [target, true]);
      postYoutubeCommand("playVideo");
      setCurrentTime(target);
      return;
    }
    setReplayNonce((n) => n + 1);
  }, [embed?.startSeconds, embedKind, isYoutubeIframe, loopA, postYoutubeCommand]);

  const handleCopyTimestampLink = useCallback(
    async (seconds: number) => {
      if (!safeUrl) return;
      const targetUrl = buildTimestampedUrl(safeUrl, seconds);
      const ok = await copyTextWithFallback(targetUrl);
      if (ok) setCopiedTimestamp(true);
    },
    [safeUrl],
  );

  const handleCopySourceLink = useCallback(async () => {
    if (!safeUrl) return;
    const ok = await copyTextWithFallback(safeUrl);
    if (ok) setCopiedLink(true);
  }, [safeUrl]);

  const canUseAuditControls =
    Boolean(safeUrl) && ((embedKind === "video" && !videoError) || isYoutubeIframe);

  useEffect(() => {
    if (!canUseAuditControls) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === ",") {
        e.preventDefault();
        stepVideoFrame(-1);
      } else if (e.key === ".") {
        e.preventDefault();
        stepVideoFrame(1);
      } else if (e.key === "[") {
        e.preventDefault();
        handleSetLoopA();
      } else if (e.key === "]") {
        e.preventDefault();
        handleSetLoopB();
      } else if (e.key === "\\") {
        e.preventDefault();
        handleClearLoop();
      } else if (
        e.key === " " &&
        (!target ||
          (target.tagName !== "BUTTON" &&
            target.tagName !== "A" &&
            target.tagName !== "VIDEO" &&
            target.tagName !== "IFRAME"))
      ) {
        if (embedKind === "video") {
          const video = videoRef.current;
          if (!video) return;
          e.preventDefault();
          if (video.paused) {
            void video.play().catch(() => {});
          } else {
            video.pause();
          }
        } else if (isYoutubeIframe) {
          e.preventDefault();
          if (youtubePlayerStateRef.current === 1) {
            postYoutubeCommand("pauseVideo");
          } else {
            postYoutubeCommand("playVideo");
          }
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    canUseAuditControls,
    embedKind,
    handleClearLoop,
    handleSetLoopA,
    handleSetLoopB,
    isYoutubeIframe,
    postYoutubeCommand,
    stepVideoFrame,
  ]);

  useEffect(() => {
    setIsFrameLoaded(false);
    setFrameTimedOut(false);
    setVideoError(false);
    if (!safeUrl || embedKind !== "iframe" || !embedSrc) return;
    const timer = window.setTimeout(() => {
      setFrameTimedOut(true);
    }, 7000);
    return () => window.clearTimeout(timer);
  }, [safeUrl, embedKind, embedSrc, replayNonce]);

  if (!safeUrl) return null;

  const isPortrait = embed?.layout === "portrait";
  const isInstagram = embed?.provider === "instagram";
  const isDriveFile = embed?.provider === "gdrive-file";
  const isDriveFolder = embed?.provider === "gdrive-folder";
  const isDriveBlockedInFrame =
    (isDriveFile || isDriveFolder) && isEmbeddedFrame && !forceInlinePreview;
  const rawPosterUrl = resolveVideoThumbnailUrl(safeUrl, "lg");
  const posterUrl = rawPosterUrl && !posterFailed ? rawPosterUrl : null;
  const hasActiveLoop = loopA !== null && loopB !== null && loopB > loopA;
  const hasAuditModifier = hasActiveLoop || playbackRate !== 1 || loopA !== null;

  const renderAuditControlBar = () => (
    <div className="border-t border-white/10 bg-zinc-950 text-[11px] text-zinc-300 shrink-0">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className="font-mono text-xs font-bold tabular-nums text-white px-2 py-1 rounded-md bg-white/[0.07]"
            aria-label="Current video timestamp"
          >
            {currentTime.toFixed(2)}s
          </span>
          <button
            type="button"
            onClick={handleReplayMedia}
            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[32px] px-2.5 rounded-lg font-mono tabular-nums text-zinc-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3 h-3 text-zinc-400 shrink-0" aria-hidden="true" />
            <span>
              {hasActiveLoop
                ? `Loop ${loopA.toFixed(1)}–${loopB.toFixed(1)}s`
                : embed?.startSeconds !== undefined
                  ? `Replay ${formatMediaTimestamp(embed.startSeconds)}`
                  : "Replay"}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              void handleCopyTimestampLink(currentTime);
            }}
            title="Copy video link at current timestamp"
            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[32px] px-2.5 rounded-lg font-mono tabular-nums text-zinc-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
          >
            {copiedTimestamp ? (
              <>
                <Check className="w-3 h-3 text-emerald-400 shrink-0" aria-hidden="true" />
                <span className="text-emerald-400 font-semibold">Copied</span>
              </>
            ) : (
              <>
                <Link2 className="w-3 h-3 text-zinc-400 shrink-0" aria-hidden="true" />
                <span>Copy @ {formatMediaTimestamp(Math.floor(currentTime))}</span>
              </>
            )}
          </button>
        </div>

        {/* Mobile Audit Bay Toggle (keeps <640px clean while keeping frame-step/loop/speed 1 tap away) */}
        <button
          type="button"
          onClick={() => setIsAuditOpen((prev) => !prev)}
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
              onClick={handleSetLoopA}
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
              onClick={handleSetLoopB}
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
                onClick={handleClearLoop}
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
              onClick={() => stepVideoFrame(-1)}
              title="Step back 1 frame (,)"
              aria-label="Step back 1 frame"
              className="min-w-[44px] min-h-[44px] sm:min-w-[38px] sm:min-h-[32px] px-2 rounded-md font-mono text-[11px] font-semibold text-zinc-200 hover:text-white hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
            >
              -1F
            </button>
            <button
              type="button"
              onClick={() => stepVideoFrame(1)}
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
            {PLAYBACK_RATES.map((rate) => {
              const active = playbackRate === rate;
              return (
                <button
                  key={rate}
                  type="button"
                  onClick={() => handleSetPlaybackRate(rate)}
                  aria-pressed={active}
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

  const renderExternalPosterStage = (providerLabel: string) => (
    <a
      href={safeUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Watch ${title || "verified clip"} on ${providerLabel}`}
      className="group relative block w-full aspect-video rounded-xl overflow-hidden border border-white/12 bg-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
    >
      {posterUrl ? (
        <img
          src={posterUrl}
          alt={title || `${providerLabel} video preview`}
          loading="eager"
          referrerPolicy="no-referrer"
          onError={() => setPosterFailed(true)}
          className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
        />
      ) : (
        <div
          className="w-full h-full bg-gradient-to-br from-zinc-900 via-zinc-950 to-black"
          aria-hidden="true"
        />
      )}
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/15"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-0 flex items-center justify-center"
        aria-hidden="true"
      >
        <span className="w-14 h-14 rounded-full bg-black/70 border border-white/25 text-white flex items-center justify-center shadow-xl transition-transform duration-150 group-hover:scale-105">
          <Play className="w-5 h-5 fill-current translate-x-[1px]" />
        </span>
      </div>
      <div className="pointer-events-none absolute inset-x-3.5 bottom-3 flex items-center justify-between gap-2 text-xs text-zinc-200">
        <span className="font-medium truncate">{title || "Verified video proof"}</span>
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/15 text-[11px] font-semibold text-white shrink-0">
          <span>{providerLabel}</span>
          <ExternalLink className="w-3 h-3" />
        </span>
      </div>
    </a>
  );

  const modalNode = (
    <div
      className="fixed inset-0 z-[260] flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        ref={backdropRef}
        onClick={handleClose}
        className="apw-backdrop-in absolute inset-0 touch-none bg-black/85 sm:bg-black/80 sm:backdrop-blur-sm"
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        {...swipeHandlers}
        className={cn(
          "apw-sheet-in relative w-full rounded-t-2xl sm:rounded-2xl border border-white/15 bg-zinc-950 text-white shadow-2xl overflow-hidden flex flex-col max-h-[92dvh] pb-[var(--safe-bottom)] sm:pb-0 outline-none",
          isPortrait
            ? "max-w-[420px]"
            : isInstagram
              ? "max-w-lg"
              : "max-w-3xl",
        )}
      >
        <div data-swipe-handle="true" className="shrink-0 touch-none">
          <div className="sm:hidden flex justify-center pt-2.5 pb-1" aria-hidden="true">
            <div className="w-10 h-1 rounded-full bg-zinc-700" />
          </div>
          <div className="flex items-center justify-between gap-2.5 px-4 sm:px-5 py-2.5 border-b border-white/10">
            <div className="min-w-0">
              <h2 id={titleId} className="font-display text-sm font-bold truncate">
                {title || "Video Proof"}
              </h2>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open original video source in new tab"
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/15 text-zinc-100 transition-colors whitespace-nowrap"
              >
                <span className="sm:hidden">Source</span>
                <span className="hidden sm:inline">Open source</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              </a>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close video proof"
                className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>

        {embed ? (
          embed.kind === "video" ? (
            videoError ? (
              <div className="p-8 sm:p-10 text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-white/10 mx-auto flex items-center justify-center text-zinc-200">
                  <Play className="w-5 h-5" />
                </div>
                <p className="text-sm text-zinc-300 max-w-md mx-auto">
                  This video could not play inline. Open the original proof directly in a new tab.
                </p>
                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 transition-colors whitespace-nowrap"
                >
                  <span>Open original video</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
              </div>
            ) : (
              <>
                <div className="w-full bg-black flex items-center justify-center">
                  <video
                    ref={videoRef}
                    key={embed.src}
                    src={embed.src}
                    controls
                    autoPlay
                    playsInline
                    onLoadedMetadata={(e) => {
                      e.currentTarget.playbackRate = playbackRate;
                      setCurrentTime(e.currentTarget.currentTime);
                    }}
                    onTimeUpdate={(e) => {
                      const t = e.currentTarget.currentTime;
                      if (loopA !== null && loopB !== null && loopB > loopA && t >= loopB) {
                        e.currentTarget.currentTime = loopA;
                        setCurrentTime(loopA);
                        if (e.currentTarget.paused) {
                          void e.currentTarget.play().catch(() => {});
                        }
                        return;
                      }
                      setCurrentTime(t);
                    }}
                    onRateChange={(e) => {
                      const r = e.currentTarget.playbackRate;
                      if (r === 0.25 || r === 0.5 || r === 1 || r === 1.5) {
                        setPlaybackRate(r);
                      }
                    }}
                    onError={() => setVideoError(true)}
                    className="w-full max-h-[68dvh] bg-black"
                  />
                </div>
                {renderAuditControlBar()}
              </>
            )
          ) : isInstagram ? (
            <div className="p-4 sm:p-5 space-y-4">
              {renderExternalPosterStage("Instagram")}
              <div className="space-y-1 text-center max-w-md mx-auto">
                <p className="font-display text-sm sm:text-base font-bold text-white">
                  Hosted on Instagram
                </p>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Instagram blocks inline playback inside external web apps. Open the verified clip in a new tab.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-2">
                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] w-full sm:w-auto px-5 py-2.5 rounded-xl bg-white text-zinc-950 text-xs sm:text-sm font-semibold hover:bg-zinc-200 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>Watch on Instagram</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
                <button
                  type="button"
                  onClick={() => {
                    void handleCopySourceLink();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] w-full sm:w-auto px-4 py-2.5 rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/10 text-xs font-medium text-zinc-200 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copiedLink ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-400 font-semibold">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-zinc-400" />
                      <span>Copy link</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : isDriveBlockedInFrame ? (
            <div className="p-4 sm:p-5 space-y-4">
              {renderExternalPosterStage("Google Drive")}
              <div className="space-y-1 text-center max-w-md mx-auto">
                <p className="font-display text-sm sm:text-base font-bold text-white">
                  Hosted on Google Drive
                </p>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Google Drive blocks inline playback inside embedded preview windows. Open the verified proof in a new tab to watch immediately.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row flex-wrap items-center justify-center gap-2">
                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] w-full sm:w-auto px-5 py-2.5 rounded-xl bg-white text-zinc-950 text-xs sm:text-sm font-semibold hover:bg-zinc-200 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>Open Video on Google Drive</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
                <button
                  type="button"
                  onClick={() => {
                    void handleCopySourceLink();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] w-full sm:w-auto px-4 py-2.5 rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/10 text-xs font-medium text-zinc-200 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copiedLink ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-400 font-semibold">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-zinc-400" />
                      <span>Copy link</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setForceInlinePreview(true)}
                  className="inline-flex items-center justify-center min-h-[44px] w-full sm:w-auto px-4 py-2.5 rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/10 text-xs font-medium text-zinc-200 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Try inline preview
                </button>
              </div>
            </div>
          ) : (
            <>
              <div
                className={cn(
                  "relative w-full overflow-hidden",
                  isDriveFolder ? "bg-white" : "bg-black",
                  isPortrait
                    ? "aspect-[9/16] max-h-[70dvh] mx-auto"
                    : isDriveFolder
                      ? "h-[min(70dvh,540px)]"
                      : "aspect-video",
                )}
              >
                {!isFrameLoaded && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center bg-zinc-950 text-zinc-400 z-10">
                    <Loader2 className="w-6 h-6 animate-spin" />
                    {frameTimedOut ? (
                      <div className="space-y-2.5 max-w-xs">
                        <p className="text-xs text-zinc-300">
                          Embed is taking too long or blocked by browser privacy settings.
                        </p>
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 transition-colors whitespace-nowrap"
                        >
                          <span>Open original video</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    ) : isDriveFile || isDriveFolder ? (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-white/15 bg-white/[0.08] hover:bg-white/15 text-xs font-medium text-zinc-100 transition-colors whitespace-nowrap"
                      >
                        <span>Open in Drive</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    ) : null}
                  </div>
                )}
                <iframe
                  ref={iframeRef}
                  key={`${activeIframeSrc}#${replayNonce}`}
                  src={activeIframeSrc}
                  title={title || "Video proof player"}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                  onLoad={() => {
                    setIsFrameLoaded(true);
                    if (isYoutubeIframe) {
                      sendYoutubeListeningHandshake();
                      if (ytHandshakeTimerRef.current !== null) {
                        window.clearTimeout(ytHandshakeTimerRef.current);
                      }
                      ytHandshakeTimerRef.current = window.setTimeout(() => {
                        sendYoutubeListeningHandshake();
                      }, 280);
                    }
                  }}
                  className={cn(
                    "w-full h-full border-0 transition-opacity duration-200",
                    isFrameLoaded ? "opacity-100" : "opacity-0",
                  )}
                />
              </div>

              {isYoutubeIframe ? (
                renderAuditControlBar()
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-1.5 border-t border-white/10 bg-zinc-950 text-[11px] text-zinc-400 shrink-0">
                  <div className="flex items-center gap-2">
                    {embed.startSeconds !== undefined ? (
                      <button
                        type="button"
                        onClick={handleReplayMedia}
                        aria-label={`Replay clip from ${formatMediaTimestamp(embed.startSeconds)}`}
                        className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[34px] px-2 -ml-2 font-mono tabular-nums text-zinc-200 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <RotateCcw className="w-3 h-3 text-zinc-400" />
                        <span>
                          {embed.endSeconds !== undefined
                            ? `Clip ${formatMediaTimestamp(embed.startSeconds)}–${formatMediaTimestamp(embed.endSeconds)}`
                            : `Starts at ${formatMediaTimestamp(embed.startSeconds)}`}
                        </span>
                      </button>
                    ) : (
                      <span>Blocked or not playing?</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 ml-auto">
                    <a
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[34px] px-3 rounded-lg bg-white/10 hover:bg-white/15 font-semibold text-zinc-100 hover:text-white transition-colors whitespace-nowrap"
                    >
                      <span>Open in new tab</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              )}
            </>
          )
        ) : (
          <div className="p-8 sm:p-10 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-white/10 mx-auto flex items-center justify-center text-zinc-200">
              <Play className="w-5 h-5" />
            </div>
            <p className="text-sm text-zinc-300 max-w-md mx-auto">
              This host cannot play inline inside the app. Open the verified proof directly in a new tab.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-2">
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 min-h-[44px] w-full sm:w-auto px-5 py-2.5 rounded-xl bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 transition-colors whitespace-nowrap"
              >
                <span>Watch Proof</span>
                <ExternalLink className="w-4 h-4" />
              </a>
              <button
                type="button"
                onClick={() => {
                  void handleCopySourceLink();
                }}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] w-full sm:w-auto px-4 py-2.5 rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/10 text-xs font-medium text-zinc-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-400 font-semibold">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-zinc-400" />
                    <span>Copy link</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== "undefined" && document.body
    ? createPortal(modalNode, document.body)
    : modalNode;
};
