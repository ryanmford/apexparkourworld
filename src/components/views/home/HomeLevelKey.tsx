import React, { useState } from "react";
import { ArrowRight, ChevronDown, ChevronUp } from "lucide-react";
import {
  FOUNDATIONS_REQUIRED_CLIPS,
  PROGRESSION_LEVELS,
  cn,
  getLevelConfig,
} from "../../../lib/apw-utils";
import { LevelMark, FoundationsMark } from "../../common/LevelMark";

const LEVEL_KEY_STORAGE = "apw_show_level_key_v1";

const getInitialShowKey = (): boolean => {
  try {
    const saved = localStorage.getItem(LEVEL_KEY_STORAGE);
    if (saved === "1") return true;
    if (saved === "0") return false;
  } catch {
    // ignore storage errors
  }
  return typeof window !== "undefined" ? window.innerWidth >= 768 : true;
};

interface HomeLevelKeyProps {
  onSelectLevel: (level: number) => void;
  onViewFoundationsGraduates: () => void;
}

export const HomeLevelKey: React.FC<HomeLevelKeyProps> = ({
  onSelectLevel,
  onViewFoundationsGraduates,
}) => {
  const [showKey, setShowKey] = useState<boolean>(getInitialShowKey);

  const toggleShowKey = () => {
    setShowKey((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(LEVEL_KEY_STORAGE, next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  };

  return (
    <section
      aria-label="Level-Up System key"
      className="rounded-2xl border border-zinc-200 dark:border-white/[0.09] bg-white dark:bg-[#09090b] overflow-hidden"
    >
      <button
        type="button"
        onClick={toggleShowKey}
        aria-expanded={showKey}
        className="w-full min-h-[56px] px-5 sm:px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-zinc-50 dark:hover:bg-white/[0.02] transition-colors cursor-pointer"
      >
        <div className="min-w-0">
          <h2 className="font-display text-sm sm:text-base font-bold text-zinc-950 dark:text-white">
            Level-Up System (0–100+)
          </h2>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
            12 level-up tiers across Speed, Skill, and Free · 1 verified run = +1 level.
          </p>
          {!showKey && (
            <div className="flex items-center gap-1.5 mt-2 overflow-hidden" aria-hidden="true">
              {PROGRESSION_LEVELS.map((lvl) => (
                <LevelMark key={lvl} level={lvl} size="xs" />
              ))}
            </div>
          )}
        </div>
        <span className="inline-flex items-center gap-1 text-xs font-medium text-zinc-600 dark:text-zinc-400 shrink-0">
          {showKey ? (
            <>
              Hide <ChevronUp className="w-4 h-4" />
            </>
          ) : (
            <>
              Show <ChevronDown className="w-4 h-4" />
            </>
          )}
        </span>
      </button>

      {showKey && (
        <div className="px-5 sm:px-6 pb-6 pt-3 border-t border-zinc-100 dark:border-white/[0.06] space-y-5">
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
            {PROGRESSION_LEVELS.map((level) => {
              const cfg = getLevelConfig(level);
              if (level === 0) {
                return (
                  <div
                    key={level}
                    title="Starting tier before your first verified run"
                    className={cn(
                      "flex flex-col items-center justify-center py-2.5 px-2 border rounded-xl opacity-80 cursor-default",
                      cfg.color,
                    )}
                  >
                    <LevelMark level={level} size="sm" />
                    <span className="text-[11px] font-semibold opacity-90 mt-1.5">
                      {cfg.label}
                    </span>
                    <span className="font-mono text-xs sm:text-sm font-bold tabular-nums leading-tight mt-0.5">
                      {cfg.rangeLabel}
                    </span>
                  </div>
                );
              }
              return (
                <button
                  key={level}
                  type="button"
                  onClick={() => onSelectLevel(level)}
                  className={cn(
                    "flex flex-col items-center justify-center py-2.5 px-2 border rounded-xl transition-transform hover:scale-[1.02] active:scale-[0.98] cursor-pointer",
                    cfg.color,
                  )}
                >
                  <LevelMark level={level} size="sm" />
                  <span className="text-[11px] font-semibold opacity-90 mt-1.5">
                    {cfg.label}
                  </span>
                  <span className="font-mono text-xs sm:text-sm font-bold tabular-nums leading-tight mt-0.5">
                    {cfg.rangeLabel}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="pt-4 border-t border-zinc-100 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-600 dark:text-zinc-400">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400">
                <FoundationsMark size="xs" />
                <span>Foundations</span>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Earned by completing all {FOUNDATIONS_REQUIRED_CLIPS} beginner curriculum
                assignments with verified public video proof.
              </span>
            </div>
            <button
              type="button"
              onClick={onViewFoundationsGraduates}
              className="min-h-[44px] sm:min-h-[32px] inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              <span>View graduates</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
