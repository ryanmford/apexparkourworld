import React, { useEffect, useMemo, useState } from "react";
import { Check, Play } from "lucide-react";
import { cancelPrefetchAthleteDetail, prefetchAthleteDetail } from "../../../hooks/useAPWData";
import {
  FOUNDATIONS_REQUIRED_CLIPS,
  cn,
  formatEntityFlags,
  getAthleteDefaultSection,
  getAthleteTotalClips,
  getCoachCertPalette,
  getCoachCertSummary,
  getEarnedPlayerLevels,
  getLevelConfig,
  isSafeHttpUrl,
  recordDriveVideoAspect,
  resolveVideoThumbnailUrl,
} from "../../../lib/apw-utils";
import { preloadRouteChunk } from "../../../lib/route-preload";
import {
  useAppStore,
  type OpenVideoOptions,
  type VideoPlaylistItem,
} from "../../../store/useAppStore";
import { LevelMark, FoundationsMark } from "../../common/LevelMark";
import type { Athlete, ProfileSection } from "../../../types";

interface HomeSpotlightsProps {
  dailyPlayer: Athlete | null;
  dailySetter?: Athlete | null;
  dailyCoach: Athlete | null;
  dailyFoundations: Athlete | null;
  onSelectAthlete: (athlete: Athlete, section?: ProfileSection) => void;
}

