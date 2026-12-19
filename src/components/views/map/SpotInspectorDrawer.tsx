import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Copy,
  Download,
  Eye,
  ListChecks,
  ListPlus,
  Navigation,
  Play,
  Plus,
  Share,
  User,
  Users,
  X,
} from "lucide-react";
import {
  buildSisterSpotUrl,
  cn,
  copyTextWithFallback,
  doesRunMatchSpot,
  formatEntityFlags,
  getNextLevelTarget,
  hasAthleteClearedSpot,
  isSafeHttpUrl,
  resolveVideoThumbnailUrl,
  shareOrCopyUrl,
} from "../../../lib/apw-utils";
import { resolveAthleteLookup } from "../../../lib/apw-meta";
import {
  cancelPrefetchAthleteDetail,
  prefetchAthleteDetail,
} from "../../../hooks/useAPWData";
import { preloadRouteChunk } from "../../../lib/route-preload";
import { useSwipeSheet } from "../../../hooks/useSwipeSheet";
import {
  useAppStore,
  type OpenVideoOptions,
  type VideoPlaylistItem,
} from "../../../store/useAppStore";
import { MAX_SESSION_QUEUE_SPOTS, useSessionQueueStore } from "../../../store/useSessionQueueStore";
import { LevelMark } from "../../common/LevelMark";
import { CompactPromoFooter } from "../../common/CompactPromoFooter";
import type { Athlete, ProfileSection, SpotRecord, ThemeMode } from "../../../types";
import {
  buildSpotShareUrl,
  buildStreetViewPanoUrl,
  formatCourseLength,
  formatDistance,
} from "./map-utils";

const StoryCardPreviewModal = lazy(() =>
  import("../../inspector/passport/StoryCardPreviewModal").then((m) => ({
    default: m.StoryCardPreviewModal,
  })),
);

interface SpotInspectorDrawerProps {
  spot: SpotRecord;
  collidingSpotKeys: Set<string>;
  theme: ThemeMode;
  bySlug: Record<string, Athlete>;
  allAthletes: Athlete[];
  pinnedAthlete: Athlete | null;
  isCleared: boolean;
  distanceKm?: number;
  previousStackedSpots: SpotRecord[];
  onBackToStack: () => void;
  onClose: () => void;
  onSelectAthlete: (athlete: Athlete, preferredSection?: ProfileSection) => void;
  onOpenVideo: (url: string, title?: string, options?: OpenVideoOptions) => void;
}

const DEFAULT_CLEARERS_LIMIT = 8;

