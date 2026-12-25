import React, { useMemo, useState } from "react";
import { Play } from "lucide-react";
import { cn } from "../../lib/cn";
import { preloadRouteChunk } from "../../lib/route-preload";
import { recordDriveVideoAspect, resolveVideoThumbnailUrl } from "../../lib/video-embeds";

export interface APWVideoThumbProps {
  videoUrl?: string | null;
  onClick: () => void;
  ariaLabel: string;
  title?: string;
  className?: string;
}

/**
 * Shared locked-geometry video proof thumbnail button (`>= 44x44` hitbox, zero backdrop-blur).
 * Renders a crisp 16:9 micro-poster for YouTube/Drive/Instagram clips with instant monochrome
 * play-frame fallback when unavailable or blocked, keyed on `videoUrl` so posters never bleed across rows.
 */
export const APWVideoThumb: React.FC<APWVideoThumbProps> = ({
  videoUrl,
  onClick,
  ariaLabel,
  title = "Watch verified video proof",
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
      title={title}
      aria-label={ariaLabel}
      className={cn(
        "group min-w-[44px] min-h-[44px] rounded-xl inline-flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-white",
        className,
      )}
    >
      <span className="relative w-12 h-8 rounded-lg overflow-hidden border border-zinc-200 dark:border-white/15 bg-zinc-900 inline-flex items-center justify-center shrink-0">
        {activePoster ? (
          <>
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
              className="w-full h-full object-cover transition-transform duration-150 group-hover:scale-105"
            />
            <span
              className="pointer-events-none absolute inset-0 bg-black/35 group-hover:bg-black/20 transition-colors flex items-center justify-center"
              aria-hidden="true"
            >
              <Play className="w-3 h-3 text-white fill-current translate-x-[0.5px]" />
            </span>
          </>
        ) : (
          <span
            className="w-full h-full bg-zinc-100 dark:bg-zinc-900 group-hover:bg-zinc-200/80 dark:group-hover:bg-white/10 text-zinc-700 dark:text-zinc-200 transition-colors flex items-center justify-center"
            aria-hidden="true"
          >
            <Play className="w-3.5 h-3.5 fill-current translate-x-[0.5px]" />
          </span>
        )}
      </span>
    </button>
  );
};
