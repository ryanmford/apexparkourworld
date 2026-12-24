import React from "react";

export const LeaderboardSkeleton: React.FC = () => (
  <div className="w-full max-w-5xl mx-auto rounded-2xl border border-zinc-200 dark:border-white/[0.09] bg-white dark:bg-[#09090b] overflow-hidden animate-pulse">
    <div className="p-5 sm:p-6 border-b border-zinc-200 dark:border-white/[0.09] space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div className="h-6 w-44 rounded bg-zinc-200 dark:bg-zinc-800" />
        <div className="h-9 w-40 rounded-lg bg-zinc-200 dark:bg-zinc-800" />
      </div>
      <div className="flex gap-3">
        <div className="h-10 flex-1 rounded-lg bg-zinc-200 dark:bg-zinc-800" />
        <div className="h-10 w-32 rounded-lg bg-zinc-200 dark:bg-zinc-800" />
      </div>
    </div>
    <div className="divide-y divide-zinc-200/70 dark:divide-white/5">
      {Array.from({ length: 10 }).map((_, idx) => (
        <div key={idx} className="px-4 sm:px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <div className="h-4 w-6 rounded bg-zinc-200 dark:bg-zinc-800 shrink-0" />
            <div className="h-4 w-40 sm:w-56 rounded bg-zinc-200 dark:bg-zinc-800" />
          </div>
          <div className="flex items-center gap-3 sm:gap-5 shrink-0">
            <div className="h-7 w-7 rounded-full bg-zinc-200 dark:bg-zinc-800" />
            <div className="h-7 w-7 rounded-full bg-zinc-200 dark:bg-zinc-800" />
            <div className="h-7 w-7 rounded-full bg-zinc-200 dark:bg-zinc-800" />
            <div className="h-5 w-10 rounded bg-zinc-200 dark:bg-zinc-800" />
          </div>
        </div>
      ))}
    </div>
  </div>
);

export const HomeKpiSkeleton: React.FC = () => (
  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 animate-pulse">
    {Array.from({ length: 4 }).map((_, i) => (
      <div
        key={i}
        className="rounded-2xl border border-zinc-200 dark:border-white/[0.09] bg-white dark:bg-[#09090b] p-4 sm:p-5 space-y-3 min-h-[180px]"
      >
        <div className="h-3.5 w-20 rounded bg-zinc-200 dark:bg-zinc-800" />
        <div className="h-8 w-24 rounded bg-zinc-200 dark:bg-zinc-800" />
        <div className="h-7 w-full rounded bg-zinc-200/70 dark:bg-zinc-800/70" />
        <div className="pt-2.5 border-t border-zinc-100 dark:border-white/[0.06] space-y-1.5">
          <div className="h-3 w-full rounded bg-zinc-200/70 dark:bg-zinc-800/70" />
          <div className="h-1 w-full rounded-full bg-zinc-200 dark:bg-zinc-800" />
        </div>
      </div>
    ))}
  </div>
);

export const HomePinnedCardSkeleton: React.FC = () => (
  <section aria-label="Loading your pinned profile">
    <div className="rounded-2xl border border-zinc-200 dark:border-white/[0.09] bg-white dark:bg-[#09090b] flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 sm:p-5 min-h-[116px] animate-pulse">
      <div className="flex-1 space-y-2 min-w-0">
        <div className="h-3 w-28 rounded bg-zinc-200 dark:bg-zinc-800" />
        <div className="h-6 w-48 sm:w-56 rounded bg-zinc-200 dark:bg-zinc-800" />
        <div className="h-3.5 w-64 max-w-full rounded bg-zinc-200/70 dark:bg-zinc-800/70" />
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <div className="h-11 w-28 rounded-xl bg-zinc-200 dark:bg-zinc-800" />
        <div className="h-11 w-24 rounded-xl bg-zinc-200 dark:bg-zinc-800" />
      </div>
    </div>
  </section>
);

export const HOFSkeleton: React.FC = () => (
  <div className="space-y-6 animate-pulse" aria-label="Loading Hall of Fame">
    <div className="flex items-center gap-2 overflow-hidden">
      {Array.from({ length: 6 }).map((_, idx) => (
        <div
          key={idx}
          className="h-8 rounded-full bg-zinc-200/80 dark:bg-zinc-800/80 shrink-0"
          style={{ width: `${92 + (idx % 3) * 24}px` }}
        />
      ))}
    </div>
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {Array.from({ length: 4 }).map((_, cardIdx) => (
        <div
          key={cardIdx}
          className="rounded-2xl border border-zinc-200 dark:border-white/[0.09] bg-white dark:bg-[#09090b] overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-zinc-200 dark:border-white/[0.08] space-y-2">
            <div className="h-5 w-36 rounded bg-zinc-200 dark:bg-zinc-800" />
            <div className="h-3.5 w-3/4 rounded bg-zinc-200/70 dark:bg-zinc-800/70" />
          </div>
          <div className="divide-y divide-zinc-100 dark:divide-white/[0.05]">
            {Array.from({ length: 6 }).map((_, rowIdx) => (
              <div
                key={rowIdx}
                className="px-5 py-3 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <div className="h-3.5 w-4 rounded bg-zinc-200 dark:bg-zinc-800 shrink-0" />
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="h-3.5 w-36 sm:w-44 rounded bg-zinc-200 dark:bg-zinc-800" />
                    <div className="h-2.5 w-48 max-w-full rounded bg-zinc-200/60 dark:bg-zinc-800/60" />
                  </div>
                </div>
                <div className="h-4 w-12 rounded bg-zinc-200 dark:bg-zinc-800 shrink-0" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  </div>
);
