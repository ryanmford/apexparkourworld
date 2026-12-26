import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Circle,
  Eye,
  ListChecks,
  ListPlus,
  Navigation,
  Play,
  X,
} from "lucide-react";
import {
  cn,
  formatEntityFlags,
  isSafeHttpUrl,
  prefetchDriveVideoAspect,
  recordDriveVideoAspect,
  resolveVideoThumbnailUrl,
} from "../../../lib/apw-utils";
import { preloadRouteChunk } from "../../../lib/route-preload";
import { prefetchAthleteDetail } from "../../../hooks/useAPWData";
import { useSwipeSheet } from "../../../hooks/useSwipeSheet";
import type { OpenVideoOptions } from "../../../store/useAppStore";
import {
  MAX_SESSION_QUEUE_SPOTS,
  useSessionQueueStore,
} from "../../../store/useSessionQueueStore";
import type { Athlete, SpotRecord } from "../../../types";
import {
  buildSpotVideoPlaylist,
  buildStreetViewPanoUrl,
  formatCourseLength,
  formatDistance,
  resolveSpotPreviewVideo,
} from "./map-utils";

interface SpotPreviewCardProps {
  spot: SpotRecord;
  bySlug?: Record<string, Athlete>;
  pinnedAthlete: Athlete | null;
  isCleared: boolean;
  clearerCount: number;
  distanceKm?: number;
  onExpand: () => void;
  onOpenVideo?: (url: string, title: string, options?: OpenVideoOptions) => void;
  onClose: () => void;
}

