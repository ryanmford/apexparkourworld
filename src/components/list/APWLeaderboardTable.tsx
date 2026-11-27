import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { useSearchParams } from "react-router-dom";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { ArrowUp } from "lucide-react";
import {
  compareCoachesByCredentials,
  getEarnedCoachCertCount,
  getLevelConfig,
  normalizeForSearch,
} from "../../lib/apw-utils";
import { useAppStore } from "../../store/useAppStore";
import { useDataStore } from "../../store/useDataStore";
import { APWEmptyState } from "../common/APWEmptyState";
import {
  SortButton,
  getSortMetric,
  type CoachSortColumn,
  type DivisionFilter,
  type LeaderboardMode,
  type PlayerSortColumn,
} from "./leaderboard/LeaderboardShared";
import {
  LeaderboardToolbar,
  type ActiveFilterChip,
} from "./leaderboard/LeaderboardToolbar";
import { LeaderboardRow } from "./leaderboard/LeaderboardRow";
import type { Athlete } from "../../types";

export type { LeaderboardMode };

interface APWLeaderboardTableProps {
  mode: LeaderboardMode;
  players: Athlete[];
  coaches: Athlete[];
  onModeChange: (mode: LeaderboardMode) => void;
  onSelectAthlete: (athlete: Athlete, mode: LeaderboardMode) => void;
}

