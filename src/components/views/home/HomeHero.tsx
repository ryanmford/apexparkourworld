import React from "react";
import { ArrowRight, Globe, HelpCircle, Users } from "lucide-react";
import { preloadRouteChunk } from "../../../lib/route-preload";
import type { KpiStats } from "../../../types";

interface HomeHeroProps {
  kpiStats?: KpiStats | null;
  onExploreLeaderboards: () => void;
  onExploreMap: () => void;
  onOpenOnboarding: () => void;
}

export const HomeHero: React.FC<HomeHeroProps> = ({
  kpiStats,
  onExploreLeaderboards,
  onExploreMap,
  onOpenOnboarding,
}) => {
  const hasGeoStats = Boolean(kpiStats && (kpiStats.totalCountries > 0 || kpiStats.totalSpots > 0));

  return (
    <section className="relative overflow-hidden border-b border-zinc-200/80 dark:border-white/[0.07] bg-white dark:bg-[#050507] min-h-[calc(100dvh-186px-var(--safe-top)-max(0px,calc(var(--safe-bottom)-22px)))] sm:min-h-[calc(100dvh-194px-var(--safe-top)-max(0px,calc(var(--safe-bottom)-22px)))] md:min-h-0 flex flex-col justify-center md:block">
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

      <div className="relative w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:pt-14 sm:pb-12">
        <div className="max-w-3xl space-y-3.5 sm:space-y-5">
          {/* Tri-discipline architectural signal bar */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono uppercase tracking-[0.14em] text-zinc-500 dark:text-zinc-400">
            <span className="inline-flex items-center gap-2.5">
              <span className="inline-flex items-center gap-1" aria-hidden="true">
                <span className="w-3.5 h-[2px] rounded-full bg-[#f4792f]" />
                <span className="w-3.5 h-[2px] rounded-full bg-[#a855f7]" />
                <span className="w-3.5 h-[2px] rounded-full bg-[#3b82f6]" />
              </span>
              <span className="whitespace-nowrap">Speed · Skill · Free · Coach</span>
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

          <h1 className="font-display text-[1.75rem] min-[390px]:text-3xl sm:text-5xl lg:text-[3.5rem] font-bold tracking-tight text-zinc-950 dark:text-white leading-[1.06] sm:leading-[1.03] text-balance">
            Track your parkour progression on the public record.
          </h1>

          <p className="text-[15px] sm:text-[17px] text-zinc-600 dark:text-zinc-400 leading-[1.5] sm:leading-relaxed max-w-2xl">
            1 verified run = +1 level, no matter how fast you run or how big you jump. Earn your
            record through reps, consistency, and showing up across Speed, Skill, Free, Foundations,
            Course Setting, and Coaching.
          </p>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3 pt-1">
            <button
              type="button"
              onClick={onExploreLeaderboards}
              onPointerEnter={() => preloadRouteChunk("rankings")}
              onTouchStart={() => preloadRouteChunk("rankings")}
              onFocus={() => preloadRouteChunk("rankings")}
              className="inline-flex items-center gap-1.5 sm:gap-2 min-h-[44px] px-4 sm:px-5 py-2.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-sm font-semibold hover:opacity-90 active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer"
            >
              <Users className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Explore leaderboards</span>
              <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onExploreMap}
              onPointerEnter={() => preloadRouteChunk("map")}
              onTouchStart={() => preloadRouteChunk("map")}
              onFocus={() => preloadRouteChunk("map")}
              className="inline-flex items-center gap-1.5 sm:gap-2 min-h-[44px] px-3.5 sm:px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50/90 dark:bg-[#0b0b0e] text-zinc-800 dark:text-zinc-200 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-white/[0.06] active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer"
            >
              <Globe className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Spot map</span>
            </button>

            <button
              type="button"
              onClick={onOpenOnboarding}
              onPointerEnter={() => preloadRouteChunk("onboarding")}
              onTouchStart={() => preloadRouteChunk("onboarding")}
              onFocus={() => preloadRouteChunk("onboarding")}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-2.5 sm:px-3 py-2 text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
            >
              <HelpCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>How it works</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
