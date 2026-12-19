import React, { useEffect, useMemo, useState } from "react";
import { ListChecks, ListPlus, MapPin } from "lucide-react";
import {
  cn,
  formatEntityFlags,
  isSafeHttpUrl,
  normalizeForSearch,
  parseUtcDateTimestamp,
} from "../../../lib/apw-utils";
import { useDataStore } from "../../../store/useDataStore";
import {
  MAX_SESSION_QUEUE_SPOTS,
  useSessionQueueStore,
} from "../../../store/useSessionQueueStore";
import type { OpenVideoOptions, VideoPlaylistItem } from "../../../store/useAppStore";
import { APWSearchInput } from "../../common/APWSearchInput";
import { ProofButton } from "./ProofButton";
import type { Athlete, SetterCourseLog } from "../../../types";

export const SETS_PAGE_SIZE = 20;

interface PassportSettersTabProps {
  athlete: Athlete;
  initialQuery?: string;
  detailsPending?: boolean;
  detailError?: string | null;
  onRetryDetail?: () => void;
  onOpenVideo: (url: string, title?: string, options?: OpenVideoOptions) => void;
  onViewOnMap?: (params: {
    setterSlug?: string;
    spotId?: string;
    country?: string;
    query?: string;
    openQueue?: boolean;
  }) => void;
}

