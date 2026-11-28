import React from "react";
import { Check } from "lucide-react";
import { cancelPrefetchAthleteDetail, prefetchAthleteDetail } from "../../../hooks/useAPWData";
import {
  cn,
  getAthleteDefaultSection,
  getAthleteTotalClips,
  getCoachCertSummary,
  getEarnedPlayerBelts,
  getLevelConfig,
} from "../../../lib/apw-utils";
import { BeltMark, FoundationsMark } from "../../common/BeltMark";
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
  const earnedBelts = getEarnedPlayerBelts(athlete);
  const spdCfg = getLevelConfig(athlete.speedLevel);
  const sklCfg = getLevelConfig(athlete.skillLevel);
  const stlCfg = getLevelConfig(athlete.styleLevel);

  return (
    <button
      type="button"
      onMouseEnter={() => prefetchAthleteDetail(athlete.slug)}
      onMouseLeave={() => cancelPrefetchAthleteDetail(athlete.slug)}
      onFocus={() => prefetchAthleteDetail(athlete.slug)}
      onClick={onSelect}
      className="text-left rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 p-5 hover:border-zinc-900/40 dark:hover:border-white/35 transition-colors space-y-2 cursor-pointer"
    >
      <div className="text-[11px] font-display font-bold uppercase tracking-wider text-zinc-900 dark:text-white">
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
        {earnedBelts.length > 0 && (
          <span className="inline-flex items-center gap-1 shrink-0">
            {earnedBelts.map((b) => (
              <BeltMark
                key={b.trackLabel}
                level={b.level}
                size="xs"
                title={`${b.trackLabel}: ${b.config.label} (LVL ${b.level})`}
              />
            ))}
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono tabular-nums text-zinc-600 dark:text-zinc-400">
        <span className={cn("inline-flex items-center gap-1 font-semibold", spdCfg.textColor)}>
          <BeltMark level={athlete.speedLevel} size="xs" />
          <span>Spd {athlete.speedLevel}</span>
        </span>
        <span aria-hidden="true">·</span>
        <span className={cn("inline-flex items-center gap-1 font-semibold", sklCfg.textColor)}>
          <BeltMark level={athlete.skillLevel} size="xs" />
          <span>Skl {athlete.skillLevel}</span>
        </span>
        {athlete.styleLevel > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span className={cn("inline-flex items-center gap-1 font-semibold", stlCfg.textColor)}>
              <BeltMark level={athlete.styleLevel} size="xs" />
              <span>Stl {athlete.styleLevel}</span>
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
      className="text-left rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 p-5 hover:border-sky-500/45 transition-colors space-y-2 cursor-pointer"
    >
      <div className="text-[11px] font-display font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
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
            const cfg = getLevelConfig(track.value);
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
  const earnedBelts = getEarnedPlayerBelts(athlete);
  const totalClips = getAthleteTotalClips(athlete);

  return (
    <button
      type="button"
      onMouseEnter={() => prefetchAthleteDetail(athlete.slug)}
      onMouseLeave={() => cancelPrefetchAthleteDetail(athlete.slug)}
      onFocus={() => prefetchAthleteDetail(athlete.slug)}
      onClick={onSelect}
      className="text-left rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 p-5 hover:border-emerald-500/45 transition-colors space-y-2 cursor-pointer"
    >
      <div className="text-[11px] font-display font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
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
        {earnedBelts.length > 0 && (
          <span className="inline-flex items-center gap-1 shrink-0">
            {earnedBelts.map((b) => (
              <BeltMark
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
          {athlete.foundations?.completedCount ?? 26}/{athlete.foundations?.totalCount ?? 26}{" "}
          Verified Proofs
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
      className="text-left rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 p-5 hover:border-zinc-900/40 dark:hover:border-white/35 transition-colors space-y-2 cursor-pointer"
    >
      <div className="text-[11px] font-display font-bold uppercase tracking-wider text-zinc-900 dark:text-white">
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
          {stats.leadSets}L/{stats.assistSets}A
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
      <h2 className="font-display text-xs font-bold uppercase tracking-[0.14em] text-zinc-600 dark:text-zinc-400">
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
