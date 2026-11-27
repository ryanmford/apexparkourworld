import React, { useCallback } from "react";
import { ExternalLink, Eye, Network, UploadCloud, X } from "lucide-react";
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
          className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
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
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 font-display text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 hover:opacity-90 active:scale-[0.99] transition-all"
          >
            <span>Submit on Apex Parkour Skool</span>
            <ExternalLink className="w-4 h-4" />
          </a>
        </div>
      </div>
    </APWModalShell>
  );
};
