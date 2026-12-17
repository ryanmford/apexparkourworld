import React, { useCallback, useState } from "react";
import { Compass, Download, Share, X } from "lucide-react";
import { usePWAInstall } from "../../hooks/usePWAInstall";
import { APWModalShell } from "./APWModalShell";

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, isIOSNonSafari, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const handleClose = useCallback(() => setShowIOSGuide(false), []);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => {
          void install();
        }}
        aria-label="Install APEX PARKOUR WORLD app"
        title="Install app"
        className="min-w-[44px] min-h-[44px] px-0 lg:px-3.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/80 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
      >
        <Download className="w-4 h-4 lg:w-3.5 lg:h-3.5" aria-hidden="true" />
        <span className="hidden lg:inline">Install</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          aria-label="Install on iPhone or iPad"
          title="Install on iOS"
          className="min-w-[44px] min-h-[44px] px-0 lg:px-3.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/80 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4 lg:w-3.5 lg:h-3.5" aria-hidden="true" />
          <span className="hidden lg:inline">Install</span>
        </button>

        <APWModalShell
          isOpen={showIOSGuide}
          onClose={handleClose}
          ariaLabel="Install APEX PARKOUR WORLD on iOS"
          zLayer="overlay"
          maxWidthClass="max-w-sm"
          panelClassName="p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-display text-base font-bold text-zinc-950 dark:text-white">
              Add to Home Screen
            </h3>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close install instructions"
              className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {isIOSNonSafari && (
            <div className="rounded-xl border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-zinc-900 p-3 flex items-start gap-2.5 text-xs leading-relaxed text-zinc-700 dark:text-zinc-200">
              <Compass className="w-4 h-4 text-zinc-900 dark:text-white shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <div className="font-display font-bold uppercase tracking-wider text-[11px] text-zinc-950 dark:text-white">
                  Open in Safari first
                </div>
                <p className="mt-0.5 text-zinc-600 dark:text-zinc-300">
                  Inside Skool, Instagram, or another browser? Tap the Safari compass or{" "}
                  <strong className="text-zinc-950 dark:text-white">Open in Safari</strong> first — iOS only installs Home Screen apps from Safari.
                </p>
              </div>
            </div>
          )}
          <ol className="space-y-2.5 text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
            <li className="flex items-start gap-2">
              <span className="font-mono font-bold text-zinc-500 dark:text-zinc-400">1.</span>
              <span>
                Tap the{" "}
                <span className="inline-flex items-center gap-1 font-semibold text-zinc-950 dark:text-white">
                  <Share className="w-3.5 h-3.5" /> Share
                </span>{" "}
                button in Safari.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span className="font-mono font-bold text-zinc-500 dark:text-zinc-400">2.</span>
              <span>
                Scroll down and tap{" "}
                <strong className="text-zinc-950 dark:text-white">Add to Home Screen</strong>.
              </span>
            </li>
          </ol>
          <button
            type="button"
            onClick={handleClose}
            className="w-full min-h-[44px] rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-sm font-semibold cursor-pointer"
          >
            Done
          </button>
        </APWModalShell>
      </>
    );
  }

  return null;
};
