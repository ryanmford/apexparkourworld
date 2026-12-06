import React, { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeftRight,
  Check,
  Download,
  ExternalLink,
  Map as MapIcon,
  MapPin,
  Medal,
  Pin,
} from "lucide-react";
import {
  buildInstagramUrl,
  buildSisterAthleteUrl,
  cn,
  formatCoachCredentials,
  getAthleteTotalClips,
  getCoachCertPalette,
  getEarnedPlayerLevels,
  getLevelConfig,
  normalizeInstagramHandle,
} from "../../../lib/apw-utils";
import type { CoachCertSummary } from "../../../lib/apw-utils";
import { shareOrDownloadStoryCard } from "../../../lib/apw-story-card";
import { useAppStore } from "../../../store/useAppStore";
import { LevelMark, FoundationsMark } from "../../common/LevelMark";
import type { Athlete, ProfileSection, SetterStats, Track } from "../../../types";

const InstagramGlyph: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.9}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
    <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
  </svg>
);

const SetterReadout: React.FC<{ stats: SetterStats }> = ({ stats }) => (
  <div className="grid grid-cols-3 sm:flex sm:items-center gap-2 shrink-0 w-full sm:w-auto">
    <div className="flex flex-col items-center justify-center sm:min-w-[74px] px-2.5 py-2 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-white/[0.04] text-zinc-950 dark:text-white">
      <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
        Sets
      </span>
      <span className="font-mono text-2xl font-bold tabular-nums leading-tight mt-0.5">
        {stats.totalSets}
      </span>
    </div>
    <div className="flex flex-col items-center justify-center sm:min-w-[74px] px-2.5 py-2 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-white/[0.04] text-zinc-950 dark:text-white">
      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
        <span className="w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" aria-hidden="true" />
        <span>Speed</span>
      </span>
      <span className="font-mono text-2xl font-bold tabular-nums leading-tight mt-0.5">
        {stats.speedSets}
      </span>
    </div>
    <div className="flex flex-col items-center justify-center sm:min-w-[74px] px-2.5 py-2 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-white/[0.04] text-zinc-950 dark:text-white">
      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
        <span className="w-1.5 h-1.5 rounded-full bg-purple-500 shrink-0" aria-hidden="true" />
        <span>Skill</span>
      </span>
      <span className="font-mono text-2xl font-bold tabular-nums leading-tight mt-0.5">
        {stats.skillSets}
      </span>
    </div>
  </div>
);

