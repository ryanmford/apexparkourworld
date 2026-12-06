import React from "react";
import { Check } from "lucide-react";
import { cancelPrefetchAthleteDetail, prefetchAthleteDetail } from "../../../hooks/useAPWData";
import {
  FOUNDATIONS_REQUIRED_CLIPS,
  cn,
  getAthleteDefaultSection,
  getAthleteTotalClips,
  getCoachCertPalette,
  getCoachCertSummary,
  getEarnedPlayerLevels,
  getLevelConfig,
} from "../../../lib/apw-utils";
import { LevelMark, FoundationsMark } from "../../common/LevelMark";
import type { Athlete, ProfileSection } from "../../../types";

interface HomeSpotlightsProps {
  dailyPlayer: Athlete | null;
  dailySetter?: Athlete | null;
  dailyCoach: Athlete | null;
  dailyFoundations: Athlete | null;
  onSelectAthlete: (athlete: Athlete, section?: ProfileSection) => void;
}

const PlayerSpotlightCard: React.FC<{
  athlete: Athlete;
  onSelect: () => void;
}> = ({ athlete, onSelect }) => {
  const speCfg = getLevelConfig(athlete.speedLevel);
  const skiCfg = getLevelConfig(athlete.skillLevel);
  const freCfg = getLevelConfig(athlete.freeLevel);

  return (
    <button
      type="button"
      onMouseEnter={() => prefetchAthleteDetail(athlete.slug)}
      onMouseLeave={() => cancelPrefetchAthleteDetail(athlete.slug)}
      onFocus={() => prefetchAthleteDetail(athlete.slug)}
      onClick={onSelect}
      className="text-left rounded-2xl border border-zinc-200 dark:border-white/[0.09] bg-white dark:bg-[#09090b] p-5 hover:border-zinc-900/35 dark:hover:border-white/30 active:scale-[0.99] transition-all space-y-2 cursor-pointer"
    >
      <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
        Player of the Day
      </div>
      <div className="flex items-center gap-[0.35em] min-w-0 text-base sm:text-lg">
        {athlete.flag && (
          <span className="emoji-font text-lg leading-none shrink-0">
            {athlete.flag.split(" ")[0]}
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
  );
};

const CoachSpotlightCard: React.FC<{
  athlete: Athlete;
  onSelect: () => void;
}> = ({ athlete, onSelect }) => {
  const coachSummary = getCoachCertSummary(athlete.coaching);

  return (
    <button
      type="button"
      onMouseEnter={() => prefetchAthleteDetail(athlete.slug)}
      onMouseLeave={() => cancelPrefetchAthleteDetail(athlete.slug)}
      onFocus={() => prefetchAthleteDetail(athlete.slug)}
      onClick={onSelect}
      className="text-left rounded-2xl border border-zinc-200 dark:border-white/[0.09] bg-white dark:bg-[#09090b] p-5 hover:border-zinc-900/35 dark:hover:border-white/30 active:scale-[0.99] transition-all space-y-2 cursor-pointer"
    >
      <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
        Coach of the Day
      </div>
      <div className="flex items-center gap-[0.35em] min-w-0 text-base sm:text-lg">
        {athlete.flag && (
          <span className="emoji-font text-lg leading-none shrink-0">
            {athlete.flag.split(" ")[0]}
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
  );
};

const FoundationsSpotlightCard: React.FC<{
  athlete: Athlete;
  onSelect: () => void;
}> = ({ athlete, onSelect }) => {
  const earnedLevels = getEarnedPlayerLevels(athlete);
  const totalClips = getAthleteTotalClips(athlete);

  return (
    <button
      type="button"
      onMouseEnter={() => prefetchAthleteDetail(athlete.slug)}
      onMouseLeave={() => cancelPrefetchAthleteDetail(athlete.slug)}
      onFocus={() => prefetchAthleteDetail(athlete.slug)}
      onClick={onSelect}
      className="text-left rounded-2xl border border-zinc-200 dark:border-white/[0.09] bg-white dark:bg-[#09090b] p-5 hover:border-zinc-900/35 dark:hover:border-white/30 active:scale-[0.99] transition-all space-y-2 cursor-pointer"
    >
      <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
        <FoundationsMark size="xs" />
        <span>Foundations Graduate</span>
      </div>
      <div className="flex items-center gap-[0.35em] min-w-0 text-base sm:text-lg">
        {athlete.flag && (
          <span className="emoji-font text-lg leading-none shrink-0">
            {athlete.flag.split(" ")[0]}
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
  );
};

const SetterSpotlightCard: React.FC<{
  athlete: Athlete;
  onSelect: () => void;
}> = ({ athlete, onSelect }) => {
  const stats = athlete.setterStats;
  if (!stats) return null;

  return (
    <button
      type="button"
      onMouseEnter={() => prefetchAthleteDetail(athlete.slug)}
      onMouseLeave={() => cancelPrefetchAthleteDetail(athlete.slug)}
      onFocus={() => prefetchAthleteDetail(athlete.slug)}
      onClick={onSelect}
      className="text-left rounded-2xl border border-zinc-200 dark:border-white/[0.09] bg-white dark:bg-[#09090b] p-5 hover:border-zinc-900/35 dark:hover:border-white/30 active:scale-[0.99] transition-all space-y-2 cursor-pointer"
    >
      <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
        Setter of the Day
      </div>
      <div className="flex items-center gap-[0.35em] min-w-0 text-base sm:text-lg">
        {athlete.flag && (
          <span className="emoji-font text-lg leading-none shrink-0">
            {athlete.flag.split(" ")[0]}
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
  );
};

export const HomeSpotlights: React.FC<HomeSpotlightsProps> = ({
  dailyPlayer,
  dailySetter,
  dailyCoach,
  dailyFoundations,
  onSelectAthlete,
}) => {
  if (!dailyPlayer && !dailySetter && !dailyCoach && !dailyFoundations) return null;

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
          />
        )}
        {dailySetter && (
          <SetterSpotlightCard
            athlete={dailySetter}
            onSelect={() => onSelectAthlete(dailySetter, "setters")}
          />
        )}
        {dailyCoach && (
          <CoachSpotlightCard
            athlete={dailyCoach}
            onSelect={() => onSelectAthlete(dailyCoach, "coaches")}
          />
        )}
        {dailyFoundations && (
          <FoundationsSpotlightCard
            athlete={dailyFoundations}
            onSelect={() =>
              onSelectAthlete(dailyFoundations, getAthleteDefaultSection(dailyFoundations))
            }
          />
        )}
      </div>
    </section>
  );
};