export const APWLeaderboardTable: React.FC<APWLeaderboardTableProps> = ({
  mode,
  players,
  coaches,
  onModeChange,
  onSelectAthlete,
}) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const pinnedAthleteSlug = useAppStore((s) => s.pinnedAthleteSlug);
  const hasTicker = useDataStore((s) => s.recentEvents.length > 0);
  const urlQuery = searchParams.get("q") || "";
  const [searchInput, setSearchInput] = useState(urlQuery);
  const [deferredQuery, setDeferredQuery] = useState(urlQuery);
  const lastSyncedQueryRef = useRef(urlQuery);
  const queryDebounceRef = useRef<number | null>(null);
  const [, startTransition] = useTransition();
  const toolbarRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [scrollMargin, setScrollMargin] = useState(0);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < 640 : false,
  );
  const [filtersOpen, setFiltersOpen] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (urlQuery !== lastSyncedQueryRef.current) {
      lastSyncedQueryRef.current = urlQuery;
      setSearchInput(urlQuery);
      setDeferredQuery(urlQuery);
    }
  }, [urlQuery]);

  useEffect(() => {
    return () => {
      if (queryDebounceRef.current !== null) {
        window.clearTimeout(queryDebounceRef.current);
      }
    };
  }, []);

  const rawSort = searchParams.get("sort");
  const playerSort: PlayerSortColumn =
    rawSort === "speed" || rawSort === "skill" || rawSort === "style"
      ? rawSort
      : "total";
  const coachSort: CoachSortColumn =
    rawSort === "l1" || rawSort === "strength" || rawSort === "speed" || rawSort === "l2"
      ? rawSort
      : "certs";

  const rawDiv = searchParams.get("div");
  const divisionFilter: DivisionFilter =
    mode === "players" && (rawDiv === "men" || rawDiv === "women") ? rawDiv : "all";
  // Gate ?belt= strictly to Players mode so switching to /coaches never leaks player belt filters
  const beltFilter = mode === "players" ? searchParams.get("belt") || "" : "";
  const certFilter = mode === "coaches" ? searchParams.get("cert") || "" : "";
  const countryFilter = searchParams.get("country") || "";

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

  const setPlayerSort = useCallback(
    (val: PlayerSortColumn) => updateParam("sort", val === "total" ? null : val),
    [updateParam],
  );

  const setCoachSort = useCallback(
    (val: CoachSortColumn) => updateParam("sort", val === "certs" ? null : val),
    [updateParam],
  );

  const handleSearchChange = useCallback(
    (value: string) => {
      setSearchInput(value);
      startTransition(() => {
        setDeferredQuery(value);
      });
      if (queryDebounceRef.current !== null) {
        window.clearTimeout(queryDebounceRef.current);
      }
      queryDebounceRef.current = window.setTimeout(() => {
        const normalizedParam = value.trim() ? value : "";
        lastSyncedQueryRef.current = normalizedParam;
        updateParam("q", normalizedParam || null);
      }, 200);
    },
    [updateParam],
  );

  const resetAllFilters = useCallback(() => {
    if (queryDebounceRef.current !== null) {
      window.clearTimeout(queryDebounceRef.current);
      queryDebounceRef.current = null;
    }
    lastSyncedQueryRef.current = "";
    setSearchInput("");
    startTransition(() => {
      setDeferredQuery("");
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete("q");
          next.delete("div");
          next.delete("belt");
          next.delete("cert");
          next.delete("country");
          return next;
        },
        { replace: true },
      );
    });
  }, [setSearchParams]);

  const availableCountries = useMemo(() => {
    const counts = new Map<string, number>();
    const source = mode === "players" ? players : coaches;
    for (const a of source) {
      for (const c of a.countries) {
        counts.set(c, (counts.get(c) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([country]) => country);
  }, [mode, players, coaches]);

  const filteredItems = useMemo(() => {
    const norm = normalizeForSearch(deferredQuery);
    const terms = norm ? norm.split(/\s+/).filter(Boolean) : [];

    if (mode === "players") {
      return players
        .filter((a) => {
          if (terms.length > 0 && !terms.every((t) => a.searchKey.includes(t))) return false;
          if (divisionFilter !== "all" && a.gender !== divisionFilter) return false;
          if (countryFilter && !a.countries.includes(countryFilter)) return false;
          if (beltFilter === "foundations" && !a.foundations?.earned) return false;
          if (beltFilter && beltFilter !== "foundations") {
            const minLvl = Number(beltFilter);
            const highest = Math.max(a.speedLevel, a.skillLevel, a.styleLevel);
            if (Number.isFinite(minLvl)) {
              if (minLvl === 0 ? highest !== 0 : highest < minLvl) return false;
            }
          }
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
          return (
            b.totalRuns - a.totalRuns ||
            b.speedRuns - a.speedRuns ||
            b.skillRuns - a.skillRuns ||
            b.styleRuns - a.styleRuns
          );
        });
    }

    return coaches
      .filter((a) => {
        if (!a.coaching) return false;
        if (terms.length > 0 && !terms.every((t) => a.searchKey.includes(t))) return false;
        if (countryFilter && !a.countries.includes(countryFilter)) return false;
        if (certFilter === "any" && getEarnedCoachCertCount(a.coaching) < 1) return false;
        if (certFilter === "l1" && a.coaching.l1 < 100) return false;
        if (certFilter === "strength" && a.coaching.strength < 100) return false;
        if (certFilter === "speed" && a.coaching.speed < 100) return false;
        if (certFilter === "l2" && a.coaching.l2 < 100) return false;
        if (certFilter === "foundations" && !a.foundations?.earned) return false;
        return true;
      })
      .sort((a, b) => {
        const ca = a.coaching!;
        const cb = b.coaching!;
        if (coachSort === "l1") return cb.l1 - ca.l1 || compareCoachesByCredentials(ca, cb);
        if (coachSort === "strength")
          return cb.strength - ca.strength || compareCoachesByCredentials(ca, cb);
        if (coachSort === "speed") return cb.speed - ca.speed || compareCoachesByCredentials(ca, cb);
        if (coachSort === "l2") return cb.l2 - ca.l2 || compareCoachesByCredentials(ca, cb);
        return compareCoachesByCredentials(ca, cb);
      });
  }, [
    mode,
    players,
    coaches,
    deferredQuery,
    divisionFilter,
    beltFilter,
    certFilter,
    countryFilter,
    playerSort,
    coachSort,
  ]);

  // Standard competition ranking (1, 2, 2, 4) based on the active sort column
  const competitionRanks = useMemo(() => {
    const ranks = new Array<number>(filteredItems.length);
    let prevVal = -1;
    let prevRank = 1;
    for (let i = 0; i < filteredItems.length; i++) {
      const val = getSortMetric(filteredItems[i], mode, playerSort, coachSort);
      const rank = i === 0 ? 1 : val === prevVal ? prevRank : i + 1;
      ranks[i] = rank;
      prevVal = val;
      prevRank = rank;
    }
    return ranks;
  }, [filteredItems, mode, playerSort, coachSort]);

  const pinnedIndex = useMemo(() => {
    if (!pinnedAthleteSlug) return -1;
    return filteredItems.findIndex((a) => a.slug === pinnedAthleteSlug);
  }, [filteredItems, pinnedAthleteSlug]);

  // Observe the toolbar above the list (never the list's parent) so scrollMargin updates without resize feedback loops
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      const top = Math.max(0, Math.round(rect.top + window.scrollY));
      setScrollMargin((prev) => (prev === top ? prev : top));
    };
    measure();
    window.addEventListener("resize", measure, { passive: true });
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && toolbarRef.current) {
      ro = new ResizeObserver(measure);
      ro.observe(toolbarRef.current);
    }
    return () => {
      window.removeEventListener("resize", measure);
      ro?.disconnect();
    };
  }, [mode, filtersOpen, isMobile, hasTicker]);

  const isCompactMobileRow =
    isMobile &&
    ((mode === "players" && playerSort !== "total") ||
      (mode === "coaches" && coachSort !== "certs"));

  const getItemKey = useCallback(
    (index: number) =>
      `${mode}-${isCompactMobileRow ? "c" : "f"}-${filteredItems[index]?.id ?? index}`,
    [mode, isCompactMobileRow, filteredItems],
  );

  const virtualizer = useWindowVirtualizer({
    count: filteredItems.length,
    getItemKey,
    estimateSize: () => (isMobile ? (isCompactMobileRow ? 52 : 78) : 56),
    overscan: 12,
    scrollMargin,
  });

  useLayoutEffect(() => {
    virtualizer.measure();
  }, [virtualizer, isCompactMobileRow, isMobile, mode, playerSort, coachSort, filteredItems]);

  const activeFilterCount =
    (mode === "players" && divisionFilter !== "all" ? 1 : 0) +
    (mode === "players" && beltFilter ? 1 : 0) +
    (mode === "coaches" && certFilter ? 1 : 0) +
    (countryFilter ? 1 : 0);
  const hasAnyFilter = Boolean(searchInput.trim()) || activeFilterCount > 0;

  const activeFilterChips = useMemo<ActiveFilterChip[]>(() => {
    const chips: ActiveFilterChip[] = [];
    if (mode === "players" && divisionFilter !== "all") {
      chips.push({
        key: "div",
        label: divisionFilter === "men" ? "Division: Men" : "Division: Women",
        onClear: () => startTransition(() => updateParam("div", null)),
      });
    }
    if (mode === "coaches" && certFilter) {
      const certLabels: Record<string, string> = {
        any: "Certified (1+)",
        l1: "LVL 1 Certified",
        strength: "Strength Certified",
        speed: "Speed Certified",
        l2: "LVL 2 Certified",
        foundations: "Foundations 26/26",
      };
      chips.push({
        key: "cert",
        label: certLabels[certFilter] || certFilter,
        onClear: () => startTransition(() => updateParam("cert", null)),
      });
    }
    if (mode === "players" && beltFilter) {
      if (beltFilter === "foundations") {
        chips.push({
          key: "belt",
          label: "Foundations 26/26",
          onClear: () => startTransition(() => updateParam("belt", null)),
        });
      } else {
        const minLvl = Number(beltFilter);
        const cfg = getLevelConfig(Number.isFinite(minLvl) ? minLvl : 0);
        chips.push({
          key: "belt",
          label:
            minLvl === 0
              ? `${cfg.emoji} ${cfg.label} (LVL 0)`
              : `${cfg.emoji} ${cfg.label}+ (LVL ${minLvl}+)`,
          onClear: () => startTransition(() => updateParam("belt", null)),
        });
      }
    }
    if (countryFilter) {
      chips.push({
        key: "country",
        label: countryFilter,
        onClear: () => startTransition(() => updateParam("country", null)),
      });
    }
    return chips;
  }, [mode, divisionFilter, certFilter, beltFilter, countryFilter, updateParam]);

  return (
    <div className="w-full max-w-5xl mx-auto rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0c0c0f] shadow-sm overflow-x-clip">
      <LeaderboardToolbar
        toolbarRef={toolbarRef}
        mode={mode}
        filteredCount={filteredItems.length}
        pinnedRank={pinnedIndex >= 0 ? competitionRanks[pinnedIndex] : null}
        hasAnyFilter={hasAnyFilter}
        searchInput={searchInput}
        filtersOpen={filtersOpen}
        activeFilterCount={activeFilterCount}
        activeFilterChips={activeFilterChips}
        divisionFilter={divisionFilter}
        beltFilter={beltFilter}
        certFilter={certFilter}
        countryFilter={countryFilter}
        availableCountries={availableCountries}
        playerSort={playerSort}
        coachSort={coachSort}
        onModeChange={onModeChange}
        onJumpToPinned={() => {
          if (pinnedIndex >= 0) {
            virtualizer.scrollToIndex(pinnedIndex, { align: "center" });
          }
        }}
        onResetFilters={resetAllFilters}
        onSearchChange={handleSearchChange}
        onToggleFilters={() => setFiltersOpen((v) => !v)}
        onDivisionChange={(div) =>
          startTransition(() => updateParam("div", div === "all" ? null : div))
        }
        onBeltChange={(val) =>
          startTransition(() => updateParam("belt", val || null))
        }
        onCertChange={(val) =>
          startTransition(() => updateParam("cert", val || null))
        }
        onCountryChange={(val) =>
          startTransition(() => updateParam("country", val || null))
        }
        onPlayerSortChange={(val) => startTransition(() => setPlayerSort(val))}
        onCoachSortChange={(val) => startTransition(() => setCoachSort(val))}
      />

      {/* Sticky Desktop Column Header Row (safe-area aware offset) */}
      <div className="hidden sm:block sticky top-[calc(3.5rem+var(--safe-top))] sm:top-[calc(4rem+var(--safe-top))] z-30 bg-zinc-50 dark:bg-[#09090b] border-b border-zinc-200 dark:border-white/10">
        <div className="flex items-center">
          {mode === "players" ? (
            <div className="flex-1 grid grid-cols-[1fr_80px_80px_80px_84px] items-center">
              <div className="flex items-center gap-3 pl-6 pr-2 py-1.5">
                <span className="w-8 text-xs font-display font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 text-center shrink-0">
                  #
                </span>
                <span className="text-xs font-display font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Player
                </span>
              </div>
              <div className="flex justify-center py-1.5">
                <SortButton
                  active={playerSort === "speed"}
                  label="Speed"
                  onClick={() => startTransition(() => setPlayerSort("speed"))}
                />
              </div>
              <div className="flex justify-center py-1.5">
                <SortButton
                  active={playerSort === "skill"}
                  label="Skill"
                  onClick={() => startTransition(() => setPlayerSort("skill"))}
                />
              </div>
              <div className="flex justify-center py-1.5">
                <SortButton
                  active={playerSort === "style"}
                  label="Style"
                  onClick={() => startTransition(() => setPlayerSort("style"))}
                />
              </div>
              <div className="flex justify-end pr-6 py-1.5">
                <SortButton
                  active={playerSort === "total"}
                  align="right"
                  label="Total"
                  onClick={() => startTransition(() => setPlayerSort("total"))}
                />
              </div>
            </div>
          ) : (
            <div className="flex-1 grid grid-cols-[1fr_76px_84px_76px_76px_84px] items-center">
              <div className="flex items-center gap-3 pl-6 pr-2 py-1.5">
                <span className="w-8 text-xs font-display font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 text-center shrink-0">
                  #
                </span>
                <span className="text-xs font-display font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Coach
                </span>
              </div>
              <div className="flex justify-center py-1.5">
                <SortButton
                  active={coachSort === "l1"}
                  label="LVL 1"
                  onClick={() => startTransition(() => setCoachSort("l1"))}
                />
              </div>
              <div className="flex justify-center py-1.5">
                <SortButton
                  active={coachSort === "strength"}
                  label="Strength"
                  onClick={() => startTransition(() => setCoachSort("strength"))}
                />
              </div>
              <div className="flex justify-center py-1.5">
                <SortButton
                  active={coachSort === "speed"}
                  label="Speed"
                  onClick={() => startTransition(() => setCoachSort("speed"))}
                />
              </div>
              <div className="flex justify-center py-1.5">
                <SortButton
                  active={coachSort === "l2"}
                  label="LVL 2"
                  onClick={() => startTransition(() => setCoachSort("l2"))}
                />
              </div>
              <div className="flex justify-end pr-6 py-1.5">
                <SortButton
                  active={coachSort === "certs"}
                  align="right"
                  label="Certs"
                  onClick={() => startTransition(() => setCoachSort("certs"))}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Virtualized Rows */}
      <div ref={listRef}>
        {filteredItems.length === 0 ? (
          <APWEmptyState
            title={`No ${mode} found`}
            description="Try clearing filters or searching another name, city, or country."
            actionLabel="Clear filters"
            onAction={resetAllFilters}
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
              const rank = competitionRanks[vRow.index] ?? vRow.index + 1;
              const isPinned = pinnedAthleteSlug === athlete.slug;
              const isLastVisible = vRow.index === filteredItems.length - 1;
              const topOffset = vRow.start - virtualizer.options.scrollMargin;

              return (
                <div
                  key={vRow.key}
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
                  <LeaderboardRow
                    athlete={athlete}
                    mode={mode}
                    playerSort={playerSort}
                    coachSort={coachSort}
                    rank={rank}
                    isPinned={isPinned}
                    isLastVisible={isLastVisible}
                    showRoundedBottom={isLastVisible && filteredItems.length <= 25}
                    onSelectAthlete={onSelectAthlete}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer summary + Back to Top */}
      {filteredItems.length > 25 && (
        <div className="px-4 sm:px-6 py-3.5 border-t border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-[#09090b] rounded-b-2xl flex items-center justify-between gap-3">
          <div className="text-xs font-mono tabular-nums text-zinc-600 dark:text-zinc-400">
            All {filteredItems.length.toLocaleString()} {mode} loaded
          </div>
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
            className="min-h-[44px] px-3.5 rounded-xl text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/5 font-display font-bold text-xs uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Top</span>
          </button>
        </div>
      )}
    </div>
  );
};
