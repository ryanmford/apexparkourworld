import React, { useEffect, useRef, useState } from "react";
import { ExternalLink, Loader2, Play, X } from "lucide-react";
import { useAppStore } from "../../store/useAppStore";
import { useModalBehavior } from "../../hooks/useModalBehavior";
import { cn, isSafeHttpUrl, resolveVideoEmbed } from "../../lib/apw-utils";

export const APWVideoModal: React.FC = () => {
  const url = useAppStore((s) => s.playingVideoUrl);
  const title = useAppStore((s) => s.playingVideoTitle);
  const closeVideo = useAppStore((s) => s.closeVideo);
  const [isFrameLoaded, setIsFrameLoaded] = useState(false);
  const [frameTimedOut, setFrameTimedOut] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  const safeUrl = isSafeHttpUrl(url) ? url : null;
  const embed = safeUrl ? resolveVideoEmbed(safeUrl) : null;

  useModalBehavior(Boolean(safeUrl), closeVideo, dialogRef);

  useEffect(() => {
    setIsFrameLoaded(false);
    setFrameTimedOut(false);
    setVideoError(false);
    if (!safeUrl || !embed || embed.kind !== "iframe") return;
    const timer = window.setTimeout(() => {
      setFrameTimedOut(true);
    }, 7000);
    return () => window.clearTimeout(timer);
  }, [safeUrl, embed?.kind, embed?.src]);

  if (!safeUrl) return null;

  const isPortrait = embed?.layout === "portrait";
  const isInstagram = embed?.provider === "instagram";
  const isDriveFolder = embed?.provider === "gdrive-folder";

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title || "Video Proof"}
    >
      <div
        onClick={closeVideo}
        className="apw-backdrop-in absolute inset-0 bg-black/80 backdrop-blur-sm"
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "apw-dialog-in relative w-full rounded-2xl border border-white/15 bg-zinc-950 text-white shadow-2xl overflow-hidden flex flex-col max-h-[92dvh] outline-none",
          isPortrait
            ? "max-w-[420px]"
            : isInstagram
              ? "max-w-[460px]"
              : "max-w-3xl",
        )}
      >
        <div className="flex items-center justify-between gap-2.5 px-4 sm:px-5 py-2.5 border-b border-white/10 shrink-0">
          <div className="min-w-0">
            <p className="font-display text-sm font-bold truncate">
              {title || "Video Proof"}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <a
              href={safeUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open original video source in new tab"
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/15 text-zinc-100 transition-colors"
            >
              <span className="sm:hidden">Source</span>
              <span className="hidden sm:inline">Open source</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              onClick={closeVideo}
              aria-label="Close video proof"
              className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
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
                  className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-white text-zinc-950 font-display text-xs font-bold uppercase tracking-wider hover:bg-zinc-200 transition-colors"
                >
                  <span>Open original video</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
              </div>
            ) : (
              <div className="w-full bg-black flex items-center justify-center">
                <video
                  key={embed.src}
                  src={embed.src}
                  controls
                  autoPlay
                  playsInline
                  onError={() => setVideoError(true)}
                  className="w-full max-h-[78dvh] bg-black"
                />
              </div>
            )
          ) : (
            <>
              <div
                className={cn(
                  "relative w-full overflow-hidden",
                  isInstagram || isDriveFolder ? "bg-white" : "bg-black",
                  isPortrait
                    ? "aspect-[9/16] max-h-[74dvh] mx-auto"
                    : isInstagram
                      ? "h-[min(74dvh,620px)]"
                      : isDriveFolder
                        ? "h-[min(70dvh,540px)]"
                        : "aspect-video",
                )}
              >
                {!isFrameLoaded && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center bg-zinc-950 text-zinc-400 z-10">
                    <Loader2 className="w-6 h-6 animate-spin" />
                    {frameTimedOut && (
                      <div className="space-y-2.5 max-w-xs">
                        <p className="text-xs text-zinc-300">
                          Embed is taking too long or blocked by browser privacy settings.
                        </p>
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-white text-zinc-950 font-display text-xs font-bold uppercase tracking-wider hover:bg-zinc-200 transition-colors"
                        >
                          <span>Open original video</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    )}
                  </div>
                )}
                <iframe
                  key={embed.src}
                  src={embed.src}
                  title={title || "Video proof player"}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                  onLoad={() => setIsFrameLoaded(true)}
                  className={cn(
                    "w-full h-full border-0 transition-opacity duration-200",
                    isFrameLoaded ? "opacity-100" : "opacity-0",
                  )}
                />
              </div>
              <div className="flex items-center justify-between gap-2 px-4 py-1.5 border-t border-white/10 bg-zinc-950 text-[11px] text-zinc-400 shrink-0">
                <span>Blocked or not playing?</span>
                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 min-h-[36px] px-2 font-medium text-zinc-200 hover:text-white transition-colors"
                >
                  <span>Open in new tab</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </>
          )
        ) : (
          <div className="p-8 sm:p-10 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-white/10 mx-auto flex items-center justify-center text-blue-400">
              <Play className="w-5 h-5" />
            </div>
            <p className="text-sm text-zinc-300 max-w-md mx-auto">
              This host cannot play inline inside the app. Open the verified proof directly in a new tab.
            </p>
            <a
              href={safeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-white text-zinc-950 font-display text-xs font-bold uppercase tracking-wider hover:bg-zinc-200 transition-colors"
            >
              <span>Watch Proof</span>
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>
        )}
      </div>
    </div>
  );
};
