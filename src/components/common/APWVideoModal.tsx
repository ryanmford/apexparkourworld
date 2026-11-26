import React, { useEffect, useState } from "react";
import { ExternalLink, Loader2, Play, X } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { useAppStore } from "../../store/useAppStore";
import { cn, isSafeHttpUrl, resolveVideoEmbed } from "../../lib/apw-utils";

export const APWVideoModal: React.FC = () => {
  const url = useAppStore((s) => s.playingVideoUrl);
  const title = useAppStore((s) => s.playingVideoTitle);
  const closeVideo = useAppStore((s) => s.closeVideo);
  const [isFrameLoaded, setIsFrameLoaded] = useState(false);

  useEffect(() => {
    setIsFrameLoaded(false);
    if (!url) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeVideo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [url, closeVideo]);

  const safeUrl = isSafeHttpUrl(url) ? url : null;
  const embed = safeUrl ? resolveVideoEmbed(safeUrl) : null;

  const isPortrait = embed?.layout === "portrait";
  const isInstagram = embed?.provider === "instagram";
  const isDriveFolder = embed?.provider === "gdrive-folder";

  return (
    <AnimatePresence>
      {safeUrl && (
        <div
          className="fixed inset-0 z-[150] flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={title || "Video Proof"}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeVideo}
            className="absolute inset-0 bg-black/80 backdrop-blur-sm"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.16 }}
            onClick={(e) => e.stopPropagation()}
            className={cn(
              "relative w-full rounded-2xl border border-white/15 bg-zinc-950 text-white shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]",
              isPortrait
                ? "max-w-[420px]"
                : isInstagram
                  ? "max-w-[460px]"
                  : "max-w-3xl",
            )}
          >
            <div className="flex items-center justify-between gap-2.5 px-4 sm:px-5 py-3 border-b border-white/10 shrink-0">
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
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 sm:px-3 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/15 text-zinc-100 transition-colors"
                >
                  <span className="hidden sm:inline">Open source</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <button
                  type="button"
                  onClick={closeVideo}
                  aria-label="Close video proof"
                  className="min-w-[38px] min-h-[38px] rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {embed ? (
              embed.kind === "video" ? (
                <div className="w-full bg-black flex items-center justify-center">
                  <video
                    key={embed.src}
                    src={embed.src}
                    controls
                    autoPlay
                    playsInline
                    className="w-full max-h-[78dvh] bg-black"
                  />
                </div>
              ) : (
                <div
                  className={cn(
                    "relative w-full overflow-hidden",
                    isInstagram || isDriveFolder ? "bg-white" : "bg-black",
                    isPortrait
                      ? "aspect-[9/16] max-h-[78dvh] mx-auto"
                      : isInstagram
                        ? "h-[min(78dvh,640px)]"
                        : isDriveFolder
                          ? "h-[min(74dvh,560px)]"
                          : "aspect-video",
                  )}
                >
                  {!isFrameLoaded && (
                    <div
                      className={cn(
                        "absolute inset-0 flex items-center justify-center pointer-events-none",
                        isInstagram || isDriveFolder
                          ? "bg-zinc-950 text-zinc-400"
                          : "bg-black text-zinc-400",
                      )}
                    >
                      <Loader2 className="w-6 h-6 animate-spin" />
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
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
