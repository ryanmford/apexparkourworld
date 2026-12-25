import React, { useMemo, useState } from "react";
import { Play } from "lucide-react";
import { cn } from "../../../lib/cn";
import { preloadRouteChunk } from "../../../lib/route-preload";
import { recordDriveVideoAspect, resolveVideoThumbnailUrl } from "../../../lib/video-embeds";

interface ProofButtonProps {
  onClick: () => void;
  videoUrl?: string | null;
  label?: string;
  className?: string;
}

export const PROOF_SLOT_CLASS = "w-[86px] shrink-0 flex items-center justify-end";

export const ProofButton: React.FC<ProofButtonProps> = ({
  onClick,
  videoUrl,
  label = "Proof",
  className,
}) => {
  const posterUrl = useMemo(
    () => (videoUrl ? resolveVideoThumbnailUrl(videoUrl, "sm") : null),
    [videoUrl],
  );
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const activePoster = posterUrl && failedUrl !== posterUrl ? posterUrl : null;

  return (
    <button
      type="button"
      onMouseEnter={() => preloadRouteChunk("video")}
      onFocus={() => preloadRouteChunk("video")}
      onClick={onClick}
      className={cn(
        "group inline-flex items-center justify-center gap-1.5 w-[86px] min-h-[44px] px-2 rounded-lg bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer shrink-0",
        className,
      )}
    >
      {activePoster ? (
        <span
          className="relative w-6 h-4 rounded-[4px] overflow-hidden bg-zinc-800 shrink-0 inline-flex items-center justify-center"
          aria-hidden="true"
        >
          <img
            key={activePoster}
            src={activePoster}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={(e) => {
              recordDriveVideoAspect(
                videoUrl,
                e.currentTarget.naturalWidth,
                e.currentTarget.naturalHeight,
              );
            }}
            onError={() => setFailedUrl(activePoster)}
            className="w-full h-full object-cover"
          />
          <span className="pointer-events-none absolute inset-0 bg-black/30 flex items-center justify-center">
            <Play className="w-2 h-2 text-white fill-current translate-x-[0.5px]" />
          </span>
        </span>
      ) : (
        <Play className="w-3 h-3 shrink-0" aria-hidden="true" />
      )}
      <span>{label}</span>
    </button>
  );
};

export const ProofSlotSpacer: React.FC = () => (
  <span className="w-[86px] shrink-0" aria-hidden="true" />
);

export const DetailSkeletonRows: React.FC<{ count?: number }> = ({ count = 4 }) => (
  <div className="space-y-2.5 animate-pulse" aria-busy="true" aria-label="Loading profile details">
    {Array.from({ length: count }).map((_, idx) => (
      <div
        key={idx}
        className="h-12 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-100 dark:bg-zinc-900/60"
      />
    ))}
  </div>
);