const CoachCertReadout: React.FC<{ summary: CoachCertSummary }> = ({ summary }) => {
  const activeTracks = [...summary.earned, ...summary.inProgress];
  if (activeTracks.length === 0) return null;
  const colsClass =
    activeTracks.length === 1
      ? "grid-cols-1"
      : activeTracks.length === 2
        ? "grid-cols-2"
        : activeTracks.length === 3
          ? "grid-cols-3"
          : "grid-cols-4";

  return (
    <div className={cn("grid sm:flex sm:items-center gap-1.5 sm:gap-2 shrink-0 w-full sm:w-auto", colsClass)}>
      {activeTracks.map((track) => {
        const palette = getCoachCertPalette(track.value);
        return (
          <div
            key={track.id}
            title={
              track.earned
                ? `${track.label}: Certified`
                : `${track.label}: ${track.value}%`
            }
            className={cn(
              "flex flex-col items-center justify-center min-w-[68px] px-2.5 py-2 rounded-xl border",
              palette.card,
            )}
          >
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] opacity-90">
              {track.compactLabel}
            </span>
            {track.earned ? (
              <>
                <Check
                  className={cn("w-5 h-5 stroke-[2.5] mt-1 shrink-0", palette.text)}
                  aria-hidden="true"
                />
                <span className={cn("text-[10px] font-semibold leading-none mt-1", palette.text)}>
                  Certified
                </span>
              </>
            ) : (
              <span className={cn("font-mono text-xl font-bold tabular-nums leading-tight mt-0.5", palette.text)}>
                {track.value}%
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
};

interface HeaderStatItem {
  key: string;
  label: string;
  primary: string;
  secondary?: string;
}

interface PassportHeaderProps {
  athlete: Athlete;
  coachSummary: CoachCertSummary | null;
  hasRuns: boolean;
  hasMappedSpots?: boolean;
  preferCoachReadout: boolean;
  preferSetterReadout: boolean;
  onSelectTab?: (tab: "foundations" | "coaching" | "sets") => void;
  onInspectTrack?: (track: Track) => void;
  onViewOnMap?: (params: {
    setterSlug?: string;
    spotId?: string;
    country?: string;
    city?: string;
    query?: string;
    track?: "speed" | "skill";
    cleared?: "cleared" | "uncleared";
  }) => void;
}

export const PassportHeader: React.FC<PassportHeaderProps> = ({
  athlete,
  coachSummary,
  hasRuns,
  hasMappedSpots = false,
  preferCoachReadout,
  preferSetterReadout,
  onSelectTab,
  onInspectTrack,
  onViewOnMap,
}) => {
  const location = useLocation();
  const navigate = useNavigate();
  const theme = useAppStore((s) => s.theme);
  const pinnedAthleteSlug = useAppStore((s) => s.pinnedAthleteSlug);
  const setPinnedAthleteSlug = useAppStore((s) => s.setPinnedAthleteSlug);
  const isCompareOpen = useAppStore((s) => s.isCompareOpen);
  const setIsCompareOpen = useAppStore((s) => s.setIsCompareOpen);
  const compareOpponentSlug = useAppStore((s) => s.compareOpponentSlug);
  const isPinned = pinnedAthleteSlug === athlete.slug;
  const earnedPlayerLevels = getEarnedPlayerLevels(athlete);
  const coaching = athlete.coaching;
  const setterStats = athlete.setterStats;
  const hasSets = Boolean(setterStats && setterStats.totalSets > 0);
  const showCoachTiles = preferCoachReadout && Boolean(coachSummary);
  const showSetterTiles = !showCoachTiles && preferSetterReadout && hasSets;
  const showPlayerLevelTiles = !showCoachTiles && !showSetterTiles && hasRuns;
  const activeCardSection: ProfileSection = showCoachTiles
    ? "coaches"
    : showSetterTiles
      ? "setters"
      : "players";

  const [cardStatus, setCardStatus] = useState<"idle" | "saving" | "saved">("idle");
  const cardResetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setCardStatus("idle");
    return () => {
      if (cardResetTimerRef.current !== null) {
        window.clearTimeout(cardResetTimerRef.current);
      }
    };
  }, [athlete.slug]);

  const handleExportStoryCard = async () => {
    if (cardStatus === "saving") return;
    setCardStatus("saving");
    const outcome = await shareOrDownloadStoryCard(athlete, { section: activeCardSection });
    if (outcome === "shared" || outcome === "downloaded") {
      setCardStatus("saved");
      if (cardResetTimerRef.current !== null) {
        window.clearTimeout(cardResetTimerRef.current);
      }
      cardResetTimerRef.current = window.setTimeout(() => {
        setCardStatus("idle");
        cardResetTimerRef.current = null;
      }, 2200);
    } else {
      setCardStatus("idle");
    }
  };

  const instagramHandle = normalizeInstagramHandle(athlete.instagram);
  const instagramUrl = buildInstagramUrl(instagramHandle);
  const hometown = athlete.hometown?.trim() || undefined;
  const hasBioRow = Boolean(hometown || instagramUrl);
  const hasCredentialsRow = Boolean(
    (coaching && coachSummary) || athlete.foundations?.earned || (hasSets && !showSetterTiles),
  );

  const totalClips = getAthleteTotalClips(athlete);
  const effectiveLatestDate = (() => {
    const runDate =
      athlete.latestActivityDate && athlete.latestActivityDate !== "?"
        ? athlete.latestActivityDate
        : "";
    const setDate =
      setterStats?.latestSetDate && setterStats.latestSetDate !== "?"
        ? setterStats.latestSetDate
        : "";
    if (preferSetterReadout && setDate) return setDate;
    if (runDate && setDate) return setDate > runDate ? setDate : runDate;
    return runDate || setDate;
  })();

  const geoCities =
    preferSetterReadout && setterStats && setterStats.uniqueCountries > 0
      ? setterStats.uniqueCities
      : athlete.uniqueCities;
  const geoCountries =
    preferSetterReadout && setterStats && setterStats.uniqueCountries > 0
      ? setterStats.uniqueCountries
      : athlete.uniqueCountries;

  const statItems: HeaderStatItem[] = [];
  if (athlete.totalRuns > 0) {
    if (totalClips > athlete.totalRuns) {
      statItems.push({
        key: "clips",
        label: "Clips",
        primary: String(totalClips),
        secondary: `${athlete.totalRuns} runs`,
      });
    } else {
      statItems.push({
        key: "runs",
        label: athlete.totalRuns === 1 ? "Run" : "Runs",
        primary: String(athlete.totalRuns),
      });
    }
  } else if (totalClips > 0) {
    statItems.push({
      key: "clips",
      label: totalClips === 1 ? "Clip" : "Clips",
      primary: String(totalClips),
    });
  }

  if (hasSets && setterStats) {
    statItems.push({
      key: "sets",
      label: "Sets",
      primary: String(setterStats.totalSets),
      secondary: `${setterStats.leadSets} lead${setterStats.assistSets > 0 ? ` · ${setterStats.assistSets} assist` : ""}`,
    });
  }

  if (geoCountries > 0) {
    statItems.push({
      key: "geo",
      label: "Explored",
      primary: `${geoCities} ${geoCities === 1 ? "city" : "cities"}`,
      secondary: `${geoCountries} ${geoCountries === 1 ? "country" : "countries"}`,
    });
  }

  if (effectiveLatestDate) {
    statItems.push({
      key: "latest",
      label:
        preferSetterReadout && setterStats?.latestSetDate === effectiveLatestDate
          ? "Last set"
          : "Last active",
      primary: effectiveLatestDate,
    });
  }

  const statGridCols =
    statItems.length <= 1
      ? "grid-cols-1"
      : statItems.length === 2
        ? "grid-cols-2"
        : statItems.length === 3
          ? "grid-cols-2 sm:grid-cols-3"
          : "grid-cols-2 sm:grid-cols-4";

  const speedSisterUrl = buildSisterAthleteUrl("speed", athlete.slug, {
    hasRuns: athlete.speedRuns > 0,
    hasSets: (setterStats?.speedSets || 0) > 0,
    theme,
  });
  const skillSisterUrl = buildSisterAthleteUrl("skill", athlete.slug, {
    hasRuns: athlete.skillRuns > 0,
    hasSets: (setterStats?.skillSets || 0) > 0,
    theme,
  });
  const hasSisterLinks = Boolean(speedSisterUrl || skillSisterUrl);

  return (
    <div className="space-y-3.5 pb-5 border-b border-zinc-200 dark:border-white/10">
      {/* Zone 1: Identity & Bio (left) + Level-Up / Role Readout Tiles (right on desktop, below bio on mobile) */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3.5 sm:gap-5">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-[0.35em] flex-wrap text-2xl sm:text-3xl">
            {athlete.flag && (
              <span className="emoji-font text-2xl leading-none shrink-0">
                {athlete.flag.split(" ")[0]}
              </span>
            )}
            <h2 className="font-display font-bold tracking-tight text-zinc-950 dark:text-white leading-tight">
              {athlete.name}
            </h2>
            {!showPlayerLevelTiles && earnedPlayerLevels.length > 0 && (
              <span className="inline-flex items-center gap-1.5 shrink-0">
                {earnedPlayerLevels.map((badge) => (
                  <LevelMark
                    key={badge.trackLabel}
                    level={badge.level}
                    size="md"
                    title={`${badge.trackLabel}: ${badge.config.label} (LVL ${badge.level})`}
                  />
                ))}
              </span>
            )}
          </div>

          {hasBioRow && (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-600 dark:text-zinc-400">
              {hometown && (
                <span className="inline-flex items-center gap-1 min-w-0">
                  <MapPin className="w-3.5 h-3.5 shrink-0 text-zinc-400 dark:text-zinc-500" aria-hidden="true" />
                  <span className="truncate">{hometown}</span>
                </span>
              )}
              {hometown && instagramUrl && (
                <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                  ·
                </span>
              )}
              {instagramUrl && instagramHandle && (
                <a
                  href={instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`Open @${instagramHandle} on Instagram`}
                  className="inline-flex items-center gap-1 min-h-[44px] -my-2.5 sm:min-h-0 sm:my-0 sm:py-1 font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white transition-colors"
                >
                  <InstagramGlyph className="w-3.5 h-3.5 shrink-0 text-zinc-500 dark:text-zinc-400" />
                  <span>@{instagramHandle}</span>
                </a>
              )}
            </div>
          )}

          {hasCredentialsRow && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-xs">
              {coaching && coachSummary && (
                <button
                  type="button"
                  onClick={() => onSelectTab?.("coaching")}
                  className={cn(
                    "inline-flex items-center gap-1 min-h-[44px] -my-2.5 sm:min-h-0 sm:my-0 sm:py-0.5 font-medium transition-opacity hover:opacity-80 cursor-pointer",
                    coachSummary.earnedCount > 0
                      ? "text-sky-600 dark:text-sky-400"
                      : "font-mono tabular-nums text-zinc-600 dark:text-zinc-400",
                  )}
                >
                  {coachSummary.earnedCount > 0 && (
                    <Medal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>{formatCoachCredentials(coaching)}</span>
                </button>
              )}

              {athlete.foundations?.earned && (
                <button
                  type="button"
                  onClick={() => onSelectTab?.("foundations")}
                  className="inline-flex items-center gap-1 min-h-[44px] -my-2.5 sm:min-h-0 sm:my-0 sm:py-0.5 font-medium text-emerald-600 dark:text-emerald-400 transition-opacity hover:opacity-80 cursor-pointer"
                >
                  <FoundationsMark size="xs" />
                  <span>
                    Foundations {athlete.foundations.completedCount}/{athlete.foundations.totalCount}
                  </span>
                </button>
              )}

              {hasSets && setterStats && !showSetterTiles && (
                <button
                  type="button"
                  onClick={() => onSelectTab?.("sets")}
                  className="inline-flex items-center gap-1 min-h-[44px] -my-2.5 sm:min-h-0 sm:my-0 sm:py-0.5 font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5 shrink-0 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                  <span>
                    Setter ·{" "}
                    <span className="font-mono tabular-nums">
                      {setterStats.totalSets} {setterStats.totalSets === 1 ? "set" : "sets"}
                    </span>
                  </span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Level-Up / Setter / Credential Readout Summary */}
        {showCoachTiles && coachSummary ? (
          <CoachCertReadout summary={coachSummary} />
        ) : showSetterTiles && setterStats ? (
          <SetterReadout stats={setterStats} />
        ) : hasRuns ? (
          <div className="grid grid-cols-3 sm:flex sm:items-center gap-2 shrink-0 w-full sm:w-auto">
            {(
              [
                { id: "speed", label: "Speed", level: athlete.speedLevel },
                { id: "skill", label: "Skill", level: athlete.skillLevel },
                { id: "style", label: "Style", level: athlete.styleLevel },
              ] as const
            ).map(({ id, label, level }) => {
              const cfg = getLevelConfig(level);
              const isInteractive = level > 0 && Boolean(onInspectTrack);
              const tileClass = cn(
                "flex flex-col items-center justify-center sm:min-w-[74px] px-2.5 py-2 rounded-xl border transition-all",
                level === 0
                  ? "border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-zinc-400 bg-transparent"
                  : cn(cfg.color, isInteractive && "hover:opacity-90 active:scale-[0.98] cursor-pointer"),
              );
              const content = (
                <>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] opacity-90">
                    <LevelMark level={level} size="xs" title={cfg.label} />
                    <span>{label}</span>
                  </span>
                  <span className="font-mono text-2xl font-bold tabular-nums leading-tight mt-0.5">
                    {level}
                  </span>
                </>
              );

              if (isInteractive) {
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onInspectTrack!(id)}
                    title={`View ${label} clips (${cfg.label} · LVL ${level})`}
                    aria-label={`Filter clips by ${label} (${cfg.label}, level ${level})`}
                    className={tileClass}
                  >
                    {content}
                  </button>
                );
              }

              return (
                <div
                  key={id}
                  title={`${label}: ${cfg.label} (LVL ${level})`}
                  className={tileClass}
                >
                  {content}
                </div>
              );
            })}
          </div>
        ) : hasSets && setterStats ? (
          <SetterReadout stats={setterStats} />
        ) : coachSummary ? (
          <CoachCertReadout summary={coachSummary} />
        ) : null}
      </div>

      {/* Zone 2: Full-width compact tabular stats strip */}
      {statItems.length > 0 && (
        <div
          className={cn(
            "rounded-xl border border-zinc-200/80 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-white/[0.025] px-3.5 py-2.5 grid gap-x-4 gap-y-2.5",
            statGridCols,
          )}
        >
          {statItems.map((stat) => (
            <div key={stat.key} className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
                {stat.label}
              </div>
              <div className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 min-w-0 font-mono tabular-nums">
                <span className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {stat.primary}
                </span>
                {stat.secondary && (
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {stat.secondary}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Zone 3: Labeled primary profile actions (Pin & Compare) + Map / Sister App links */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2 text-xs">
        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2">
          <button
            type="button"
            onClick={() => setPinnedAthleteSlug(isPinned ? null : athlete.slug)}
            aria-pressed={isPinned}
            aria-label={isPinned ? "Unpin profile" : "Pin as my profile"}
            title={isPinned ? "Pinned as your profile" : "Pin as your profile"}
            className={cn(
              "min-h-[44px] sm:min-h-[38px] px-3.5 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-medium border transition-colors cursor-pointer",
              isPinned
                ? "border-zinc-900/40 dark:border-white/35 bg-zinc-900/10 dark:bg-white/15 text-zinc-950 dark:text-white font-semibold"
                : "border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10",
            )}
          >
            <Pin
              className="w-3.5 h-3.5 shrink-0"
              fill={isPinned ? "currentColor" : "none"}
              aria-hidden="true"
            />
            <span>{isPinned ? "Pinned" : "Pin"}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (isCompareOpen) {
                setIsCompareOpen(false);
                const nextParams = new URLSearchParams(location.search);
                if (nextParams.has("compare")) {
                  nextParams.delete("compare");
                  const qs = nextParams.toString();
                  navigate(qs ? `${location.pathname}?${qs}` : location.pathname, {
                    replace: true,
                    state: location.state,
                  });
                }
              } else {
                setIsCompareOpen(true);
                if (compareOpponentSlug && compareOpponentSlug !== athlete.slug) {
                  const nextParams = new URLSearchParams(location.search);
                  if (nextParams.get("compare") !== compareOpponentSlug) {
                    nextParams.set("compare", compareOpponentSlug);
                    navigate(`${location.pathname}?${nextParams.toString()}`, {
                      replace: true,
                      state: location.state,
                    });
                  }
                }
              }
            }}
            aria-pressed={isCompareOpen}
            aria-label={isCompareOpen ? "Hide comparison" : "Compare with another athlete"}
            title={isCompareOpen ? "Hide comparison" : "Compare side-by-side"}
            className={cn(
              "min-h-[44px] sm:min-h-[38px] px-3.5 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-medium border transition-colors cursor-pointer",
              isCompareOpen
                ? "border-zinc-900/40 dark:border-white/35 bg-zinc-900/10 dark:bg-white/15 text-zinc-950 dark:text-white font-semibold"
                : "border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10",
            )}
          >
            <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{isCompareOpen ? "Comparing" : "Compare"}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              void handleExportStoryCard();
            }}
            disabled={cardStatus === "saving"}
            aria-label="Save 9:16 story progression card"
            title="Save 9:16 progression card image"
            className={cn(
              "min-h-[44px] sm:min-h-[38px] px-3.5 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60",
              !(hasSets && hasMappedSpots && onViewOnMap) && "col-span-2 sm:col-span-1",
              cardStatus === "saved"
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold"
                : "border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10",
            )}
          >
            {cardStatus === "saved" ? (
              <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>
              {cardStatus === "saving"
                ? "Saving..."
                : cardStatus === "saved"
                  ? "Saved"
                  : "Save card"}
            </span>
          </button>

          {hasSets && hasMappedSpots && onViewOnMap && (
            <button
              type="button"
              onClick={() => onViewOnMap({ setterSlug: athlete.slug })}
              className="col-span-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MapIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Spots on map</span>
            </button>
          )}
        </div>

        {hasSisterLinks && (
          <div className="flex items-center gap-0.5 sm:gap-1.5">
            {speedSisterUrl && (
              <a
                href={speedSisterUrl.url}
                target="_blank"
                rel="noopener noreferrer"
                title={
                  speedSisterUrl.kind === "player"
                    ? "Open athlete profile on Apex Speed Run"
                    : "Open setter profile on Apex Speed Run"
                }
                className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[38px] px-2.5 rounded-lg text-zinc-600 dark:text-zinc-300 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
              >
                <span>Speed Run</span>
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            )}

            {skillSisterUrl && (
              <a
                href={skillSisterUrl.url}
                target="_blank"
                rel="noopener noreferrer"
                title={
                  skillSisterUrl.kind === "player"
                    ? "Open athlete profile on Apex Skill Run"
                    : "Open setter profile on Apex Skill Run"
                }
                className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[38px] px-2.5 rounded-lg text-zinc-600 dark:text-zinc-300 hover:text-purple-600 dark:hover:text-purple-400 hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
              >
                <span>Skill Run</span>
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
