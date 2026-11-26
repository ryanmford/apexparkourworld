import React, { useMemo, useState } from "react";
import { ArrowRight, Search, Swords, X } from "lucide-react";
import { useDataStore } from "../../store/useDataStore";
import { useAppStore } from "../../store/useAppStore";
import {
  cn,
  getEarnedPlayerBelts,
  getLevelConfig,
  normalizeForSearch,
} from "../../lib/apw-utils";
import type { Athlete } from "../../types";

interface APWCompareDrawerProps {
  athlete: Athlete;
  onSelectOpponentProfile: (opponent: Athlete) => void;
}

export const APWCompareDrawer: React.FC<APWCompareDrawerProps> = ({
  athlete,
  onSelectOpponentProfile,
}) => {
  const allAthletes = useDataStore((s) => s.allAthletes);
  const bySlug = useDataStore((s) => s.bySlug);
  const isOpen = useAppStore((s) => s.isCompareOpen);
  const setIsOpen = useAppStore((s) => s.setIsCompareOpen);
  const opponentSlug = useAppStore((s) => s.compareOpponentSlug);
  const setOpponentSlug = useAppStore((s) => s.setCompareOpponentSlug);
  const [query, setQuery] = useState("");

  const opponent = opponentSlug && opponentSlug !== athlete.slug ? bySlug[opponentSlug] : null;

  const candidates = useMemo(() => {
    const norm = normalizeForSearch(query);
    const pool = allAthletes.filter((a) => a.slug !== athlete.slug);
    if (!norm) {
      // Suggest closest peers in total runs or coaching points
      return [...pool]
        .sort((a, b) => {
          const diffA = Math.abs(
            (a.totalRuns + (a.coaching?.total || 0)) -
              (athlete.totalRuns + (athlete.coaching?.total || 0)),
          );
          const diffB = Math.abs(
            (b.totalRuns + (b.coaching?.total || 0)) -
              (athlete.totalRuns + (athlete.coaching?.total || 0)),
          );
          return diffA - diffB;
        })
        .slice(0, 6);
    }
    const terms = norm.split(/\s+/).filter(Boolean);
    return pool.filter((a) => terms.every((t) => a.searchKey.includes(t))).slice(0, 8);
  }, [allAthletes, athlete, query]);

  if (!isOpen) return null;

  const athleteBelts = getEarnedPlayerBelts(athlete);
  const opponentBelts = opponent ? getEarnedPlayerBelts(opponent) : [];

  const rows: Array<{ label: string; aVal: number; bVal: number; suffix?: string; isLevel?: boolean }> = opponent
    ? [
        { label: "Speed Level", aVal: athlete.speedLevel, bVal: opponent.speedLevel, isLevel: true },
        { label: "Skill Level", aVal: athlete.skillLevel, bVal: opponent.skillLevel, isLevel: true },
        ...(athlete.styleLevel > 0 || opponent.styleLevel > 0
          ? [{ label: "Style Level", aVal: athlete.styleLevel, bVal: opponent.styleLevel, isLevel: true }]
          : []),
        { label: "Total Runs", aVal: athlete.totalRuns, bVal: opponent.totalRuns },
        { label: "Countries", aVal: athlete.uniqueCountries, bVal: opponent.uniqueCountries },
        { label: "Cities", aVal: athlete.uniqueCities, bVal: opponent.uniqueCities },
        ...(athlete.coaching || opponent.coaching
          ? [
              {
                label: "Coaching Total",
                aVal: athlete.coaching?.total || 0,
                bVal: opponent.coaching?.total || 0,
                suffix: "/400",
              },
            ]
          : []),
        ...(athlete.foundations || opponent.foundations
          ? [
              {
                label: "Foundations Proofs",
                aVal: athlete.foundations?.completedCount || 0,
                bVal: opponent.foundations?.completedCount || 0,
                suffix: "/26",
              },
            ]
          : []),
      ]
    : [];

  return (
    <div className="rounded-2xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-900/70 p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Swords className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
          <h3 className="font-display text-xs font-bold uppercase tracking-wider text-zinc-900 dark:text-white">
            Head-to-Head Comparison
          </h3>
        </div>
        <button
          type="button"
          onClick={() => setIsOpen(false)}
          aria-label="Close comparison"
          className="p-1.5 rounded-full text-zinc-500 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {!opponent ? (
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Pick a player or coach to compare..."
              className="w-full min-h-[42px] bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-white/10 rounded-xl pl-9 pr-4 py-2 text-base text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-zinc-500 dark:focus:border-white/30"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {candidates.map((cand) => {
              const candBelts = getEarnedPlayerBelts(cand);
              return (
                <button
                  key={cand.id}
                  type="button"
                  onClick={() => {
                    setOpponentSlug(cand.slug);
                    setQuery("");
                  }}
                  className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950 hover:border-zinc-400 dark:hover:border-white/25 text-left transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-[0.35em] text-xs sm:text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate min-w-0">
                    {cand.flag && (
                      <span className="emoji-font leading-none shrink-0">{cand.flag.split(" ")[0]}</span>
                    )}
                    <span className="truncate">{cand.name}</span>
                    {candBelts.length > 0 && (
                      <span className="inline-flex items-center gap-[0.35em] shrink-0">
                        {candBelts.map((b) => (
                          <span
                            key={b.trackLabel}
                            className="emoji-font text-xs leading-none"
                            title={`${b.trackLabel}: ${b.config.label} (Lvl ${b.level})`}
                          >
                            {b.config.emoji}
                          </span>
                        ))}
                      </span>
                    )}
                  </span>
                  <span className="font-mono text-xs text-zinc-500 tabular-nums shrink-0">
                    {cand.totalRuns > 0 ? `${cand.totalRuns} runs` : `${cand.coaching?.total || 0}pt`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
            <span className="inline-flex items-center gap-[0.35em] font-bold text-zinc-950 dark:text-white truncate min-w-0">
              <span className="truncate">{athlete.name}</span>
              {athleteBelts.length > 0 && (
                <span className="inline-flex items-center gap-[0.35em] shrink-0">
                  {athleteBelts.map((b) => (
                    <span
                      key={b.trackLabel}
                      className="emoji-font text-xs leading-none"
                      title={`${b.trackLabel}: ${b.config.label} (Lvl ${b.level})`}
                    >
                      {b.config.emoji}
                    </span>
                  ))}
                </span>
              )}
            </span>
            <span className="font-mono text-xs text-zinc-400 uppercase shrink-0">vs</span>
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => onSelectOpponentProfile(opponent)}
                className="font-bold text-zinc-950 dark:text-white hover:underline truncate inline-flex items-center gap-[0.35em] cursor-pointer"
              >
                <span className="truncate">{opponent.name}</span>
                {opponentBelts.length > 0 && (
                  <span className="inline-flex items-center gap-[0.35em] shrink-0">
                    {opponentBelts.map((b) => (
                      <span
                        key={b.trackLabel}
                        className="emoji-font text-xs leading-none"
                        title={`${b.trackLabel}: ${b.config.label} (Lvl ${b.level})`}
                      >
                        {b.config.emoji}
                      </span>
                    ))}
                  </span>
                )}
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => setOpponentSlug(null)}
                className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-white underline shrink-0 cursor-pointer"
              >
                Change
              </button>
            </div>
          </div>

          <div className="divide-y divide-zinc-200/80 dark:divide-white/8">
            {rows.map((r) => {
              const aWins = r.aVal > r.bVal;
              const bWins = r.bVal > r.aVal;
              const aCfg = r.isLevel ? getLevelConfig(r.aVal) : null;
              const bCfg = r.isLevel ? getLevelConfig(r.bVal) : null;
              return (
                <div
                  key={r.label}
                  className="grid grid-cols-[1fr_auto_1fr] items-center py-2.5 gap-3"
                >
                  <span
                    className={cn(
                      "inline-flex items-center gap-[0.35em] font-mono text-sm tabular-nums",
                      aCfg
                        ? cn(aCfg.textColor, aWins ? "font-bold" : "font-medium opacity-80")
                        : aWins
                          ? "font-bold text-emerald-600 dark:text-emerald-400"
                          : "font-medium text-zinc-400 dark:text-zinc-500",
                    )}
                  >
                    {aCfg && <span className="emoji-font text-xs leading-none">{aCfg.emoji}</span>}
                    <span>
                      {r.aVal}
                      {r.suffix || ""}
                    </span>
                  </span>
                  <span className="font-display text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 text-center">
                    {r.label}
                  </span>
                  <span
                    className={cn(
                      "inline-flex items-center justify-end gap-[0.35em] font-mono text-sm tabular-nums text-right",
                      bCfg
                        ? cn(bCfg.textColor, bWins ? "font-bold" : "font-medium opacity-80")
                        : bWins
                          ? "font-bold text-emerald-600 dark:text-emerald-400"
                          : "font-medium text-zinc-400 dark:text-zinc-500",
                    )}
                  >
                    <span>
                      {r.bVal}
                      {r.suffix || ""}
                    </span>
                    {bCfg && <span className="emoji-font text-xs leading-none">{bCfg.emoji}</span>}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
