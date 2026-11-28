import React, { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { PROGRESSION_LEVELS, cn, getLevelConfig } from "../../../lib/apw-utils";
import { BeltMark, FoundationsMark } from "../../common/BeltMark";

const BELT_KEY_STORAGE = "apw_show_belt_key_v1";

const getInitialShowKey = (): boolean => {
  try {
    const saved = localStorage.getItem(BELT_KEY_STORAGE);
    if (saved === "1") return true;
    if (saved === "0") return false;
  } catch {
    // ignore storage errors
  }
  return typeof window !== "undefined" ? window.innerWidth >= 768 : true;
};

interface HomeBeltKeyProps {
  onSelectBeltLevel: (level: number) => void;
  onViewFoundationsGraduates: () => void;
}

export const HomeBeltKey: React.FC<HomeBeltKeyProps> = ({
  onSelectBeltLevel,
  onViewFoundationsGraduates,
}) => {
  const [showKey, setShowKey] = useState<boolean>(getInitialShowKey);

  const toggleShowKey = () => {
    setShowKey((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(BELT_KEY_STORAGE, next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  };

  return (
    <section
      aria-label="Belt progression key"
      className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 overflow-hidden"
    >
      <button
        type="button"
        onClick={toggleShowKey}
        aria-expanded={showKey}
        className="w-full min-h-[56px] px-5 sm:px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-zinc-50 dark:hover:bg-white/[0.02] transition-colors cursor-pointer"
      >
        <div>
          <h2 className="font-display text-sm sm:text-base font-bold text-zinc-950 dark:text-white">
            Belt Progression Key (0–100+)
          </h2>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
            12 tiers across Speed, Skill, and Style (plus coaching progress up to 100% Certified) ·
            Select any tier to filter players.
          </p>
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
                    <BeltMark level={level} size="sm" />
                    <span className="font-display text-[10px] uppercase tracking-widest font-bold opacity-90 mt-1.5">
                      {cfg.label}
                    </span>
                    <span className="font-mono text-sm sm:text-base font-bold tabular-nums leading-tight mt-0.5">
                      {cfg.rangeLabel}
                    </span>
                  </div>
                );
              }
              return (
                <button
                  key={level}
                  type="button"
                  onClick={() => onSelectBeltLevel(level)}
                  className={cn(
                    "flex flex-col items-center justify-center py-2.5 px-2 border rounded-xl transition-transform hover:scale-[1.02] active:scale-[0.98] cursor-pointer",
                    cfg.color,
                  )}
                >
                  <BeltMark level={level} size="sm" />
                  <span className="font-display text-[10px] uppercase tracking-widest font-bold opacity-90 mt-1.5">
                    {cfg.label}
                  </span>
                  <span className="font-mono text-sm sm:text-base font-bold tabular-nums leading-tight mt-0.5">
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
                Earned by completing all 26 beginner curriculum assignments with verified public
                video proof.
              </span>
            </div>
            <button
              type="button"
              onClick={onViewFoundationsGraduates}
              className="min-h-[44px] inline-flex items-center font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              View graduates →
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
