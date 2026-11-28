import React, { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, MapPin, Medal, Shield, X } from "lucide-react";
import { useAppStore } from "../../store/useAppStore";
import { PROGRESSION_LEVELS, getLevelConfig } from "../../lib/apw-utils";
import { APWModalShell } from "./APWModalShell";
import { BeltMark, FoundationsMark } from "./BeltMark";

const STEPS: Array<{
  icon?: React.ComponentType<{ className?: string }>;
  useFoundationsMark?: boolean;
  iconTint: string;
  title: string;
  body: string;
  showBelts: boolean;
}> = [
  {
    useFoundationsMark: true,
    iconTint: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400",
    title: "Foundations (26 Proofs)",
    body: "Start here. Complete all 26 core parkour training assignments with public video proof to build your general movement base and earn verified Foundations.",
    showBelts: false,
  },
  {
    icon: Shield,
    iconTint: "bg-zinc-900/10 text-zinc-900 dark:bg-white/10 dark:text-white",
    title: "Belt Progression (0–100+)",
    body: "With your foundation in place, branch into Speed, Skill, and Style independently. Every verified run in a discipline adds +1 level across 12 belt tiers from White (1–9) to Ether (100+).",
    showBelts: true,
  },
  {
    icon: MapPin,
    iconTint: "bg-blue-500/12 text-blue-600 dark:text-blue-400",
    title: "Course Setters & Global Map",
    body: "Find verified Speed courses and Skill challenges near you on the Global Spot Map, track cleared spots against your pinned profile, and credit the Setters who built each line.",
    showBelts: false,
  },
  {
    icon: Medal,
    iconTint: "bg-sky-500/12 text-sky-600 dark:text-sky-400",
    title: "Coaching Certifications",
    body: "Ready to teach? Pursue four standalone credentials—LVL 1, Strength, Speed, and LVL 2—and earn coaching certifications to display on the public record.",
    showBelts: false,
  },
];

export const APWOnboarding: React.FC = () => {
  const isOpen = useAppStore((s) => s.isOnboardingOpen);
  const setIsOpen = useAppStore((s) => s.setIsOnboardingOpen);
  const setSubmitOpen = useAppStore((s) => s.setIsSubmitModalOpen);
  const [step, setStep] = useState(0);

  const handleClose = useCallback(() => setIsOpen(false), [setIsOpen]);

  useEffect(() => {
    if (isOpen) {
      setStep(0);
    }
  }, [isOpen]);

  const current = STEPS[step];
  const Icon = current.icon;

  return (
    <APWModalShell
      isOpen={isOpen}
      onClose={handleClose}
      ariaLabel="How APEX PARKOUR WORLD works"
      panelClassName="p-6 space-y-6"
    >
      <div className="flex items-center justify-between">
        <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
          Step {step + 1} of {STEPS.length}
        </span>
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close guide"
          className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="space-y-3 py-2">
        <div className={`w-11 h-11 rounded-2xl flex items-center justify-center ${current.iconTint}`}>
          {current.useFoundationsMark ? (
            <FoundationsMark size="lg" />
          ) : (
            Icon && <Icon className="w-5 h-5" />
          )}
        </div>
        <h2 className="font-display text-xl font-bold tracking-tight">
          {current.title}
        </h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
          {current.body}
        </p>
        {current.showBelts && (
          <div className="flex items-center justify-between gap-1 pt-2">
            {PROGRESSION_LEVELS.map((lvl) => {
              const cfg = getLevelConfig(lvl);
              return (
                <span
                  key={lvl}
                  title={`${cfg.label} (${cfg.rangeLabel})`}
                  className="inline-flex items-center justify-center"
                >
                  <BeltMark level={lvl} size="md" />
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
            className="inline-flex items-center gap-1 min-h-[44px] px-5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 font-display text-xs font-bold uppercase tracking-wider hover:opacity-90 transition-opacity cursor-pointer"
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
            className="inline-flex items-center gap-1.5 min-h-[44px] px-5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 font-display text-xs font-bold uppercase tracking-wider hover:opacity-90 transition-opacity cursor-pointer"
          >
            Start Verifying
          </button>
        )}
      </div>
    </APWModalShell>
  );
};
