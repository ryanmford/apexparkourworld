import React, { useEffect } from "react";
import { Award, ExternalLink, Eye, Network, UploadCloud, X } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { useAppStore } from "../../store/useAppStore";
import { CONFIG } from "../../lib/apw-utils";

export const APWSubmitModal: React.FC = () => {
  const isOpen = useAppStore((s) => s.isSubmitModalOpen);
  const setIsOpen = useAppStore((s) => s.setIsSubmitModalOpen);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, setIsOpen]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[140] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Verify your progress"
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
            className="relative w-full max-w-md rounded-2xl border border-zinc-200 dark:border-white/12 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-white/10">
              <h2 className="font-display text-lg font-bold tracking-tight">
                Verify Your Progress
              </h2>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close verification dialog"
                className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-zinc-500 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-6">
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Every belt level, Foundations assignment, and coaching milestone on APEX PARKOUR WORLD is self-officiated and community-audited.
              </p>

              <div className="space-y-5">
                <div className="flex gap-3.5">
                  <div className="w-8 h-8 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 mt-0.5">
                    <Eye className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-display text-sm font-bold">
                      1. Film clear, uncut proof
                    </h3>
                    <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1 leading-relaxed">
                      Show clean start/stop touches for Speed runs, full execution for Skill challenges and Style lines, or complete movement reps for Foundations assignments.
                    </p>
                  </div>
                </div>

                <div className="flex gap-3.5">
                  <div className="w-8 h-8 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
                    <UploadCloud className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-display text-sm font-bold">
                      2. Host your video publicly
                    </h3>
                    <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1 leading-relaxed">
                      Upload raw clips to YouTube, Instagram, or the{" "}
                      <a
                        href={CONFIG.LINKS.GOOGLE_DRIVE}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-600 dark:text-blue-400 font-medium hover:underline"
                      >
                        public APW Google Drive
                      </a>
                      .
                    </p>
                  </div>
                </div>

                <div className="flex gap-3.5">
                  <div className="w-8 h-8 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
                    <Network className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-display text-sm font-bold">
                      3. Post for public audit
                    </h3>
                    <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1 leading-relaxed">
                      Share your clip or curriculum sheet in{" "}
                      <a
                        href={CONFIG.LINKS.SKOOL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-600 dark:text-blue-400 font-medium hover:underline"
                      >
                        Apex Skool
                      </a>{" "}
                      so your runs, Foundations badge, or coaching progress sync to the public ledger.
                    </p>
                  </div>
                </div>
              </div>

              <div className="pt-2 space-y-2.5">
                <a
                  href={CONFIG.LINKS.SKOOL_VERIFY}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 font-display text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 hover:opacity-90 active:scale-[0.99] transition-all"
                >
                  <span>Submit on Apex Skool</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
                <div className="flex items-center justify-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 pt-1">
                  <Award className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Foundations requires all 26 verified video proofs.</span>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
