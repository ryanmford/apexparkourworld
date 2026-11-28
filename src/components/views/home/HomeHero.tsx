import React from "react";
import { ArrowRight, ExternalLink, Globe, HelpCircle, Search } from "lucide-react";
import { CONFIG, buildSisterAppUrl } from "../../../lib/apw-utils";
import type { ThemeMode } from "../../../types";

interface HomeHeroProps {
  theme: ThemeMode;
  onExploreLeaderboards: () => void;
  onExploreMap: () => void;
  onOpenSearch: () => void;
  onOpenOnboarding: () => void;
}

export const HomeHero: React.FC<HomeHeroProps> = ({
  theme,
  onExploreLeaderboards,
  onExploreMap,
  onOpenSearch,
  onOpenOnboarding,
}) => (
  <section className="space-y-5 max-w-3xl">
    <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-zinc-950 dark:text-white leading-[1.06] text-balance">
      Track your parkour progression on the public record.
    </h1>
    <p className="text-base text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-2xl">
      The open, permissionless ledger for Speed Runs, Skill Challenges, Style Lines, Course Setters,
      Foundations, and Coaching Certifications.
    </p>

    <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 pt-1">
      <button
        type="button"
        onClick={onExploreLeaderboards}
        className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-full bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 font-display text-xs font-bold uppercase tracking-wider hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer"
      >
        <span>Explore Leaderboards</span>
        <ArrowRight className="w-4 h-4" aria-hidden="true" />
      </button>

      <button
        type="button"
        onClick={onExploreMap}
        className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-full border border-zinc-200 dark:border-white/12 bg-white dark:bg-zinc-900/70 text-zinc-800 dark:text-zinc-200 font-display text-xs font-bold uppercase tracking-wider hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
      >
        <Globe className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Spot Map</span>
      </button>

      <button
        type="button"
        onClick={onOpenSearch}
        className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-full border border-zinc-200 dark:border-white/12 bg-white dark:bg-zinc-900/70 text-zinc-800 dark:text-zinc-200 font-display text-xs font-bold uppercase tracking-wider hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
      >
        <Search className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Find your profile</span>
      </button>

      <button
        type="button"
        onClick={onOpenOnboarding}
        className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white font-display text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
      >
        <HelpCircle className="w-4 h-4" aria-hidden="true" />
        <span>How It Works</span>
      </button>
    </div>

    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-zinc-600 dark:text-zinc-400">
      <a
        href={buildSisterAppUrl(CONFIG.LINKS.SPEED_RUN, { theme })}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 hover:text-zinc-950 dark:hover:text-white transition-colors"
      >
        <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" aria-hidden="true" />
        <span>Apex Speed Run</span>
        <ExternalLink className="w-3 h-3" aria-hidden="true" />
      </a>
      <a
        href={buildSisterAppUrl(CONFIG.LINKS.SKILL_RUN, { theme })}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 hover:text-zinc-950 dark:hover:text-white transition-colors"
      >
        <span className="w-2 h-2 rounded-full bg-purple-500 shrink-0" aria-hidden="true" />
        <span>Apex Skill Run</span>
        <ExternalLink className="w-3 h-3" aria-hidden="true" />
      </a>
    </div>
  </section>
);
