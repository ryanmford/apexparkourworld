import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Loader2,
  Maximize2,
  Play,
  RotateCcw,
  X,
} from "lucide-react";
import { useAppStore, type VideoPlaylistItem } from "../../store/useAppStore";
import { useModalBehavior, useModalHistoryEntry } from "../../hooks/useModalBehavior";
import { useShareAction } from "../../hooks/useShareAction";
import { MOBILE_MODAL_SHEET_MAX_PX, useSwipeSheet } from "../../hooks/useSwipeSheet";
import {
  buildTimestampedVideoUrl,
  cn,
  formatMediaTimestamp,
  getCachedDriveVideoAspect,
  isInstagramUrl,
  isSafeHttpUrl,
  prefetchDriveVideoAspect,
  recordDriveVideoAspect,
  resolveExternalVideoHostMeta,
  resolveVideoEmbed,
  resolveVideoThumbnailUrl,
} from "../../lib/apw-utils";
import {
  VideoAuditToolbar,
  type VideoPlaybackRate,
} from "./VideoAuditToolbar";
import { VideoPinchZoomStage } from "./VideoPinchZoomStage";

const FRAME_STEP_SECONDS = 1 / 30;
const YT_HANDSHAKE_DELAYS_MS = [0, 180, 500, 1100, 2200] as const;
const YOUTUBE_POSTMESSAGE_ORIGINS = new Set([
  "https://www.youtube-nocookie.com",
  "https://www.youtube.com",
]);

const EMPTY_PLAYLIST: VideoPlaylistItem[] = [];

