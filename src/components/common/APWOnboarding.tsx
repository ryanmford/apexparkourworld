import React, { useEffect, useState } from "react";
import { Award, ChevronLeft, ChevronRight, Medal, Shield, X } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { useAppStore } from "../../store/useAppStore";
import { PROGRESSION_LEVELS, getLevelConfig } from "../../lib/apw-utils";

const STEPS = [
  {
    icon: Shield,
    iconTint: "bg-blue-500/12 text-blue-600 dark:text-blue-400",
    title: "Belt Progression (0–100+)",
    body: "You level up independently in Speed, Skill, and Style. Every verified run or challenge adds +1 level, advancing through 12 belt tiers from White (1–9) to Ether (100+).",
    showBelts: true,
  },
  {
    icon: Award,
    iconTint: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400",
    title: "Foundations Badge (26 Proofs)",
    body: "Complete all 26 beginner curriculum training assignments with public video proof to earn your verified Foundations badge on the leaderboard.",
    showBelts: false,
  },
  {
    icon: Medal,
    iconTint: "bg-purple-500/12 text-purple-600 dark:text-purple-400",
    title: "Coaching Certifications (0–400)",
    body: "Coaches track transparent progress across L1, Strength, Speed, and L2 certifications—each scored 0 to 100% and audited on the public record.",
    showBelts: false,
  },
];

export const APWOnboarding: React.FC = () => {
  const isOpen = useAppStore((s) => s.isOnboardingOpen);
  const setIsOpen = useAppStore((s) => s.setIsOnboardingOpen);
  const setSubmitOpen = useAppStore((s) => s.setIsSubmitModalOpen);
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    setStep(0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, setIsOpen]);

  const current = STEPS[step];
  const Icon = current.icon;

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[140] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="How APEX PARKOUR WORLD works"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsOpen(false)}
            className="absolute inset-0 bg-black/65 backdrop-blur-sm"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.16 }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md rounded-2xl border border-zinc-200 dark:border-white/12 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-2xl p-6 space-y-6"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                Step {step + 1} of {STEPS.length}
              </span>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close guide"
                className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-zinc-500 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 py-2">
              <div className={`w-11 h-11 rounded-2xl flex items-center justify-center ${current.iconTint}`}>
                <Icon className="w-5 h-5" />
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
                        className="emoji-font text-base leading-none"
                      >
                        {cfg.emoji}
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
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-5 rounded-xl bg-blue-600 text-white font-display text-xs font-bold uppercase tracking-wider hover:bg-blue-500 transition-colors cursor-pointer"
                >
                  Start Verifying
                </button>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
