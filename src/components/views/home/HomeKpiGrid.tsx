import React, { useMemo } from "react";
import { ArrowUpRight } from "lucide-react";
import { CONFIG, cn, getGlobalTotalClips } from "../../../lib/apw-utils";
import { CountUp } from "../../common/CountUp";
import { HomeKpiSkeleton } from "../../common/Skeletons";
import { APWEmptyState } from "../../common/APWEmptyState";
import type { KpiStats, TrendPoint } from "../../../types";

const MiniSparkline: React.FC<{ data: TrendPoint[]; colorClass: string }> = React.memo(
  ({ data, colorClass }) => {
    const { strokeD, areaD } = useMemo(() => {
      if (!data || data.length === 0) return { strokeD: "", areaD: "" };
      const values = data.map((d) => Number(d.value) || 0);
      const min = Math.min(...values);
      const max = Math.max(...values);
      const range = max - min || 1;
      const padY = 4;
      const w = 100;
      const h = 28;
      const usableH = h - padY * 2;
      const pts = values.map((v, i) => ({
        x: values.length === 1 ? w : (i / (values.length - 1)) * w,
        y: padY + (1 - (v - min) / range) * usableH,
      }));
      if (pts.length === 1) {
        const line = `M 0 ${pts[0].y.toFixed(2)} L ${w} ${pts[0].y.toFixed(2)}`;
        return { strokeD: line, areaD: `${line} L ${w} ${h} L 0 ${h} Z` };
      }
      let d = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i];
        const p1 = pts[i + 1];
        const cx = ((p0.x + p1.x) / 2).toFixed(2);
        d += ` C ${cx} ${p0.y.toFixed(2)}, ${cx} ${p1.y.toFixed(2)}, ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
      }
      return { strokeD: d, areaD: `${d} L ${w} ${h} L 0 ${h} Z` };
    }, [data]);

    return (
      <svg
        viewBox="0 0 100 28"
        preserveAspectRatio="none"
        className={cn(
          "w-full h-7 overflow-visible transition-opacity opacity-85 group-hover:opacity-100",
          colorClass,
        )}
        aria-hidden="true"
      >
        {areaD && <path d={areaD} fill="currentColor" fillOpacity={0.12} />}
        <path
          d={strokeD}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.9}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    );
  },
);

const formatCompactCount = (n: number): string => {
  if (n < 1000) return String(n);
  const k = n / 1000;
  const rounded = k >= 100 ? Math.round(k) : Math.round(k * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}K`;
};

interface HomeKpiGridProps {
  kpiStats: KpiStats | null;
  isLoading: boolean;
  hasError: boolean;
  errorMessage: string | null;
  onRetry: () => void;
  onNavigate: (path: string) => void;
}

export const HomeKpiGrid: React.FC<HomeKpiGridProps> = ({
  kpiStats,
  isLoading,
  hasError,
  errorMessage,
  onRetry,
  onNavigate,
}) => {
  const missionProgress = useMemo(() => {
    if (!kpiStats) return null;
    const spots = kpiStats.totalSpots ?? kpiStats.totalCities;
    const clips = getGlobalTotalClips(kpiStats);
    const toBarPct = (current: number, goal: number) =>
      current > 0 ? Math.max(2, Math.min(100, Math.round((current / goal) * 100))) : 0;
    const formatGoalPct = (current: number, goal: number) => {
      if (current <= 0 || goal <= 0) return "0%";
      const raw = (current / goal) * 100;
      if (raw >= 100) return "100%";
      if (raw < 1) return `${Math.max(0.1, Number(raw.toFixed(1)))}%`;
      return `${Math.round(raw)}%`;
    };
    return {
      countriesPct: toBarPct(kpiStats.totalCountries, CONFIG.MISSION.COUNTRIES_GOAL),
      countriesPctLabel: formatGoalPct(kpiStats.totalCountries, CONFIG.MISSION.COUNTRIES_GOAL),
      playersPct: toBarPct(kpiStats.totalPlayers, CONFIG.MISSION.PLAYERS_GOAL),
      playersPctLabel: formatGoalPct(kpiStats.totalPlayers, CONFIG.MISSION.PLAYERS_GOAL),
      spots,
      spotsPct: toBarPct(spots, CONFIG.MISSION.SPOTS_GOAL),
      spotsPctLabel: formatGoalPct(spots, CONFIG.MISSION.SPOTS_GOAL),
      clips,
      clipsPct: toBarPct(clips, CONFIG.MISSION.CLIPS_GOAL),
      clipsPctLabel: formatGoalPct(clips, CONFIG.MISSION.CLIPS_GOAL),
    };
  }, [kpiStats]);

  return (
    <section aria-label="Network metrics" className="space-y-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1.5">
        <h2 className="font-display text-xs font-bold uppercase tracking-[0.14em] text-zinc-600 dark:text-zinc-400">
          Global Network
        </h2>
        <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
          Mission · 100 countries · 1K players · 1K spots · 10K clips
        </span>
      </div>

      {hasError && !kpiStats ? (
        <APWEmptyState
          title="Unable to sync public record"
          description={errorMessage || "Check your connection and retry."}
          actionLabel="Retry sync"
          onAction={onRetry}
        />
      ) : isLoading || !kpiStats || !missionProgress ? (
        <HomeKpiSkeleton />
      ) : (
        <div className="space-y-3 sm:space-y-4">
          {/* Unified 4-card KPI Grid: Countries -> Players -> Spots -> Clips */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <button
              type="button"
              onClick={() => onNavigate("/hof#explorers")}
              className="group text-left rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 p-4 sm:p-5 hover:border-emerald-500/45 transition-colors flex flex-col justify-between gap-3 cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  Countries
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-zinc-400 group-hover:text-emerald-500 transition-colors" />
              </div>
              <div className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-zinc-950 dark:text-white">
                <CountUp value={kpiStats.totalCountries} cacheKey="kpi-countries" />
              </div>
              <MiniSparkline data={kpiStats.countriesTrend} colorClass="text-emerald-500" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate("/players")}
              className="group text-left rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 p-4 sm:p-5 hover:border-zinc-900/40 dark:hover:border-white/35 transition-colors flex flex-col justify-between gap-3 cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-[11px] font-bold uppercase tracking-wider text-zinc-900 dark:text-white">
                  Players
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-zinc-400 group-hover:text-zinc-950 dark:group-hover:text-white transition-colors" />
              </div>
              <div className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-zinc-950 dark:text-white">
                <CountUp value={kpiStats.totalPlayers} cacheKey="kpi-players" />
              </div>
              <MiniSparkline data={kpiStats.playersTrend} colorClass="text-zinc-900 dark:text-zinc-200" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate("/map")}
              className="group text-left rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 p-4 sm:p-5 hover:border-sky-500/45 transition-colors flex flex-col justify-between gap-3 cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-[11px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                  Spots
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-zinc-400 group-hover:text-sky-500 transition-colors" />
              </div>
              <div className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-zinc-950 dark:text-white">
                <CountUp value={missionProgress.spots} cacheKey="kpi-spots" />
              </div>
              <MiniSparkline
                data={kpiStats.spotsTrend ?? kpiStats.countriesTrend}
                colorClass="text-sky-500"
              />
            </button>

            <button
              type="button"
              onClick={() => onNavigate("/hof#volume")}
              className="group text-left rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 p-4 sm:p-5 hover:border-orange-500/45 transition-colors flex flex-col justify-between gap-3 cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-[11px] font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
                  Clips
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-zinc-400 group-hover:text-orange-500 transition-colors" />
              </div>
              <div className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-zinc-950 dark:text-white">
                <CountUp value={missionProgress.clips} cacheKey="kpi-clips" />
              </div>
              <MiniSparkline data={kpiStats.runsTrend} colorClass="text-orange-500" />
            </button>
          </div>

          {/* Dedicated Mission Progress Strip aligned 1:1 with KPI cards */}
          <div className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/40 px-4 py-3.5 sm:px-5 grid grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-3.5 sm:gap-5">
            {[
              {
                label: "Countries",
                current: kpiStats.totalCountries,
                goal: CONFIG.MISSION.COUNTRIES_GOAL,
                pct: missionProgress.countriesPct,
                pctLabel: missionProgress.countriesPctLabel,
                barClass: "bg-emerald-500",
              },
              {
                label: "Players",
                current: kpiStats.totalPlayers,
                goal: CONFIG.MISSION.PLAYERS_GOAL,
                pct: missionProgress.playersPct,
                pctLabel: missionProgress.playersPctLabel,
                barClass: "bg-zinc-900 dark:bg-white",
              },
              {
                label: "Spots",
                current: missionProgress.spots,
                goal: CONFIG.MISSION.SPOTS_GOAL,
                pct: missionProgress.spotsPct,
                pctLabel: missionProgress.spotsPctLabel,
                barClass: "bg-sky-500",
              },
              {
                label: "Clips",
                current: missionProgress.clips,
                goal: CONFIG.MISSION.CLIPS_GOAL,
                pct: missionProgress.clipsPct,
                pctLabel: missionProgress.clipsPctLabel,
                barClass: "bg-orange-500",
              },
            ].map((item) => (
              <div
                key={item.label}
                title={`${item.label}: ${item.current.toLocaleString()} / ${item.goal.toLocaleString()} (${item.pctLabel})`}
                className="min-w-0 flex flex-col justify-between gap-2"
              >
                <div className="flex items-baseline justify-between gap-2 min-w-0">
                  <span className="font-display text-[11px] font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 whitespace-nowrap shrink-0">
                    {item.label}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums whitespace-nowrap shrink-0">
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                      {formatCompactCount(item.current)}
                    </span>
                    <span className="text-zinc-400 dark:text-zinc-500">
                      /{formatCompactCount(item.goal)}
                    </span>
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                  <div
                    className={cn("h-full rounded-full transition-all duration-500", item.barClass)}
                    style={{ width: `${item.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
