import React, { useEffect, useMemo, useState } from "react";
import { cn, parseUtcDateTimestamp } from "../../lib/apw-utils";
import type { RunLog } from "../../types";

interface APWActivityChartProps {
  runs: RunLog[];
}

interface MonthBucket {
  key: string;
  monthShort: string;
  yearShort: string;
  label: string;
  speed: number;
  skill: number;
  style: number;
  total: number;
}

export const APWActivityChart: React.FC<APWActivityChartProps> = ({ runs }) => {
  const buckets = useMemo<MonthBucket[]>(() => {
    const map = new Map<string, MonthBucket>();
    for (const run of runs) {
      const ts = run.timestamp || parseUtcDateTimestamp(run.date);
      if (!ts || Number.isNaN(ts)) continue;
      const d = new Date(ts);
      const year = d.getUTCFullYear();
      const key = `${year}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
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
          style: 0,
          total: 0,
        };
        map.set(key, b);
      }
      if (run.track === "speed") b.speed += 1;
      else if (run.track === "skill") b.skill += 1;
      else b.style += 1;
      b.total += 1;
    }
    return Array.from(map.values())
      .sort((a, b) => a.key.localeCompare(b.key))
      .slice(-12);
  }, [runs]);

  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  useEffect(() => {
    setSelectedKey(null);
  }, [runs]);

  if (buckets.length < 2) return null;

  const maxTotal = Math.max(...buckets.map((b) => b.total), 1);
  const hasSpeed = buckets.some((b) => b.speed > 0);
  const hasSkill = buckets.some((b) => b.skill > 0);
  const hasStyle = buckets.some((b) => b.style > 0);
  const selectedBucket = selectedKey ? buckets.find((b) => b.key === selectedKey) || null : null;

  return (
    <div className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/40 p-4 sm:p-5 space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h3 className="font-display text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          Monthly Activity
        </h3>
        {selectedBucket ? (
          <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-zinc-700 dark:text-zinc-200">
            <span className="font-bold">{selectedBucket.label}:</span>
            <span>{selectedBucket.total} runs</span>
            {selectedBucket.speed > 0 && (
              <span className="text-blue-600 dark:text-blue-400">{selectedBucket.speed} Spd</span>
            )}
            {selectedBucket.skill > 0 && (
              <span className="text-purple-600 dark:text-purple-400">{selectedBucket.skill} Skl</span>
            )}
            {selectedBucket.style > 0 && (
              <span className="text-orange-600 dark:text-orange-400">{selectedBucket.style} Stl</span>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
            {hasSpeed && (
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-[2px] bg-blue-500" aria-hidden="true" />
                <span>Speed</span>
              </span>
            )}
            {hasSkill && (
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-[2px] bg-purple-500" aria-hidden="true" />
                <span>Skill</span>
              </span>
            )}
            {hasStyle && (
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-[2px] bg-orange-500" aria-hidden="true" />
                <span>Style</span>
              </span>
            )}
            <span className="text-zinc-400 dark:text-zinc-500" aria-hidden="true">
              ·
            </span>
            <span>Last {buckets.length} mo</span>
          </div>
        )}
      </div>

      <div className="grid grid-flow-col auto-cols-fr gap-1 sm:gap-2 items-end h-28 pt-2">
        {buckets.map((b, idx) => {
          const totalHeightPct = Math.max(12, Math.round((b.total / maxTotal) * 100));
          const speedShare = b.total > 0 ? (b.speed / b.total) * 100 : 0;
          const skillShare = b.total > 0 ? (b.skill / b.total) * 100 : 0;
          const styleShare = b.total > 0 ? (b.style / b.total) * 100 : 0;
          const isSelected = selectedKey === b.key;
          const prevYear = idx > 0 ? buckets[idx - 1].yearShort : null;
          const showYear = idx === 0 || prevYear !== b.yearShort;

          return (
            <button
              key={b.key}
              type="button"
              onClick={() => setSelectedKey(isSelected ? null : b.key)}
              onMouseEnter={() => setSelectedKey(b.key)}
              onMouseLeave={() => setSelectedKey(null)}
              aria-pressed={isSelected}
              aria-label={`${b.label}: ${b.total} runs (${b.speed} Speed, ${b.skill} Skill${b.style ? `, ${b.style} Style` : ""})`}
              className={cn(
                "flex flex-col items-center gap-1 h-full justify-end group rounded-lg py-0.5 transition-colors cursor-pointer",
                isSelected ? "bg-zinc-200/70 dark:bg-white/10" : "hover:bg-zinc-200/40 dark:hover:bg-white/5",
              )}
            >
              <span
                className={cn(
                  "font-mono text-[10px] tabular-nums transition-colors",
                  isSelected
                    ? "text-zinc-950 dark:text-white font-bold"
                    : "text-zinc-600 dark:text-zinc-400 group-hover:text-zinc-950 dark:group-hover:text-white",
                )}
              >
                {b.total}
              </span>
              <div
                className="w-full max-w-[22px] rounded-md overflow-hidden flex flex-col justify-end opacity-90 group-hover:opacity-100 transition-opacity"
                style={{ height: `${totalHeightPct}%` }}
              >
                {b.style > 0 && (
                  <div className="w-full bg-orange-500" style={{ height: `${styleShare}%` }} />
                )}
                {b.skill > 0 && (
                  <div className="w-full bg-purple-500" style={{ height: `${skillShare}%` }} />
                )}
                {b.speed > 0 && (
                  <div className="w-full bg-blue-500" style={{ height: `${speedShare}%` }} />
                )}
              </div>
              <span className="font-mono text-[9px] text-zinc-600 dark:text-zinc-400 truncate max-w-full leading-tight">
                {b.monthShort}
                {showYear ? ` ${b.yearShort}` : ""}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
