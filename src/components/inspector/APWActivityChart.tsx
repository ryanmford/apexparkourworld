import React, { useMemo } from "react";
import type { RunLog } from "../../types";

interface APWActivityChartProps {
  runs: RunLog[];
}

interface MonthBucket {
  key: string;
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
      if (!run.date || run.date === "?") continue;
      const d = new Date(run.date);
      if (Number.isNaN(d.getTime())) continue;
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
      let b = map.get(key);
      if (!b) {
        const label = d.toLocaleDateString("en-US", {
          month: "short",
          year: "2-digit",
          timeZone: "UTC",
        });
        b = { key, label, speed: 0, skill: 0, style: 0, total: 0 };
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

  if (buckets.length < 2) return null;

  const maxTotal = Math.max(...buckets.map((b) => b.total), 1);
  const hasSpeed = buckets.some((b) => b.speed > 0);
  const hasSkill = buckets.some((b) => b.skill > 0);
  const hasStyle = buckets.some((b) => b.style > 0);

  return (
    <div className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/40 p-4 sm:p-5 space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h3 className="font-display text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          Monthly Activity
        </h3>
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
          <span className="text-zinc-400 dark:text-zinc-600" aria-hidden="true">
            ·
          </span>
          <span>Last {buckets.length} mo</span>
        </div>
      </div>

      <div className="grid grid-flow-col auto-cols-fr gap-1.5 sm:gap-2 items-end h-24 pt-2">
        {buckets.map((b) => {
          const totalHeightPct = Math.max(12, Math.round((b.total / maxTotal) * 100));
          const speedShare = b.total > 0 ? (b.speed / b.total) * 100 : 0;
          const skillShare = b.total > 0 ? (b.skill / b.total) * 100 : 0;
          const styleShare = b.total > 0 ? (b.style / b.total) * 100 : 0;
          return (
            <div
              key={b.key}
              className="flex flex-col items-center gap-1.5 h-full justify-end group"
              title={`${b.label}: ${b.total} runs (${b.speed} Speed, ${b.skill} Skill${b.style ? `, ${b.style} Style` : ""})`}
            >
              <span className="font-mono text-[10px] tabular-nums text-zinc-500 dark:text-zinc-500 group-hover:text-zinc-950 dark:group-hover:text-white transition-colors">
                {b.total}
              </span>
              <div
                className="w-full max-w-[24px] rounded-md overflow-hidden flex flex-col justify-end opacity-90 group-hover:opacity-100 transition-opacity"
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
              <span className="font-mono text-[9px] text-zinc-500 dark:text-zinc-500 truncate max-w-full">
                {b.label.split(" ")[0]}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
