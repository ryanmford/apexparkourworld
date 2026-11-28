import React, { useCallback } from "react";
import { ExternalLink, X } from "lucide-react";
import { useAppStore } from "../../store/useAppStore";
import { CONFIG } from "../../lib/apw-utils";
import { APWModalShell } from "./APWModalShell";

export const APWSubmitModal: React.FC = () => {
  const isOpen = useAppStore((s) => s.isSubmitModalOpen);
  const setIsOpen = useAppStore((s) => s.setIsSubmitModalOpen);

  const handleClose = useCallback(() => setIsOpen(false), [setIsOpen]);

  return (
    <APWModalShell
      isOpen={isOpen}
      onClose={handleClose}
      ariaLabel="Verify your progress"
    >
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-200 dark:border-white/10">
        <h2 className="font-display text-lg font-bold tracking-tight">
          Verify Your Progress
        </h2>
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close verification dialog"
          className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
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
            <div className="w-8 h-8 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-white/[0.04] text-zinc-950 dark:text-white font-mono text-xs font-bold tabular-nums flex items-center justify-center shrink-0 mt-0.5">
              01
            </div>
            <div>
              <h3 className="font-display text-sm font-bold text-zinc-950 dark:text-white">
                Film clear, uncut proof
              </h3>
              <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1 leading-relaxed">
                Show clean start/stop touches for Speed runs, full execution for Skill challenges and Style lines, or complete movement reps for Foundations assignments.
              </p>
            </div>
          </div>

          <div className="flex gap-3.5">
            <div className="w-8 h-8 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-white/[0.04] text-zinc-950 dark:text-white font-mono text-xs font-bold tabular-nums flex items-center justify-center shrink-0 mt-0.5">
              02
            </div>
            <div>
              <h3 className="font-display text-sm font-bold text-zinc-950 dark:text-white">
                Host your video publicly
              </h3>
              <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1 leading-relaxed">
                Upload raw clips to YouTube, Instagram, or the{" "}
                <a
                  href={CONFIG.LINKS.GOOGLE_DRIVE}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-zinc-950 dark:text-white font-medium underline underline-offset-2 decoration-zinc-400 dark:decoration-zinc-500 hover:decoration-current transition-colors"
                >
                  public APW Google Drive
                </a>
                .
              </p>
            </div>
          </div>

          <div className="flex gap-3.5">
            <div className="w-8 h-8 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-white/[0.04] text-zinc-950 dark:text-white font-mono text-xs font-bold tabular-nums flex items-center justify-center shrink-0 mt-0.5">
              03
            </div>
            <div>
              <h3 className="font-display text-sm font-bold text-zinc-950 dark:text-white">
                Post for public audit
              </h3>
              <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1 leading-relaxed">
                Share your clip or curriculum sheet in{" "}
                <a
                  href={CONFIG.LINKS.SKOOL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-zinc-950 dark:text-white font-medium underline underline-offset-2 decoration-zinc-400 dark:decoration-zinc-500 hover:decoration-current transition-colors"
                >
                  Apex Parkour Skool
                </a>{" "}
                so your clips, Foundations badge, or coaching progress sync to the public ledger.
              </p>
            </div>
          </div>
        </div>

        <div className="pt-2">
          <a
            href={CONFIG.LINKS.SKOOL_VERIFY}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-90 active:scale-[0.99] transition-all"
          >
            <span>Submit on Apex Parkour Skool</span>
            <ExternalLink className="w-4 h-4" />
          </a>
        </div>
      </div>
    </APWModalShell>
  );
};