export const SpotInspectorDrawer: React.FC<SpotInspectorDrawerProps> = ({
  spot,
  collidingSpotKeys,
  theme,
  bySlug,
  allAthletes,
  pinnedAthlete,
  isCleared,
  distanceKm,
  previousStackedSpots,
  onBackToStack,
  onClose,
  onSelectAthlete,
  onOpenVideo,
}) => {
  const openSubmitModal = useAppStore((s) => s.openSubmitModal);
  const isQueued = useSessionQueueStore((s) => s.spotIds.includes(spot.id));
  const queueFull = useSessionQueueStore(
    (s) => !s.spotIds.includes(spot.id) && s.spotIds.length >= MAX_SESSION_QUEUE_SPOTS,
  );
  const toggleQueueSpot = useSessionQueueStore((s) => s.toggleSpot);
  const [copiedCoords, setCopiedCoords] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<"idle" | "copied" | "shared">("idle");
  const [showClearers, setShowClearers] = useState(false);
  const [showAllClearers, setShowAllClearers] = useState(false);
  const [activeShowcaseId, setActiveShowcaseId] = useState<string>("rules");
  const [failedPosterUrls, setFailedPosterUrls] = useState<Record<string, boolean>>({});
  const [isStoryModalOpen, setIsStoryModalOpen] = useState(false);

  const panelRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const copyCoordsTimerRef = useRef<number | null>(null);
  const copyShareTimerRef = useRef<number | null>(null);

  const swipeHandlers = useSwipeSheet({
    panelRef,
    scrollRef,
    enabled: true,
    maxWidthPx: 768,
    dismissDistancePx: 90,
    dismissVelocityPxPerMs: 0.45,
    onDismiss: onClose,
  });

  useEffect(() => {
    openerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => {
      if (openerRef.current && openerRef.current.isConnected) {
        openerRef.current.focus({ preventScroll: true });
      }
    };
  }, []);

  useEffect(() => {
    setCopiedCoords(false);
    setShareFeedback("idle");
    setShowClearers(false);
    setShowAllClearers(false);
    setActiveShowcaseId("rules");
    setFailedPosterUrls({});
    setIsStoryModalOpen(false);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
    panelRef.current?.focus({ preventScroll: true });
  }, [spot.id]);

  useEffect(() => {
    return () => {
      if (copyCoordsTimerRef.current !== null) window.clearTimeout(copyCoordsTimerRef.current);
      if (copyShareTimerRef.current !== null) window.clearTimeout(copyShareTimerRef.current);
    };
  }, []);

  // Resolve players who cleared this spot using O(1) precomputed spot.clearers (with fallback for legacy cached snapshots)
  const clearers = useMemo(() => {
    interface ResolvedClearer {
      athlete: Athlete;
      date?: string;
      videoUrl?: string;
      hasSafeVideo: boolean;
    }

    const findHydratedVideo = (athlete: Athlete): string | undefined => {
      if (!athlete.runs || athlete.runs.length === 0) return undefined;
      for (const run of athlete.runs) {
        if (!run.videoUrl || !isSafeHttpUrl(run.videoUrl)) continue;
        if (doesRunMatchSpot(run, spot, collidingSpotKeys)) {
          return run.videoUrl;
        }
      }
      return undefined;
    };

    if (Array.isArray(spot.clearers) && spot.clearers.length > 0) {
      const resolved: ResolvedClearer[] = [];
      const seen = new Set<string>();
      for (const entry of spot.clearers) {
        if (!entry.slug || seen.has(entry.slug)) continue;
        const athlete = resolveAthleteLookup(entry.slug, allAthletes, bySlug);
        if (!athlete) continue;
        seen.add(athlete.slug);
        const videoUrl = entry.videoUrl || findHydratedVideo(athlete);
        resolved.push({
          athlete,
          date: entry.date,
          videoUrl,
          hasSafeVideo: Boolean(videoUrl && isSafeHttpUrl(videoUrl)),
        });
      }
      if (resolved.length > 0) {
        return resolved;
      }
    }

    const matched: ResolvedClearer[] = [];
    for (const baseAthlete of allAthletes) {
      const athlete = bySlug[baseAthlete.slug] || baseAthlete;
      if (athlete.totalRuns <= 0) continue;
      if (hasAthleteClearedSpot(athlete, spot, collidingSpotKeys)) {
        const videoUrl = findHydratedVideo(athlete);
        matched.push({
          athlete,
          videoUrl,
          hasSafeVideo: Boolean(videoUrl && isSafeHttpUrl(videoUrl)),
        });
      }
    }

    matched.sort((a, b) => {
      const aLevel = spot.track === "speed" ? a.athlete.speedRuns : a.athlete.skillRuns;
      const bLevel = spot.track === "speed" ? b.athlete.speedRuns : b.athlete.skillRuns;
      if (bLevel !== aLevel) return bLevel - aLevel;
      if (b.athlete.totalRuns !== a.athlete.totalRuns) {
        return b.athlete.totalRuns - a.athlete.totalRuns;
      }
      return a.athlete.name.localeCompare(b.athlete.name);
    });

    return matched;
  }, [allAthletes, bySlug, collidingSpotKeys, spot]);

  const firstClearPioneer = useMemo(() => {
    if (!spot.firstClear) return null;
    const resolved = resolveAthleteLookup(spot.firstClear.athleteSlug, allAthletes, bySlug);
    return {
      meta: spot.firstClear,
      athlete: resolved,
      hasSafeVideo: Boolean(spot.firstClear.videoUrl && isSafeHttpUrl(spot.firstClear.videoUrl)),
    };
  }, [allAthletes, bySlug, spot.firstClear]);

  const sisterUrl = buildSisterSpotUrl(spot, theme);
  const pinnedTrackLevel = pinnedAthlete
    ? spot.track === "speed"
      ? pinnedAthlete.speedLevel
      : pinnedAthlete.skillLevel
    : 0;
  const pinnedNextTarget = pinnedAthlete ? getNextLevelTarget(pinnedTrackLevel) : null;
  const spotLocationLabel = [spot.city, spot.country].filter(Boolean).join(", ");

  const mapsUrl =
    spot.googleMapsUrl && isSafeHttpUrl(spot.googleMapsUrl)
      ? spot.googleMapsUrl
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
          `${spot.lat},${spot.lng}`,
        )}`;

  const hasSafeRules = Boolean(spot.rulesUrl && isSafeHttpUrl(spot.rulesUrl));

  const showcaseVideos = useMemo(() => {
    interface ShowcaseVideoItem {
      id: string;
      label: string;
      subtitle: string;
      url: string;
      modalTitle: string;
    }
    const items: ShowcaseVideoItem[] = [];
    const seenUrls = new Set<string>();
    const addVideo = (item: ShowcaseVideoItem) => {
      const key = item.url.trim();
      if (!key || seenUrls.has(key)) return;
      seenUrls.add(key);
      items.push(item);
    };

    if (hasSafeRules && spot.rulesUrl) {
      addVideo({
        id: "rules",
        label: "Walkthrough",
        subtitle:
          spot.track === "speed"
            ? "Course rules & start/stop touches"
            : "Challenge rules & demonstration",
        url: spot.rulesUrl,
        modalTitle: `${spot.name} — Walkthrough`,
      });
    }

    if (firstClearPioneer?.hasSafeVideo && firstClearPioneer.meta.videoUrl) {
      const pioneerName =
        firstClearPioneer.athlete?.name || firstClearPioneer.meta.athleteName;
      const dateStr =
        firstClearPioneer.meta.date && firstClearPioneer.meta.date !== "?"
          ? ` · ${firstClearPioneer.meta.date}`
          : "";
      addVideo({
        id: "first-clear",
        label: "First clear",
        subtitle: `${pioneerName}${dateStr}`,
        url: firstClearPioneer.meta.videoUrl,
        modalTitle: `${pioneerName} — ${spot.name} (First Clear)`,
      });
    }

    const topClearer = clearers.find(
      (c) => c.hasSafeVideo && c.videoUrl && !seenUrls.has(c.videoUrl.trim()),
    );
    if (topClearer && topClearer.videoUrl) {
      const dateStr =
        topClearer.date && topClearer.date !== "?" ? ` · ${topClearer.date}` : "";
      addVideo({
        id: "verified-clear",
        label: "Verified clear",
        subtitle: `${topClearer.athlete.name}${dateStr}`,
        url: topClearer.videoUrl,
        modalTitle: `${topClearer.athlete.name} — ${spot.name}`,
      });
    }

    return items;
  }, [clearers, firstClearPioneer, hasSafeRules, spot.name, spot.rulesUrl, spot.track]);

  const spotPlaylist = useMemo<VideoPlaylistItem[]>(() => {
    const list: VideoPlaylistItem[] = [];
    const seen = new Set<string>();
    const pushItem = (item: VideoPlaylistItem) => {
      const key = item.url.trim();
      if (!key || seen.has(key)) return;
      seen.add(key);
      list.push({ ...item, url: key });
    };

    for (const vid of showcaseVideos) {
      pushItem({
        url: vid.url,
        title: vid.modalTitle,
        subtitle: vid.subtitle,
        badge: vid.label,
      });
    }

    for (const entry of clearers) {
      if (!entry.hasSafeVideo || !entry.videoUrl) continue;
      const dateStr = entry.date && entry.date !== "?" ? ` (${entry.date})` : "";
      pushItem({
        url: entry.videoUrl,
        title: `${entry.athlete.name} — ${spot.name}${dateStr}`,
        subtitle: entry.date && entry.date !== "?" ? entry.date : undefined,
        badge: entry.athlete.name,
      });
    }

    return list;
  }, [clearers, showcaseVideos, spot.name]);

  const openSpotVideo = (url: string, title: string) => {
    const trimmed = url.trim();
    const idx = spotPlaylist.findIndex((item) => item.url === trimmed);
    if (spotPlaylist.length > 1 && idx >= 0) {
      onOpenVideo(trimmed, title, { playlist: spotPlaylist, initialIndex: idx });
      return;
    }
    onOpenVideo(trimmed, title);
  };

  const activeShowcaseVideo =
    showcaseVideos.find((v) => v.id === activeShowcaseId) || showcaseVideos[0] || null;
  const rawActivePosterUrl = activeShowcaseVideo
    ? resolveVideoThumbnailUrl(activeShowcaseVideo.url, "lg")
    : null;
  const activePosterUrl =
    activeShowcaseVideo && rawActivePosterUrl && !failedPosterUrls[activeShowcaseVideo.url]
      ? rawActivePosterUrl
      : null;

  const handleCopyCoords = async () => {
    const text = `${spot.lat.toFixed(5)}, ${spot.lng.toFixed(5)}`;
    const ok = await copyTextWithFallback(text);
    if (ok) {
      setCopiedCoords(true);
      if (copyCoordsTimerRef.current !== null) window.clearTimeout(copyCoordsTimerRef.current);
      copyCoordsTimerRef.current = window.setTimeout(() => setCopiedCoords(false), 1800);
    }
  };

  const handleCopyShareLink = async () => {
    const url = buildSpotShareUrl(spot);
    const outcome = await shareOrCopyUrl({
      title: `${spot.name} — APEX PARKOUR WORLD`,
      text: spotLocationLabel ? `${spot.name} (${spotLocationLabel})` : spot.name,
      url,
    });
    if (outcome === "copied" || outcome === "shared") {
      setShareFeedback(outcome);
      if (copyShareTimerRef.current !== null) window.clearTimeout(copyShareTimerRef.current);
      copyShareTimerRef.current = window.setTimeout(() => setShareFeedback("idle"), 1800);
    }
  };

  const openSetterProfile = (slug: string) => {
    const target = resolveAthleteLookup(slug, allAthletes, bySlug);
    if (target) {
      onSelectAthlete(target, "setters");
    }
  };

  const visibleClearers = showAllClearers
    ? clearers
    : clearers.slice(0, DEFAULT_CLEARERS_LIMIT);

  return (
    <aside
      ref={panelRef}
      tabIndex={-1}
      aria-label={`${spot.name} spot details`}
      {...swipeHandlers}
      className={cn(
        "apw-sheet-in fixed md:absolute inset-x-0 bottom-0 md:inset-x-auto md:left-4 md:bottom-4 z-50",
        "md:w-[392px] max-h-[66dvh] md:max-h-[calc(100%-8.5rem)]",
        "rounded-t-2xl md:rounded-2xl border-t md:border border-zinc-200 dark:border-white/12",
        "bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-2xl shadow-black/25 dark:shadow-black/70",
        "flex flex-col overflow-hidden focus:outline-none",
      )}
    >
      {/* Mobile sheet drag handle */}
      <div
        data-swipe-handle="true"
        className="md:hidden flex justify-center pt-2.5 pb-1.5 shrink-0 touch-none"
        aria-hidden="true"
      >
        <span className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
      </div>

      <div
        ref={scrollRef}
        className="overflow-y-auto overscroll-contain px-4 sm:px-5 pt-2 md:pt-4 pb-[calc(1.25rem+var(--safe-bottom))] md:pb-5 space-y-4"
      >
        {/* Optional Back to Co-Located Group Button */}
        {previousStackedSpots.length > 1 && (
          <button
            type="button"
            onClick={onBackToStack}
            className="inline-flex items-center gap-1.5 min-h-[44px] text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to {previousStackedSpots.length} nearby spots</span>
          </button>
        )}

        {/* Header Row */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold uppercase tracking-[0.08em]">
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
                    "w-2 h-2 rounded-full",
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
                      <span>Not yet cleared</span>
                    </span>
                  )}
                </>
              )}
            </div>

            <h2 className="font-display text-lg sm:text-xl font-bold tracking-tight text-zinc-950 dark:text-white leading-snug">
              {spot.name}
            </h2>

            {/* Unboxed metadata row */}
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-zinc-600 dark:text-zinc-400">
              {spot.flag && (
                <span className="emoji-font leading-none">{formatEntityFlags(spot.flag)}</span>
              )}
              <span>
                {[spot.city, spot.state, spot.country].filter(Boolean).join(", ") ||
                  "Location on record"}
              </span>
              {typeof distanceKm === "number" && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                    {formatDistance(distanceKm)} away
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
              {spot.courseType && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{spot.courseType}</span>
                </>
              )}
              {spot.dateSet && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">Set {spot.dateSet}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-0.5 -mr-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsStoryModalOpen(true)}
              aria-label={`Preview and save 9:16 story card for ${spot.name}`}
              title="Story card"
              className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={handleCopyShareLink}
              aria-label={
                shareFeedback === "shared"
                  ? "Link shared"
                  : shareFeedback === "copied"
                    ? "Link copied"
                    : `Share ${spot.name}`
              }
              title={
                shareFeedback === "shared"
                  ? "Shared"
                  : shareFeedback === "copied"
                    ? "Copied link"
                    : "Share spot"
              }
              className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              {shareFeedback !== "idle" ? (
                <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              ) : (
                <Share className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close spot details"
              title="Close"
              className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Pinned Athlete Level-Up Impact Strip */}
        {pinnedAthlete && pinnedNextTarget && (
          <div
            className={cn(
              "rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-xs",
              isCleared
                ? "border-emerald-500/30 bg-emerald-500/[0.06] text-emerald-700 dark:text-emerald-300"
                : spot.track === "speed"
                  ? "border-orange-500/25 bg-orange-500/[0.06] text-orange-700 dark:text-orange-300"
                  : "border-blue-500/25 bg-blue-500/[0.06] text-blue-700 dark:text-blue-300",
            )}
          >
            <span className="font-medium leading-snug">
              {isCleared
                ? `Cleared · ${spot.track === "speed" ? "Speed" : "Skill"} LVL ${pinnedTrackLevel}`
                : pinnedNextTarget.isMax
                  ? `Uncleared · +1 ${spot.track === "speed" ? "Speed" : "Skill"} LVL`
                  : pinnedNextTarget.remaining === 1
                    ? `Next run reaches ${pinnedNextTarget.nextTier.label} (${spot.track === "speed" ? "Speed" : "Skill"} LVL ${pinnedNextTarget.nextThreshold})`
                    : `${pinnedNextTarget.remaining} ${spot.track === "speed" ? "Speed" : "Skill"} runs to ${pinnedNextTarget.nextTier.label}`}
            </span>
            <LevelMark
              level={
                isCleared
                  ? pinnedTrackLevel
                  : pinnedNextTarget.isMax
                    ? 100
                    : pinnedNextTarget.nextThreshold
              }
              size="xs"
            />
          </div>
        )}

        {/* Zero-Autoplay 16:9 Video Showcase Stage (Walkthrough / First Clear / Verified Clear) */}
        {activeShowcaseVideo && (
          <div className="space-y-2">
            <button
              type="button"
              onMouseEnter={() => preloadRouteChunk("video")}
              onFocus={() => preloadRouteChunk("video")}
              onClick={() =>
                openSpotVideo(activeShowcaseVideo.url, activeShowcaseVideo.modalTitle)
              }
              aria-label={`Play ${activeShowcaseVideo.label.toLowerCase()} video for ${spot.name}`}
              className="group relative w-full aspect-video rounded-xl overflow-hidden border border-zinc-200 dark:border-white/12 bg-zinc-950 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-white"
            >
              {activePosterUrl ? (
                <img
                  src={activePosterUrl}
                  alt={activeShowcaseVideo.modalTitle}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setFailedPosterUrls((prev) => ({
                      ...prev,
                      [activeShowcaseVideo.url]: true,
                    }))
                  }
                  className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                />
              ) : (
                <div
                  className="w-full h-full bg-gradient-to-br from-zinc-900 via-zinc-950 to-black flex items-center justify-center"
                  aria-hidden="true"
                >
                  <span className="w-11 h-11 rounded-full border border-white/20 bg-white/[0.08] flex items-center justify-center text-white transition-transform duration-150 group-hover:scale-105">
                    <Play className="w-4 h-4 fill-current translate-x-[1px]" />
                  </span>
                </div>
              )}

              <div
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/10"
                aria-hidden="true"
              />

              {activePosterUrl && (
                <div
                  className="pointer-events-none absolute inset-0 flex items-center justify-center"
                  aria-hidden="true"
                >
                  <span className="w-11 h-11 rounded-full bg-black/70 border border-white/25 text-white flex items-center justify-center shadow-lg transition-transform duration-150 group-hover:scale-105">
                    <Play className="w-4 h-4 fill-current translate-x-[1px]" />
                  </span>
                </div>
              )}

              <div className="pointer-events-none absolute inset-x-3 bottom-2.5 flex items-end justify-between gap-2 text-white">
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">
                    {activeShowcaseVideo.label}
                  </div>
                  <div className="text-[11px] text-zinc-300 truncate">
                    {activeShowcaseVideo.subtitle}
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/15 text-[11px] font-medium whitespace-nowrap shrink-0">
                  <Play className="w-2.5 h-2.5 fill-current" />
                  <span>Watch</span>
                </span>
              </div>
            </button>

            {showcaseVideos.length > 1 && (
              <div
                className="flex items-center p-0.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/80 dark:border-white/10 overflow-x-auto overflow-y-hidden overscroll-x-contain no-scrollbar"
                role="group"
                aria-label="Select spot video source"
              >
                {showcaseVideos.map((vid) => {
                  const isActiveVid = vid.id === activeShowcaseVideo.id;
                  return (
                    <button
                      key={vid.id}
                      type="button"
                      aria-pressed={isActiveVid}
                      onClick={() => setActiveShowcaseId(vid.id)}
                      className={cn(
                        "flex-1 min-h-[44px] sm:min-h-[34px] px-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0",
                        isActiveVid
                          ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white font-semibold shadow-sm"
                          : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
                      )}
                    >
                      {vid.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Optional Skill Challenge Description */}
        {spot.description && (
          <p className="text-xs sm:text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
            {spot.description}
          </p>
        )}

        {/* First Clear Pioneer Callout */}
        {firstClearPioneer && (
          <div className="space-y-1.5 pt-2 border-t border-zinc-200/80 dark:border-white/10">
            <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
              <span>First Clear</span>
              {firstClearPioneer.meta.date && firstClearPioneer.meta.date !== "?" && (
                <span className="font-mono font-normal normal-case tracking-normal tabular-nums">
                  {firstClearPioneer.meta.date}
                </span>
              )}
            </div>
            <div className="flex items-center justify-between gap-2">
              {firstClearPioneer.athlete ? (
                <button
                  type="button"
                  onMouseEnter={() => prefetchAthleteDetail(firstClearPioneer.athlete!.slug)}
                  onMouseLeave={() => cancelPrefetchAthleteDetail(firstClearPioneer.athlete!.slug)}
                  onFocus={() => prefetchAthleteDetail(firstClearPioneer.athlete!.slug)}
                  onClick={() => onSelectAthlete(firstClearPioneer.athlete!, "players")}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-900 hover:border-zinc-900 dark:hover:border-white text-xs text-zinc-950 dark:text-white transition-colors cursor-pointer min-w-0"
                >
                  {(firstClearPioneer.athlete.flag || firstClearPioneer.meta.athleteFlag) && (
                    <span className="emoji-font leading-none shrink-0">
                      {formatEntityFlags(
                        firstClearPioneer.athlete.flag || firstClearPioneer.meta.athleteFlag,
                      )}
                    </span>
                  )}
                  <span className="font-medium truncate max-w-[180px]">
                    {firstClearPioneer.athlete.name}
                  </span>
                  {(spot.track === "speed"
                    ? firstClearPioneer.athlete.speedRuns
                    : firstClearPioneer.athlete.skillRuns) > 0 && (
                    <LevelMark
                      level={
                        spot.track === "speed"
                          ? firstClearPioneer.athlete.speedRuns
                          : firstClearPioneer.athlete.skillRuns
                      }
                      size="xs"
                    />
                  )}
                </button>
              ) : (
                <span className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50/60 dark:bg-zinc-900/50 text-xs font-medium text-zinc-800 dark:text-zinc-200">
                  {firstClearPioneer.meta.athleteFlag && (
                    <span className="emoji-font leading-none">
                      {formatEntityFlags(firstClearPioneer.meta.athleteFlag)}
                    </span>
                  )}
                  <span>{firstClearPioneer.meta.athleteName}</span>
                </span>
              )}

              {firstClearPioneer.hasSafeVideo && firstClearPioneer.meta.videoUrl && (
                <button
                  type="button"
                  onMouseEnter={() => preloadRouteChunk("video")}
                  onFocus={() => preloadRouteChunk("video")}
                  onClick={() =>
                    openSpotVideo(
                      firstClearPioneer.meta.videoUrl!,
                      `${firstClearPioneer.meta.athleteName} — ${spot.name} (First Clear)`,
                    )
                  }
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-white/12 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-white/10 text-xs font-semibold text-zinc-900 dark:text-zinc-100 transition-colors shrink-0 cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                  <span>Proof</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Cleared By Players (expandable clickable roster) */}
        {clearers.length > 0 && (
          <div className="space-y-2 pt-1 border-t border-zinc-200/80 dark:border-white/10">
            <button
              type="button"
              onClick={() => setShowClearers((v) => !v)}
              aria-expanded={showClearers}
              className="w-full min-h-[44px] flex items-center justify-between gap-2 text-left cursor-pointer group"
            >
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 group-hover:text-zinc-950 dark:group-hover:text-white transition-colors">
                <Users
                  className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400"
                  aria-hidden="true"
                />
                <span>
                  Cleared by{" "}
                  <span className="font-mono font-bold tabular-nums">{clearers.length}</span>{" "}
                  {clearers.length === 1 ? "player" : "players"}
                </span>
              </span>
              {showClearers ? (
                <ChevronUp className="w-4 h-4 text-zinc-500" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4 text-zinc-500" aria-hidden="true" />
              )}
            </button>

            {showClearers && (
              <div className="space-y-2 pt-1">
                <div className="flex flex-wrap gap-1.5">
                  {visibleClearers.map((entry) => {
                    const player = entry.athlete;
                    const trackLevel =
                      spot.track === "speed" ? player.speedRuns : player.skillRuns;
                    if (entry.hasSafeVideo && entry.videoUrl) {
                      return (
                        <div
                          key={player.slug}
                          className="inline-flex items-center rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-900 hover:border-zinc-400 dark:hover:border-white/30 transition-colors overflow-hidden"
                        >
                          <button
                            type="button"
                            onMouseEnter={() => prefetchAthleteDetail(player.slug)}
                            onMouseLeave={() => cancelPrefetchAthleteDetail(player.slug)}
                            onFocus={() => prefetchAthleteDetail(player.slug)}
                            onClick={() => onSelectAthlete(player, "players")}
                            className="inline-flex items-center gap-1.5 min-h-[44px] px-3 text-xs text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                          >
                            {player.flag && (
                              <span className="emoji-font leading-none">
                                {formatEntityFlags(player.flag)}
                              </span>
                            )}
                            <span className="font-medium truncate max-w-[132px]">
                              {player.name}
                            </span>
                            {trackLevel > 0 && <LevelMark level={trackLevel} size="xs" />}
                          </button>
                          <button
                            type="button"
                            onMouseEnter={() => preloadRouteChunk("video")}
                            onFocus={() => preloadRouteChunk("video")}
                            onClick={() =>
                              openSpotVideo(
                                entry.videoUrl!,
                                `${player.name} — ${spot.name}${entry.date && entry.date !== "?" ? ` (${entry.date})` : ""}`,
                              )
                            }
                            title={`Watch ${player.name}'s verified clear`}
                            aria-label={`Watch ${player.name}'s verified clear on ${spot.name}`}
                            className="inline-flex items-center justify-center min-w-[44px] sm:min-w-[40px] min-h-[44px] px-2.5 border-l border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors cursor-pointer"
                          >
                            <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                          </button>
                        </div>
                      );
                    }
                    return (
                      <button
                        key={player.slug}
                        type="button"
                        onMouseEnter={() => prefetchAthleteDetail(player.slug)}
                        onMouseLeave={() => cancelPrefetchAthleteDetail(player.slug)}
                        onFocus={() => prefetchAthleteDetail(player.slug)}
                        onClick={() => onSelectAthlete(player, "players")}
                        className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-900 hover:border-zinc-900 dark:hover:border-white text-xs text-zinc-900 dark:text-zinc-100 transition-colors cursor-pointer"
                      >
                        {player.flag && (
                          <span className="emoji-font leading-none">
                            {formatEntityFlags(player.flag)}
                          </span>
                        )}
                        <span className="font-medium truncate max-w-[140px]">
                          {player.name}
                        </span>
                        {trackLevel > 0 && <LevelMark level={trackLevel} size="xs" />}
                      </button>
                    );
                  })}
                </div>
                {clearers.length > DEFAULT_CLEARERS_LIMIT && (
                  <button
                    type="button"
                    onClick={() => setShowAllClearers((v) => !v)}
                    className="min-h-[44px] text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                  >
                    {showAllClearers
                      ? `Show top ${DEFAULT_CLEARERS_LIMIT}`
                      : `Show all ${clearers.length} players`}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Setters Section — clickable chips open APW Passport over /map */}
        {(spot.leadSlugs.length > 0 || spot.assistSlugs.length > 0) && (
          <div className="space-y-2 pt-1 border-t border-zinc-200/80 dark:border-white/10">
            <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
              Course Setters
            </div>
            <div className="flex flex-wrap gap-1.5">
              {spot.leadSlugs.map((slug, idx) => {
                const setter = bySlug[slug];
                const displayName = setter?.name || spot.leadNames[idx] || slug;
                return (
                  <button
                    key={`lead-${slug}`}
                    type="button"
                    disabled={!setter}
                    onMouseEnter={() => setter && prefetchAthleteDetail(slug)}
                    onMouseLeave={() => setter && cancelPrefetchAthleteDetail(slug)}
                    onFocus={() => setter && prefetchAthleteDetail(slug)}
                    onClick={() => openSetterProfile(slug)}
                    className={cn(
                      "inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border text-xs transition-colors",
                      setter
                        ? "border-zinc-300 dark:border-white/15 bg-zinc-50 dark:bg-zinc-900 text-zinc-950 dark:text-white hover:border-zinc-900 dark:hover:border-white cursor-pointer"
                        : "border-zinc-200 dark:border-white/10 bg-zinc-50/50 dark:bg-zinc-900/40 text-zinc-500 dark:text-zinc-400 cursor-default",
                    )}
                  >
                    {setter?.flag ? (
                      <span className="emoji-font leading-none">
                        {formatEntityFlags(setter.flag)}
                      </span>
                    ) : (
                      <User className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
                    )}
                    <span className="font-medium">{displayName}</span>
                    <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                      Lead
                    </span>
                  </button>
                );
              })}

              {spot.assistSlugs.map((slug, idx) => {
                const setter = bySlug[slug];
                const displayName = setter?.name || spot.assistNames[idx] || slug;
                return (
                  <button
                    key={`assist-${slug}`}
                    type="button"
                    disabled={!setter}
                    onMouseEnter={() => setter && prefetchAthleteDetail(slug)}
                    onMouseLeave={() => setter && cancelPrefetchAthleteDetail(slug)}
                    onFocus={() => setter && prefetchAthleteDetail(slug)}
                    onClick={() => openSetterProfile(slug)}
                    className={cn(
                      "inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border text-xs transition-colors",
                      setter
                        ? "border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/60 text-zinc-800 dark:text-zinc-200 hover:border-zinc-900 dark:hover:border-white cursor-pointer"
                        : "border-zinc-200 dark:border-white/10 bg-zinc-50/50 dark:bg-zinc-900/40 text-zinc-500 dark:text-zinc-400 cursor-default",
                    )}
                  >
                    {setter?.flag ? (
                      <span className="emoji-font leading-none">
                        {formatEntityFlags(setter.flag)}
                      </span>
                    ) : (
                      <User className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
                    )}
                    <span className="font-medium">{displayName}</span>
                    <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                      Assist
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Primary Sister App CTA + Contextual Verify + Utility Actions */}
        <div className="space-y-2 pt-1 border-t border-zinc-200/80 dark:border-white/10">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <a
              href={sisterUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[44px] px-2.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              <span>
                {spot.track === "speed" ? "Open Apex Speed Run" : "Open Apex Skill Run"}
              </span>
              <ArrowUpRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </a>

            <button
              type="button"
              onClick={() =>
                openSubmitModal({
                  category: spot.track,
                  athleteName: pinnedAthlete?.name,
                  targetName: spot.name,
                  location: spotLocationLabel || undefined,
                })
              }
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-zinc-300 dark:border-white/15 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-white/10 text-xs font-semibold text-zinc-900 dark:text-zinc-100 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{isCleared ? "Log PR run" : "Verify run"}</span>
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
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
                "min-h-[44px] px-2 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap cursor-pointer",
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
              className="min-h-[44px] px-2 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-white/10 text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
            >
              <Navigation className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Maps</span>
            </a>

            <a
              href={buildStreetViewPanoUrl(spot.lat, spot.lng) || mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Open Street View 360° at ${spot.name}`}
              title="Street View 360°"
              className="min-h-[44px] px-2 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-white/10 text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
            >
              <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>360°</span>
            </a>

            <button
              type="button"
              onClick={handleCopyCoords}
              className="min-h-[44px] px-2 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-white/10 text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copiedCoords ? (
                <>
                  <Check
                    className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="text-emerald-600 dark:text-emerald-400">GPS</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>GPS</span>
                </>
              )}
            </button>
          </div>

          {hasSafeRules &&
            spot.rulesUrl &&
            !showcaseVideos.some((v) => v.id === "rules") && (
              <button
                type="button"
                onClick={() => onOpenVideo(spot.rulesUrl!, `${spot.name} — Rules`)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-white/12 bg-white dark:bg-zinc-950 hover:bg-zinc-50 dark:hover:bg-white/[0.06] text-xs font-semibold text-zinc-800 dark:text-zinc-200 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                <span>Watch rules video</span>
              </button>
            )}
        </div>

        <CompactPromoFooter
          scope="spot"
          entityKey={spot.id}
          entityName={spot.name}
          entityCountry={spot.country}
          entityState={spot.state}
          entityLocation={spotLocationLabel}
          spot={{ name: spot.name, track: spot.track }}
          className="rounded-xl"
        />
      </div>

      {isStoryModalOpen && (
        <Suspense fallback={null}>
          <StoryCardPreviewModal
            isOpen={isStoryModalOpen}
            onClose={() => setIsStoryModalOpen(false)}
            spot={spot}
            spotStats={{
              clearerCount: clearers.length,
              firstClearName:
                firstClearPioneer?.athlete?.name || firstClearPioneer?.meta.athleteName,
              firstClearDate:
                firstClearPioneer?.meta.date && firstClearPioneer.meta.date !== "?"
                  ? firstClearPioneer.meta.date
                  : undefined,
            }}
          />
        </Suspense>
      )}
    </aside>
  );
};
