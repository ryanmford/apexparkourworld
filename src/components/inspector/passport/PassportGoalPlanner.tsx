import React, { useEffect, useMemo, useState } from "react";
import { ChevronDown, Map as MapIcon, Plus, Target } from "lucide-react";
import {
  PROGRESSION_LEVELS,
  buildLevelUpGoalPlan,
  cn,
  getLevelConfig,
  getNextLevelTarget,
  type CoachCertSummary,
} from "../../../lib/apw-utils";
import { useAppStore } from "../../../store/useAppStore";
import { LevelMark } from "../../common/LevelMark";
import type { Athlete, Track } from "../../../types";

type PlannerTrack = Track | "coaching";

interface PassportGoalPlannerProps {
  athlete: Athlete;
  coachSummary: CoachCertSummary | null;
  isPinned: boolean;
  onViewOnMap?: (params: {
    track?: "speed" | "skill";
    cleared?: "cleared" | "uncleared";
  }) => void;
}

export const PassportGoalPlanner: React.FC<PassportGoalPlannerProps> = ({
  athlete,
  coachSummary,
  isPinned,
  onViewOnMap,
}) => {
  const openSubmitModal = useAppStore((s) => s.openSubmitModal);
  const pinnedAthleteSlug = useAppStore((s) => s.pinnedAthleteSlug);
  const isViewingOtherAthlete = Boolean(pinnedAthleteSlug && !isPinned);

  const defaultTrack: PlannerTrack = useMemo(() => {
    const candidates: Array<{ track: Track; level: number; target: ReturnType<typeof getNextLevelTarget> }> = [
      { track: "speed", level: athlete.speedLevel, target: getNextLevelTarget(athlete.speedLevel) },
      { track: "skill", level: athlete.skillLevel, target: getNextLevelTarget(athlete.skillLevel) },
      ...(athlete.styleLevel > 0
        ? [{ track: "style" as const, level: athlete.styleLevel, target: getNextLevelTarget(athlete.styleLevel) }]
        : []),
    ];
    const activeOpen = candidates
      .filter((c) => c.level > 0 && !c.target.isMax)
      .sort((a, b) => a.target.remaining - b.target.remaining || b.level - a.level);
    if (activeOpen.length > 0) return activeOpen[0].track;
    if (athlete.totalRuns === 0 && coachSummary) return "coaching";
    return athlete.speedLevel >= athlete.skillLevel ? "speed" : "skill";
  }, [athlete.skillLevel, athlete.speedLevel, athlete.styleLevel, athlete.totalRuns, coachSummary]);

  const [isExpanded, setIsExpanded] = useState(false);
  const [selectedTrack, setSelectedTrack] = useState<PlannerTrack>(defaultTrack);
  const [selectedTarget, setSelectedTarget] = useState<number>(0);

  useEffect(() => {
    setSelectedTrack(defaultTrack);
    setSelectedTarget(0);
  }, [athlete.slug, defaultTrack]);

  const currentLevel =
    selectedTrack === "speed"
      ? athlete.speedLevel
      : selectedTrack === "skill"
        ? athlete.skillLevel
        : selectedTrack === "style"
          ? athlete.styleLevel
          : 0;

  const availableTargets = useMemo<number[]>(() => {
    if (selectedTrack === "coaching") return [];
    return PROGRESSION_LEVELS.map(Number).filter((lvl) => lvl > currentLevel);
  }, [currentLevel, selectedTrack]);

  const nextLevel = useMemo(() => getNextLevelTarget(currentLevel), [currentLevel]);

  const effectiveTarget = useMemo(() => {
    if (availableTargets.length === 0) return currentLevel;
    if (availableTargets.includes(selectedTarget)) return selectedTarget;
    return availableTargets[0];
  }, [availableTargets, currentLevel, selectedTarget]);

  const plan = useMemo(
    () => buildLevelUpGoalPlan(currentLevel, effectiveTarget),
    [currentLevel, effectiveTarget],
  );

  const trackTabs: Array<{ id: PlannerTrack; label: string; dotClass: string }> = [
    { id: "speed", label: "Speed", dotClass: "bg-blue-500" },
    { id: "skill", label: "Skill", dotClass: "bg-purple-500" },
    { id: "style", label: "Style", dotClass: "bg-orange-500" },
    ...(coachSummary ? [{ id: "coaching" as const, label: "Coaching", dotClass: "bg-sky-500" }] : []),
  ];

  const remainingCoachPoints = athlete.coaching
    ? Math.max(0, 400 - athlete.coaching.total)
    : 0;

  return (
    <div className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/40 overflow-hidden">
      <button
        type="button"
        onClick={() => setIsExpanded((v) => !v)}
        aria-expanded={isExpanded}
        className="w-full flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 min-h-[52px] text-left hover:bg-zinc-100/70 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Target className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-600 dark:text-zinc-300">
              {coachSummary ? "Level-Up & Cert Planner" : "Level-Up Planner"}
            </div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums truncate mt-0.5">
              {selectedTrack === "coaching" && coachSummary
                ? remainingCoachPoints === 0
                  ? "All 4 certifications complete (400/400 pts)"
                  : `${coachSummary.earnedCount}/4 certified · ${remainingCoachPoints} pts to 400`
                : nextLevel.isMax
                  ? `Ether reached (${currentLevel})`
                  : `${nextLevel.remaining} ${nextLevel.remaining === 1 ? "run" : "runs"} to ${nextLevel.nextTier.label} (${nextLevel.nextThreshold})`}
            </div>
          </div>
        </div>
        <ChevronDown
          className={cn(
            "w-4 h-4 text-zinc-400 shrink-0 transition-transform duration-200",
            isExpanded && "rotate-180",
          )}
          aria-hidden="true"
        />
      </button>

      {isExpanded && (
        <div className="px-4 sm:px-5 pb-4 sm:pb-5 pt-2 border-t border-zinc-200/80 dark:border-white/[0.08] space-y-4">
          {/* Discipline Selector */}
          <div className="flex flex-wrap items-center gap-1.5">
            {trackTabs.map((tab) => {
              const active = selectedTrack === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setSelectedTrack(tab.id);
                    setSelectedTarget(0);
                  }}
                  className={cn(
                    "inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[40px] px-3 rounded-xl text-xs font-semibold border transition-colors cursor-pointer",
                    active
                      ? "bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 border-transparent"
                      : "border-zinc-200 dark:border-white/10 bg-white dark:bg-[#09090b] text-zinc-700 dark:text-zinc-300 hover:border-zinc-400 dark:hover:border-white/25",
                  )}
                >
                  <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", tab.dotClass)} aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {selectedTrack === "coaching" && coachSummary ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {coachSummary.tracks.map((t) => {
                  const remaining = Math.max(0, 100 - t.value);
                  return (
                    <div
                      key={t.id}
                      className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#09090b] p-3"
                    >
                      <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
                        {t.shortLabel}
                      </div>
                      <div className="mt-1 font-mono text-base font-bold tabular-nums text-zinc-950 dark:text-white">
                        {remaining === 0 ? "100%" : `+${remaining}%`}
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                        {remaining === 0 ? "Certified" : "to certify"}
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                Complete remaining curriculum modules across L1, Strength, Speed, and L2 to reach 100% per certification track.
              </p>
              {remainingCoachPoints > 0 && !isViewingOtherAthlete && (
                <button
                  type="button"
                  onClick={() => {
                    const nextTrack =
                      coachSummary.inProgress[0]?.label || coachSummary.notStarted[0]?.label;
                    openSubmitModal({
                      category: "coaching",
                      athleteName: isPinned ? athlete.name : undefined,
                      targetName: nextTrack,
                    });
                  }}
                  className="inline-flex items-center gap-2 min-h-[44px] px-3.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Verify coaching progress</span>
                </button>
              )}
            </div>
          ) : availableTargets.length === 0 ? (
            <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#09090b] p-3.5 flex items-center justify-between gap-3">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-zinc-800 dark:text-zinc-200">
                <LevelMark level={100} size="sm" title="Ether" />
                <span>Maximum level-up tier reached (Ether · LVL {currentLevel}).</span>
              </div>
            </div>
          ) : (
            <div className="space-y-3.5">
              {/* Target Level-Up Tier Picker */}
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400 mb-2">
                  Target Level-Up Tier
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {availableTargets.map((lvl) => {
                    const cfg = getLevelConfig(lvl);
                    const active = effectiveTarget === lvl;
                    return (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setSelectedTarget(lvl)}
                        className={cn(
                          "inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer",
                          active
                            ? "border-zinc-950 dark:border-white bg-zinc-950 text-white dark:bg-white dark:text-zinc-950"
                            : "border-zinc-200 dark:border-white/10 bg-white dark:bg-[#09090b] text-zinc-700 dark:text-zinc-300 hover:border-zinc-400 dark:hover:border-white/25",
                        )}
                      >
                        <LevelMark level={lvl} size="xs" title={cfg.label} />
                        <span>{cfg.label}</span>
                        <span className="font-mono text-[11px] opacity-75 tabular-nums">
                          {lvl}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Plan Readout */}
              <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#09090b] p-3.5 sm:p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-zinc-950 dark:text-white">
                    <LevelMark level={plan.currentLevel} size="sm" title={plan.currentTier.label} />
                    <span className="font-mono tabular-nums">{plan.currentLevel}</span>
                    <span className="text-zinc-400">→</span>
                    <LevelMark level={plan.targetLevel} size="sm" title={plan.targetTier.label} />
                    <span>{plan.targetTier.label}</span>
                    <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                      ({plan.targetLevel})
                    </span>
                  </div>
                  <div className="font-mono text-sm font-bold tabular-nums text-zinc-950 dark:text-white">
                    +{plan.runsNeeded} verified {plan.runsNeeded === 1 ? "run" : "runs"}
                  </div>
                </div>

                {plan.milestoneLevels.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-600 dark:text-zinc-400">
                    <span className="font-medium">Audits along the way:</span>
                    {plan.milestoneLevels.map((m) => (
                      <span
                        key={m}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-zinc-100 dark:bg-white/[0.06] font-mono tabular-nums text-zinc-800 dark:text-zinc-200"
                      >
                        <LevelMark level={m} size="xs" />
                        <span>#{m}</span>
                      </span>
                    ))}
                  </div>
                )}

                {onViewOnMap && (selectedTrack === "speed" || selectedTrack === "skill") && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        onViewOnMap({
                          track: selectedTrack,
                          cleared: isPinned ? "uncleared" : undefined,
                        })
                      }
                      className="inline-flex items-center gap-2 min-h-[44px] px-3.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                    >
                      <MapIcon className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {isPinned
                          ? `Find uncleared ${selectedTrack === "speed" ? "Speed" : "Skill"} spots on map`
                          : `Explore ${selectedTrack === "speed" ? "Speed" : "Skill"} spots on map`}
                      </span>
                    </button>
                  </div>
                )}

                {selectedTrack === "style" && !isViewingOtherAthlete && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        openSubmitModal({
                          category: "style",
                          athleteName: isPinned ? athlete.name : undefined,
                        })
                      }
                      className="inline-flex items-center gap-2 min-h-[44px] px-3.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Verify Style clip</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