export const PassportSettersTab: React.FC<PassportSettersTabProps> = ({
  athlete,
  initialQuery = "",
  detailsPending = false,
  detailError = null,
  onRetryDetail,
  onOpenVideo,
  onViewOnMap,
}) => {
  const spots = useDataStore((s) => s.spots);
  const queuedSpotIds = useSessionQueueStore((s) => s.spotIds);
  const toggleQueueSpot = useSessionQueueStore((s) => s.toggleSpot);
  const [trackFilter, setTrackFilter] = useState<"all" | "speed" | "skill">("all");
  const [roleFilter, setRoleFilter] = useState<"all" | "lead" | "assist">("all");
  const [query, setQuery] = useState(initialQuery);
  const [visibleCount, setVisibleCount] = useState(SETS_PAGE_SIZE);

  useEffect(() => {
    setTrackFilter("all");
    setRoleFilter("all");
    setQuery(initialQuery);
    setVisibleCount(SETS_PAGE_SIZE);
  }, [athlete.slug, initialQuery]);

  const stats = athlete.setterStats;

  const mappedSpotIds = useMemo(() => {
    const ids = new Set<string>();
    for (const s of spots) ids.add(s.id);
    return ids;
  }, [spots]);

  // Use hydrated setterCourses when available, or derive instantly from the directory spots array
  const courses = useMemo<SetterCourseLog[]>(() => {
    if (athlete.setterCourses && athlete.setterCourses.length > 0) {
      return athlete.setterCourses;
    }
    const derived: SetterCourseLog[] = [];
    for (const spot of spots) {
      const isLead = spot.leadSlugs.includes(athlete.slug);
      const isAssist = !isLead && spot.assistSlugs.includes(athlete.slug);
      if (!isLead && !isAssist) continue;
      const ts = spot.dateSet ? parseUtcDateTimestamp(spot.dateSet) : 0;
      derived.push({
        spotId: spot.id,
        name: spot.name,
        track: spot.track,
        role: isLead ? "lead" : "assist",
        city: spot.city,
        state: spot.state,
        country: spot.country,
        flag: spot.flag,
        dateSet: spot.dateSet || "",
        timestamp: ts,
        lat: spot.lat,
        lng: spot.lng,
        rulesUrl: spot.rulesUrl,
        googleMapsUrl: spot.googleMapsUrl,
        lengthMeters: spot.lengthMeters,
        courseType: spot.courseType,
      });
    }
    derived.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0) || a.name.localeCompare(b.name));
    return derived;
  }, [athlete.setterCourses, athlete.slug, spots]);

  const { roleScopedTotal, speedCount, skillCount } = useMemo(() => {
    let total = 0;
    let spd = 0;
    let skl = 0;
    for (const c of courses) {
      if (roleFilter === "lead" && c.role !== "lead") continue;
      if (roleFilter === "assist" && c.role !== "assist") continue;
      total += 1;
      if (c.track === "speed") spd += 1;
      else skl += 1;
    }
    return { roleScopedTotal: total, speedCount: spd, skillCount: skl };
  }, [courses, roleFilter]);

  const filteredCourses = useMemo(() => {
    const norm = normalizeForSearch(query);
    const terms = norm ? norm.split(/\s+/).filter(Boolean) : [];
    return courses.filter((c) => {
      if (trackFilter !== "all" && c.track !== trackFilter) return false;
      if (roleFilter === "lead" && c.role !== "lead") return false;
      if (roleFilter === "assist" && c.role !== "assist") return false;
      if (terms.length > 0) {
        const hay = normalizeForSearch(
          `${c.name} ${c.city} ${c.state || ""} ${c.country} ${c.track} ${c.role}`,
        );
        if (!terms.every((t) => hay.includes(t))) return false;
      }
      return true;
    });
  }, [courses, query, trackFilter, roleFilter]);

  if (!stats || stats.totalSets <= 0) return null;

  const hasUnmappedMissing = courses.length < stats.totalSets;
  const hasAnyMappedSpot = courses.some((c) => mappedSpotIds.has(c.spotId));
  const visibleCourses = filteredCourses.slice(0, visibleCount);
  const remainingCount = Math.max(0, filteredCourses.length - visibleCourses.length);

  return (
    <div className="space-y-4">
      {/* Setter Summary + Map CTA */}
      <div className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/40 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
              Courses &amp; Challenges Set
            </h3>
            <p className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400 mt-0.5">
              {stats.totalSets} total · {stats.leadSets} lead · {stats.assistSets} assist ·{" "}
              {stats.uniqueCities} {stats.uniqueCities === 1 ? "city" : "cities"} ·{" "}
              {stats.uniqueCountries} {stats.uniqueCountries === 1 ? "country" : "countries"}
            </p>
          </div>

          {onViewOnMap && hasAnyMappedSpot && (
            <div className="flex items-center gap-2 shrink-0">
              {queuedSpotIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => onViewOnMap({ openQueue: true })}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-500/15 transition-colors cursor-pointer"
                >
                  <ListChecks className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Session ({queuedSpotIds.length})</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onViewOnMap({ setterSlug: athlete.slug })}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer shrink-0"
              >
                <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                <span>View on map</span>
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#09090b] px-3 py-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
              Total Sets
            </div>
            <div className="font-mono text-xl font-bold tabular-nums text-zinc-950 dark:text-white mt-0.5">
              {stats.totalSets}
            </div>
          </div>
          <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#09090b] px-3 py-2.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
              <span className="w-1.5 h-1.5 rounded-full bg-[#f4792f] shrink-0" aria-hidden="true" />
              <span>Speed Sets</span>
            </div>
            <div className="font-mono text-xl font-bold tabular-nums text-zinc-950 dark:text-white mt-0.5">
              {stats.speedSets}
            </div>
          </div>
          <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#09090b] px-3 py-2.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" aria-hidden="true" />
              <span>Skill Sets</span>
            </div>
            <div className="font-mono text-xl font-bold tabular-nums text-zinc-950 dark:text-white mt-0.5">
              {stats.skillSets}
            </div>
          </div>
          <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#09090b] px-3 py-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
              Lead / Assist
            </div>
            <div className="font-mono text-xl font-bold tabular-nums text-zinc-950 dark:text-white mt-0.5">
              {stats.leadSets}
              <span className="text-zinc-400 dark:text-zinc-500 font-normal text-sm">
                /{stats.assistSets}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Hydration Notice for unmapped sets */}
      {hasUnmappedMissing && detailsPending && !detailError && (
        <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/40 px-4 py-2.5 text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
          Showing {courses.length} mapped {courses.length === 1 ? "set" : "sets"} · loading{" "}
          {stats.totalSets - courses.length} unmapped{" "}
          {stats.totalSets - courses.length === 1 ? "set" : "sets"}...
        </div>
      )}
      {hasUnmappedMissing && detailError && (
        <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/40 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            Showing {courses.length} of {stats.totalSets} sets ({detailError}).
          </p>
          {onRetryDetail && (
            <button
              type="button"
              onClick={onRetryDetail}
              className="min-h-[44px] px-3.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Search + Filters */}
      <div className="space-y-2.5">
        {(courses.length > 3 || Boolean(query)) && (
          <APWSearchInput
            value={query}
            onValueChange={(next) => {
              setQuery(next);
              setVisibleCount(SETS_PAGE_SIZE);
            }}
            placeholder="search sets, cities, countries..."
            aria-label="Search set courses"
          />
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            className="inline-flex bg-zinc-100 dark:bg-zinc-900/80 border border-zinc-200 dark:border-white/10 rounded-xl p-0.5"
            role="group"
            aria-label="Filter sets by discipline"
          >
            {(
              [
                { id: "all", label: `All (${roleScopedTotal})` },
                { id: "speed", label: `Speed (${speedCount})` },
                { id: "skill", label: `Skill (${skillCount})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={trackFilter === opt.id}
                onClick={() => {
                  setTrackFilter(opt.id);
                  setVisibleCount(SETS_PAGE_SIZE);
                }}
                className={cn(
                  "min-h-[44px] sm:min-h-[38px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer",
                  trackFilter === opt.id
                    ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm"
                    : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {stats.assistSets > 0 && stats.leadSets > 0 && (
            <div
              className="inline-flex bg-zinc-100 dark:bg-zinc-900/80 border border-zinc-200 dark:border-white/10 rounded-xl p-0.5"
              role="group"
              aria-label="Filter sets by role"
            >
              {(
                [
                  { id: "all", label: "All Roles" },
                  { id: "lead", label: "Lead" },
                  { id: "assist", label: "Assist" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={roleFilter === opt.id}
                  onClick={() => {
                    setRoleFilter(opt.id);
                    setVisibleCount(SETS_PAGE_SIZE);
                  }}
                  className={cn(
                    "min-h-[44px] sm:min-h-[38px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer",
                    roleFilter === opt.id
                      ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm"
                      : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Set Courses List */}
      {detailsPending && courses.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 dark:border-white/10 p-4 space-y-2.5 animate-pulse bg-white dark:bg-[#09090b]">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-12 rounded-xl bg-zinc-100 dark:bg-zinc-900" />
          ))}
        </div>
      ) : filteredCourses.length === 0 ? (
        <div className="rounded-xl border border-zinc-200 dark:border-white/10 p-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
          No set courses match the current filter.
        </div>
      ) : (
        <div className="space-y-3">
          <div className="rounded-2xl border border-zinc-200 dark:border-white/10 divide-y divide-zinc-200/70 dark:divide-white/[0.06] overflow-hidden bg-zinc-50/70 dark:bg-zinc-900/40">
            {visibleCourses.map((item) => {
              const hasRulesVideo = Boolean(item.rulesUrl && isSafeHttpUrl(item.rulesUrl));
              const isMapped = mappedSpotIds.has(item.spotId);
              const locationParts = [item.city, item.state, item.country].filter(Boolean);
              return (
                <div
                  key={`${item.spotId}:${item.role}`}
                  className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-zinc-50/70 dark:hover:bg-white/[0.02] transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 min-w-0">
                      {item.flag && (
                        <span className="emoji-font text-base leading-none shrink-0">
                          {formatEntityFlags(item.flag)}
                        </span>
                      )}
                      {onViewOnMap && isMapped ? (
                        <button
                          type="button"
                          onClick={() =>
                            onViewOnMap({ setterSlug: athlete.slug, spotId: item.spotId })
                          }
                          className="font-medium text-sm text-zinc-950 dark:text-white hover:underline truncate text-left cursor-pointer"
                        >
                          {item.name}
                        </button>
                      ) : (
                        <span className="font-medium text-sm text-zinc-950 dark:text-white truncate">
                          {item.name}
                        </span>
                      )}
                      {!isMapped && (
                        <span className="text-[10px] font-semibold uppercase tracking-[0.06em] px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-white/[0.06] text-zinc-500 dark:text-zinc-400 shrink-0">
                          No GPS
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                      <span
                        className={cn(
                          "font-semibold capitalize",
                          item.track === "speed"
                            ? "text-orange-600 dark:text-orange-400"
                            : "text-blue-600 dark:text-blue-400",
                        )}
                      >
                        {item.track}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-zinc-700 dark:text-zinc-300 font-medium">
                        {item.role === "lead" ? "Lead" : "Assist"}
                      </span>
                      {item.lengthMeters && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{item.lengthMeters}m</span>
                        </>
                      )}
                      {locationParts.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{locationParts.join(", ")}</span>
                        </>
                      )}
                      {item.dateSet && item.dateSet !== "?" && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-[11px]">{item.dateSet}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isMapped && (
                      <button
                        type="button"
                        aria-disabled={
                          !queuedSpotIds.includes(item.spotId) &&
                          queuedSpotIds.length >= MAX_SESSION_QUEUE_SPOTS
                        }
                        onClick={() => toggleQueueSpot(item.spotId)}
                        aria-pressed={queuedSpotIds.includes(item.spotId)}
                        aria-label={
                          queuedSpotIds.includes(item.spotId)
                            ? `Remove ${item.name} from session queue`
                            : `Add ${item.name} to session queue`
                        }
                        title={
                          queuedSpotIds.includes(item.spotId)
                            ? "Remove from session queue"
                            : !queuedSpotIds.includes(item.spotId) &&
                                queuedSpotIds.length >= MAX_SESSION_QUEUE_SPOTS
                              ? `Session queue capped at ${MAX_SESSION_QUEUE_SPOTS} spots`
                              : "Add to session queue"
                        }
                        className={cn(
                          "min-w-[44px] min-h-[44px] rounded-lg border inline-flex items-center justify-center transition-colors cursor-pointer",
                          !queuedSpotIds.includes(item.spotId) &&
                            queuedSpotIds.length >= MAX_SESSION_QUEUE_SPOTS
                            ? "border-zinc-200 dark:border-white/10 text-zinc-400 dark:text-zinc-600"
                            : queuedSpotIds.includes(item.spotId)
                              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                              : "border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10",
                        )}
                      >
                        {queuedSpotIds.includes(item.spotId) ? (
                          <ListChecks className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <ListPlus className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    )}
                    {onViewOnMap && isMapped && (
                      <button
                        type="button"
                        onClick={() =>
                          onViewOnMap({ setterSlug: athlete.slug, spotId: item.spotId })
                        }
                        aria-label={`Locate ${item.name} on map`}
                        title="Show spot on map"
                        className="min-w-[44px] min-h-[44px] rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 inline-flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <MapPin className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                    {hasRulesVideo && item.rulesUrl && (
                      <ProofButton
                        label="Rules"
                        onClick={() => {
                          const rulesPlaylist: VideoPlaylistItem[] = [];
                          let initialIndex = -1;
                          for (const course of filteredCourses) {
                            if (!course.rulesUrl || !isSafeHttpUrl(course.rulesUrl)) continue;
                            if (course.spotId === item.spotId && course.rulesUrl === item.rulesUrl) {
                              initialIndex = rulesPlaylist.length;
                            }
                            rulesPlaylist.push({
                              url: course.rulesUrl,
                              title: `${course.name} — Rules`,
                              subtitle: course.dateSet || undefined,
                              badge: course.name,
                            });
                          }
                          onOpenVideo(
                            item.rulesUrl!,
                            `${item.name} — Rules`,
                            rulesPlaylist.length > 1 && initialIndex >= 0
                              ? { playlist: rulesPlaylist, initialIndex }
                              : undefined,
                          );
                        }}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {remainingCount > 0 && (
            <div className="flex items-center justify-between gap-3 px-1">
              <span className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                Showing {visibleCourses.length} of {filteredCourses.length} sets
              </span>
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + SETS_PAGE_SIZE)}
                className="min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#09090b] text-xs font-medium text-zinc-900 dark:text-white hover:bg-zinc-50 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                Show {Math.min(SETS_PAGE_SIZE, remainingCount)} more
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