export const SpotPreviewCard: React.FC<SpotPreviewCardProps> = ({
  spot,
  bySlug,
  pinnedAthlete,
  isCleared,
  clearerCount,
  distanceKm,
  onExpand,
  onOpenVideo,
  onClose,
}) => {
  const panelRef = useRef<HTMLElement>(null);
  const [failedPosterUrl, setFailedPosterUrl] = useState<string | null>(null);
  const isQueued = useSessionQueueStore((s) => s.spotIds.includes(spot.id));
  const queueFull = useSessionQueueStore(
    (s) => !s.spotIds.includes(spot.id) && s.spotIds.length >= MAX_SESSION_QUEUE_SPOTS,
  );
  const toggleQueueSpot = useSessionQueueStore((s) => s.toggleSpot);

  const swipeHandlers = useSwipeSheet({
    panelRef,
    enabled: true,
    maxWidthPx: 768,
    dismissDistancePx: 72,
    dismissVelocityPxPerMs: 0.4,
    onDismiss: onClose,
  });

  const mapsUrl =
    spot.googleMapsUrl && isSafeHttpUrl(spot.googleMapsUrl)
      ? spot.googleMapsUrl
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
          `${spot.lat},${spot.lng}`,
        )}`;
  const streetViewUrl = buildStreetViewPanoUrl(spot.lat, spot.lng);

  const previewVideo = useMemo(() => resolveSpotPreviewVideo(spot), [spot]);
  const spotPlaylist = useMemo(() => buildSpotVideoPlaylist(spot, bySlug), [bySlug, spot]);
  const posterUrl = useMemo(() => {
    if (!previewVideo) return null;
    const resolved = resolveVideoThumbnailUrl(previewVideo.url);
    return resolved && resolved !== failedPosterUrl ? resolved : null;
  }, [failedPosterUrl, previewVideo]);

  useEffect(() => {
    if (previewVideo?.url) {
      prefetchDriveVideoAspect(previewVideo.url);
    }
    const primarySlug = spot.leadSlugs?.[0] || spot.firstClear?.athleteSlug;
    if (primarySlug) {
      prefetchAthleteDetail(primarySlug);
    }
  }, [previewVideo?.url, spot.firstClear?.athleteSlug, spot.id, spot.leadSlugs]);

  const locationLabel =
    [spot.city, spot.state, spot.country].filter(Boolean).join(", ") ||
    "Location on record";
  const displayFlags = formatEntityFlags(spot.flag);

  return (
    <aside
      ref={panelRef}
      data-apw-no-page-zoom="true"
      aria-label={`${spot.name} spot preview`}
      {...swipeHandlers}
      className={cn(
        "apw-sheet-in transform-gpu backface-hidden md:hidden fixed inset-x-3 bottom-[calc(5.25rem+var(--safe-bottom))] z-50",
        "rounded-2xl border border-zinc-200 dark:border-white/12",
        "bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-2xl shadow-black/25 dark:shadow-black/75",
        "px-3.5 pt-2 pb-3.5 space-y-3",
      )}
    >
      <div
        data-swipe-handle="true"
        className="flex justify-center pb-0.5 touch-none"
        aria-hidden="true"
      >
        <span className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
      </div>

      <div className="flex items-start justify-between gap-2.5">
        {previewVideo && onOpenVideo && (
          <button
            type="button"
            onMouseEnter={() => preloadRouteChunk("video")}
            onFocus={() => preloadRouteChunk("video")}
            onClick={() => {
              const initialIndex = Math.max(
                0,
                spotPlaylist.findIndex((item) => item.url === previewVideo.url),
              );
              onOpenVideo(
                previewVideo.url,
                `${spot.name} — ${previewVideo.label}`,
                spotPlaylist.length > 1
                  ? { playlist: spotPlaylist, initialIndex }
                  : undefined,
              );
            }}
            aria-label={`Play ${previewVideo.label.toLowerCase()} video for ${spot.name}`}
            className="group relative w-[84px] h-[52px] mt-0.5 rounded-xl overflow-hidden border border-zinc-200 dark:border-white/12 bg-zinc-950 shrink-0 cursor-pointer"
          >
            {posterUrl ? (
              <img
                src={posterUrl}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
                onLoad={(e) =>
                  recordDriveVideoAspect(
                    previewVideo.url,
                    e.currentTarget.naturalWidth,
                    e.currentTarget.naturalHeight,
                  )
                }
                onError={() => setFailedPosterUrl(posterUrl)}
                className="w-full h-full object-cover"
              />
            ) : (
              <span
                className="block w-full h-full bg-gradient-to-br from-zinc-900 via-zinc-950 to-black"
                aria-hidden="true"
              />
            )}
            <span
              className="absolute inset-0 bg-black/30 flex items-center justify-center"
              aria-hidden="true"
            >
              <span className="w-6 h-6 rounded-full bg-black/70 border border-white/25 text-white flex items-center justify-center">
                <Play className="w-2.5 h-2.5 fill-current translate-x-[0.5px]" />
              </span>
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={onExpand}
          className="flex-1 min-w-0 min-h-[44px] text-left space-y-1 cursor-pointer group"
        >
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-semibold">
            <span
              className={cn(
                "inline-flex items-center gap-1.5",
                spot.track === "speed"
                  ? "text-orange-600 dark:text-orange-400"
                  : "text-blue-600 dark:text-blue-400",
              )}
            >
              <span
                className={cn(
                  "w-2 h-2 rounded-full shrink-0",
                  spot.track === "speed" ? "bg-[#f4792f]" : "bg-blue-500",
                )}
                aria-hidden="true"
              />
              <span>{spot.track === "speed" ? "Speed Course" : "Skill Challenge"}</span>
            </span>

            {pinnedAthlete && (
              <>
                <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">
                  ·
                </span>
                {isCleared ? (
                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Cleared</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-zinc-500 dark:text-zinc-400">
                    <Circle className="w-3 h-3" aria-hidden="true" />
                    <span>Uncleared</span>
                  </span>
                )}
              </>
            )}
          </div>

          <h2 className="font-display text-base font-bold tracking-tight text-zinc-950 dark:text-white leading-snug truncate group-hover:underline">
            {spot.name}
          </h2>

          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-zinc-600 dark:text-zinc-400">
            {displayFlags && (
              <span className="emoji-font leading-none">{displayFlags}</span>
            )}
            <span className="truncate max-w-[170px]">{locationLabel}</span>
            {typeof distanceKm === "number" && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                  {formatDistance(distanceKm)}
                </span>
              </>
            )}
            {clearerCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {clearerCount} cleared
                </span>
              </>
            )}
            {spot.lengthMeters ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {formatCourseLength(spot.lengthMeters)}
                </span>
              </>
            ) : null}
          </div>
        </button>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close spot preview"
          className="min-w-[44px] min-h-[44px] -mr-1.5 rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-[1.25fr_1fr_auto_auto] gap-1.5">
        <button
          type="button"
          onClick={onExpand}
          className="min-h-[44px] px-2.5 min-[390px]:px-3 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold inline-flex items-center justify-center hover:opacity-90 active:scale-[0.98] transition-[opacity,transform] duration-150 cursor-pointer whitespace-nowrap"
        >
          Inspect
        </button>

        <button
          type="button"
          aria-disabled={queueFull}
          onClick={() => toggleQueueSpot(spot.id)}
          aria-pressed={isQueued}
          title={
            queueFull
              ? `Session queue limit (${MAX_SESSION_QUEUE_SPOTS} spots) reached`
              : isQueued
                ? "Remove from session queue"
                : "Add to session queue"
          }
          className={cn(
            "min-h-[44px] px-2 min-[390px]:px-2.5 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1 min-[390px]:gap-1.5 transition-colors whitespace-nowrap cursor-pointer",
            queueFull
              ? "border-zinc-200 dark:border-white/10 bg-zinc-50/50 dark:bg-zinc-900/40 text-zinc-400 dark:text-zinc-600"
              : isQueued
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold"
                : "border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-white/10 text-zinc-800 dark:text-zinc-200",
          )}
        >
          {isQueued ? (
            <>
              <ListChecks className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Queued</span>
            </>
          ) : (
            <>
              <ListPlus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Queue</span>
            </>
          )}
        </button>

        <a
          href={mapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open ${spot.name} in Google Maps`}
          title="Google Maps"
          className="min-h-[44px] px-2 min-[390px]:px-2.5 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-white/10 text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
        >
          <Navigation className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Maps</span>
        </a>

        {streetViewUrl && (
          <a
            href={streetViewUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open Street View 360° at ${spot.name}`}
            title="Street View 360°"
            className="min-w-[44px] min-h-[44px] px-2 min-[390px]:px-2.5 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-white/10 text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
          >
            <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden min-[380px]:inline">360°</span>
          </a>
        )}
      </div>
    </aside>
  );
};
