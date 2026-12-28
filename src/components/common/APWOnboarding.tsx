import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { Award, ChevronLeft, ChevronRight, MapPin, Shield, X } from "lucide-react";
import { useAppStore } from "../../store/useAppStore";
import {
  FOUNDATIONS_REQUIRED_CLIPS,
  PROGRESSION_LEVELS,
  cn,
  getLevelConfig,
} from "../../lib/apw-utils";
import { APWModalShell } from "./APWModalShell";
import { LevelMark, FoundationsMark } from "./LevelMark";

const STEPS: Array<{
  icon?: React.ComponentType<{ className?: string }>;
  useFoundationsMark?: boolean;
  iconColor?: string;
  title: string;
  body: string;
  showLevels: boolean;
}> = [
  {
    useFoundationsMark: true,
    title: `Foundations (${FOUNDATIONS_REQUIRED_CLIPS} Proofs)`,
    body: `Start here. Complete all ${FOUNDATIONS_REQUIRED_CLIPS} core parkour training assignments with public video proof to build your general movement base and earn verified Foundations.`,
    showLevels: false,
  },
  {
    icon: Shield,
    iconColor: "text-zinc-900 dark:text-white",
    title: "Level-Up System (0–100+)",
    body: "With your foundation in place, branch into Speed, Skill, and Free independently. Every verified run adds +1 level—regardless of speed or difficulty—across 12 level-up tiers from White (1–9) to Ether (100+).",
    showLevels: true,
  },
  {
    icon: MapPin,
    iconColor: "text-zinc-900 dark:text-white",
    title: "Course Setters & Global Map",
    body: "Find verified Speed courses and Skill challenges near you on the Global Spot Map, track cleared spots against your pinned profile, and credit the Setters who built each line.",
    showLevels: false,
  },
  {
    icon: Award,
    iconColor: "text-sky-600 dark:text-sky-400",
    title: "Coaching Certifications",
    body: "Ready to teach? Pursue four standalone credentials—LVL 1, Strength, Speed, and LVL 2—and earn coaching certifications to display on the public record.",
    showLevels: false,
  },
];

export const APWOnboarding: React.FC = () => {
  const isOpen = useAppStore((s) => s.isOnboardingOpen);
  const setIsOpen = useAppStore((s) => s.setIsOnboardingOpen);
  const setSubmitOpen = useAppStore((s) => s.setIsSubmitModalOpen);
  const titleId = useId();
  const [step, setStep] = useState(0);
  const stepTabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleClose = useCallback(() => setIsOpen(false), [setIsOpen]);

  useEffect(() => {
    if (isOpen) {
      setStep(0);
    }
  }, [isOpen]);

  const handleStepKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let next: number | null = null;
    if (e.key === "ArrowRight") next = (idx + 1) % STEPS.length;
    else if (e.key === "ArrowLeft") next = (idx - 1 + STEPS.length) % STEPS.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = STEPS.length - 1;
    if (next === null) return;
    e.preventDefault();
    setStep(next);
    stepTabRefs.current[next]?.focus();
  };

  const current = STEPS[step];
  const Icon = current.icon;

  return (
    <APWModalShell
      isOpen={isOpen}
      onClose={handleClose}
      ariaLabel="How APEX PARKOUR WORLD works"
      ariaLabelledBy={titleId}
    >
      <div className="p-6 pt-3 sm:pt-6 space-y-6">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 tabular-nums">
              Step {step + 1} of {STEPS.length}
            </span>
            <div
              role="tablist"
              aria-label="Guide steps"
              className="flex items-center gap-0.5"
            >
              {STEPS.map((item, idx) => {
                const active = idx === step;
                return (
                  <button
                    key={item.title}
                    ref={(el) => {
                      stepTabRefs.current[idx] = el;
                    }}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-label={`Step ${idx + 1}: ${item.title}`}
                    tabIndex={active ? 0 : -1}
                    onClick={() => setStep(idx)}
                    onKeyDown={(e) => handleStepKeyDown(e, idx)}
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer group focus:outline-none"
                  >
                    <span
                      className={cn(
                        "h-1.5 rounded-full transition-all group-focus-visible:ring-2 group-focus-visible:ring-zinc-900 dark:group-focus-visible:ring-white group-focus-visible:ring-offset-2",
                        active
                          ? "w-5 bg-zinc-950 dark:bg-white"
                          : "w-1.5 bg-zinc-300 dark:bg-zinc-700 group-hover:bg-zinc-500 dark:group-hover:bg-zinc-500",
                      )}
                    />
                  </button>
                );
              })}
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close guide"
            className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-3 py-2">
          <div className="w-11 h-11 rounded-2xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-white/[0.04] flex items-center justify-center">
            {current.useFoundationsMark ? (
              <FoundationsMark size="lg" />
            ) : (
              Icon && <Icon className={`w-5 h-5 ${current.iconColor || ""}`} />
            )}
          </div>
          <h2 id={titleId} className="font-display text-xl font-bold tracking-tight">
            {current.title}
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
            {current.body}
          </p>
          {current.showLevels && (
            <div className="flex items-center justify-between gap-1 pt-2">
              {PROGRESSION_LEVELS.map((lvl) => {
                const cfg = getLevelConfig(lvl);
                return (
                  <span
                    key={lvl}
                    title={`${cfg.label} (${cfg.rangeLabel})`}
                    className="inline-flex items-center justify-center"
                  >
                    <LevelMark level={lvl} size="md" />
                  </span>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-zinc-200 dark:border-white/10">
          <button
            type="button"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="inline-flex items-center gap-1 min-h-[44px] px-3 text-xs font-medium text-zinc-600 dark:text-zinc-300 disabled:opacity-30 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" /> Back
          </button>

          {step < STEPS.length - 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s + 1)}
              className="inline-flex items-center gap-1 min-h-[44px] px-5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
            >
              Next <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                setSubmitOpen(true);
              }}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
            >
              Start verifying
            </button>
          )}
        </div>
      </div>
    </APWModalShell>
  );
};