const SpotlightClipPreviewStage: React.FC<{
  athlete: Athlete;
  onPlay: (url: string, title: string) => void;
}> = ({ athlete, onPlay }) => {
  const clip = athlete.featuredClip;
  const videoUrl = clip?.videoUrl && isSafeHttpUrl(clip.videoUrl) ? clip.videoUrl : null;
  const [thumbFailed, setThumbFailed] = useState(false);

  useEffect(() => {
    setThumbFailed(false);
  }, [videoUrl]);

  if (!clip || !videoUrl) return null;

  const rawPosterUrl = resolveVideoThumbnailUrl(videoUrl, "sm");
  const posterUrl = rawPosterUrl && !thumbFailed ? rawPosterUrl : null;
  const trackLabel =
    clip.track === "speed" ? "Speed" : clip.track === "skill" ? "Skill" : "Free";
  const trackDotClass =
    clip.track === "speed"
      ? "bg-[#f4792f]"
      : clip.track === "skill"
        ? "bg-blue-500"
        : "bg-purple-500";

  return (
    <button
      type="button"
      onMouseEnter={() => preloadRouteChunk("video")}
      onFocus={() => preloadRouteChunk("video")}
      onClick={(e) => {
        e.stopPropagation();
        onPlay(videoUrl, `${athlete.name} — ${clip.course}`);
      }}
      title={`Watch verified clip: ${clip.course}`}
      aria-label={`Watch verified clip for ${athlete.name}: ${clip.course}`}
      className="group/clip relative z-10 w-full aspect-video rounded-xl overflow-hidden border border-zinc-200/80 dark:border-white/10 bg-zinc-950 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-white"
    >
      {posterUrl ? (
        <img
          src={posterUrl}
          alt={`${athlete.name} — ${clip.course}`}
          loading="lazy"
          referrerPolicy="no-referrer"
          onLoad={(e) => {
            recordDriveVideoAspect(
              videoUrl,
              e.currentTarget.naturalWidth,
              e.currentTarget.naturalHeight,
            );
          }}
          onError={() => setThumbFailed(true)}
          className="w-full h-full object-cover transition-transform duration-200 group-hover/clip:scale-[1.03]"
        />
      ) : (
        <div
          className="w-full h-full bg-gradient-to-br from-zinc-900 via-zinc-950 to-black flex items-center justify-center"
          aria-hidden="true"
        >
          <div className="w-10 h-10 rounded-full border border-white/15 bg-white/[0.06] flex items-center justify-center text-white/80 group-hover/clip:scale-105 transition-transform">
            <Play className="w-4 h-4 fill-current translate-x-[1px]" />
          </div>
        </div>
      )}

      {/* Measured contrast scrim for 4.5:1 text legibility across all luminance frames */}
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/10"
        aria-hidden="true"
      />

      {posterUrl && (
        <div
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
          aria-hidden="true"
        >
          <span className="w-9 h-9 rounded-full bg-black/65 border border-white/25 text-white flex items-center justify-center shadow-lg transition-transform duration-150 group-hover/clip:scale-105">
            <Play className="w-3.5 h-3.5 fill-current translate-x-[1px]" />
          </span>
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-2.5 bottom-2 flex items-center justify-between gap-2 text-[11px] text-white">
        <span className="inline-flex items-center gap-1.5 min-w-0 overflow-hidden font-medium">
          <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", trackDotClass)} />
          <span className="truncate">{clip.course}</span>
        </span>
        <span className="font-mono text-[10px] text-zinc-300 shrink-0 tabular-nums">
          {trackLabel}
        </span>
      </div>
    </button>
  );
};

const PlayerSpotlightCard: React.FC<{
  athlete: Athlete;
  onSelect: () => void;
  onPlay: (url: string, title: string) => void;
}> = ({ athlete, onSelect, onPlay }) => {
  const speCfg = getLevelConfig(athlete.speedLevel);
  const skiCfg = getLevelConfig(athlete.skillLevel);
  const freCfg = getLevelConfig(athlete.freeLevel);

  return (
    <div className="relative rounded-2xl border border-zinc-200 dark:border-white/[0.09] bg-white dark:bg-[#09090b] p-4 sm:p-5 hover:border-zinc-900/35 dark:hover:border-white/30 transition-all flex flex-col gap-3">
      <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
        Player of the Day
      </div>

      <SpotlightClipPreviewStage athlete={athlete} onPlay={onPlay} />

      <button
        type="button"
        onMouseEnter={() => prefetchAthleteDetail(athlete.slug)}
        onMouseLeave={() => cancelPrefetchAthleteDetail(athlete.slug)}
        onFocus={() => prefetchAthleteDetail(athlete.slug)}
        onClick={onSelect}
        className="w-full text-left space-y-1.5 mt-auto cursor-pointer focus-visible:outline-none after:content-[''] after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-zinc-900 dark:focus-visible:after:ring-white"
      >
        <div className="flex items-center gap-[0.35em] min-w-0 text-base sm:text-lg">
          {athlete.flag && (
            <span className="emoji-font text-lg leading-none shrink-0">
              {formatEntityFlags(athlete.flag)}
            </span>
          )}
          <span className="font-display font-bold text-zinc-950 dark:text-white truncate">
            {athlete.name}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono tabular-nums text-zinc-600 dark:text-zinc-400">
          <span className={cn("inline-flex items-center gap-1 font-semibold", speCfg.textColor)}>
            <LevelMark level={athlete.speedLevel} size="xs" />
            <span>Speed {athlete.speedLevel}</span>
          </span>
          <span aria-hidden="true">·</span>
          <span className={cn("inline-flex items-center gap-1 font-semibold", skiCfg.textColor)}>
            <LevelMark level={athlete.skillLevel} size="xs" />
            <span>Skill {athlete.skillLevel}</span>
          </span>
          {athlete.freeLevel > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className={cn("inline-flex items-center gap-1 font-semibold", freCfg.textColor)}>
                <LevelMark level={athlete.freeLevel} size="xs" />
                <span>Free {athlete.freeLevel}</span>
              </span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span>
            {athlete.totalRuns} {athlete.totalRuns === 1 ? "run" : "runs"}
          </span>
        </div>
      </button>
    </div>
  );
};

const CoachSpotlightCard: React.FC<{
  athlete: Athlete;
  onSelect: () => void;
  onPlay: (url: string, title: string) => void;
}> = ({ athlete, onSelect, onPlay }) => {
  const coachSummary = getCoachCertSummary(athlete.coaching);

  return (
    <div className="relative rounded-2xl border border-zinc-200 dark:border-white/[0.09] bg-white dark:bg-[#09090b] p-4 sm:p-5 hover:border-zinc-900/35 dark:hover:border-white/30 transition-all flex flex-col gap-3">
      <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
        Coach of the Day
      </div>

      <SpotlightClipPreviewStage athlete={athlete} onPlay={onPlay} />

      <button
        type="button"
        onMouseEnter={() => prefetchAthleteDetail(athlete.slug)}
        onMouseLeave={() => cancelPrefetchAthleteDetail(athlete.slug)}
        onFocus={() => prefetchAthleteDetail(athlete.slug)}
        onClick={onSelect}
        className="w-full text-left space-y-1.5 mt-auto cursor-pointer focus-visible:outline-none after:content-[''] after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-zinc-900 dark:focus-visible:after:ring-white"
      >
        <div className="flex items-center gap-[0.35em] min-w-0 text-base sm:text-lg">
          {athlete.flag && (
            <span className="emoji-font text-lg leading-none shrink-0">
              {formatEntityFlags(athlete.flag)}
            </span>
          )}
          <span className="font-display font-bold text-zinc-950 dark:text-white truncate">
            {athlete.name}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono tabular-nums text-zinc-600 dark:text-zinc-400">
          {coachSummary && coachSummary.earned.length > 0 && (
            <>
              {coachSummary.earned.map((track, idx) => (
                <React.Fragment key={track.id}>
                  {idx > 0 && <span aria-hidden="true">·</span>}
                  <span className="inline-flex items-center gap-1 font-semibold text-sky-600 dark:text-sky-400">
                    <Check
                      className="w-3 h-3 stroke-[2.5] text-zinc-900 dark:text-white opacity-80 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{track.shortLabel}</span>
                  </span>
                </React.Fragment>
              ))}
            </>
          )}
          {coachSummary &&
            coachSummary.inProgress.map((track, idx) => {
              const cfg = getCoachCertPalette(track.value);
              return (
                <React.Fragment key={track.id}>
                  {(coachSummary.earned.length > 0 || idx > 0) && <span aria-hidden="true">·</span>}
                  <span className={cn("font-semibold", cfg.textColor)}>
                    {track.compactLabel} {track.value}%
                  </span>
                </React.Fragment>
              );
            })}
          {(!coachSummary ||
            (coachSummary.earned.length === 0 && coachSummary.inProgress.length === 0)) && (
            <span>Coach on record</span>
          )}
        </div>
      </button>
    </div>
  );
};

const FoundationsSpotlightCard: React.FC<{
  athlete: Athlete;
  onSelect: () => void;
  onPlay: (url: string, title: string) => void;
}> = ({ athlete, onSelect, onPlay }) => {
  const earnedLevels = getEarnedPlayerLevels(athlete);
  const totalClips = getAthleteTotalClips(athlete);

  return (
    <div className="relative rounded-2xl border border-zinc-200 dark:border-white/[0.09] bg-white dark:bg-[#09090b] p-4 sm:p-5 hover:border-zinc-900/35 dark:hover:border-white/30 transition-all flex flex-col gap-3">
      <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
        <FoundationsMark size="xs" />
        <span>Foundations Graduate</span>
      </div>

      <SpotlightClipPreviewStage athlete={athlete} onPlay={onPlay} />

      <button
        type="button"
        onMouseEnter={() => prefetchAthleteDetail(athlete.slug)}
        onMouseLeave={() => cancelPrefetchAthleteDetail(athlete.slug)}
        onFocus={() => prefetchAthleteDetail(athlete.slug)}
        onClick={onSelect}
        className="w-full text-left space-y-1.5 mt-auto cursor-pointer focus-visible:outline-none after:content-[''] after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-zinc-900 dark:focus-visible:after:ring-white"
      >
        <div className="flex items-center gap-[0.35em] min-w-0 text-base sm:text-lg">
          {athlete.flag && (
            <span className="emoji-font text-lg leading-none shrink-0">
              {formatEntityFlags(athlete.flag)}
            </span>
          )}
          <span className="font-display font-bold text-zinc-950 dark:text-white truncate">
            {athlete.name}
          </span>
          {earnedLevels.length > 0 && (
            <span className="inline-flex items-center gap-1 shrink-0">
              {earnedLevels.map((b) => (
                <LevelMark
                  key={b.trackLabel}
                  level={b.level}
                  size="xs"
                  title={`${b.trackLabel}: ${b.config.label} (LVL ${b.level})`}
                />
              ))}
            </span>
          )}
        </div>
        <div className="text-xs font-mono tabular-nums text-zinc-600 dark:text-zinc-400">
          <span className="font-semibold text-emerald-600 dark:text-emerald-400">
            {athlete.foundations?.completedCount ?? FOUNDATIONS_REQUIRED_CLIPS}/
            {athlete.foundations?.totalCount ?? FOUNDATIONS_REQUIRED_CLIPS} Verified Proofs
          </span>
          {totalClips > 0 ? ` · ${totalClips} ${totalClips === 1 ? "clip" : "clips"}` : ""}
        </div>
      </button>
    </div>
  );
};

const SetterSpotlightCard: React.FC<{
  athlete: Athlete;
  onSelect: () => void;
  onPlay: (url: string, title: string) => void;
}> = ({ athlete, onSelect, onPlay }) => {
  const stats = athlete.setterStats;
  if (!stats) return null;

  return (
    <div className="relative rounded-2xl border border-zinc-200 dark:border-white/[0.09] bg-white dark:bg-[#09090b] p-4 sm:p-5 hover:border-zinc-900/35 dark:hover:border-white/30 transition-all flex flex-col gap-3">
      <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
        Setter of the Day
      </div>

      <SpotlightClipPreviewStage athlete={athlete} onPlay={onPlay} />

      <button
        type="button"
        onMouseEnter={() => prefetchAthleteDetail(athlete.slug)}
        onMouseLeave={() => cancelPrefetchAthleteDetail(athlete.slug)}
        onFocus={() => prefetchAthleteDetail(athlete.slug)}
        onClick={onSelect}
        className="w-full text-left space-y-1.5 mt-auto cursor-pointer focus-visible:outline-none after:content-[''] after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-zinc-900 dark:focus-visible:after:ring-white"
      >
        <div className="flex items-center gap-[0.35em] min-w-0 text-base sm:text-lg">
          {athlete.flag && (
            <span className="emoji-font text-lg leading-none shrink-0">
              {formatEntityFlags(athlete.flag)}
            </span>
          )}
          <span className="font-display font-bold text-zinc-950 dark:text-white truncate">
            {athlete.name}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono tabular-nums text-zinc-600 dark:text-zinc-400">
          <span className="font-semibold text-zinc-900 dark:text-white">
            {stats.totalSets} {stats.totalSets === 1 ? "set" : "sets"}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {stats.leadSets} lead
            {stats.assistSets > 0 ? ` · ${stats.assistSets} assist` : ""}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {stats.uniqueCities} {stats.uniqueCities === 1 ? "city" : "cities"}
          </span>
        </div>
      </button>
    </div>
  );
};

export const HomeSpotlights: React.FC<HomeSpotlightsProps> = ({
  dailyPlayer,
  dailySetter,
  dailyCoach,
  dailyFoundations,
  onSelectAthlete,
}) => {
  const openVideo = useAppStore((s) => s.openVideo);

  const spotlightPlaylist = useMemo<VideoPlaylistItem[]>(() => {
    const entries: Array<{ athlete: Athlete | null | undefined; badge: string }> = [
      { athlete: dailyPlayer, badge: "Player of the Day" },
      { athlete: dailySetter, badge: "Setter of the Day" },
      { athlete: dailyCoach, badge: "Coach of the Day" },
      { athlete: dailyFoundations, badge: "Foundations" },
    ];
    const seen = new Set<string>();
    const items: VideoPlaylistItem[] = [];
    for (const { athlete, badge } of entries) {
      const clip = athlete?.featuredClip;
      const rawUrl = clip?.videoUrl?.trim();
      if (!athlete || !clip || !rawUrl || !isSafeHttpUrl(rawUrl) || seen.has(rawUrl)) {
        continue;
      }
      seen.add(rawUrl);
      const trackLabel =
        clip.track === "speed" ? "Speed" : clip.track === "skill" ? "Skill" : "Free";
      const subtitleParts = [trackLabel, clip.city, clip.date !== "?" ? clip.date : ""].filter(
        Boolean,
      );
      items.push({
        url: rawUrl,
        title: `${athlete.name} — ${clip.course}`,
        subtitle: subtitleParts.join(" · ") || undefined,
        badge,
      });
    }
    return items;
  }, [dailyCoach, dailyFoundations, dailyPlayer, dailySetter]);

  if (!dailyPlayer && !dailySetter && !dailyCoach && !dailyFoundations) return null;

  const handlePlaySpotlight = (url: string, title: string) => {
    const trimmed = url.trim();
    const idx = spotlightPlaylist.findIndex((item) => item.url === trimmed);
    const options: OpenVideoOptions | undefined =
      spotlightPlaylist.length > 1
        ? { playlist: spotlightPlaylist, initialIndex: idx >= 0 ? idx : 0 }
        : undefined;
    openVideo(trimmed, title, options);
  };

  return (
    <section aria-label="Daily spotlights" className="space-y-3.5">
      <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
        Daily Spotlights
      </h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {dailyPlayer && (
          <PlayerSpotlightCard
            athlete={dailyPlayer}
            onSelect={() => onSelectAthlete(dailyPlayer, "players")}
            onPlay={handlePlaySpotlight}
          />
        )}
        {dailySetter && (
          <SetterSpotlightCard
            athlete={dailySetter}
            onSelect={() => onSelectAthlete(dailySetter, "setters")}
            onPlay={handlePlaySpotlight}
          />
        )}
        {dailyCoach && (
          <CoachSpotlightCard
            athlete={dailyCoach}
            onSelect={() => onSelectAthlete(dailyCoach, "coaches")}
            onPlay={handlePlaySpotlight}
          />
        )}
        {dailyFoundations && (
          <FoundationsSpotlightCard
            athlete={dailyFoundations}
            onSelect={() =>
              onSelectAthlete(dailyFoundations, getAthleteDefaultSection(dailyFoundations))
            }
            onPlay={handlePlaySpotlight}
          />
        )}
      </div>
    </section>
  );
};
