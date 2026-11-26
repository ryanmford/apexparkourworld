import React, { useEffect, useMemo, useRef, useState } from "react";
import { Award, Search, X } from "lucide-react";
import { useDataStore } from "../../store/useDataStore";
import {
  cn,
  getEarnedPlayerBelts,
  getHighestCoachBelt,
  getHighestPlayerBelt,
  normalizeForSearch,
} from "../../lib/apw-utils";
import type { Athlete } from "../../types";

interface APWGlobalSearchProps {
  onSelectAthlete: (athlete: Athlete, preferredSection?: "players" | "coaches") => void;
  autoFocus?: boolean;
}

export const APWGlobalSearch: React.FC<APWGlobalSearchProps> = ({
  onSelectAthlete,
  autoFocus = false,
}) => {
  const allAthletes = useDataStore((s) => s.allAthletes);
  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (autoFocus) {
      inputRef.current?.focus();
    }
  }, [autoFocus]);

  const results = useMemo(() => {
    const norm = normalizeForSearch(query);
    if (!norm) return [];
    const terms = norm.split(/\s+/).filter(Boolean);
    return allAthletes
      .filter((a) => terms.every((t) => a.searchKey.includes(t)))
      .sort((a, b) => {
        const aStarts = a.name.toLowerCase().startsWith(norm) ? 1 : 0;
        const bStarts = b.name.toLowerCase().startsWith(norm) ? 1 : 0;
        if (aStarts !== bStarts) return bStarts - aStarts;
        return (
          b.totalRuns + (b.coaching?.total || 0) - (a.totalRuns + (a.coaching?.total || 0))
        );
      })
      .slice(0, 8);
  }, [query, allAthletes]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, []);

  return (
    <div ref={containerRef} className="relative w-full">
      <div className="relative flex items-center">
        <Search className="w-4 h-4 text-zinc-400 dark:text-zinc-500 absolute left-3.5 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setIsOpen(true);
          }}
          placeholder="Search players, coaches, cities..."
          aria-label="Global search"
          className="w-full min-h-[42px] pl-10 pr-9 py-1.5 rounded-full text-base bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-white/10 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-blue-500 transition-colors"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setIsOpen(false);
            }}
            aria-label="Clear search"
            className="absolute right-1.5 p-2 text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {isOpen && query.trim().length > 0 && (
        <div className="absolute left-0 right-0 mt-2 rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950 shadow-2xl overflow-hidden z-[90]">
          {results.length > 0 ? (
            <ul className="divide-y divide-zinc-100 dark:divide-white/5 max-h-[340px] overflow-y-auto">
              {results.map((athlete) => {
                const isCoachOnly = athlete.totalRuns === 0 && Boolean(athlete.coaching);
                const earnedBelts = getEarnedPlayerBelts(athlete);
                const playerBadge = getHighestPlayerBelt(athlete);
                const coachBadge = getHighestCoachBelt(athlete.coaching);
                return (
                  <li key={athlete.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectAthlete(athlete, isCoachOnly ? "coaches" : "players");
                        setQuery("");
                        setIsOpen(false);
                      }}
                      className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-zinc-50 dark:hover:bg-white/5 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-[0.35em] min-w-0 text-sm">
                        {athlete.flag && (
                          <span className="emoji-font text-base leading-none shrink-0">
                            {athlete.flag.split(" ")[0]}
                          </span>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-[0.35em]">
                            <span className="font-semibold text-zinc-900 dark:text-white truncate">
                              {athlete.name}
                            </span>
                            {earnedBelts.length > 0 && (
                              <span className="inline-flex items-center gap-[0.35em] shrink-0">
                                {earnedBelts.map((b) => (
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
                            {athlete.foundations?.earned && (
                              <Award
                                className="w-3.5 h-3.5 text-emerald-500 shrink-0"
                                aria-label="Foundations earned"
                              />
                            )}
                          </div>
                          <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate flex items-center gap-1.5">
                            {playerBadge ? (
                              <span className={cn("font-semibold", playerBadge.config.textColor)}>
                                {playerBadge.config.label}
                              </span>
                            ) : coachBadge ? (
                              <span className={cn("font-semibold", coachBadge.config.textColor)}>
                                {coachBadge.config.label}
                              </span>
                            ) : null}
                            {athlete.totalRuns > 0 && (
                              <span>· {athlete.totalRuns} runs</span>
                            )}
                            {athlete.coaching && (
                              <span>
                                {athlete.totalRuns > 0 || coachBadge ? "· " : ""}
                                Coach {athlete.coaching.total}/400
                              </span>
                            )}
                            {athlete.countries[0] && (
                              <span>· {athlete.countries[0]}</span>
                            )}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono text-xs font-bold tabular-nums shrink-0 text-zinc-950 dark:text-white">
                        {isCoachOnly ? `${athlete.coaching?.total}/400` : `${athlete.totalRuns}`}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="px-4 py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
              No players or coaches match "{query.trim()}".
            </div>
          )}
        </div>
      )}
    </div>
  );
};
