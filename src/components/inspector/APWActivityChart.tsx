import React, { useEffect, useMemo, useState } from "react";
import { ArrowRight } from "lucide-react";
import { cn, computeActivityStreaks, parseUtcDateTimestamp } from "../../lib/apw-utils";
import type { Athlete, RunLog } from "../../types";

interface APWActivityChartProps {
  runs: RunLog[];
  foundations?: Athlete["foundations"];
  onInspectMonth?: (monthKey: string) => void;
}

interface MonthBucket {
  key: string;
  monthShort: string;
  yearShort: string;
  label: string;
  speed: number;
  skill: number;
  free: number;
  foundations: number;
  total: number;
}

export const APWActivityChart: React.FC<APWActivityChartProps> = ({
  runs,
  foundations,
  onInspectMonth,
}) => {
  const { buckets, activeMonthCount } = useMemo<{
    buckets: MonthBucket[];
    activeMonthCount: number;
  }>(() => {
    const map = new Map<string, MonthBucket>();
    let minMonthIndex = Infinity;
    let maxMonthIndex = -Infinity;

    const getOrCreateBucket = (ts: number): MonthBucket => {
      const d = new Date(ts);
      const year = d.getUTCFullYear();
      const month = d.getUTCMonth();
      const monthIndex = year * 12 + month;
      if (monthIndex < minMonthIndex) minMonthIndex = monthIndex;
      if (monthIndex > maxMonthIndex) maxMonthIndex = monthIndex;

      const key = `${year}-${String(month + 1).padStart(2, "0")}`;
      let b = map.get(key);
      if (!b) {
        const monthShort = d.toLocaleDateString("en-US", {
          month: "short",
          timeZone: "UTC",
        });
        const yearShort = `'${String(year).slice(-2)}`;
        b = {
          key,
          monthShort,
          yearShort,
          label: `${monthShort} ${yearShort}`,
          speed: 0,
          skill: 0,
          free: 0,
          foundations: 0,
          total: 0,
        };
        map.set(key, b);
      }
      return b;
    };

    for (const run of runs) {
      const ts = run.timestamp || parseUtcDateTimestamp(run.date);
      if (!ts || Number.isNaN(ts)) continue;
      const b = getOrCreateBucket(ts);
      if (run.track === "speed") b.speed += 1;
      else if (run.track === "skill") b.skill += 1;
      else b.free += 1;
      b.total += 1;
    }

    if (foundations?.assignments) {
      for (const assignment of foundations.assignments) {
        if (!assignment.completed) continue;
        const ts = parseUtcDateTimestamp(assignment.date);
        if (!ts || Number.isNaN(ts)) continue;
        const b = getOrCreateBucket(ts);
        b.foundations += 1;
        b.total += 1;
      }
    }

    const activeCount = map.size;
    if (activeCount < 1 || !Number.isFinite(minMonthIndex) || !Number.isFinite(maxMonthIndex)) {
      return { buckets: [], activeMonthCount: activeCount };
    }

    const startMonthIndex = Math.max(minMonthIndex, maxMonthIndex - 11);
    const continuous: MonthBucket[] = [];
    for (let idx = startMonthIndex; idx <= maxMonthIndex; idx++) {
      const year = Math.floor(idx / 12);
      const month = idx % 12;
      const key = `${year}-${String(month + 1).padStart(2, "0")}`;
      const existing = map.get(key);
      if (existing) {
        continuous.push(existing);
      } else {
        const d = new Date(Date.UTC(year, month, 1));
        const monthShort = d.toLocaleDateString("en-US", {
          month: "short",
          timeZone: "UTC",
        });
        const yearShort = `'${String(year).slice(-2)}`;
        continuous.push({
          key,
          monthShort,
          yearShort,
          label: `${monthShort} ${yearShort}`,
          speed: 0,
          skill: 0,
          free: 0,
          foundations: 0,
          total: 0,
        });
      }
    }

    return { buckets: continuous, activeMonthCount: activeCount };
  }, [runs, foundations]);

  const streaks = useMemo(
    () => computeActivityStreaks(runs, foundations),
    [runs, foundations],
  );

  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [pinnedKey, setPinnedKey] = useState<string | null>(null);

  useEffect(() => {
    setHoveredKey(null);
    setPinnedKey(null);
  }, [runs, foundations]);

  if (activeMonthCount < 1 || buckets.length < 1) return null;

  const maxTotal = Math.max(...buckets.map((b) => b.total), 1);
  const hasSpeed = buckets.some((b) => b.speed > 0);
  const hasSkill = buckets.some((b) => b.skill > 0);
  const hasFree = buckets.some((b) => b.free > 0);
  const hasFoundations = buckets.some((b) => b.foundations > 0);
  const activeKey = hoveredKey ?? pinnedKey;
  const activeBucket = activeKey ? buckets.find((b) => b.key === activeKey) || null : null;

  return (
    <div className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/40 p-4 sm:p-5 space-y-3">
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
            Monthly Activity
          </h3>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
            {streaks.currentMonthStreak > 0 && (
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                {streaks.currentMonthStreak} mo streak
              </span>
            )}
            {streaks.bestMonthStreak > 1 &&
              streaks.bestMonthStreak > streaks.currentMonthStreak && (
                <span>Best {streaks.bestMonthStreak} mo</span>
              )}
            <span>{streaks.activeMonths} active mo</span>
          </div>
        </div>

        <div className="h-7 flex items-center justify-between gap-2 text-xs tabular-nums">
          {activeBucket ? (
            <div className="flex items-center justify-between gap-2 w-full min-w-0">
              <div className="flex items-center gap-2 text-zinc-700 dark:text-zinc-200 whitespace-nowrap overflow-x-auto overflow-y-hidden overscroll-x-contain no-scrollbar">
                <span className="font-bold">{activeBucket.label}:</span>
                <span>
                  {activeBucket.total} {activeBucket.total === 1 ? "clip" : "clips"}
                </span>
                {activeBucket.speed > 0 && (
                  <span className="text-orange-600 dark:text-orange-400">{activeBucket.speed} Speed</span>
                )}
                {activeBucket.skill > 0 && (
                  <span className="text-blue-600 dark:text-blue-400">{activeBucket.skill} Skill</span>
                )}
                {activeBucket.free > 0 && (
                  <span className="text-purple-600 dark:text-purple-400">{activeBucket.free} Free</span>
                )}
                {activeBucket.foundations > 0 && (
                  <span className="text-emerald-600 dark:text-emerald-400">
                    {activeBucket.foundations} Foundations
                  </span>
                )}
              </div>
              {pinnedKey === activeBucket.key && activeBucket.total > 0 && onInspectMonth && (
                <button
                  type="button"
                  onClick={() => onInspectMonth(activeBucket.key)}
                  className="relative inline-flex items-center gap-1 h-7 px-2 rounded-lg text-xs font-semibold text-zinc-950 dark:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer after:content-[''] after:absolute after:-inset-y-2.5 after:-inset-x-1"
                >
                  <span>View clips</span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                </button>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-3 text-zinc-500 dark:text-zinc-400 whitespace-nowrap overflow-x-auto overflow-y-hidden overscroll-x-contain no-scrollbar">
              {hasSpeed && (
                <span className="inline-flex items-center gap-1 shrink-0">
                  <span className="w-2 h-2 rounded-[2px] bg-[#f4792f]" aria-hidden="true" />
                  <span>Speed</span>
                </span>
              )}
              {hasSkill && (
                <span className="inline-flex items-center gap-1 shrink-0">
                  <span className="w-2 h-2 rounded-[2px] bg-blue-500" aria-hidden="true" />
                  <span>Skill</span>
                </span>
              )}
              {hasFree && (
                <span className="inline-flex items-center gap-1 shrink-0">
                  <span className="w-2 h-2 rounded-[2px] bg-purple-500" aria-hidden="true" />
                  <span>Free</span>
                </span>
              )}
              {hasFoundations && (
                <span className="inline-flex items-center gap-1 shrink-0">
                  <span className="w-2 h-2 rounded-[2px] bg-emerald-500" aria-hidden="true" />
                  <span>Foundations</span>
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      <div
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") setHoveredKey(null);
        }}
        className="grid grid-flow-col auto-cols-fr items-stretch h-32 pt-1"
      >
        {buckets.map((b, idx) => {
          const totalHeightPct =
            b.total > 0 ? Math.max(12, Math.round((b.total / maxTotal) * 100)) : 0;
          const speedShare = b.total > 0 ? (b.speed / b.total) * 100 : 0;
          const skillShare = b.total > 0 ? (b.skill / b.total) * 100 : 0;
          const freeShare = b.total > 0 ? (b.free / b.total) * 100 : 0;
          const foundationsShare = b.total > 0 ? (b.foundations / b.total) * 100 : 0;
          const isActive = activeKey === b.key;
          const prevYear = idx > 0 ? buckets[idx - 1].yearShort : null;
          const showYear = idx === 0 || prevYear !== b.yearShort;

          return (
            <button
              key={b.key}
              type="button"
              onClick={() => setPinnedKey((prev) => (prev === b.key ? null : b.key))}
              onPointerEnter={(e) => {
                if (e.pointerType === "mouse") setHoveredKey(b.key);
              }}
              aria-pressed={pinnedKey === b.key}
              aria-label={`${b.label}: ${b.total} ${b.total === 1 ? "clip" : "clips"} (${b.speed} Speed, ${b.skill} Skill${b.free ? `, ${b.free} Free` : ""}${b.foundations ? `, ${b.foundations} Foundations` : ""})`}
              className={cn(
                "flex flex-col items-center gap-1 h-full min-w-0 group rounded-lg py-1 px-0.5 sm:px-1 transition-colors duration-100 cursor-pointer",
                isActive ? "bg-zinc-200/70 dark:bg-white/10" : "bg-transparent",
              )}
            >
              <span
                className={cn(
                  "h-3.5 leading-[14px] font-mono text-[10px] tabular-nums transition-colors duration-100 shrink-0",
                  b.total === 0
                    ? "text-zinc-300 dark:text-zinc-700"
                    : isActive
                      ? "text-zinc-950 dark:text-white font-bold"
                      : "text-zinc-600 dark:text-zinc-400",
                )}
              >
                {b.total > 0 ? b.total : "·"}
              </span>

              <div className="flex-1 w-full flex items-end justify-center min-h-0 px-0.5">
                {b.total > 0 ? (
                  <div
                    className={cn(
                      "w-full max-w-[22px] rounded-md overflow-hidden flex flex-col justify-end transition-opacity duration-100",
                      isActive ? "opacity-100" : "opacity-85",
                    )}
                    style={{ height: `${totalHeightPct}%` }}
                  >
                    {b.foundations > 0 && (
                      <div
                        className="w-full bg-emerald-500"
                        style={{ height: `${foundationsShare}%` }}
                      />
                    )}
                    {b.free > 0 && (
                      <div className="w-full bg-purple-500" style={{ height: `${freeShare}%` }} />
                    )}
                    {b.skill > 0 && (
                      <div className="w-full bg-blue-500" style={{ height: `${skillShare}%` }} />
                    )}
                    {b.speed > 0 && (
                      <div className="w-full bg-[#f4792f]" style={{ height: `${speedShare}%` }} />
                    )}
                  </div>
                ) : (
                  <div className="w-full max-w-[14px] h-[3px] rounded-full bg-zinc-200 dark:bg-white/10" />
                )}
              </div>

              <span className="shrink-0 flex flex-col items-center font-mono text-[10px] leading-tight text-zinc-600 dark:text-zinc-400">
                {buckets.length >= 10 ? (
                  <>
                    <span className="sm:hidden">{b.monthShort.slice(0, 1)}</span>
                    <span className="hidden sm:inline">{b.monthShort}</span>
                  </>
                ) : (
                  <span>{b.monthShort}</span>
                )}
                <span className="h-[11px] leading-[11px] text-[10px] text-zinc-400 dark:text-zinc-500">
                  {showYear ? b.yearShort : ""}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