type AspectOverride = "auto" | "landscape" | "portrait";
type DriveOrientation = "unknown" | "portrait" | "landscape";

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
  const playlist = useAppStore((s) => s.playingVideoPlaylist) ?? EMPTY_PLAYLIST;
  const playlistIndex = useAppStore((s) => s.playingVideoIndex) ?? 0;
  const selectVideoIndex = useAppStore((s) => s.selectVideoIndex);
  const closeVideo = useAppStore((s) => s.closeVideo);

  const [isFrameLoaded, setIsFrameLoaded] = useState(false);
  const [frameTimedOut, setFrameTimedOut] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [forceInlinePreview, setForceInlinePreview] = useState(false);
  const [replayNonce, setReplayNonce] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [hasYtTelemetry, setHasYtTelemetry] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<VideoPlaybackRate>(1);
  const [loopA, setLoopA] = useState<number | null>(null);
  const [loopB, setLoopB] = useState<number | null>(null);
  const {
    status: timestampCopyStatus,
    triggerCopy: copyTimestampText,
    reset: resetTimestampCopy,
  } = useShareAction(1800);
  const {
    status: sourceLinkCopyStatus,
    triggerCopy: copySourceLinkText,
    reset: resetSourceLinkCopy,
  } = useShareAction(1800);
  const [posterFailed, setPosterFailed] = useState(false);
  const [aspectOverride, setAspectOverride] = useState<AspectOverride>("auto");
  const [driveOrientation, setDriveOrientation] = useState<DriveOrientation>("unknown");
  const [isVideoZoomed, setIsVideoZoomed] = useState(false);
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
  const currentTimeRef = useRef<number>(0);
  const lastCommittedTimeRef = useRef<number>(0);
  const stepLockUntilRef = useRef<number>(0);
  const youtubeDurationRef = useRef<number>(Number.POSITIVE_INFINITY);
  const youtubePlayerStateRef = useRef<number>(-1);
  const ytHandshakeTimersRef = useRef<number[]>([]);
  const activePlaylistChipRef = useRef<HTMLButtonElement>(null);
  const playlistTouchRef = useRef<{
    x: number;
    y: number;
    t: number;
    blocked: boolean;
  } | null>(null);

  const safeUrl = isSafeHttpUrl(url) ? url : null;
  const isOpen = Boolean(safeUrl);
  const embed = useMemo(() => (safeUrl ? resolveVideoEmbed(safeUrl) : null), [safeUrl]);
  const hostMeta = useMemo(() => resolveExternalVideoHostMeta(safeUrl), [safeUrl]);
  const embedKind = embed?.kind;
  const embedSrc = embed?.src;
  const isYoutubeIframe = embedKind === "iframe" && embed?.provider === "youtube";
  const isDriveFile = embed?.provider === "gdrive-file";
  const isDriveFolder = embed?.provider === "gdrive-folder";
  const isTikTok = embed?.provider === "tiktok";
  const isInstagram = embed?.provider === "instagram" || isInstagramUrl(safeUrl);
  const cachedDriveOrientation = safeUrl && isDriveFile ? getCachedDriveVideoAspect(safeUrl) : null;
  const resolvedDriveOrientation: DriveOrientation = cachedDriveOrientation ?? driveOrientation;

  const hasPlaylist = playlist.length > 1;
  const activePlaylistItem = hasPlaylist ? playlist[playlistIndex] ?? null : null;
  const canGoPrev = hasPlaylist && playlistIndex > 0;
  const canGoNext = hasPlaylist && playlistIndex < playlist.length - 1;

  const activeIframeSrc = useMemo(() => {
    if (!embedSrc) return "";
    return isYoutubeIframe ? buildYoutubeJsApiEmbedSrc(embedSrc) : embedSrc;
  }, [embedSrc, isYoutubeIframe]);

  const clearYoutubeHandshakeTimers = useCallback(() => {
    for (const id of ytHandshakeTimersRef.current) {
      window.clearTimeout(id);
    }
    ytHandshakeTimersRef.current = [];
  }, []);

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

  const scheduleYoutubeHandshakes = useCallback(() => {
    clearYoutubeHandshakeTimers();
    for (const delay of YT_HANDSHAKE_DELAYS_MS) {
      if (delay === 0) {
        sendYoutubeListeningHandshake();
      } else {
        const timerId = window.setTimeout(() => {
          sendYoutubeListeningHandshake();
        }, delay);
        ytHandshakeTimersRef.current.push(timerId);
      }
    }
  }, [clearYoutubeHandshakeTimers, sendYoutubeListeningHandshake]);

  const handleClose = useCallback(() => {
    closeVideo();
  }, [closeVideo]);

  useModalBehavior(isOpen, handleClose, dialogRef, { topChrome: "dark" });
  useModalHistoryEntry(isOpen, modalHistoryId, closeVideo, { kind: "video" });

  // Restrict swipe-to-dismiss to the top grab handle and lock it out while direct <video> is pinch-zoomed
  const swipeHandlers = useSwipeSheet({
    panelRef: dialogRef,
    backdropRef,
    enabled: isOpen && !isVideoZoomed,
    handleOnly: true,
    maxWidthPx: MOBILE_MODAL_SHEET_MAX_PX,
    dismissDistancePx: 90,
    dismissVelocityPxPerMs: 0.45,
    onDismiss: handleClose,
  });

  const commitCurrentTime = useCallback((nextTime: number, immediate = false) => {
    currentTimeRef.current = nextTime;
    if (immediate || Math.abs(nextTime - lastCommittedTimeRef.current) >= 0.08) {
      lastCommittedTimeRef.current = nextTime;
      setCurrentTime(nextTime);
    }
  }, []);

  // Reset per-clip playback & audit state whenever the active clip URL changes
  useEffect(() => {
    const initialTime = embed?.startSeconds ?? 0;
    setReplayNonce(0);
    commitCurrentTime(initialTime, true);
    stepLockUntilRef.current = 0;
    setHasYtTelemetry(false);
    setPlaybackRate(1);
    setLoopA(null);
    setLoopB(null);
    resetTimestampCopy();
    resetSourceLinkCopy();
    setPosterFailed(false);
    setForceInlinePreview(false);
    setAspectOverride("auto");
    setIsVideoZoomed(false);
    setDriveOrientation(
      safeUrl && isDriveFile ? (getCachedDriveVideoAspect(safeUrl) ?? "unknown") : "unknown",
    );
    youtubeDurationRef.current = Number.POSITIVE_INFINITY;
    youtubePlayerStateRef.current = -1;
    clearYoutubeHandshakeTimers();
  }, [
    safeUrl,
    isDriveFile,
    embedSrc,
    embed?.startSeconds,
    clearYoutubeHandshakeTimers,
    commitCurrentTime,
    resetTimestampCopy,
    resetSourceLinkCopy,
  ]);

  useEffect(() => {
    return () => {
      clearYoutubeHandshakeTimers();
    };
  }, [clearYoutubeHandshakeTimers]);

  // Probe Google Drive thumbnail dimensions when not already cached to auto-detect 9:16 vs 16:9
  useEffect(() => {
    if (!isOpen || !isDriveFile || !safeUrl) {
      setDriveOrientation("unknown");
      return;
    }
    const preCached = getCachedDriveVideoAspect(safeUrl);
    if (preCached) {
      setDriveOrientation(preCached);
      return;
    }
    if (typeof Image === "undefined") {
      setDriveOrientation("unknown");
      return;
    }
    const probeUrl = resolveVideoThumbnailUrl(safeUrl, "sm");
    if (!probeUrl) {
      setDriveOrientation("unknown");
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.referrerPolicy = "no-referrer";
    img.onload = () => {
      if (cancelled) return;
      const learned = recordDriveVideoAspect(safeUrl, img.naturalWidth, img.naturalHeight);
      if (learned) {
        setDriveOrientation(learned);
      }
    };
    img.onerror = () => {
      if (!cancelled) {
        setDriveOrientation("unknown");
      }
    };
    img.src = probeUrl;
    return () => {
      cancelled = true;
      img.onload = null;
      img.onerror = null;
    };
  }, [isOpen, isDriveFile, safeUrl]);

  // Speculatively warm Frame-0 aspect cache for adjacent clips in multi-clip playlists
  useEffect(() => {
    if (!isOpen || !hasPlaylist) return;
    const prevItem = playlist[playlistIndex - 1];
    const nextItem = playlist[playlistIndex + 1];
    if (prevItem?.url) prefetchDriveVideoAspect(prevItem.url);
    if (nextItem?.url) prefetchDriveVideoAspect(nextItem.url);
  }, [hasPlaylist, isOpen, playlist, playlistIndex]);

  // Keep active playlist chip scrolled into view when stepping through clips
  useEffect(() => {
    if (!hasPlaylist) return;
    activePlaylistChipRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
      inline: "center",
    });
  }, [hasPlaylist, playlistIndex]);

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

        if (parsed.event === "onReady" || parsed.event === "infoDelivery") {
          setHasYtTelemetry(true);
          clearYoutubeHandshakeTimers();
        }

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
            // Ignore stale telemetry packets right after manual -1F/+1F frame stepping
            if (performance.now() < stepLockUntilRef.current) {
              return;
            }
            if (loopA !== null && loopB !== null && loopB > loopA && t >= loopB) {
              postYoutubeCommand("seekTo", [loopA, true]);
              postYoutubeCommand("playVideo");
              commitCurrentTime(loopA, true);
              return;
            }
            commitCurrentTime(t, info.playerState !== 1);
          }
        }
      } catch {
        // Ignore malformed cross-origin messages
      }
    };

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [clearYoutubeHandshakeTimers, commitCurrentTime, isOpen, isYoutubeIframe, loopA, loopB, postYoutubeCommand]);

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
        commitCurrentTime(next, true);
        return;
      }

      if (isYoutubeIframe) {
        postYoutubeCommand("pauseVideo");
        const maxTime = youtubeDurationRef.current;
        const next = Math.max(
          0,
          Math.min(maxTime, currentTimeRef.current + direction * FRAME_STEP_SECONDS),
        );
        stepLockUntilRef.current = performance.now() + 380;
        postYoutubeCommand("seekTo", [next, true]);
        commitCurrentTime(next, true);
      }
    },
    [commitCurrentTime, embedKind, isYoutubeIframe, postYoutubeCommand],
  );

  const handleSetPlaybackRate = useCallback(
    (rate: VideoPlaybackRate) => {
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
      embedKind === "video" && videoRef.current
        ? videoRef.current.currentTime
        : currentTimeRef.current;
    setLoopA(t);
    setLoopB((prevB) => (prevB !== null && t >= prevB - 0.05 ? null : prevB));
  }, [embedKind]);

  const handleSetLoopB = useCallback(() => {
    const video = embedKind === "video" ? videoRef.current : null;
    const t = video ? video.currentTime : currentTimeRef.current;
    const baseA = loopA ?? embed?.startSeconds ?? 0;
    if (t <= baseA + 0.05) return;
    if (loopA === null) {
      setLoopA(baseA);
    }
    setLoopB(t);
    if (video) {
      video.currentTime = baseA;
      commitCurrentTime(baseA, true);
      void video.play().catch(() => {});
    } else if (isYoutubeIframe) {
      stepLockUntilRef.current = performance.now() + 250;
      postYoutubeCommand("seekTo", [baseA, true]);
      postYoutubeCommand("playVideo");
      commitCurrentTime(baseA, true);
    }
  }, [commitCurrentTime, embed?.startSeconds, embedKind, isYoutubeIframe, loopA, postYoutubeCommand]);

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
      commitCurrentTime(target, true);
      void video.play().catch(() => {});
      return;
    }
    if (isYoutubeIframe) {
      stepLockUntilRef.current = performance.now() + 250;
      postYoutubeCommand("seekTo", [target, true]);
      postYoutubeCommand("playVideo");
      commitCurrentTime(target, true);
      return;
    }
    setReplayNonce((n) => n + 1);
  }, [commitCurrentTime, embed?.startSeconds, embedKind, isYoutubeIframe, loopA, postYoutubeCommand]);

  const handleCopyTimestampLink = useCallback(
    async (seconds: number) => {
      if (!safeUrl) return;
      const targetUrl = buildTimestampedVideoUrl(safeUrl, seconds);
      await copyTimestampText(targetUrl);
    },
    [copyTimestampText, safeUrl],
  );

  const handleCopySourceLink = useCallback(async () => {
    if (!safeUrl) return;
    await copySourceLinkText(safeUrl);
  }, [copySourceLinkText, safeUrl]);

  const handleTogglePlayPause = useCallback((): boolean => {
    if (embedKind === "video") {
      const video = videoRef.current;
      if (!video) return false;
      if (video.paused) {
        void video.play().catch(() => {});
      } else {
        video.pause();
      }
      return true;
    }
    if (isYoutubeIframe) {
      if (youtubePlayerStateRef.current === 1) {
        postYoutubeCommand("pauseVideo");
      } else {
        postYoutubeCommand("playVideo");
      }
      return true;
    }
    return false;
  }, [embedKind, isYoutubeIframe, postYoutubeCommand]);

  const handleCycleAspectOverride = useCallback(() => {
    setAspectOverride((prev) => {
      if (prev === "auto") {
        // Flip directly to the opposite orientation of auto so 1 tap has immediate visual effect
        const autoIsPortrait =
          isDriveFile ? resolvedDriveOrientation === "portrait" : embed?.layout === "portrait";
        return autoIsPortrait ? "landscape" : "portrait";
      }
      if (prev === "portrait") return "landscape";
      return "auto";
    });
  }, [embed?.layout, isDriveFile, resolvedDriveOrientation]);

  const canUseAuditControls =
    Boolean(safeUrl) && ((embedKind === "video" && !videoError) || isYoutubeIframe);
  const canReplayInline =
    Boolean(safeUrl) &&
    Boolean(embed) &&
    !isInstagram &&
    !(isDriveFolder && isEmbeddedFrame && !forceInlinePreview);

  const handleStageTouchStart = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (!hasPlaylist || isVideoZoomed || e.touches.length !== 1) {
        playlistTouchRef.current = null;
        return;
      }
      const target = e.target as HTMLElement | null;
      const blocked = Boolean(
        target?.closest(
          '[data-no-swipe="true"], [data-swipe-handle="true"], button, a, input, select, textarea',
        ),
      );
      const t0 = e.touches[0];
      playlistTouchRef.current = {
        x: t0.clientX,
        y: t0.clientY,
        t: Date.now(),
        blocked,
      };
    },
    [hasPlaylist, isVideoZoomed],
  );

  const handleStageTouchMove = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (!playlistTouchRef.current) return;
      if (isVideoZoomed || e.touches.length > 1) {
        playlistTouchRef.current.blocked = true;
      }
    },
    [isVideoZoomed],
  );

  const handleStageTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      const start = playlistTouchRef.current;
      playlistTouchRef.current = null;
      if (!start || start.blocked || !hasPlaylist || isVideoZoomed) return;
      const changed = e.changedTouches[0];
      if (!changed) return;
      const dt = Date.now() - start.t;
      const dx = changed.clientX - start.x;
      const dy = changed.clientY - start.y;
      if (dt > 650 || Math.abs(dx) < 56 || Math.abs(dx) <= Math.abs(dy) * 1.5) return;
      if (dx < 0 && canGoNext) {
        selectVideoIndex(playlistIndex + 1);
      } else if (dx > 0 && canGoPrev) {
        selectVideoIndex(playlistIndex - 1);
      }
    },
    [canGoNext, canGoPrev, hasPlaylist, isVideoZoomed, playlistIndex, selectVideoIndex],
  );

  // Keyboard shortcuts: audit frame-stepping/loop, K play/pause, S 0.5x slow-mo, R replay, + playlist Prev/Next
  useEffect(() => {
    if (!isOpen) return;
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

      if (hasPlaylist && (!target || (target.tagName !== "VIDEO" && target.tagName !== "IFRAME"))) {
        if (e.key === "ArrowLeft" && canGoPrev) {
          e.preventDefault();
          selectVideoIndex(playlistIndex - 1);
          return;
        }
        if (e.key === "ArrowRight" && canGoNext) {
          e.preventDefault();
          selectVideoIndex(playlistIndex + 1);
          return;
        }
      }

      const lowerKey = e.key.toLowerCase();
      if (lowerKey === "r" && canReplayInline) {
        e.preventDefault();
        handleReplayMedia();
        return;
      }

      if (!canUseAuditControls) return;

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
      } else if (lowerKey === "s") {
        e.preventDefault();
        handleSetPlaybackRate(playbackRate === 0.5 ? 1 : 0.5);
      } else if (lowerKey === "k") {
        if (handleTogglePlayPause()) {
          e.preventDefault();
        }
      } else if (
        e.key === " " &&
        (!target ||
          (target.tagName !== "BUTTON" &&
            target.tagName !== "A" &&
            target.tagName !== "VIDEO" &&
            target.tagName !== "IFRAME"))
      ) {
        if (handleTogglePlayPause()) {
          e.preventDefault();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    canGoNext,
    canGoPrev,
    canReplayInline,
    canUseAuditControls,
    handleClearLoop,
    handleReplayMedia,
    handleSetLoopA,
    handleSetLoopB,
    handleSetPlaybackRate,
    handleTogglePlayPause,
    hasPlaylist,
    isOpen,
    playbackRate,
    playlistIndex,
    selectVideoIndex,
    stepVideoFrame,
  ]);

  useEffect(() => {
    setIsFrameLoaded(false);
    setFrameTimedOut(false);
    setVideoError(false);
    setHasYtTelemetry(false);
    if (!safeUrl || embedKind !== "iframe" || !embedSrc) return;
    const timer = window.setTimeout(() => {
      setFrameTimedOut(true);
    }, 7000);
    return () => window.clearTimeout(timer);
  }, [safeUrl, embedKind, embedSrc, replayNonce]);

  if (!safeUrl) return null;

  const isDriveBlockedInFrame =
    isDriveFolder && isEmbeddedFrame && !forceInlinePreview;

  const effectiveIsPortrait =
    aspectOverride === "portrait"
      ? true
      : aspectOverride === "landscape"
        ? false
        : isDriveFile
          ? resolvedDriveOrientation === "portrait"
          : embed?.layout === "portrait";

  const canToggleOrientation =
    Boolean(embed) &&
    !isInstagram &&
    !isDriveFolder &&
    !isDriveBlockedInFrame &&
    !isTikTok &&
    embed?.kind === "iframe";

  const rawPosterUrl = resolveVideoThumbnailUrl(safeUrl, "lg");
  const posterUrl = rawPosterUrl && !posterFailed ? rawPosterUrl : null;

  const aspectToggleLabel =
    aspectOverride === "auto"
      ? effectiveIsPortrait
        ? "9:16"
        : "16:9"
      : aspectOverride === "portrait"
        ? "9:16"
        : "16:9";

  const renderOrientationToggleButton = () =>
    canToggleOrientation ? (
      <button
        type="button"
        onClick={handleCycleAspectOverride}
        title="Switch video frame between 16:9 landscape and 9:16 portrait"
        aria-label={`Switch frame aspect ratio (currently ${aspectToggleLabel})`}
        className={cn(
          "inline-flex items-center gap-1 min-h-[44px] sm:min-h-[32px] px-2.5 rounded-lg font-mono text-[11px] tabular-nums transition-colors cursor-pointer whitespace-nowrap",
          aspectOverride !== "auto"
            ? "bg-white/15 text-white font-semibold"
            : "text-zinc-300 hover:text-white hover:bg-white/10",
        )}
      >
        <Maximize2 className="w-3 h-3 text-zinc-400 shrink-0" aria-hidden="true" />
        <span>{aspectToggleLabel}</span>
      </button>
    ) : null;

  const renderAuditControlBar = () => (
    <VideoAuditToolbar
      currentTime={currentTime}
      isYoutubeIframe={isYoutubeIframe}
      hasYtTelemetry={hasYtTelemetry}
      startSeconds={embed?.startSeconds}
      loopA={loopA}
      loopB={loopB}
      playbackRate={playbackRate}
      timestampCopyStatus={timestampCopyStatus}
      isAuditOpen={isAuditOpen}
      onToggleAuditOpen={() => setIsAuditOpen((prev) => !prev)}
      onReplay={handleReplayMedia}
      onCopyTimestamp={() => {
        void handleCopyTimestampLink(currentTime);
      }}
      onSetLoopA={handleSetLoopA}
      onSetLoopB={handleSetLoopB}
      onClearLoop={handleClearLoop}
      onStepFrame={stepVideoFrame}
      onSetPlaybackRate={handleSetPlaybackRate}
      orientationToggle={renderOrientationToggleButton()}
    />
  );

  const renderExternalPosterStage = (providerLabel: string, slideIndex?: number) => (
    <a
      href={safeUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Open ${title || "verified proof"} on ${providerLabel}`}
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
          <span>{slideIndex ? `${providerLabel} · Slide ${slideIndex}` : providerLabel}</span>
          <ArrowUpRight className="w-3 h-3" />
        </span>
      </div>
    </a>
  );

  const renderExternalHostCard = (options: {
    headline: string;
    description: string;
    ctaLabel: string;
    providerLabel: string;
    slideIndex?: number;
    allowInlineOverride?: boolean;
  }) => (
    <div className="my-auto sm:my-0 flex-initial min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
      {renderExternalPosterStage(options.providerLabel, options.slideIndex)}
      <div className="space-y-1 text-center max-w-md mx-auto">
        <p className="font-display text-sm sm:text-base font-bold text-white">
          {options.headline}
        </p>
        <p className="text-xs text-zinc-400 leading-relaxed">{options.description}</p>
      </div>
      <div className="flex flex-col sm:flex-row flex-wrap items-center justify-center gap-2">
        <a
          href={safeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-2 min-h-[44px] w-full sm:w-auto px-5 py-2.5 rounded-xl bg-white text-zinc-950 text-xs sm:text-sm font-semibold hover:bg-zinc-200 transition-colors cursor-pointer whitespace-nowrap"
        >
          <span>{options.ctaLabel}</span>
          <ArrowUpRight className="w-4 h-4" />
        </a>
        <button
          type="button"
          onClick={() => {
            void handleCopySourceLink();
          }}
          className="inline-flex items-center justify-center gap-1.5 min-h-[44px] w-full sm:w-auto px-4 py-2.5 rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/10 text-xs font-medium text-zinc-200 transition-colors cursor-pointer whitespace-nowrap"
        >
          {sourceLinkCopyStatus === "copied" || sourceLinkCopyStatus === "shared" ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-emerald-400 font-semibold">Copied</span>
            </>
          ) : sourceLinkCopyStatus === "failed" ? (
            <span className="text-red-400 font-semibold">Copy failed</span>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 text-zinc-400" />
              <span>Copy link</span>
            </>
          )}
        </button>
        {options.allowInlineOverride && (
          <button
            type="button"
            onClick={() => setForceInlinePreview(true)}
            className="inline-flex items-center justify-center min-h-[44px] w-full sm:w-auto px-4 py-2.5 rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/10 text-xs font-medium text-zinc-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            Try inline preview
          </button>
        )}
      </div>
    </div>
  );

  const renderPlaylistBar = () => {
    if (!hasPlaylist) return null;
    const showQuickChips = playlist.length <= 12;
    return (
      <div
        className="border-t border-white/10 bg-zinc-950/95 px-2.5 sm:px-4 py-1.5 shrink-0"
        aria-label="Clip playlist navigation"
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!canGoPrev}
            onClick={() => selectVideoIndex(playlistIndex - 1)}
            aria-label="Previous clip"
            className={cn(
              "inline-flex items-center justify-center gap-1 min-w-[44px] min-h-[44px] sm:min-h-[34px] px-2.5 rounded-lg border text-xs font-semibold transition-colors shrink-0",
              canGoPrev
                ? "border-white/15 bg-white/[0.06] text-white hover:bg-white/12 cursor-pointer"
                : "border-white/[0.06] bg-white/[0.02] text-zinc-600 cursor-not-allowed",
            )}
          >
            <ChevronLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Prev</span>
          </button>

          {showQuickChips ? (
            <div className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto overflow-y-hidden no-scrollbar py-0.5">
              {playlist.map((item, idx) => {
                const isActive = idx === playlistIndex;
                const chipLabel = item.badge || item.subtitle || item.title;
                return (
                  <button
                    key={`${item.url}-${idx}`}
                    ref={isActive ? activePlaylistChipRef : undefined}
                    type="button"
                    onClick={() => selectVideoIndex(idx)}
                    aria-current={isActive ? "true" : undefined}
                    className={cn(
                      "inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[32px] px-2.5 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border",
                      isActive
                        ? "bg-white text-zinc-950 border-white font-semibold"
                        : "bg-white/[0.04] text-zinc-300 border-white/10 hover:bg-white/10 hover:text-white",
                    )}
                  >
                    <span className="font-mono tabular-nums text-[10px] opacity-70">
                      {idx + 1}
                    </span>
                    <span className="max-w-[140px] truncate">{chipLabel}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex-1 min-w-0 text-center px-2">
              <p className="font-mono text-[11px] font-semibold tabular-nums text-zinc-300 truncate">
                Clip {playlistIndex + 1} / {playlist.length}
                {activePlaylistItem?.subtitle ? ` · ${activePlaylistItem.subtitle}` : ""}
              </p>
            </div>
          )}

          <button
            type="button"
            disabled={!canGoNext}
            onClick={() => selectVideoIndex(playlistIndex + 1)}
            aria-label="Next clip"
            className={cn(
              "inline-flex items-center justify-center gap-1 min-w-[44px] min-h-[44px] sm:min-h-[34px] px-2.5 rounded-lg border text-xs font-semibold transition-colors shrink-0",
              canGoNext
                ? "border-white/15 bg-white/[0.06] text-white hover:bg-white/12 cursor-pointer"
                : "border-white/[0.06] bg-white/[0.02] text-zinc-600 cursor-not-allowed",
            )}
          >
            <span className="hidden sm:inline">Next</span>
            <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  };

  const iframeStageClass = isDriveFolder
    ? "h-[min(74dvh,580px)] bg-white"
    : isTikTok
      ? "h-[min(640px,74dvh)] min-h-[min(380px,56dvh)] bg-black"
      : isDriveFile
        ? effectiveIsPortrait
          ? "h-[min(640px,74dvh)] min-h-[min(360px,56dvh)] bg-black"
          : "aspect-video min-h-[min(300px,54dvh)] sm:min-h-[min(380px,62dvh)] bg-black"
        : effectiveIsPortrait
          ? "aspect-[9/16] max-h-[76dvh] bg-black"
          : "aspect-video bg-black";

  const modalWidthClass = isTikTok
    ? "sm:max-w-[380px]"
    : effectiveIsPortrait
      ? "sm:max-w-[420px]"
      : isInstagram || (!embed && !isDriveBlockedInFrame)
        ? "sm:max-w-lg"
        : "sm:max-w-4xl";

  const externalFallbackHeadline =
    hostMeta.kind === "document"
      ? `Opens in ${hostMeta.providerLabel}`
      : `Hosted on ${hostMeta.providerLabel}`;
  const externalFallbackDescription =
    hostMeta.provider === "skool"
      ? "Skool community posts require an active Skool session and cannot play inline. Open the post in a new tab."
      : hostMeta.provider === "icloud"
        ? "iCloud Drive links block embedded playback in external web apps. Open the clip directly in a new tab."
        : hostMeta.kind === "document"
          ? `${hostMeta.providerLabel} files open in a dedicated viewer tab so you can read and scroll cleanly.`
          : hostMeta.provider === "tiktok"
            ? "Short TikTok links redirect inside TikTok. Open the clip directly in a new tab."
            : `${hostMeta.providerLabel} does not allow inline playback here. Open the verified proof directly in a new tab.`;
  const externalFallbackCta =
    hostMeta.kind === "document"
      ? `Open ${hostMeta.providerLabel}`
      : hostMeta.provider === "external"
        ? "Watch Proof"
        : `Open on ${hostMeta.providerLabel}`;

  const modalNode = (
    <div
      data-apw-no-page-zoom="true"
      className="fixed inset-0 z-[260] flex items-stretch sm:items-center justify-center p-0 sm:p-4 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        ref={backdropRef}
        onClick={handleClose}
        className="apw-backdrop-in absolute inset-0 touch-none bg-[#030303] sm:bg-black/80 sm:backdrop-blur-sm"
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        {...swipeHandlers}
        className={cn(
          "apw-sheet-in relative w-full h-[100dvh] max-h-[100dvh] sm:h-auto sm:max-h-[94dvh] rounded-none sm:rounded-2xl border-0 sm:border sm:border-white/15 bg-[#030303] sm:bg-zinc-950 text-white [color-scheme:dark] shadow-2xl overflow-hidden flex flex-col pt-[max(0.5rem,calc(var(--safe-top)+0.25rem))] sm:pt-0 pb-[var(--safe-bottom)] sm:pb-0 outline-none",
          modalWidthClass,
        )}
      >
        <div data-swipe-handle="true" className="shrink-0 touch-none">
          <div className="sm:hidden flex justify-center pt-2 pb-0.5" aria-hidden="true">
            <div className="w-10 h-1 rounded-full bg-zinc-700" />
          </div>
          <div className="flex items-center justify-between gap-2.5 px-3.5 sm:px-4 py-2 border-b border-white/10">
            <div className="min-w-0">
              <h2 id={titleId} className="font-display text-sm font-bold truncate">
                {title || "Video Proof"}
              </h2>
              <div className="flex items-center gap-1.5 mt-0.5 text-[10px] font-mono uppercase tracking-[0.12em] text-zinc-400 min-w-0 overflow-hidden">
                <span className="truncate">{hostMeta.providerLabel}</span>
                {hostMeta.slideIndex && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-zinc-200 font-semibold">
                      Slide {hostMeta.slideIndex}
                    </span>
                  </>
                )}
                {hasPlaylist && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums text-zinc-300">
                      {playlistIndex + 1}/{playlist.length}
                    </span>
                  </>
                )}
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {!isYoutubeIframe && renderOrientationToggleButton()}
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Open original source on ${hostMeta.providerLabel} in new tab`}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/15 text-zinc-100 transition-colors whitespace-nowrap"
              >
                <span className="sm:hidden">Source</span>
                <span className="hidden sm:inline">Open source</span>
                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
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
              <div className="my-auto sm:my-0 p-8 sm:p-10 text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-white/10 mx-auto flex items-center justify-center text-zinc-200">
                  <Play className="w-5 h-5" />
                </div>
                <p className="text-sm text-zinc-300 max-w-md mx-auto">
                  This video could not play inline. Retry or open the original proof directly in a new tab.
                </p>
                <div className="flex flex-col sm:flex-row items-center justify-center gap-2">
                  <a
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] w-full sm:w-auto px-5 py-2.5 rounded-xl bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 transition-colors whitespace-nowrap"
                  >
                    <span>Open original video</span>
                    <ArrowUpRight className="w-4 h-4" />
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setVideoError(false);
                      setReplayNonce((n) => n + 1);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] w-full sm:w-auto px-4 py-2.5 rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/10 text-xs font-medium text-zinc-200 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Retry inline</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div
                  data-testid="video-playlist-swipe-stage"
                  onTouchStart={handleStageTouchStart}
                  onTouchMove={handleStageTouchMove}
                  onTouchEnd={handleStageTouchEnd}
                  onTouchCancel={() => {
                    playlistTouchRef.current = null;
                  }}
                  className="my-auto sm:my-0 flex-initial min-h-0 w-full flex flex-col overflow-hidden"
                >
                  <VideoPinchZoomStage
                    resetKey={`${embed.src}#${replayNonce}`}
                    onZoomChange={setIsVideoZoomed}
                    passthroughSingleFingerAt1x={hasPlaylist}
                    className="flex-initial min-h-0 w-full bg-black flex items-center justify-center overflow-hidden"
                  >
                  <video
                    ref={videoRef}
                    key={`${embed.src}#${replayNonce}`}
                    src={embed.src}
                    controls
                    autoPlay
                    playsInline
                    preload="metadata"
                    onLoadedMetadata={(e) => {
                      e.currentTarget.playbackRate = playbackRate;
                      if (
                        embed.startSeconds !== undefined &&
                        embed.startSeconds > 0 &&
                        e.currentTarget.currentTime < 0.5
                      ) {
                        e.currentTarget.currentTime = embed.startSeconds;
                      }
                      commitCurrentTime(e.currentTarget.currentTime, true);
                    }}
                    onPause={(e) => commitCurrentTime(e.currentTarget.currentTime, true)}
                    onSeeked={(e) => commitCurrentTime(e.currentTarget.currentTime, true)}
                    onTimeUpdate={(e) => {
                      const t = e.currentTarget.currentTime;
                      if (loopA !== null && loopB !== null && loopB > loopA && t >= loopB) {
                        e.currentTarget.currentTime = loopA;
                        commitCurrentTime(loopA, true);
                        if (e.currentTarget.paused) {
                          void e.currentTarget.play().catch(() => {});
                        }
                        return;
                      }
                      commitCurrentTime(t, e.currentTarget.paused);
                    }}
                    onRateChange={(e) => {
                      const r = e.currentTarget.playbackRate;
                      if (r === 0.25 || r === 0.5 || r === 1 || r === 1.5) {
                        setPlaybackRate(r);
                      }
                    }}
                    onError={() => setVideoError(true)}
                    className="w-full max-h-[76dvh] h-full object-contain bg-black"
                  />
                  </VideoPinchZoomStage>
                </div>
                {renderAuditControlBar()}
              </>
            )
          ) : isInstagram ? (
            renderExternalHostCard({
              headline: "Hosted on Instagram",
              description: hostMeta.slideIndex
                ? `Instagram blocks inline playback inside external web apps. Open slide ${hostMeta.slideIndex} in a new tab.`
                : "Instagram blocks inline playback inside external web apps. Open the verified clip in a new tab.",
              ctaLabel: "Watch on Instagram",
              providerLabel: "Instagram",
              slideIndex: hostMeta.slideIndex,
            })
          ) : isDriveBlockedInFrame ? (
            renderExternalHostCard({
              headline: "Hosted on Google Drive",
              description:
                "Google Drive blocks inline playback inside embedded preview windows. Open the verified proof in a new tab to watch immediately.",
              ctaLabel: "Open Video on Google Drive",
              providerLabel: "Google Drive",
              allowInlineOverride: true,
            })
          ) : (
            <>
              <div
                data-testid="video-playlist-swipe-stage"
                onTouchStart={handleStageTouchStart}
                onTouchMove={handleStageTouchMove}
                onTouchEnd={handleStageTouchEnd}
                onTouchCancel={() => {
                  playlistTouchRef.current = null;
                }}
                className={cn(
                  "my-auto sm:my-0 relative flex-initial min-h-0 w-full overflow-hidden",
                  iframeStageClass,
                )}
              >
                {!isFrameLoaded && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center bg-zinc-950 text-zinc-400 z-10">
                    {isDriveFile && posterUrl && (
                      <img
                        src={posterUrl}
                        alt=""
                        aria-hidden="true"
                        referrerPolicy="no-referrer"
                        onLoad={(e) => {
                          const learned = recordDriveVideoAspect(
                            safeUrl,
                            e.currentTarget.naturalWidth,
                            e.currentTarget.naturalHeight,
                          );
                          if (learned) setDriveOrientation(learned);
                        }}
                        onError={() => setPosterFailed(true)}
                        className="absolute inset-0 w-full h-full object-contain opacity-30 pointer-events-none"
                      />
                    )}
                    <div className="relative z-10 flex flex-col items-center gap-3">
                      <Loader2 className="w-6 h-6 animate-spin text-white" />
                      {frameTimedOut ? (
                        <div className="space-y-2.5 max-w-xs">
                          <p className="text-xs text-zinc-200">
                            Embed is taking too long or blocked by browser privacy settings.
                          </p>
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 transition-colors whitespace-nowrap"
                          >
                            <span>Open original video</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      ) : isDriveFile || isDriveFolder ? (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-white/15 bg-black/70 hover:bg-black/85 text-xs font-medium text-zinc-100 transition-colors whitespace-nowrap"
                        >
                          <span>Open in Drive</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </a>
                      ) : null}
                    </div>
                  </div>
                )}
                <iframe
                  ref={iframeRef}
                  key={`${activeIframeSrc}#${replayNonce}`}
                  src={activeIframeSrc}
                  title={title || "Video proof player"}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                  {...(isDriveFile || isDriveFolder
                    ? ({ credentialless: "" } as Record<string, string>)
                    : {})}
                  onLoad={() => {
                    setIsFrameLoaded(true);
                    if (isYoutubeIframe) {
                      scheduleYoutubeHandshakes();
                    }
                  }}
                  className={cn(
                    "absolute inset-0 w-full h-full border-0 transition-opacity duration-200",
                    isFrameLoaded ? "opacity-100" : "opacity-0",
                  )}
                />
              </div>

              {isYoutubeIframe ? (
                renderAuditControlBar()
              ) : embed.startSeconds !== undefined ? (
                <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-1 border-t border-white/10 bg-zinc-950 text-[11px] text-zinc-400 shrink-0">
                  <button
                    type="button"
                    onClick={handleReplayMedia}
                    aria-label={`Replay clip from ${formatMediaTimestamp(embed.startSeconds)}`}
                    className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[32px] px-2 -ml-1 font-mono tabular-nums text-zinc-200 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3 h-3 text-zinc-400" />
                    <span>
                      {embed.endSeconds !== undefined
                        ? `Clip ${formatMediaTimestamp(embed.startSeconds)}–${formatMediaTimestamp(embed.endSeconds)}`
                        : `Replay from ${formatMediaTimestamp(embed.startSeconds)}`}
                    </span>
                  </button>
                </div>
              ) : null}
            </>
          )
        ) : isInstagram ? (
          renderExternalHostCard({
            headline: "Hosted on Instagram",
            description: hostMeta.slideIndex
              ? `Instagram blocks inline playback inside external web apps. Open slide ${hostMeta.slideIndex} in a new tab.`
              : "Instagram blocks inline playback inside external web apps. Open the verified clip in a new tab.",
            ctaLabel: "Watch on Instagram",
            providerLabel: "Instagram",
            slideIndex: hostMeta.slideIndex,
          })
        ) : (
          renderExternalHostCard({
            headline: externalFallbackHeadline,
            description: externalFallbackDescription,
            ctaLabel: externalFallbackCta,
            providerLabel: hostMeta.providerLabel,
          })
        )}

        {renderPlaylistBar()}
      </div>
    </div>
  );

  return typeof document !== "undefined" && document.body
    ? createPortal(modalNode, document.body)
    : modalNode;
};
