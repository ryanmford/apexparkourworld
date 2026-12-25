import React, { useMemo, useState } from "react";
import { MapPin, Play, Video, X } from "lucide-react";
import {
  cn,
  formatEntityFlags,
  getTrackTextColor,
  isSafeHttpUrl,
  normalizeForSearch,
  parseUtcDateTimestamp,
  recordDriveVideoAspect,
  resolveVideoThumbnailUrl,
} from "../../../lib/apw-utils";
import { APWSearchInput } from "../../common/APWSearchInput";
import { APWSegmentedControl } from "../../common/APWSegmentedControl";
import { APWEmptyState } from "../../common/APWEmptyState";
import type { OpenVideoOptions, VideoPlaylistItem } from "../../../store/useAppStore";
import type { Athlete, Track } from "../../../types";
import { DetailSkeletonRows, ProofButton, ProofSlotSpacer } from "./ProofButton";

export const RUNS_PAGE_SIZE = 60;

export type ClipTrack = Track | "foundations";
export type ClipTrackFilter = "all" | ClipTrack;

interface ClipEntry {
  id: string;
  track: ClipTrack;
  date: string;
  timestamp: number;
  feedOrder?: number;
  course: string;
  location: string;
  city: string;
  country: string;
  flag: string;
  videoUrl?: string;
  repeatIndex?: number;
}

interface PassportRunsTabProps {
  athlete: Athlete;
  detailsPending: boolean;
  detailError?: string | null;
  onRetryDetail?: () => void;
  runTrackFilter: ClipTrackFilter;
  runQuery: string;
  locationFilter?: { country?: string; city?: string } | null;
  proofOnly: boolean;
  visibleRunsCount: number;
  onTrackFilterChange: (track: ClipTrackFilter) => void;
  onRunQueryChange: (query: string) => void;
  onClearLocationFilter?: () => void;
  onToggleProofOnly: () => void;
  onShowMore: () => void;
  onOpenVideo: (url: string, title: string, options?: OpenVideoOptions) => void;
}

const TRACK_LABELS: Record<ClipTrackFilter, string> = {
  all: "All",
  speed: "Speed",
  skill: "Skill",
  free: "Free",
  foundations: "Foundations",
};

const STAGE_TRACK_PILL_CLASSES: Record<ClipTrack, string> = {
  speed: "bg-[#f4792f]/20 border-[#f4792f]/45 text-orange-300",
  skill: "bg-blue-500/20 border-blue-400/45 text-blue-300",
  free: "bg-purple-500/20 border-purple-400/45 text-purple-300",
  foundations: "bg-emerald-500/20 border-emerald-400/45 text-emerald-300",
};

