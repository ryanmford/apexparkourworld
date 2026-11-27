import React from "react";
import {
  Check,
  ExternalLink,
  Medal,
  Pin,
  Swords,
  Video,
} from "lucide-react";
import {
  CONFIG,
  buildSisterAppUrl,
  cn,
  formatCoachCredentials,
  getAthleteTotalClips,
  getEarnedPlayerBelts,
  getLevelConfig,
} from "../../../lib/apw-utils";
import type { CoachCertSummary } from "../../../lib/apw-utils";
import { useAppStore } from "../../../store/useAppStore";
import type { Athlete } from "../../../types";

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
        const cfg = getLevelConfig(track.value);
        return (
          <div
            key={track.id}
            className={cn(
              "flex flex-col items-center justify-center min-w-[68px] px-2.5 py-2 rounded-xl border",
              cfg.color,
            )}
          >
            <span className="text-[10px] font-display font-bold uppercase tracking-wider opacity-90">
              {track.compactLabel}
            </span>
            {track.earned ? (
              <>
                <Check
                  className="w-5 h-5 stroke-[2.5] text-zinc-900 dark:text-white opacity-90 mt-1 shrink-0"
                  aria-hidden="true"
                />
                <span className="text-[9px] font-display font-bold uppercase tracking-wider opacity-90 leading-none mt-1">
                  Certified
                </span>
              </>
            ) : (
              <>
                <span className="font-mono text-xl font-bold tabular-nums leading-tight mt-0.5">
                  {track.value}%
                </span>
                <span className="text-[9px] font-display font-semibold opacity-80 leading-none mt-0.5">
                  {cfg.label}
                </span>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
};

interface PassportHeaderProps {
  athlete: Athlete;
  coachSummary: CoachCertSummary | null;
  hasRuns: boolean;
  preferCoachReadout: boolean;
  isCompareOpen: boolean;
  isPinned: boolean;
  onToggleCompare: () => void;
  onTogglePin: () => void;
}

export const PassportHeader: React.FC<PassportHeaderProps> = ({
  athlete,
  coachSummary,
  hasRuns,
  preferCoachReadout,
  isCompareOpen,
  isPinned,
  onToggleCompare,
  onTogglePin,
}) => {
  const theme = useAppStore((s) => s.theme);
  const earnedPlayerBelts = getEarnedPlayerBelts(athlete);
  const coaching = athlete.coaching;
  const showPlayerBeltTiles = !(preferCoachReadout && coachSummary) && hasRuns;

  const totalClips = getAthleteTotalClips(athlete);
  const metaItems: React.ReactNode[] = [];
  if (totalClips > 0) {
    metaItems.push(
      <span key="clips" className="font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
        {totalClips} total {totalClips === 1 ? "clip" : "clips"}
      </span>,
    );
  }
  if (athlete.videoProofCount && athlete.videoProofCount > 0) {
    metaItems.push(
      <span key="proofs" className="inline-flex items-center gap-1 font-mono tabular-nums">
        <Video className="w-3 h-3 shrink-0" aria-hidden="true" />
        <span>
          {athlete.videoProofCount} {athlete.videoProofCount === 1 ? "proof" : "proofs"}
        </span>
      </span>,
    );
  }
  if (athlete.latestActivityDate && athlete.latestActivityDate !== "?") {
    metaItems.push(
      <span key="latest" className="font-mono tabular-nums">
        Last active {athlete.latestActivityDate}
      </span>,
    );
  }
  if (athlete.uniqueCountries > 0) {
    metaItems.push(
      <span key="geo">
        {athlete.uniqueCities} {athlete.uniqueCities === 1 ? "city" : "cities"},{" "}
        {athlete.uniqueCountries}{" "}
        {athlete.uniqueCountries === 1 ? "country" : "countries"}
      </span>,
    );
  }
  if (coaching && coachSummary) {
    if (coachSummary.earnedCount > 0) {
      metaItems.push(
        <span
          key="coach"
          className="inline-flex items-center gap-1 font-medium text-sky-600 dark:text-sky-400"
        >
          <Medal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{formatCoachCredentials(coaching)}</span>
        </span>,
      );
    } else {
      metaItems.push(
        <span key="coach" className="font-mono tabular-nums">
          {formatCoachCredentials(coaching)}
        </span>,
      );
    }
  }
  if (athlete.foundations?.earned) {
    metaItems.push(
      <span
        key="foundations"
        className="inline-flex items-center gap-1 font-medium text-green-600 dark:text-green-400"
      >
        <span className="emoji-font text-xs leading-none shrink-0" aria-hidden="true">
          ✅
        </span>
        <span>
          Foundations {athlete.foundations.completedCount}/{athlete.foundations.totalCount}
        </span>
      </span>,
    );
  }

  return (
    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-zinc-200 dark:border-white/10">
      <div className="space-y-2.5 min-w-0">
        <div className="flex items-center gap-[0.35em] flex-wrap text-2xl sm:text-3xl">
          {athlete.flag && (
            <span className="emoji-font text-2xl leading-none shrink-0">
              {athlete.flag.split(" ")[0]}
            </span>
          )}
          <h2 className="font-display font-bold tracking-tight text-zinc-950 dark:text-white leading-tight">
            {athlete.name}
          </h2>
          {!showPlayerBeltTiles && earnedPlayerBelts.length > 0 && (
            <span className="inline-flex items-center gap-[0.35em] shrink-0">
              {earnedPlayerBelts.map((badge) => (
                <span
                  key={badge.trackLabel}
                  className="emoji-font text-xl leading-none"
                  title={`${badge.trackLabel}: ${badge.config.label} (LVL ${badge.level})`}
                >
                  {badge.config.emoji}
                </span>
              ))}
            </span>
          )}
        </div>

        {metaItems.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-600 dark:text-zinc-400">
            {metaItems.map((node, i) => (
              <React.Fragment key={i}>
                {i > 0 && <span aria-hidden="true">·</span>}
                {node}
              </React.Fragment>
            ))}
          </div>
        )}

        {/* Action buttons with >=44px touch targets */}
        <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs">
          <button
            type="button"
            onClick={onToggleCompare}
            className={cn(
              "inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg border font-medium transition-colors cursor-pointer",
              isCompareOpen
                ? "border-zinc-900 dark:border-white bg-zinc-900 text-white dark:bg-white dark:text-zinc-950"
                : "border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10",
            )}
          >
            <Swords className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isCompareOpen ? "Hide compare" : "Compare"}</span>
          </button>

          <button
            type="button"
            onClick={onTogglePin}
            aria-pressed={isPinned}
            className={cn(
              "inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg border font-medium transition-colors cursor-pointer",
              isPinned
                ? "border-zinc-900/40 dark:border-white/30 bg-zinc-900/10 dark:bg-white/10 text-zinc-950 dark:text-white"
                : "border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10",
            )}
          >
            <Pin className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isPinned ? "Pinned" : "Pin as me"}</span>
          </button>

          {athlete.speedRuns > 0 && (
            <a
              href={buildSisterAppUrl(CONFIG.LINKS.SPEED_RUN, {
                path: `/players/${encodeURIComponent(athlete.slug)}`,
                theme,
              })}
              target="_blank"
              rel="noopener noreferrer"
              title="Open athlete profile on Apex Speed Run"
              className="inline-flex items-center gap-1 min-h-[44px] px-2.5 rounded-lg text-zinc-600 dark:text-zinc-300 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
            >
              <span>Speed Run</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          )}

          {athlete.skillRuns > 0 && (
            <a
              href={buildSisterAppUrl(CONFIG.LINKS.SKILL_RUN, {
                path: `/players/${encodeURIComponent(athlete.slug)}`,
                theme,
              })}
              target="_blank"
              rel="noopener noreferrer"
              title="Open athlete profile on Apex Skill Run"
              className="inline-flex items-center gap-1 min-h-[44px] px-2.5 rounded-lg text-zinc-600 dark:text-zinc-300 hover:text-violet-600 dark:hover:text-violet-400 hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
            >
              <span>Skill Run</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          )}
        </div>
      </div>

      {/* Belt / Credential Readout Summary (respects /coaches/:slug section context) */}
      {preferCoachReadout && coachSummary ? (
        <CoachCertReadout summary={coachSummary} />
      ) : hasRuns ? (
        <div className="grid grid-cols-3 sm:flex sm:items-center gap-2 shrink-0 w-full sm:w-auto">
          {[
            { label: "Speed", level: athlete.speedLevel },
            { label: "Skill", level: athlete.skillLevel },
            { label: "Style", level: athlete.styleLevel },
          ].map(({ label, level }) => {
            const cfg = getLevelConfig(level);
            return (
              <div
                key={label}
                className={cn(
                  "flex flex-col items-center justify-center sm:min-w-[74px] px-2.5 py-2 rounded-xl border",
                  level === 0
                    ? "border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-zinc-400 bg-transparent"
                    : cfg.color,
                )}
              >
                <span className="inline-flex items-center gap-[0.35em] text-[10px] font-display font-bold uppercase tracking-wider opacity-90">
                  <span className="emoji-font text-xs leading-none">{cfg.emoji}</span>
                  <span>{label}</span>
                </span>
                <span className="font-mono text-2xl font-bold tabular-nums leading-tight mt-0.5">
                  {level}
                </span>
                <span className="text-[10px] font-display font-semibold opacity-80 leading-none mt-0.5">
                  {cfg.label}
                </span>
              </div>
            );
          })}
        </div>
      ) : coachSummary ? (
        <CoachCertReadout summary={coachSummary} />
      ) : null}
    </div>
  );
};
