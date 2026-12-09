import React from "react";
import { ArrowRight, ArrowUpRight, Globe, HelpCircle, Users } from "lucide-react";
import { CONFIG, buildSisterAppUrl } from "../../../lib/apw-utils";
import { preloadRouteChunk } from "../../../lib/route-preload";
import type { KpiStats, ThemeMode } from "../../../types";

interface HomeHeroProps {
  theme: ThemeMode;
  kpiStats?: KpiStats | null;
  onExploreLeaderboards: () => void;
  onExploreMap: () => void;
  onOpenOnboarding: () => void;
}

export const HomeHero: React.FC<HomeHeroProps> = ({
  theme,
  kpiStats,
  onExploreLeaderboards,
  onExploreMap,
  onOpenOnboarding,
}) => {
  const hasGeoStats = Boolean(kpiStats && (kpiStats.totalCountries > 0 || kpiStats.totalSpots > 0));

  return (
    <section className="relative overflow-hidden border-b border-zinc-200/80 dark:border-white/[0.07] bg-white dark:bg-[#050507]">
      {/* Subtle CSS architectural hairline grid — zero runtime JS or image weight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.45] dark:opacity-[0.22]"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(161,161,170,0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(161,161,170,0.16) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
          maskImage:
            "radial-gradient(ellipse 85% 90% at 30% 25%, #000 35%, transparent 100%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 85% 90% at 30% 25%, #000 35%, transparent 100%)",
        }}
      />

      <div className="relative max-w-6xl mx-auto px-4 sm:px-6 pt-7 pb-8 sm:pt-14 sm:pb-12">
        <div className="max-w-3xl space-y-4 sm:space-y-5">
          {/* Tri-discipline architectural signal bar */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono uppercase tracking-[0.14em] text-zinc-500 dark:text-zinc-400">
            <span className="inline-flex items-center gap-2.5">
              <span className="inline-flex items-center gap-1" aria-hidden="true">
                <span className="w-3.5 h-[2px] rounded-full bg-[#f4792f]" />
                <span className="w-3.5 h-[2px] rounded-full bg-[#a855f7]" />
                <span className="w-3.5 h-[2px] rounded-full bg-[#3b82f6]" />
              </span>
              <span className="whitespace-nowrap">Speed · Skill · Free · Coaching</span>
            </span>
            {hasGeoStats && kpiStats && (
              <>
                <span aria-hidden="true" className="hidden sm:inline text-zinc-300 dark:text-zinc-700">
                  /
                </span>
                <span className="tabular-nums whitespace-nowrap text-zinc-600 dark:text-zinc-300">
                  {kpiStats.totalCountries.toLocaleString()} countries ·{" "}
                  {kpiStats.totalCities.toLocaleString()} cities ·{" "}
                  {kpiStats.totalSpots.toLocaleString()} spots
                </span>
              </>
            )}
          </div>

          <h1 className="font-display text-3xl sm:text-5xl lg:text-[3.5rem] font-bold tracking-tight text-zinc-950 dark:text-white leading-[1.03] text-balance">
            Track your parkour progression on the public record.
          </h1>

          <p className="text-base sm:text-[17px] text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-2xl">
            1 verified run = +1 level, no matter how fast you run or how big you jump. Earn your
            record through reps, consistency, and showing up across Speed, Skill, Free, Foundations,
            Course Setting, and Coaching.
          </p>

          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 pt-1">
            <button
              type="button"
              onClick={onExploreLeaderboards}
              onPointerEnter={() => preloadRouteChunk("rankings")}
              onTouchStart={() => preloadRouteChunk("rankings")}
              onFocus={() => preloadRouteChunk("rankings")}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-sm font-semibold hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer"
            >
              <Users className="w-4 h-4" aria-hidden="true" />
              <span>Explore leaderboards</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onExploreMap}
              onPointerEnter={() => preloadRouteChunk("map")}
              onTouchStart={() => preloadRouteChunk("map")}
              onFocus={() => preloadRouteChunk("map")}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50/90 dark:bg-[#0b0b0e] text-zinc-800 dark:text-zinc-200 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-white/[0.06] active:scale-[0.98] transition-all cursor-pointer"
            >
              <Globe className="w-4 h-4" aria-hidden="true" />
              <span>Spot map</span>
            </button>

            <button
              type="button"
              onClick={onOpenOnboarding}
              onPointerEnter={() => preloadRouteChunk("onboarding")}
              onTouchStart={() => preloadRouteChunk("onboarding")}
              onFocus={() => preloadRouteChunk("onboarding")}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white text-sm font-medium transition-colors cursor-pointer"
            >
              <HelpCircle className="w-4 h-4" aria-hidden="true" />
              <span>How it works</span>
            </button>
          </div>

          <div className="pt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            <a
              href={buildSisterAppUrl(CONFIG.LINKS.SPEED_RUN, { theme })}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 min-h-[44px] hover:text-zinc-950 dark:hover:text-white transition-colors"
            >
              <span className="w-2 h-2 rounded-full bg-[#f4792f] shrink-0" aria-hidden="true" />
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
              className="inline-flex items-center gap-1.5 min-h-[44px] hover:text-zinc-950 dark:hover:text-white transition-colors"
            >
              <span className="w-2 h-2 rounded-full bg-[#a855f7] shrink-0" aria-hidden="true" />
              <span>Apex Skill Run</span>
              <ArrowUpRight className="w-3 h-3 opacity-60" aria-hidden="true" />
            </a>
            <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
              ·
            </span>
            <a
              href={buildSisterAppUrl(CONFIG.LINKS.HQ, { theme })}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 min-h-[44px] hover:text-zinc-950 dark:hover:text-white transition-colors"
            >
              <span
                className="w-2 h-2 rounded-full bg-zinc-400 dark:bg-zinc-500 shrink-0"
                aria-hidden="true"
              />
              <span>Apex Movement CO</span>
              <ArrowUpRight className="w-3 h-3 opacity-60" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
};