export const PassportRunsTab: React.FC<PassportRunsTabProps> = ({
  athlete,
  detailsPending,
  detailError,
  onRetryDetail,
  runTrackFilter,
  runQuery,
  locationFilter,
  proofOnly,
  visibleRunsCount,
  onTrackFilterChange,
  onRunQueryChange,
  onClearLocationFilter,
  onToggleProofOnly,
  onShowMore,
  onOpenVideo,
}) => {
  const foundationsClipsCount = athlete.foundations?.completedCount || 0;

  const activeClipTracks: ClipTrack[] = [
    ...(athlete.speedRuns > 0 ? (["speed"] as const) : []),
    ...(athlete.skillRuns > 0 ? (["skill"] as const) : []),
    ...(athlete.freeRuns > 0 ? (["free"] as const) : []),
    ...(foundationsClipsCount > 0 ? (["foundations"] as const) : []),
  ];

  const allClips = useMemo<ClipEntry[]>(() => {
    const entries: ClipEntry[] = athlete.runs.map((r) => ({
      id: r.id,
      track: r.track,
      date: r.date,
      timestamp: r.timestamp ?? parseUtcDateTimestamp(r.date),
      feedOrder: r.feedOrder,
      course: r.course,
      location: r.location,
      city: r.city || "",
      country: r.country || "",
      flag: r.flag || "",
      videoUrl: isSafeHttpUrl(r.videoUrl) ? r.videoUrl : undefined,
      repeatIndex: r.repeatIndex,
    }));

    if (athlete.foundations?.assignments?.length) {
      for (const a of athlete.foundations.assignments) {
        if (!a.completed) continue;
        entries.push({
          id: `fnd-clip-${a.number}`,
          track: "foundations",
          date: a.date || "Verified",
          timestamp: a.date ? parseUtcDateTimestamp(a.date) : 0,
          course: a.title,
          location: "Foundations Curriculum",
          city: "",
          country: "",
          flag: "",
          videoUrl: isSafeHttpUrl(a.videoUrl) ? a.videoUrl : undefined,
        });
      }
    }

    return entries;
  }, [athlete.runs, athlete.foundations]);

  const clipsWithProofCount = useMemo(
    () => allClips.filter((c) => Boolean(c.videoUrl)).length,
    [allClips],
  );

  const filteredClips = useMemo(() => {
    const norm = normalizeForSearch(runQuery);
    const terms = norm ? norm.split(/\s+/).filter(Boolean) : [];
    const filterCountry = locationFilter?.country
      ? normalizeForSearch(locationFilter.country)
      : "";
    const filterCity = locationFilter?.city ? normalizeForSearch(locationFilter.city) : "";

    const list = allClips.filter((c) => {
      if (runTrackFilter !== "all" && c.track !== runTrackFilter) return false;
      if (proofOnly && !c.videoUrl) return false;
      if (filterCountry && normalizeForSearch(c.country) !== filterCountry) return false;
      if (filterCity && normalizeForSearch(c.city) !== filterCity) return false;
      if (terms.length > 0) {
        const hay = normalizeForSearch(`${c.course} ${c.city} ${c.country} ${c.location} ${c.date}`);
        if (!terms.every((t) => hay.includes(t))) return false;
      }
      return true;
    });
    return [...list].sort((a, b) => {
      if (b.timestamp !== a.timestamp) return b.timestamp - a.timestamp;
      if (typeof a.feedOrder === "number" && typeof b.feedOrder === "number") {
        return a.feedOrder - b.feedOrder;
      }
      return 0;
    });
  }, [allClips, runTrackFilter, proofOnly, runQuery, locationFilter]);

  const visibleClips = useMemo(
    () => filteredClips.slice(0, visibleRunsCount),
    [filteredClips, visibleRunsCount],
  );

  const [failedPosterUrl, setFailedPosterUrl] = useState<string | null>(null);

  const clipsPlaylist = useMemo<VideoPlaylistItem[]>(() => {
    const list: VideoPlaylistItem[] = [];
    const seenUrls = new Set<string>();
    for (const c of filteredClips) {
      if (!c.videoUrl || seenUrls.has(c.videoUrl)) continue;
      seenUrls.add(c.videoUrl);
      list.push({
        url: c.videoUrl,
        title: `${athlete.name} — ${c.course}`,
        subtitle: `${TRACK_LABELS[c.track]} · ${c.date}`,
        badge: c.course,
      });
    }
    return list;
  }, [athlete.name, filteredClips]);

  const locationLabel = locationFilter
    ? [locationFilter.city, locationFilter.country].filter(Boolean).join(", ")
    : "";

  const featuredClip = useMemo(() => {
    if (runQuery.trim().length > 0 || Boolean(locationLabel)) return null;
    const verified = filteredClips.filter((c): c is ClipEntry & { videoUrl: string } =>
      Boolean(c.videoUrl),
    );
    if (verified.length === 0) return null;

    const milestoneByUrl = new Map<string, number>();
    for (const audit of athlete.audits) {
      const clinchingCourse = audit.courses[audit.courses.length - 1];
      if (clinchingCourse?.videoUrl && isSafeHttpUrl(clinchingCourse.videoUrl)) {
        const prev = milestoneByUrl.get(clinchingCourse.videoUrl) ?? 0;
        if (audit.level > prev) {
          milestoneByUrl.set(clinchingCourse.videoUrl, audit.level);
        }
      }
    }

    const withPosters = verified.map((clip) => ({
      clip,
      posterUrl: resolveVideoThumbnailUrl(clip.videoUrl, "lg"),
      milestoneLevel: milestoneByUrl.get(clip.videoUrl) ?? null,
    }));

    const selected =
      withPosters.find((entry) => Boolean(entry.posterUrl) && entry.milestoneLevel !== null) ||
      withPosters.find((entry) => Boolean(entry.posterUrl)) ||
      withPosters.find((entry) => entry.milestoneLevel !== null) ||
      withPosters[0];

    if (!selected) return null;
    return {
      ...selected,
      title: `${athlete.name} — ${selected.clip.course}`,
      stageLabel:
        selected.milestoneLevel !== null
          ? `Level ${selected.milestoneLevel} Milestone`
          : "Latest Verified Clip",
    };
  }, [athlete.audits, athlete.name, filteredClips, locationLabel, runQuery]);

  return (
    <div className="space-y-3">
      {detailsPending && allClips.length === 0 ? (
        <DetailSkeletonRows count={5} />
      ) : detailError && allClips.length === 0 ? (
        <APWEmptyState
          title="Unable to load clips"
          description={detailError}
          actionLabel={onRetryDetail ? "Retry" : undefined}
          onAction={onRetryDetail}
        />
      ) : (
        <>
          {featuredClip && (
            <div className="rounded-2xl border border-zinc-200 dark:border-white/10 overflow-hidden bg-zinc-950 text-white">
              <div className="relative aspect-video w-full overflow-hidden bg-[#070709]">
                {featuredClip.posterUrl && failedPosterUrl !== featuredClip.posterUrl ? (
                  <img
                    src={featuredClip.posterUrl}
                    alt={`${featuredClip.clip.course} clip preview`}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onLoad={(e) => {
                      recordDriveVideoAspect(
                        featuredClip.clip.videoUrl,
                        e.currentTarget.naturalWidth,
                        e.currentTarget.naturalHeight,
                      );
                    }}
                    onError={() => setFailedPosterUrl(featuredClip.posterUrl)}
                    className="w-full h-full object-cover opacity-85"
                  />
                ) : (
                  <div aria-hidden="true" className="w-full h-full apw-hero-grid opacity-50" />
                )}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-black/25"
                />

                <button
                  type="button"
                  onClick={() => {
                    const startIdx = clipsPlaylist.findIndex(
                      (item) => item.url === featuredClip.clip.videoUrl,
                    );
                    onOpenVideo(
                      featuredClip.clip.videoUrl,
                      featuredClip.title,
                      clipsPlaylist.length > 1
                        ? {
                            playlist: clipsPlaylist,
                            initialIndex: startIdx >= 0 ? startIdx : 0,
                          }
                        : undefined,
                    );
                  }}
                  aria-label={`Play ${featuredClip.title}`}
                  className="absolute inset-0 z-10 flex flex-col justify-between p-3.5 sm:p-4 text-left group cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 flex-wrap">
                      <span className="px-2 py-0.5 rounded-md bg-black/75 border border-white/15 text-[10px] font-mono font-bold uppercase tracking-[0.08em] text-zinc-200">
                        {featuredClip.stageLabel}
                      </span>
                      <span
                        className={cn(
                          "px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold uppercase tracking-[0.06em]",
                          STAGE_TRACK_PILL_CLASSES[featuredClip.clip.track],
                        )}
                      >
                        {TRACK_LABELS[featuredClip.clip.track]}
                      </span>
                    </div>

                    {clipsPlaylist.length > 1 && (
                      <span className="px-2 py-0.5 rounded-md bg-black/75 border border-white/15 font-mono text-[10px] tabular-nums text-zinc-300 shrink-0">
                        {Math.max(
                          1,
                          clipsPlaylist.findIndex((p) => p.url === featuredClip.clip.videoUrl) + 1,
                        )}{" "}
                        / {clipsPlaylist.length} clips
                      </span>
                    )}
                  </div>

                  <div className="flex items-end justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="font-display text-base sm:text-lg font-bold tracking-tight text-white flex items-center gap-2 min-w-0 overflow-hidden">
                        {featuredClip.clip.flag && (
                          <span className="emoji-font text-base leading-none shrink-0">
                            {formatEntityFlags(featuredClip.clip.flag)}
                          </span>
                        )}
                        <span className="truncate">{featuredClip.clip.course}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono tabular-nums text-zinc-300">
                        <span>{featuredClip.clip.date}</span>
                        {featuredClip.clip.location &&
                          featuredClip.clip.location !== "Unknown Location" && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-sans truncate">
                                {featuredClip.clip.location}
                              </span>
                            </>
                          )}
                      </div>
                    </div>

                    <span className="w-11 h-11 rounded-full bg-white text-zinc-950 flex items-center justify-center shadow-lg shrink-0 group-hover:scale-105 group-active:scale-95 transition-transform">
                      <Play className="w-4 h-4 fill-current ml-0.5" aria-hidden="true" />
                    </span>
                  </div>
                </button>
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {activeClipTracks.length > 1 ? (
              <APWSegmentedControl
                ariaLabel="Filter clips by track"
                value={runTrackFilter}
                onChange={onTrackFilterChange}
                equalWidth={false}
                className="flex-wrap"
                options={(["all", ...activeClipTracks] as const).map((t) => ({
                  value: t,
                  label: TRACK_LABELS[t],
                }))}
              />
            ) : (
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
                {activeClipTracks[0] ? `${TRACK_LABELS[activeClipTracks[0]]} clips` : "Clips"}
              </span>
            )}

            <div className="flex items-center gap-2">
              {clipsWithProofCount > 0 && (
                <button
                  type="button"
                  onClick={onToggleProofOnly}
                  aria-pressed={proofOnly}
                  className={cn(
                    "inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border text-xs font-medium transition-colors cursor-pointer",
                    proofOnly
                      ? "border-zinc-950 dark:border-white bg-zinc-950 text-white dark:bg-white dark:text-zinc-950"
                      : "border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5",
                  )}
                >
                  <Video className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Proof only ({clipsWithProofCount})</span>
                </button>
              )}
              <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                {filteredClips.length} logged
              </span>
            </div>
          </div>

          {locationLabel && (
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 min-h-[44px] pl-3 pr-1 rounded-xl border border-zinc-300 dark:border-white/15 bg-zinc-100 dark:bg-white/[0.06] text-xs font-medium text-zinc-800 dark:text-zinc-200">
                <MapPin className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                <span>{locationLabel}</span>
                {onClearLocationFilter && (
                  <button
                    type="button"
                    onClick={onClearLocationFilter}
                    aria-label="Clear location filter"
                    className="min-w-[44px] min-h-[44px] rounded-lg inline-flex items-center justify-center text-zinc-500 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </span>
            </div>
          )}

          {/* Clip search (16px text-base prevents iOS Safari zoom; keep lowercase placeholder) */}
          {(allClips.length >= 6 || Boolean(runQuery)) && (
            <APWSearchInput
              value={runQuery}
              onValueChange={onRunQueryChange}
              clearLabel="Clear clip filter"
              placeholder="search clips..."
              aria-label="Filter athlete clips"
            />
          )}

          {visibleClips.length === 0 ? (
            <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/40 px-4 py-8 text-center text-xs text-zinc-600 dark:text-zinc-400">
              No clips match the current filters.
            </div>
          ) : (
            <ul className="divide-y divide-zinc-100 dark:divide-white/[0.06] rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/40 overflow-hidden">
              {visibleClips.map((clip) => (
                <li
                  key={clip.id}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm [content-visibility:auto] [contain-intrinsic-size:auto_56px]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {clip.flag && (
                        <span className="emoji-font text-sm shrink-0">
                          {formatEntityFlags(clip.flag)}
                        </span>
                      )}
                      <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {clip.course}
                      </span>
                      {clip.repeatIndex && clip.repeatIndex > 1 && (
                        <span
                          title={`Updated submission #${clip.repeatIndex} on this course`}
                          className="font-mono text-[10px] font-semibold uppercase tracking-[0.04em] px-1.5 py-0.5 rounded bg-zinc-200/80 dark:bg-white/10 text-zinc-700 dark:text-zinc-300 shrink-0"
                        >
                          PR #{clip.repeatIndex}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                      <span className={cn("font-semibold", getTrackTextColor(clip.track))}>
                        {TRACK_LABELS[clip.track]}
                      </span>
                      {clip.location && clip.location !== "Unknown Location"
                        ? ` · ${clip.location}`
                        : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-[11px] text-zinc-600 dark:text-zinc-400 tabular-nums text-right whitespace-nowrap">
                      {clip.date}
                    </span>
                    {clip.videoUrl ? (
                      <ProofButton
                        videoUrl={clip.videoUrl}
                        onClick={() => {
                          const idx = clipsPlaylist.findIndex(
                            (item) => item.url === clip.videoUrl,
                          );
                          onOpenVideo(
                            clip.videoUrl!,
                            `${athlete.name} — ${clip.course}`,
                            clipsPlaylist.length > 1 && idx >= 0
                              ? { playlist: clipsPlaylist, initialIndex: idx }
                              : undefined,
                          );
                        }}
                      />
                    ) : (
                      clipsWithProofCount > 0 && <ProofSlotSpacer />
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {filteredClips.length > visibleClips.length && (
            <button
              type="button"
              onClick={onShowMore}
              className="w-full min-h-[44px] rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/50 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-xs font-medium text-zinc-800 dark:text-zinc-200 transition-colors cursor-pointer"
            >
              Show more ({filteredClips.length - visibleClips.length} remaining)
            </button>
          )}
        </>
      )}
    </div>
  );
};
