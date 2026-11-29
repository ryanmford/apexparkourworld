import React from "react";
import { ArrowRight, ArrowUpRight, Globe, HelpCircle } from "lucide-react";
import { CONFIG, buildSisterAppUrl } from "../../../lib/apw-utils";
import type { ThemeMode } from "../../../types";

interface HomeHeroProps {
  theme: ThemeMode;
  onExploreLeaderboards: () => void;
  onExploreMap: () => void;
  onOpenOnboarding: () => void;
}

export const HomeHero: React.FC<HomeHeroProps> = ({
  theme,
  onExploreLeaderboards,
  onExploreMap,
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
        className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-sm font-semibold hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer"
      >
        <span>Explore leaderboards</span>
        <ArrowRight className="w-4 h-4" aria-hidden="true" />
      </button>

      <button
        type="button"
        onClick={onExploreMap}
        className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#09090b] text-zinc-800 dark:text-zinc-200 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
      >
        <Globe className="w-4 h-4" aria-hidden="true" />
        <span>Spot map</span>
      </button>

      <button
        type="button"
        onClick={onOpenOnboarding}
        className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white text-sm font-medium transition-colors cursor-pointer"
      >
        <HelpCircle className="w-4 h-4" aria-hidden="true" />
        <span>How it works</span>
      </button>
    </div>

    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-zinc-500 dark:text-zinc-400">
      <a
        href={buildSisterAppUrl(CONFIG.LINKS.HQ, { theme })}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 hover:text-zinc-950 dark:hover:text-white transition-colors"
      >
        <span className="w-2 h-2 rounded-full bg-zinc-950 dark:bg-white shrink-0" aria-hidden="true" />
        <span>Apex Movement</span>
        <ArrowUpRight className="w-3 h-3 opacity-60" aria-hidden="true" />
      </a>
      <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
        ·
      </span>
      <a
        href={buildSisterAppUrl(CONFIG.LINKS.SPEED_RUN, { theme })}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 hover:text-zinc-950 dark:hover:text-white transition-colors"
      >
        <span className="w-2 h-2 rounded-full bg-[#3b82f6] shrink-0" aria-hidden="true" />
        <span>Apex Speed Run</span>
        <ArrowUpRight className="w-3 h-3 opacity-60" aria-hidden="true" />
      </a>
      <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
        ·
      </span>
      <a
        href={buildSisterAppUrl(CONFIG.LINKS.SKILL_RUN, { theme })}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 hover:text-zinc-950 dark:hover:text-white transition-colors"
      >
        <span className="w-2 h-2 rounded-full bg-[#a855f7] shrink-0" aria-hidden="true" />
        <span>Apex Skill Run</span>
        <ArrowUpRight className="w-3 h-3 opacity-60" aria-hidden="true" />
      </a>
    </div>
  </section>
);
