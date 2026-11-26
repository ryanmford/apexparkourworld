import React, { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useSearchParams } from "react-router-dom";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { Award, ChevronDown, Search, X } from "lucide-react";
import {
  calculateLevel,
  cn,
  getEarnedPlayerBelts,
  getLevelConfig,
  normalizeForSearch,
} from "../../lib/apw-utils";
import { APWEmptyState } from "../common/APWEmptyState";
import type { Athlete } from "../../types";

export type LeaderboardMode = "players" | "coaches";
type PlayerSortColumn = "speed" | "skill" | "style" | "total";
type CoachSortColumn = "l1" | "strength" | "speed" | "l2" | "total";
type BeltFilter = "all" | "ether" | "advanced" | "foundations";

interface APWLeaderboardTableProps {
  mode: LeaderboardMode;
  players: Athlete[];
  coaches: Athlete[];
  onModeChange: (mode: LeaderboardMode) => void;
  onSelectAthlete: (athlete: Athlete, mode: LeaderboardMode) => void;
}

const StatCircle: React.FC<{ value: number; isPercent?: boolean }> = React.memo(
  ({ value, isPercent = false }) => {
    const isLarge = value >= 100;
    const cfg = getLevelConfig(calculateLevel(value));
    return (
      <span
        title={
          isPercent
            ? `${cfg.label} (${value}%)`
            : `${cfg.emoji} ${cfg.label} (Lvl ${value})`
        }
        className={cn(
          "inline-flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-full border font-mono font-bold tabular-nums",
          isLarge ? "text-[10px]" : "text-[11px] sm:text-xs",
          value === 0
            ? "border-transparent text-zinc-300 dark:text-zinc-700 bg-transparent"
            : cfg.color,
        )}
      >
        {value}
      </span>
    );
  },
);

