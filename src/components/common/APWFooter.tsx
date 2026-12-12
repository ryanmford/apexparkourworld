import React, { useCallback, useState } from "react";
import { ArrowUpRight, RefreshCw, X } from "lucide-react";
import { CONFIG, buildSisterAppUrl, withStoredUtmParams } from "../../lib/apw-utils";
import { useAppStore } from "../../store/useAppStore";
import { useDataStore } from "../../store/useDataStore";
import { APWModalShell } from "./APWModalShell";
import { InstagramIcon, YoutubeIcon } from "./SocialIcons";

type LegalModalType = "about" | "privacy" | "terms" | null;

export const APWFooter: React.FC = () => {
  const [activeModal, setActiveModal] = useState<LegalModalType>(null);
  const theme = useAppStore((s) => s.theme);
  const lastUpdated = useDataStore((s) => s.lastUpdated);
  const isSyncing = useDataStore((s) => s.isSyncing);
  const triggerRefresh = useDataStore((s) => s.triggerRefresh);

  const handleClose = useCallback(() => setActiveModal(null), []);

  const modalContent: Record<
    Exclude<LegalModalType, null>,
    { title: string; body: React.ReactNode }
  > = {
    about: {
      title: "About APEX PARKOUR WORLD",
      body: (
        <div className="space-y-3 text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
          <p>
            APEX PARKOUR WORLD is an open-source, permissionless progression ledger for parkour players and coaches worldwide.
          </p>
          <p>
            It unifies speed runs, skill runs, free runs, foundations, and coaching certifications on 1 transparent, public record.
          </p>
          <p>Everybody owns the map. Anyone can start at any time.</p>
        </div>
      ),
    },
    privacy: {
      title: "Privacy Policy",
      body: (
        <div className="space-y-3 text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
          <p>
            APEX PARKOUR WORLD displays publicly submitted leaderboard data, video proof links, and coaching certification progress maintained by the community.
          </p>
          <p>
            No personal data is sold. Videos submitted for public verification are public records. Contact community administrators on Apex Parkour Skool to request corrections or removal.
          </p>
        </div>
      ),
    },
    terms: {
      title: "Terms & Assumption of Risk",
      body: (
        <div className="space-y-3 text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
          <p className="font-semibold text-red-600 dark:text-red-400">
            Parkour is an inherently dangerous physical activity.
          </p>
          <ul className="list-disc pl-5 space-y-2">
            <li>
              <strong>Dynamic environments:</strong> Outdoor spots change constantly due to weather, maintenance, and wear.
            </li>
            <li>
              <strong>Personal responsibility:</strong> You are 100% responsible for checking surfaces, testing structures, and assessing your capability before attempting any movement.
            </li>
            <li>
              <strong>Assumption of risk:</strong> You assume all risk of injury or property damage. APEX PARKOUR WORLD and contributors are not liable for injuries or legal consequences.
            </li>
            <li>
              <strong>Respect spaces:</strong> Do not trespass on private property and respect pedestrians.
            </li>
          </ul>
        </div>
      ),
    },
  };

  return (
    <>
      <footer className="w-full mt-16 border-t border-zinc-200 dark:border-white/[0.07] bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400 pt-10 pb-[calc(6rem+var(--safe-bottom))] md:pb-12 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto space-y-8">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
            <div className="space-y-1.5">
              <div className="font-display text-sm font-bold uppercase tracking-tight text-zinc-900 dark:text-white">
                APEX PARKOUR WORLD
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-xs">
                <a
                  href={buildSisterAppUrl(CONFIG.LINKS.HQ, { theme })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 min-h-[44px] hover:text-zinc-950 dark:hover:text-white transition-colors"
                >
                  <span>Apex Movement CO</span>
                  <ArrowUpRight className="w-3 h-3 opacity-60" aria-hidden="true" />
                </a>
                <a
                  href={buildSisterAppUrl(CONFIG.LINKS.SPEED_RUN, { theme })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 min-h-[44px] hover:text-zinc-950 dark:hover:text-white transition-colors"
                >
                  <span>Apex Speed Run</span>
                  <ArrowUpRight className="w-3 h-3 opacity-60" aria-hidden="true" />
                </a>
                <a
                  href={buildSisterAppUrl(CONFIG.LINKS.SKILL_RUN, { theme })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 min-h-[44px] hover:text-zinc-950 dark:hover:text-white transition-colors"
                >
                  <span>Apex Skill Run</span>
                  <ArrowUpRight className="w-3 h-3 opacity-60" aria-hidden="true" />
                </a>
                <a
                  href={withStoredUtmParams(CONFIG.LINKS.SKOOL)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 min-h-[44px] hover:text-zinc-950 dark:hover:text-white transition-colors"
                >
                  <span>Apex Parkour Skool</span>
                  <ArrowUpRight className="w-3 h-3 opacity-60" aria-hidden="true" />
                </a>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-5 text-xs font-medium">
              <button
                type="button"
                onClick={() => setActiveModal("about")}
                className="min-h-[44px] hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer"
              >
                About
              </button>
              <button
                type="button"
                onClick={() => setActiveModal("privacy")}
                className="min-h-[44px] hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer"
              >
                Privacy
              </button>
              <button
                type="button"
                onClick={() => setActiveModal("terms")}
                className="min-h-[44px] hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer"
              >
                Terms &amp; Risk
              </button>
            </div>
          </div>

          <div className="pt-6 border-t border-zinc-200/80 dark:border-white/[0.06] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
            <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-500">
              © {new Date().getFullYear()} APEX PARKOUR WORLD
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-0.5">
                <a
                  href={CONFIG.LINKS.INSTAGRAM}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Apex Movement CO on Instagram"
                  className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/[0.06] transition-colors"
                >
                  <InstagramIcon className="w-4 h-4" />
                </a>
                <a
                  href={CONFIG.LINKS.YOUTUBE}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Apex Movement CO on YouTube"
                  className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/[0.06] transition-colors"
                >
                  <YoutubeIcon className="w-4 h-4" />
                </a>
              </div>
              <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                ·
              </span>
              <button
                type="button"
                onClick={triggerRefresh}
                disabled={isSyncing}
                title="Refresh live sheet data"
                aria-label="Refresh live sheet data"
                className="group inline-flex items-center gap-1.5 min-h-[44px] px-1.5 text-xs tabular-nums text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white disabled:opacity-60 disabled:cursor-wait transition-colors cursor-pointer"
              >
                {isSyncing ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    <span>Syncing record...</span>
                  </>
                ) : lastUpdated ? (
                  <>
                    <RefreshCw
                      className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-900 dark:group-hover:text-white transition-colors"
                      aria-hidden="true"
                    />
                    <span>
                      Updated{" "}
                      {new Date(lastUpdated).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Refresh data</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </footer>

      <APWModalShell
        isOpen={Boolean(activeModal)}
        onClose={handleClose}
        ariaLabel={activeModal ? modalContent[activeModal].title : "Information"}
        zLayer="overlay"
        maxWidthClass="max-w-lg"
        panelClassName="max-h-[85dvh]"
      >
        {activeModal && (
          <>
            <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 py-3.5 border-b border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950">
              <h2 className="font-display text-base font-bold">
                {modalContent[activeModal].title}
              </h2>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close modal"
                className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 sm:p-6">
              {modalContent[activeModal].body}
            </div>
          </>
        )}
      </APWModalShell>
    </>
  );
};