export const APWLeaderboardTable: React.FC<APWLeaderboardTableProps> = ({
  mode,
  players,
  coaches,
  onModeChange,
  onSelectAthlete,
}) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlQuery = searchParams.get("q") || "";
  const [searchInput, setSearchInput] = useState(urlQuery);
  const [deferredQuery, setDeferredQuery] = useState(urlQuery);
  const [, startTransition] = useTransition();
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSearchInput(urlQuery);
    setDeferredQuery(urlQuery);
  }, [urlQuery]);

  const rawDiv = searchParams.get("division");
  const genderFilter: "all" | "men" | "women" =
    rawDiv === "men" || rawDiv === "women" ? rawDiv : "all";

  const rawTier = searchParams.get("tier");
  const beltFilter: BeltFilter =
    rawTier === "foundations" ||
    (mode === "players" && (rawTier === "ether" || rawTier === "advanced"))
      ? rawTier
      : "all";

  const rawSort = searchParams.get("sort");
  const playerSort: PlayerSortColumn =
    rawSort === "skill" || rawSort === "style" || rawSort === "total"
      ? rawSort
      : "speed";
  const coachSort: CoachSortColumn =
    rawSort === "l1" || rawSort === "strength" || rawSort === "speed" || rawSort === "l2"
      ? rawSort
      : "total";

  const updateParam = useCallback(
    (key: string, value: string | null) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (!value) {
            next.delete(key);
          } else {
            next.set(key, value);
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const setGenderFilter = (val: "all" | "men" | "women") =>
    updateParam("division", val === "all" ? null : val);

  const setBeltFilter = (val: BeltFilter) =>
    updateParam("tier", val === "all" ? null : val);

  const setPlayerSort = (val: PlayerSortColumn) =>
    updateParam("sort", val === "speed" ? null : val);

  const setCoachSort = (val: CoachSortColumn) =>
    updateParam("sort", val === "total" ? null : val);

  const handleSearchChange = (value: string) => {
    setSearchInput(value);
    startTransition(() => {
      setDeferredQuery(value);
      updateParam("q", value.trim() ? value : null);
    });
  };

  const resetFilters = () => {
    setSearchInput("");
    startTransition(() => {
      setDeferredQuery("");
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete("q");
          next.delete("division");
          next.delete("tier");
          return next;
        },
        { replace: true },
      );
    });
  };

  const filteredItems = useMemo(() => {
    const norm = normalizeForSearch(deferredQuery);
    const terms = norm ? norm.split(/\s+/).filter(Boolean) : [];

    if (mode === "players") {
      return players
        .filter((a) => {
          if (genderFilter !== "all" && a.gender !== genderFilter) return false;
          if (
            beltFilter === "ether" &&
            a.speedLevel < 100 &&
            a.skillLevel < 100 &&
            a.styleLevel < 100
          ) {
            return false;
          }
          if (beltFilter === "advanced" && Math.max(a.speedLevel, a.skillLevel, a.styleLevel) < 50) {
            return false;
          }
          if (beltFilter === "foundations" && !a.foundations?.earned) return false;
          if (terms.length > 0 && !terms.every((t) => a.searchKey.includes(t))) return false;
          return true;
        })
        .sort((a, b) => {
          if (playerSort === "speed") {
            return b.speedRuns - a.speedRuns || b.skillRuns - a.skillRuns || b.totalRuns - a.totalRuns;
          }
          if (playerSort === "skill") {
            return b.skillRuns - a.skillRuns || b.totalRuns - a.totalRuns || b.speedRuns - a.speedRuns;
          }
          if (playerSort === "style") {
            return b.styleRuns - a.styleRuns || b.totalRuns - a.totalRuns;
          }
          return b.totalRuns - a.totalRuns || b.speedRuns - a.speedRuns || b.skillRuns - a.skillRuns;
        });
    }

    return coaches
      .filter((a) => {
        if (!a.coaching) return false;
        if (beltFilter === "foundations" && !a.foundations?.earned) return false;
        if (terms.length > 0 && !terms.every((t) => a.searchKey.includes(t))) return false;
        return true;
      })
      .sort((a, b) => {
        const ca = a.coaching!;
        const cb = b.coaching!;
        if (coachSort === "l1") return cb.l1 - ca.l1 || cb.total - ca.total;
        if (coachSort === "strength") return cb.strength - ca.strength || cb.total - ca.total;
        if (coachSort === "speed") return cb.speed - ca.speed || cb.total - ca.total;
        if (coachSort === "l2") return cb.l2 - ca.l2 || cb.total - ca.total;
        return (
          cb.total - ca.total ||
          cb.l1 - ca.l1 ||
          cb.strength - ca.strength ||
          cb.speed - ca.speed ||
          cb.l2 - ca.l2
        );
      });
  }, [mode, players, coaches, deferredQuery, genderFilter, beltFilter, playerSort, coachSort]);

  const virtualizer = useWindowVirtualizer({
    count: filteredItems.length,
    estimateSize: () => 56,
    overscan: 12,
    scrollMargin: listRef.current?.offsetTop ?? 0,
  });

  const hasActiveFilters =
    Boolean(searchInput.trim()) || genderFilter !== "all" || beltFilter !== "all";

  const SortButton: React.FC<{
    active: boolean;
    label: React.ReactNode;
    align?: "center" | "right";
    onClick: () => void;
  }> = ({ active, label, align = "center", onClick }) => (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-0.5 text-[10px] sm:text-xs font-display font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap",
        align === "right" ? "justify-end" : "justify-center",
        active
          ? "text-blue-600 dark:text-blue-400"
          : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white",
      )}
    >
      <span>{label}</span>
      {active && <ChevronDown className="w-3 h-3 shrink-0" />}
    </button>
  );

  return (
    <div className="w-full max-w-5xl mx-auto rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0c0c0f] shadow-sm overflow-hidden">
      {/* Toolbar */}
      <div className="p-4 sm:p-6 border-b border-zinc-200 dark:border-white/10 space-y-3.5 sm:space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
              {mode === "players" ? "Players Leaderboard" : "Coaches Leaderboard"}
            </h1>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-0.5 font-mono tabular-nums">
              <span>
                {filteredItems.length.toLocaleString()} {mode === "players" ? "players" : "coaches"} on record
              </span>
              {hasActiveFilters && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="font-sans font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Clear filters
                  </button>
                </>
              )}
              <span className="sm:hidden text-[11px] text-zinc-400 dark:text-zinc-500">
                · Swipe stats →
              </span>
            </div>
          </div>

          <div className="inline-flex bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-white/10 rounded-xl p-1 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => onModeChange("players")}
              className={cn(
                "flex-1 sm:flex-initial min-h-[38px] px-4 text-xs font-display font-bold uppercase tracking-wider rounded-lg transition-colors cursor-pointer whitespace-nowrap",
                mode === "players"
                  ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm"
                  : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200",
              )}
            >
              Players
            </button>
            <button
              type="button"
              onClick={() => onModeChange("coaches")}
              className={cn(
                "flex-1 sm:flex-initial min-h-[38px] px-4 text-xs font-display font-bold uppercase tracking-wider rounded-lg transition-colors cursor-pointer whitespace-nowrap",
                mode === "coaches"
                  ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm"
                  : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200",
              )}
            >
              Coaches
            </button>
          </div>
        </div>

        {/* Search & Filters (16px text-base prevents iOS Safari zoom) */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder={
                mode === "players"
                  ? "Filter by player, city, or country..."
                  : "Filter coaches by name..."
              }
              aria-label={mode === "players" ? "Filter players" : "Filter coaches"}
              className="w-full min-h-[44px] bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-white/10 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 text-base rounded-xl pl-10 pr-10 py-2 outline-none focus:border-zinc-500 dark:focus:border-white/30 transition-colors"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => handleSearchChange("")}
                aria-label="Clear filter"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div
            className={cn(
              "gap-2 sm:flex sm:shrink-0",
              mode === "players" ? "grid grid-cols-2" : "flex",
            )}
          >
            {mode === "players" && (
              <select
                aria-label="Division filter"
                value={genderFilter}
                onChange={(e) =>
                  startTransition(() =>
                    setGenderFilter(e.target.value as "all" | "men" | "women"),
                  )
                }
                className="w-full sm:w-auto min-h-[44px] bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-white/10 text-zinc-900 dark:text-zinc-100 text-base rounded-xl px-3 py-2 outline-none focus:border-zinc-500 dark:focus:border-white/30 cursor-pointer"
              >
                <option value="all">All Divisions</option>
                <option value="men">Men</option>
                <option value="women">Women</option>
              </select>
            )}

            <select
              aria-label="Milestone filter"
              value={beltFilter}
              onChange={(e) =>
                startTransition(() => setBeltFilter(e.target.value as BeltFilter))
              }
              className="w-full sm:w-auto min-h-[44px] bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-white/10 text-zinc-900 dark:text-zinc-100 text-base rounded-xl px-3 py-2 outline-none focus:border-zinc-500 dark:focus:border-white/30 cursor-pointer"
            >
              <option value="all">All Tiers</option>
              {mode === "players" && <option value="ether">🔳 Ether (100+)</option>}
              {mode === "players" && <option value="advanced">🔵 Blue+ (50+)</option>}
              <option value="foundations">🏅 Foundations 26/26</option>
            </select>
          </div>
        </div>
      </div>

      {/* Horizontally scrollable table on mobile with sticky left Rank + Name column */}
      <div className="overflow-x-auto overscroll-x-contain">
        <div className={mode === "players" ? "min-w-[464px] sm:min-w-0" : "min-w-[496px] sm:min-w-0"}>
          {/* Column Header Row */}
          {mode === "players" ? (
            <div className="grid grid-cols-[224px_58px_58px_58px_66px] sm:grid-cols-[1fr_80px_80px_80px_84px] items-center bg-zinc-50 dark:bg-[#09090b] border-b border-zinc-200 dark:border-white/10">
              <div className="flex items-center gap-2 sm:gap-3 pl-3 sm:pl-6 pr-2 py-3 max-sm:sticky max-sm:left-0 max-sm:z-10 max-sm:bg-zinc-50 max-sm:dark:bg-[#09090b] max-sm:border-r max-sm:border-zinc-200/80 max-sm:dark:border-white/[0.08]">
                <span className="w-5 sm:w-8 text-[10px] sm:text-xs font-display font-bold uppercase tracking-wider text-zinc-500 text-center shrink-0">
                  #
                </span>
                <span className="text-[10px] sm:text-xs font-display font-bold uppercase tracking-wider text-zinc-500">
                  Player
                </span>
              </div>
              <div className="flex justify-center py-3">
                <SortButton
                  active={playerSort === "speed"}
                  label={<><span className="hidden sm:inline">Speed</span><span className="sm:hidden">Spd</span></>}
                  onClick={() => startTransition(() => setPlayerSort("speed"))}
                />
              </div>
              <div className="flex justify-center py-3">
                <SortButton
                  active={playerSort === "skill"}
                  label={<><span className="hidden sm:inline">Skill</span><span className="sm:hidden">Skl</span></>}
                  onClick={() => startTransition(() => setPlayerSort("skill"))}
                />
              </div>
              <div className="flex justify-center py-3">
                <SortButton
                  active={playerSort === "style"}
                  label={<><span className="hidden sm:inline">Style</span><span className="sm:hidden">Stl</span></>}
                  onClick={() => startTransition(() => setPlayerSort("style"))}
                />
              </div>
              <div className="flex justify-end pr-3 sm:pr-6 py-3">
                <SortButton
                  active={playerSort === "total"}
                  align="right"
                  label={<><span className="hidden sm:inline">Total</span><span className="sm:hidden">Tot</span></>}
                  onClick={() => startTransition(() => setPlayerSort("total"))}
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-[204px_56px_56px_56px_56px_68px] sm:grid-cols-[1fr_76px_84px_76px_76px_84px] items-center bg-zinc-50 dark:bg-[#09090b] border-b border-zinc-200 dark:border-white/10">
              <div className="flex items-center gap-2 sm:gap-3 pl-3 sm:pl-6 pr-2 py-3 max-sm:sticky max-sm:left-0 max-sm:z-10 max-sm:bg-zinc-50 max-sm:dark:bg-[#09090b] max-sm:border-r max-sm:border-zinc-200/80 max-sm:dark:border-white/[0.08]">
                <span className="w-5 sm:w-8 text-[10px] sm:text-xs font-display font-bold uppercase tracking-wider text-zinc-500 text-center shrink-0">
                  #
                </span>
                <span className="text-[10px] sm:text-xs font-display font-bold uppercase tracking-wider text-zinc-500">
                  Coach
                </span>
              </div>
              <div className="flex justify-center py-3">
                <SortButton
                  active={coachSort === "l1"}
                  label="L1"
                  onClick={() => startTransition(() => setCoachSort("l1"))}
                />
              </div>
              <div className="flex justify-center py-3">
                <SortButton
                  active={coachSort === "strength"}
                  label={<><span className="hidden sm:inline">Strength</span><span className="sm:hidden">Str</span></>}
                  onClick={() => startTransition(() => setCoachSort("strength"))}
                />
              </div>
              <div className="flex justify-center py-3">
                <SortButton
                  active={coachSort === "speed"}
                  label={<><span className="hidden sm:inline">Speed</span><span className="sm:hidden">Spd</span></>}
                  onClick={() => startTransition(() => setCoachSort("speed"))}
                />
              </div>
              <div className="flex justify-center py-3">
                <SortButton
                  active={coachSort === "l2"}
                  label="L2"
                  onClick={() => startTransition(() => setCoachSort("l2"))}
                />
              </div>
              <div className="flex justify-end pr-3 sm:pr-6 py-3">
                <SortButton
                  active={coachSort === "total"}
                  align="right"
                  label={<><span className="hidden sm:inline">Total</span><span className="sm:hidden">Tot</span></>}
                  onClick={() => startTransition(() => setCoachSort("total"))}
                />
              </div>
            </div>
          )}

          {/* Virtualized Rows */}
          <div ref={listRef}>
            {filteredItems.length === 0 ? (
              <APWEmptyState
                title={`No ${mode} found`}
                description="Adjust your search query or clear active division and tier filters."
                actionLabel="Reset filters"
                onAction={resetFilters}
              />
            ) : (
              <div
                style={{
                  height: `${virtualizer.getTotalSize()}px`,
                  position: "relative",
                  width: "100%",
                }}
              >
                {virtualizer.getVirtualItems().map((vRow) => {
                  const athlete = filteredItems[vRow.index];
                  if (!athlete) return null;
                  const rank = vRow.index + 1;
                  const topOffset = vRow.start - virtualizer.options.scrollMargin;
                  const earnedPlayerBelts = mode === "players" ? getEarnedPlayerBelts(athlete) : [];
                  const totalColor =
                    mode === "players" || (athlete.coaching?.total || 0) > 0
                      ? "text-zinc-950 dark:text-white"
                      : "text-zinc-400 dark:text-zinc-600";

                  return (
                    <div
                      key={athlete.id}
                      data-index={vRow.index}
                      ref={virtualizer.measureElement}
                      style={{
                        position: "absolute",
                        top: 0,
                        left: 0,
                        width: "100%",
                        transform: `translateY(${topOffset}px)`,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectAthlete(athlete, mode)}
                        className={cn(
                          "group w-full text-left border-b border-zinc-100 dark:border-white/[0.05] hover:bg-zinc-50 dark:hover:bg-[#141418] transition-colors cursor-pointer items-center min-h-[56px]",
                          mode === "players"
                            ? "grid grid-cols-[224px_58px_58px_58px_66px] sm:grid-cols-[1fr_80px_80px_80px_84px]"
                            : "grid grid-cols-[204px_56px_56px_56px_56px_68px] sm:grid-cols-[1fr_76px_84px_76px_76px_84px]",
                        )}
                      >
                        <div className="flex items-center gap-2 sm:gap-3 pl-3 sm:pl-6 pr-2.5 min-h-[56px] min-w-0 max-sm:sticky max-sm:left-0 max-sm:z-10 max-sm:bg-white max-sm:dark:bg-[#0c0c0f] max-sm:group-hover:bg-zinc-50 max-sm:dark:group-hover:bg-[#141418] max-sm:border-r max-sm:border-zinc-200/70 max-sm:dark:border-white/[0.07] max-sm:shadow-[4px_0_10px_-6px_rgba(0,0,0,0.3)] transition-colors">
                          <span
                            className={cn(
                              "w-5 sm:w-8 font-mono text-xs sm:text-sm font-bold tabular-nums text-center shrink-0",
                              rank === 1
                                ? "text-amber-500 dark:text-amber-400"
                                : rank === 2
                                  ? "text-slate-500 dark:text-slate-300"
                                  : rank === 3
                                    ? "text-orange-600 dark:text-orange-400"
                                    : "text-zinc-400 dark:text-zinc-600",
                            )}
                          >
                            {rank}
                          </span>

                          <div className="flex items-center gap-[0.35em] min-w-0 text-sm sm:text-[15px]">
                            {athlete.flag && (
                              <span className="emoji-font text-base sm:text-lg leading-none shrink-0">
                                {athlete.flag.split(" ")[0]}
                              </span>
                            )}
                            <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                              {athlete.name}
                            </span>
                            {earnedPlayerBelts.length > 0 && (
                              <span
                                className="inline-flex items-center gap-[0.35em] shrink-0"
                                aria-label={earnedPlayerBelts
                                  .map((b) => `${b.trackLabel} ${b.config.label}`)
                                  .join(", ")}
                              >
                                {earnedPlayerBelts.map((badge) => (
                                  <span
                                    key={badge.trackLabel}
                                    className="emoji-font text-xs sm:text-sm leading-none"
                                    title={`${badge.trackLabel}: ${badge.config.label} (Lvl ${badge.level})`}
                                  >
                                    {badge.config.emoji}
                                  </span>
                                ))}
                              </span>
                            )}
                            {athlete.foundations?.earned && (
                              <Award
                                className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0"
                                aria-label="Foundations 26/26 Earned"
                              />
                            )}
                          </div>
                        </div>

                        {mode === "players" ? (
                          <>
                            <div className="flex justify-center">
                              <StatCircle value={athlete.speedRuns} />
                            </div>
                            <div className="flex justify-center">
                              <StatCircle value={athlete.skillRuns} />
                            </div>
                            <div className="flex justify-center">
                              <StatCircle value={athlete.styleRuns} />
                            </div>
                            <div
                              className={cn(
                                "text-right pr-3 sm:pr-6 font-mono font-bold tabular-nums text-sm sm:text-base",
                                totalColor,
                              )}
                            >
                              {athlete.totalRuns}
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="flex justify-center">
                              <StatCircle value={athlete.coaching?.l1 || 0} isPercent />
                            </div>
                            <div className="flex justify-center">
                              <StatCircle value={athlete.coaching?.strength || 0} isPercent />
                            </div>
                            <div className="flex justify-center">
                              <StatCircle value={athlete.coaching?.speed || 0} isPercent />
                            </div>
                            <div className="flex justify-center">
                              <StatCircle value={athlete.coaching?.l2 || 0} isPercent />
                            </div>
                            <div
                              className={cn(
                                "text-right pr-3 sm:pr-6 font-mono font-bold tabular-nums text-sm sm:text-base",
                                totalColor,
                              )}
                            >
                              {athlete.coaching?.total || 0}
                            </div>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
