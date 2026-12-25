import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { ArrowUp, Crosshair, RotateCcw } from "lucide-react";
import {
  FOUNDATIONS_REQUIRED_CLIPS,
  cn,
  compareAthletesChronologicalTiebreak,
  compareCoachesByRecord,
  comparePlayersByRecord,
  compareSettersByRecord,
  getEarnedCoachCertCount,
  getLevelConfig,
  normalizeForSearch,
  scrollToTopSmooth,
} from "../../lib/apw-utils";
import { useAppStore } from "../../store/useAppStore";
import { useDataStore } from "../../store/useDataStore";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { APWEmptyState } from "../common/APWEmptyState";
import {
  SortButton,
  computeScopedSetterStatsMap,
  getSortMetric,
  hasPositiveSortMetric,
  type CoachSortColumn,
  type LeaderboardMode,
  type PlayerSortColumn,
  type SetterRoleFilter,
  type SetterSortColumn,
  type SetterTrackFilter,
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
  setters: Athlete[];
  coaches: Athlete[];
  onModeChange: (mode: LeaderboardMode) => void;
  onSelectAthlete: (athlete: Athlete, mode: LeaderboardMode) => void;
  onCompareAthlete?: (athlete: Athlete, mode: LeaderboardMode) => void;
}

export const APWLeaderboardTable: React.FC<APWLeaderboardTableProps> = ({
  mode,
  players,
  setters,
  coaches,
  onModeChange,
  onSelectAthlete,
  onCompareAthlete,
}) => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const pinnedAthleteSlug = useAppStore((s) => s.pinnedAthleteSlug);
  const setIsFoundationsModalOpen = useAppStore((s) => s.setIsFoundationsModalOpen);
  const spots = useDataStore((s) => s.spots);
  const unmappedCourses = useDataStore((s) => s.unmappedCourses);
  const urlQuery = searchParams.get("q") || "";
  const [searchInput, setSearchInput] = useState(urlQuery);
  const [deferredQuery, setDeferredQuery] = useState(urlQuery);
  const lastSyncedQueryRef = useRef(urlQuery);
  const queryDebounceRef = useRef<number | null>(null);
  const [, startTransition] = useTransition();
  const toolbarRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [scrollMargin, setScrollMargin] = useState(0);
  const [isToolbarScrolledOut, setIsToolbarScrolledOut] = useState(false);
  const isMobile = useMediaQuery("(max-width: 639px)");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [highlightedSlug, setHighlightedSlug] = useState<string | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  const flashHighlightedRow = useCallback((slug: string | null) => {
    if (!slug) return;
    setHighlightedSlug(slug);
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedSlug((prev) => (prev === slug ? null : prev));
      highlightTimerRef.current = null;
    }, 2200);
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
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const rawSort = searchParams.get("sort");
  const normalizedRawSort = rawSort === "style" ? "free" : rawSort;
  const playerSort: PlayerSortColumn =
    normalizedRawSort === "speed" || normalizedRawSort === "skill" || normalizedRawSort === "free"
      ? normalizedRawSort
      : "total";
  // Gate ?level= strictly to Players mode and ignore invalid level=0 so switching or legacy links never dead-end
  const rawLevel = mode === "players" ? searchParams.get("level") || "" : "";
  const levelFilter = rawLevel === "0" ? "" : rawLevel;
  const rawTrack = mode === "setters" ? searchParams.get("track") : null;
  const setterTrackFilter: SetterTrackFilter =
    rawTrack === "speed" || rawTrack === "skill" ? rawTrack : "all";
  const rawRole = mode === "setters" ? searchParams.get("role") : null;
  const setterRoleFilter: SetterRoleFilter = rawRole === "lead" ? "lead" : "all";
  const certFilter = mode === "coaches" ? searchParams.get("cert") || "" : "";
  const countryFilter = searchParams.get("country") || "";

  const resolvedRawSetterSort: SetterSortColumn | null =
    rawSort === "leads" ||
    rawSort === "speed" ||
    rawSort === "skill" ||
    rawSort === "countries" ||
    rawSort === "cities"
      ? rawSort
      : null;
  const compatibleRawSetterSort: SetterSortColumn | null =
    resolvedRawSetterSort === "speed" && setterTrackFilter === "skill"
      ? "skill"
      : resolvedRawSetterSort === "skill" && setterTrackFilter === "speed"
        ? "speed"
        : resolvedRawSetterSort;
  const setterSort: SetterSortColumn =
    compatibleRawSetterSort ??
    (setterTrackFilter === "speed"
      ? "speed"
      : setterTrackFilter === "skill"
        ? "skill"
        : setterRoleFilter === "lead"
          ? "leads"
          : "total");
  const isExplicitSetterSort = compatibleRawSetterSort !== null;
  const coachSort: CoachSortColumn =
    rawSort === "l1" || rawSort === "strength" || rawSort === "speed" || rawSort === "l2"
      ? rawSort
      : "certs";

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
        { replace: true, preventScrollReset: true },
      );
    },
    [setSearchParams],
  );

  const setPlayerSort = useCallback(
    (val: PlayerSortColumn) => updateParam("sort", val === "total" ? null : val),
    [updateParam],
  );

  const setSetterSort = useCallback(
    (val: SetterSortColumn) => updateParam("sort", val === "total" ? null : val),
    [updateParam],
  );

  const setCoachSort = useCallback(
    (val: CoachSortColumn) => updateParam("sort", val === "certs" ? null : val),
    [updateParam],
  );

  const toggleCoachSort = useCallback(
    (val: Exclude<CoachSortColumn, "certs">) => setCoachSort(coachSort === val ? "certs" : val),
    [coachSort, setCoachSort],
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
          next.delete("level");
          next.delete("track");
          next.delete("role");
          next.delete("cert");
          next.delete("country");
          return next;
        },
        { replace: true, preventScrollReset: true },
      );
    });
  }, [setSearchParams]);

  const availableCountries = useMemo(() => {
    const counts = new Map<string, number>();
    const source = mode === "players" ? players : mode === "setters" ? setters : coaches;
    for (const a of source) {
      if (
        !hasPositiveSortMetric(
          a,
          mode,
          playerSort,
          coachSort,
          mode === "setters" ? (compatibleRawSetterSort ?? "total") : setterSort,
          setterTrackFilter,
          setterRoleFilter,
        )
      ) {
        continue;
      }
      const countryList =
        mode === "setters" && a.setterStats?.countries && a.setterStats.countries.length > 0
          ? a.setterStats.countries
          : a.countries;
      for (const c of countryList) {
        counts.set(c, (counts.get(c) || 0) + 1);
      }
    }
    if (countryFilter && !counts.has(countryFilter)) {
      counts.set(countryFilter, 0);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([country]) => country);
  }, [
    mode,
    players,
    setters,
    coaches,
    playerSort,
    coachSort,
    compatibleRawSetterSort,
    setterSort,
    setterTrackFilter,
    setterRoleFilter,
    countryFilter,
  ]);

  const hasCompleteCourseIndex = Array.isArray(unmappedCourses);

  const scopedSetterStatsMap = useMemo(
    () =>
      mode === "setters"
        ? computeScopedSetterStatsMap(
            spots,
            countryFilter,
            setterTrackFilter,
            setterRoleFilter,
            unmappedCourses || [],
          )
        : null,
    [mode, spots, unmappedCourses, countryFilter, setterTrackFilter, setterRoleFilter],
  );

  const countryMappedSetterSlugs = useMemo(() => {
    if (mode !== "setters" || !countryFilter || !spots.length || hasCompleteCourseIndex) return null;
    const normCountry = normalizeForSearch(countryFilter);
    const set = new Set<string>();
    for (const spot of spots) {
      if (normalizeForSearch(spot.country) !== normCountry) continue;
      for (const slug of spot.leadSlugs) set.add(slug);
      for (const slug of spot.assistSlugs) set.add(slug);
    }
    return set;
  }, [mode, countryFilter, spots, hasCompleteCourseIndex]);

  const getEffectiveSetterStats = useCallback(
    (a: Athlete) => {
      const base = a.setterStats;
      if (!base || !scopedSetterStatsMap) return base;
      const scoped = scopedSetterStatsMap.get(a.slug);
      if (hasCompleteCourseIndex) {
        return scoped;
      }
      if (countryFilter) {
        if (scoped) return scoped;
        if ((base.countries?.length ?? 0) <= 1) return base;
        return {
          ...base,
          uniqueCountries: 1,
          countries: [countryFilter],
        };
      }
      if (!scoped) return base;
      return {
        ...base,
        uniqueCountries: scoped.uniqueCountries,
        uniqueCities: scoped.uniqueCities,
        countries: scoped.countries,
        cities: scoped.cities,
      };
    },
    [scopedSetterStatsMap, hasCompleteCourseIndex, countryFilter],
  );

  const filteredItems = useMemo(() => {
    const norm = normalizeForSearch(deferredQuery);
    const terms = norm ? norm.split(/\s+/).filter(Boolean) : [];

    if (mode === "players") {
      return players
        .filter((a) => {
          if (!hasPositiveSortMetric(a, "players", playerSort, coachSort)) return false;
          if (
            terms.length > 0 &&
            !terms.every(
              (t) => a.searchKey.includes(t) || Boolean(a.courseSearchKey?.includes(t)),
            )
          ) {
            return false;
          }
          if (countryFilter && !a.countries.includes(countryFilter)) return false;
          if (levelFilter === "foundations" && !a.foundations?.earned) return false;
          if (levelFilter && levelFilter !== "foundations") {
            const minLvl = Number(levelFilter);
            const activeTrackLevel =
              playerSort === "speed"
                ? a.speedLevel
                : playerSort === "skill"
                  ? a.skillLevel
                  : playerSort === "free"
                    ? a.freeLevel
                    : Math.max(a.speedLevel, a.skillLevel, a.freeLevel);
            if (Number.isFinite(minLvl) && minLvl > 0) {
              if (activeTrackLevel < minLvl) return false;
            }
          }
          return true;
        })
        .sort((a, b) => {
          if (playerSort === "speed") {
            return (
              b.speedRuns - a.speedRuns ||
              b.skillRuns - a.skillRuns ||
              b.totalRuns - a.totalRuns ||
              compareAthletesChronologicalTiebreak(a, b)
            );
          }
          if (playerSort === "skill") {
            return (
              b.skillRuns - a.skillRuns ||
              b.totalRuns - a.totalRuns ||
              b.speedRuns - a.speedRuns ||
              compareAthletesChronologicalTiebreak(a, b)
            );
          }
          if (playerSort === "free") {
            return (
              b.freeRuns - a.freeRuns ||
              b.totalRuns - a.totalRuns ||
              compareAthletesChronologicalTiebreak(a, b)
            );
          }
          return comparePlayersByRecord(a, b);
        });
    }

    if (mode === "setters") {
      return setters
        .filter((a) => {
          const base = a.setterStats;
          if (!base || base.totalSets <= 0) return false;
          const setterHay = a.setterSearchKey || a.searchKey;
          if (terms.length > 0 && !terms.every((t) => setterHay.includes(t))) return false;
          if (countryFilter && !hasCompleteCourseIndex) {
            const setterCountries =
              base.countries && base.countries.length > 0 ? base.countries : a.countries;
            if (!setterCountries.includes(countryFilter)) return false;
            if (scopedSetterStatsMap) {
              const scoped = scopedSetterStatsMap.get(a.slug);
              if (scoped) {
                if (scoped.totalSets <= 0) return false;
              } else if (countryMappedSetterSlugs?.has(a.slug)) {
                // Legacy snapshot fallback: setter has mapped spots in this country, none matching track/role
                return false;
              }
            }
          }
          const s = getEffectiveSetterStats(a);
          if (!s || s.totalSets <= 0) return false;
          if (
            !hasPositiveSortMetric(
              a,
              "setters",
              playerSort,
              coachSort,
              setterSort,
              setterTrackFilter,
              setterRoleFilter,
              s,
            )
          ) {
            return false;
          }
          return true;
        })
        .sort((a, b) => {
          const sa = getEffectiveSetterStats(a)!;
          const sb = getEffectiveSetterStats(b)!;
          if (setterSort === "leads") {
            if (setterTrackFilter === "speed") {
              return sb.speedLeadSets - sa.speedLeadSets || compareSettersByRecord(a, b);
            }
            if (setterTrackFilter === "skill") {
              return sb.skillLeadSets - sa.skillLeadSets || compareSettersByRecord(a, b);
            }
            return sb.leadSets - sa.leadSets || compareSettersByRecord(a, b);
          }
          if (setterSort === "speed") {
            if (setterRoleFilter === "lead") {
              return sb.speedLeadSets - sa.speedLeadSets || sb.speedSets - sa.speedSets || compareSettersByRecord(a, b);
            }
            return sb.speedSets - sa.speedSets || compareSettersByRecord(a, b);
          }
          if (setterSort === "skill") {
            if (setterRoleFilter === "lead") {
              return sb.skillLeadSets - sa.skillLeadSets || sb.skillSets - sa.skillSets || compareSettersByRecord(a, b);
            }
            return sb.skillSets - sa.skillSets || compareSettersByRecord(a, b);
          }
          if (setterSort === "countries") {
            return (
              sb.uniqueCountries - sa.uniqueCountries ||
              sb.uniqueCities - sa.uniqueCities ||
              sb.totalSets - sa.totalSets ||
              compareSettersByRecord(a, b)
            );
          }
          if (setterSort === "cities") {
            return (
              sb.uniqueCities - sa.uniqueCities ||
              sb.totalSets - sa.totalSets ||
              compareSettersByRecord(a, b)
            );
          }
          if (setterTrackFilter === "speed" && setterRoleFilter === "lead") {
            return sb.speedLeadSets - sa.speedLeadSets || sb.speedSets - sa.speedSets || compareSettersByRecord(a, b);
          }
          if (setterTrackFilter === "skill" && setterRoleFilter === "lead") {
            return sb.skillLeadSets - sa.skillLeadSets || sb.skillSets - sa.skillSets || compareSettersByRecord(a, b);
          }
          if (setterTrackFilter === "speed") {
            return sb.speedSets - sa.speedSets || sb.speedLeadSets - sa.speedLeadSets || compareSettersByRecord(a, b);
          }
          if (setterTrackFilter === "skill") {
            return sb.skillSets - sa.skillSets || sb.skillLeadSets - sa.skillLeadSets || compareSettersByRecord(a, b);
          }
          if (setterRoleFilter === "lead") {
            return sb.leadSets - sa.leadSets || sb.totalSets - sa.totalSets || compareSettersByRecord(a, b);
          }
          return (
            sb.totalSets - sa.totalSets ||
            sb.leadSets - sa.leadSets ||
            sb.uniqueCountries - sa.uniqueCountries ||
            sb.uniqueCities - sa.uniqueCities ||
            compareSettersByRecord(a, b)
          );
        });
    }

    return coaches
      .filter((a) => {
        if (!a.coaching) return false;
        if (!hasPositiveSortMetric(a, "coaches", playerSort, coachSort)) return false;
        const coachHay = a.coachSearchKey || a.searchKey;
        if (terms.length > 0 && !terms.every((t) => coachHay.includes(t))) return false;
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
        if (coachSort === "l1") return cb.l1 - ca.l1 || compareCoachesByRecord(a, b);
        if (coachSort === "strength")
          return cb.strength - ca.strength || compareCoachesByRecord(a, b);
        if (coachSort === "speed") return cb.speed - ca.speed || compareCoachesByRecord(a, b);
        if (coachSort === "l2") return cb.l2 - ca.l2 || compareCoachesByRecord(a, b);
        return compareCoachesByRecord(a, b);
      });
  }, [
    mode,
    players,
    setters,
    coaches,
    deferredQuery,
    levelFilter,
    setterTrackFilter,
    setterRoleFilter,
    certFilter,
    countryFilter,
    playerSort,
    setterSort,
    coachSort,
    scopedSetterStatsMap,
    hasCompleteCourseIndex,
    countryMappedSetterSlugs,
    getEffectiveSetterStats,
  ]);

  // Standard competition ranking (1, 2, 2, 4) based on the active sort column & setter filters
  const competitionRanks = useMemo(() => {
    const ranks = new Array<number>(filteredItems.length);
    let prevVal = -1;
    let prevRank = 1;
    for (let i = 0; i < filteredItems.length; i++) {
      const item = filteredItems[i];
      const val = getSortMetric(
        item,
        mode,
        playerSort,
        coachSort,
        setterSort,
        setterTrackFilter,
        setterRoleFilter,
        mode === "setters" ? getEffectiveSetterStats(item) : undefined,
      );
      const rank = i === 0 ? 1 : val === prevVal ? prevRank : i + 1;
      ranks[i] = rank;
      prevVal = val;
      prevRank = rank;
    }
    return ranks;
  }, [
    filteredItems,
    mode,
    playerSort,
    coachSort,
    setterSort,
    setterTrackFilter,
    setterRoleFilter,
    getEffectiveSetterStats,
  ]);

  const isPinnedInBaseList = useMemo(() => {
    if (!pinnedAthleteSlug) return false;
    const base = mode === "players" ? players : mode === "setters" ? setters : coaches;
    const pinned = base.find((a) => a.slug === pinnedAthleteSlug);
    if (!pinned) return false;
    return hasPositiveSortMetric(
      pinned,
      mode,
      playerSort,
      coachSort,
      mode === "setters" ? (compatibleRawSetterSort ?? "total") : setterSort,
      "all",
      "all",
    );
  }, [
    coaches,
    coachSort,
    compatibleRawSetterSort,
    mode,
    pinnedAthleteSlug,
    playerSort,
    players,
    setterSort,
    setters,
  ]);

  const pinnedIndex = useMemo(() => {
    if (!pinnedAthleteSlug) return -1;
    return filteredItems.findIndex((a) => a.slug === pinnedAthleteSlug);
  }, [filteredItems, pinnedAthleteSlug]);

  const pendingJumpToPinnedRef = useRef(false);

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
  }, [mode, filtersOpen, isMobile]);

  // Detect when LeaderboardToolbar scrolls behind APWHeader to surface compact inline controls
  useEffect(() => {
    const el = toolbarRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        setIsToolbarScrolledOut(!entry.isIntersecting && entry.boundingClientRect.bottom <= 72);
      },
      { rootMargin: "-64px 0px 0px 0px", threshold: 0 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const isCompactMobileRow =
    isMobile &&
    ((mode === "players" && playerSort !== "total") ||
      (mode === "setters" && isExplicitSetterSort) ||
      (mode === "coaches" && coachSort !== "certs"));

  const getItemKey = useCallback(
    (index: number) =>
      `${mode}-${isCompactMobileRow ? "c" : "f"}-${filteredItems[index]?.id ?? index}`,
    [mode, isCompactMobileRow, filteredItems],
  );

  const virtualizer = useWindowVirtualizer({
    count: filteredItems.length,
    getItemKey,
    estimateSize: () =>
      isMobile ? (isCompactMobileRow ? 52 : mode === "coaches" ? 90 : 78) : 56,
    initialRect: { width: 400, height: 640 },
    overscan: 12,
    scrollMargin,
  });

  useLayoutEffect(() => {
    virtualizer.measure();
  }, [virtualizer, isCompactMobileRow, isMobile, mode]);

  const jumpRafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (jumpRafRef.current !== null) {
        window.cancelAnimationFrame(jumpRafRef.current);
      }
    };
  }, []);

  const scrollToRowInSafeViewport = useCallback(
    (index: number) => {
      virtualizer.scrollToIndex(index, { align: "center" });
      if (typeof window === "undefined") return;
      if (jumpRafRef.current !== null) {
        window.cancelAnimationFrame(jumpRafRef.current);
      }
      jumpRafRef.current = window.requestAnimationFrame(() => {
        jumpRafRef.current = null;
        const container = listRef.current;
        if (!container) return;
        const rowEl = container.querySelector<HTMLElement>(`[data-index="${index}"]`);
        if (!rowEl) return;
        const rowRect = rowEl.getBoundingClientRect();
        // Sticky header (56px mobile + 52px sort bar = 108px; 64px desktop + 44px col header = 108px)
        const safeTop = isMobile ? 116 : 116;
        const dockNav = document.querySelector<HTMLElement>('nav[aria-label="Mobile Navigation"]');
        const dockRect = dockNav ? dockNav.getBoundingClientRect() : null;
        const safeBottom =
          dockRect && dockRect.width > 0 && dockRect.top < window.innerHeight
            ? Math.max(safeTop + 120, dockRect.top - 12)
            : window.innerHeight - 16;
        const safeCenterY = (safeTop + safeBottom) / 2;
        const rowCenterY = rowRect.top + rowRect.height / 2;
        const delta = rowCenterY - safeCenterY;
        if (Math.abs(delta) > 8) {
          window.scrollBy({ top: delta, behavior: "auto" });
        }
      });
    },
    [isMobile, virtualizer],
  );

  useLayoutEffect(() => {
    if (!pendingJumpToPinnedRef.current || pinnedIndex < 0) return;
    pendingJumpToPinnedRef.current = false;
    scrollToRowInSafeViewport(pinnedIndex);
    flashHighlightedRow(pinnedAthleteSlug);
  }, [pinnedIndex, pinnedAthleteSlug, scrollToRowInSafeViewport, flashHighlightedRow]);

  const activeFilterCount =
    (mode === "players" && levelFilter ? 1 : 0) +
    (mode === "setters" && setterTrackFilter !== "all" ? 1 : 0) +
    (mode === "setters" && setterRoleFilter !== "all" ? 1 : 0) +
    (mode === "coaches" && certFilter ? 1 : 0) +
    (countryFilter ? 1 : 0);
  const hasAnyFilter = Boolean(searchInput.trim()) || activeFilterCount > 0;
  const hasNonDefaultSort =
    (mode === "players" && playerSort !== "total") ||
    (mode === "setters" && isExplicitSetterSort) ||
    (mode === "coaches" && coachSort !== "certs");

  const activeFilterChips = useMemo<ActiveFilterChip[]>(() => {
    const chips: ActiveFilterChip[] = [];
    if (mode === "setters" && setterTrackFilter !== "all") {
      chips.push({
        key: "track",
        label: setterTrackFilter === "speed" ? "Speed Courses" : "Skill Challenges",
        onClear: () => startTransition(() => updateParam("track", null)),
      });
    }
    if (mode === "setters" && setterRoleFilter === "lead") {
      chips.push({
        key: "role",
        label: "Leads Only",
        onClear: () => startTransition(() => updateParam("role", null)),
      });
    }
    if (mode === "coaches" && certFilter) {
      const certLabels: Record<string, string> = {
        any: "Certified (1+)",
        l1: "LVL 1 Certified",
        strength: "Strength Certified",
        speed: "Speed Certified",
        l2: "LVL 2 Certified",
        foundations: `Foundations ${FOUNDATIONS_REQUIRED_CLIPS}/${FOUNDATIONS_REQUIRED_CLIPS}`,
      };
      chips.push({
        key: "cert",
        label: certLabels[certFilter] || certFilter,
        onClear: () => startTransition(() => updateParam("cert", null)),
      });
    }
    if (mode === "players" && levelFilter) {
      if (levelFilter === "foundations") {
        chips.push({
          key: "level",
          label: `Foundations ${FOUNDATIONS_REQUIRED_CLIPS}/${FOUNDATIONS_REQUIRED_CLIPS}`,
          isFoundations: true,
          onClear: () => startTransition(() => updateParam("level", null)),
        });
      } else {
        const minLvl = Number(levelFilter);
        const safeLvl = Number.isFinite(minLvl) ? minLvl : 1;
        const cfg = getLevelConfig(safeLvl);
        const trackPrefix =
          playerSort === "speed"
            ? "Speed "
            : playerSort === "skill"
              ? "Skill "
              : playerSort === "free"
                ? "Free "
                : "";
        chips.push({
          key: "level",
          label: `${trackPrefix}${cfg.label}+ (LVL ${safeLvl}+)`,
          tierLevel: safeLvl,
          onClear: () => startTransition(() => updateParam("level", null)),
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
  }, [
    mode,
    setterTrackFilter,
    setterRoleFilter,
    certFilter,
    levelFilter,
    countryFilter,
    playerSort,
    updateParam,
  ]);

  const pinnedRank = pinnedIndex >= 0 ? competitionRanks[pinnedIndex] : null;

  const handleJumpToPinned = useCallback(() => {
    if (pinnedIndex >= 0) {
      scrollToRowInSafeViewport(pinnedIndex);
      flashHighlightedRow(pinnedAthleteSlug);
    } else if (isPinnedInBaseList) {
      pendingJumpToPinnedRef.current = true;
      resetAllFilters();
    }
  }, [
    pinnedIndex,
    pinnedAthleteSlug,
    scrollToRowInSafeViewport,
    isPinnedInBaseList,
    resetAllFilters,
    flashHighlightedRow,
  ]);

  const renderDesktopStickyLeftCell = (singularLabel: string) => (
    <div className="flex items-center gap-2.5 pl-6 pr-2 h-11 min-w-0">
      <span className="w-8 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400 text-center shrink-0">
        #
      </span>
      {isToolbarScrolledOut ? (
        <div className="flex items-center gap-1.5 min-w-0 overflow-x-auto overflow-y-hidden overscroll-x-contain no-scrollbar">
          <div
            className="inline-flex items-center rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950 p-0.5 shrink-0"
            role="group"
            aria-label="Switch leaderboard role"
          >
            {(
              [
                { id: "players" as const, label: "PLAY" },
                { id: "setters" as const, label: "SET" },
                { id: "coaches" as const, label: "COACH" },
                { id: "hof" as const, label: "HOF" },
              ] as const
            ).map((tab) => {
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    if (tab.id === "hof") navigate("/hof");
                    else onModeChange(tab.id);
                  }}
                  className={cn(
                    "h-7 px-2 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap",
                    active
                      ? "bg-zinc-950 text-white dark:bg-white dark:text-zinc-950"
                      : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
          {isPinnedInBaseList && (
            <button
              type="button"
              onClick={handleJumpToPinned}
              title="Jump to your pinned rank"
              className="inline-flex items-center gap-1 h-7 px-2 rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950 hover:bg-zinc-100 dark:hover:bg-white/10 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Crosshair className="w-3 h-3" aria-hidden="true" />
              <span className="font-mono tabular-nums">
                {pinnedRank !== null ? `#${pinnedRank}` : "My rank"}
              </span>
            </button>
          )}
          {hasAnyFilter && (
            <button
              type="button"
              onClick={resetAllFilters}
              title="Clear active filters"
              className="inline-flex items-center gap-1 h-7 px-2 rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950 hover:bg-zinc-100 dark:hover:bg-white/10 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>Reset</span>
            </button>
          )}
          <button
            type="button"
            onClick={scrollToTopSmooth}
            title="Scroll back to search and filters"
            className="inline-flex items-center gap-1 h-7 px-2 rounded-lg text-[11px] font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <ArrowUp className="w-3 h-3" aria-hidden="true" />
            <span>Top</span>
          </button>
        </div>
      ) : (
        <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
          {singularLabel}
        </span>
      )}
    </div>
  );

  return (
    <div className="w-full max-w-5xl mx-auto rounded-2xl border border-zinc-200 dark:border-white/[0.09] bg-white dark:bg-[#09090b] shadow-sm overflow-x-clip">
      <LeaderboardToolbar
        toolbarRef={toolbarRef}
        mode={mode}
        playersCount={players.length}
        settersCount={setters.length}
        coachesCount={coaches.length}
        filteredCount={filteredItems.length}
        pinnedRank={pinnedRank}
        canJumpToPinned={isPinnedInBaseList}
        hasAnyFilter={hasAnyFilter}
        searchInput={searchInput}
        filtersOpen={filtersOpen}
        activeFilterCount={activeFilterCount}
        activeFilterChips={activeFilterChips}
        levelFilter={levelFilter}
        setterTrackFilter={setterTrackFilter}
        setterRoleFilter={setterRoleFilter}
        certFilter={certFilter}
        countryFilter={countryFilter}
        availableCountries={availableCountries}
        playerSort={playerSort}
        onModeChange={onModeChange}
        onJumpToPinned={handleJumpToPinned}
        onOpenFoundations={() => setIsFoundationsModalOpen(true)}
        onResetFilters={resetAllFilters}
        onSearchChange={handleSearchChange}
        onToggleFilters={() => setFiltersOpen((v) => !v)}
        onLevelChange={(val) =>
          startTransition(() => updateParam("level", val || null))
        }
        onSetterTrackChange={(track) =>
          startTransition(() => {
            setSearchParams(
              (prev) => {
                const next = new URLSearchParams(prev);
                if (track === "all") next.delete("track");
                else next.set("track", track);
                const curSort = next.get("sort");
                if (
                  (track === "speed" && curSort === "skill") ||
                  (track === "skill" && curSort === "speed")
                ) {
                  next.delete("sort");
                }
                return next;
              },
              { replace: true, preventScrollReset: true },
            );
          })
        }
        onSetterRoleChange={(role) =>
          startTransition(() => updateParam("role", role === "all" ? null : role))
        }
        onCertChange={(val) =>
          startTransition(() => updateParam("cert", val || null))
        }
        onCountryChange={(val) =>
          startTransition(() => updateParam("country", val || null))
        }
      />

      {/* Sticky Mobile Sort & Quick-Jump Control Bar (constant height, zero mobile backdrop-blur) */}
      <div className="sm:hidden sticky top-[calc(3.5rem+var(--safe-top))] z-30 h-[52px] px-3 flex items-center justify-between gap-2 bg-zinc-50/95 dark:bg-zinc-900/95 border-b border-zinc-200 dark:border-white/[0.08]">
        <div
          className="flex flex-1 items-center p-0.5 rounded-xl bg-zinc-200/70 dark:bg-zinc-950/90 border border-zinc-200 dark:border-white/10 overflow-x-auto overflow-y-hidden overscroll-x-contain no-scrollbar min-w-0"
          role="group"
          aria-label="Sort leaderboard"
        >
          {mode === "players"
            ? (
                [
                  { id: "total", label: "Runs" },
                  { id: "speed", label: "Speed" },
                  { id: "skill", label: "Skill" },
                  { id: "free", label: "Free" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={playerSort === opt.id}
                  onClick={() => startTransition(() => setPlayerSort(opt.id))}
                  className={cn(
                    "grow min-h-[44px] px-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center justify-center",
                    playerSort === opt.id
                      ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white font-semibold shadow-sm"
                      : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
                  )}
                >
                  {opt.label}
                </button>
              ))
            : mode === "setters"
              ? (
                  [
                    { id: "total", label: "Sets" },
                    { id: "leads", label: "Leads" },
                    { id: "speed", label: "Speed" },
                    { id: "skill", label: "Skill" },
                    { id: "countries", label: "Countries" },
                    { id: "cities", label: "Cities" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={setterSort === opt.id}
                    onClick={() => startTransition(() => setSetterSort(opt.id))}
                    className={cn(
                      "grow min-h-[44px] px-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center justify-center",
                      setterSort === opt.id
                        ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white font-semibold shadow-sm"
                        : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
                    )}
                  >
                    {opt.label}
                  </button>
                ))
              : (
                  [
                    { id: "certs", label: "All" },
                    { id: "l1", label: "LVL 1" },
                    { id: "strength", label: "Strength" },
                    { id: "speed", label: "Speed" },
                    { id: "l2", label: "LVL 2" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={coachSort === opt.id}
                    onClick={() => startTransition(() => setCoachSort(opt.id))}
                    className={cn(
                      "grow min-h-[44px] px-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center justify-center",
                      coachSort === opt.id
                        ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white font-semibold shadow-sm"
                        : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
        </div>

        {isToolbarScrolledOut && (
          <div className="flex items-center gap-1 shrink-0">
            {isPinnedInBaseList && (
              <button
                type="button"
                onClick={handleJumpToPinned}
                aria-label="Jump to my rank"
                className="inline-flex items-center justify-center gap-1 min-w-[44px] min-h-[44px] px-2 rounded-xl border border-zinc-200 dark:border-white/12 bg-white dark:bg-zinc-950 text-xs font-mono font-bold tabular-nums text-zinc-900 dark:text-white cursor-pointer"
              >
                <Crosshair className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {pinnedRank !== null && <span>#{pinnedRank}</span>}
              </button>
            )}
            {hasAnyFilter && (
              <button
                type="button"
                onClick={resetAllFilters}
                aria-label="Clear active filters"
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-xl border border-zinc-200 dark:border-white/12 bg-white dark:bg-zinc-950 text-zinc-700 dark:text-zinc-300 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={scrollToTopSmooth}
              aria-label="Scroll to top of leaderboard"
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-xl border border-zinc-200 dark:border-white/12 bg-white dark:bg-zinc-950 text-zinc-700 dark:text-zinc-300 cursor-pointer"
            >
              <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {/* Sticky Desktop Column Header Row (safe-area aware offset, constant 44px height) */}
      <div className="hidden sm:block sticky top-[calc(3.5rem+var(--safe-top))] sm:top-[calc(4rem+var(--safe-top))] z-30 bg-zinc-50/95 dark:bg-zinc-900/95 backdrop-blur-md border-b border-zinc-200 dark:border-white/[0.08]">
        <div className="flex items-center h-11">
          {mode === "players" ? (
            <div className="flex-1 grid grid-cols-[1fr_80px_80px_80px_84px] items-center">
              {renderDesktopStickyLeftCell("Player")}
              <div className="flex justify-center">
                <SortButton
                  active={playerSort === "speed"}
                  label="Speed"
                  onClick={() => startTransition(() => setPlayerSort("speed"))}
                />
              </div>
              <div className="flex justify-center">
                <SortButton
                  active={playerSort === "skill"}
                  label="Skill"
                  onClick={() => startTransition(() => setPlayerSort("skill"))}
                />
              </div>
              <div className="flex justify-center">
                <SortButton
                  active={playerSort === "free"}
                  label="Free"
                  onClick={() => startTransition(() => setPlayerSort("free"))}
                />
              </div>
              <div className="flex justify-end pr-6">
                <SortButton
                  active={playerSort === "total"}
                  align="right"
                  label="Runs"
                  onClick={() => startTransition(() => setPlayerSort("total"))}
                />
              </div>
            </div>
          ) : mode === "setters" ? (
            <div className="flex-1 grid grid-cols-[1fr_64px_64px_108px_96px_68px_72px] items-center">
              {renderDesktopStickyLeftCell("Setter")}
              <div className="flex justify-center">
                <SortButton
                  active={setterSort === "speed"}
                  label="Speed"
                  onClick={() => startTransition(() => setSetterSort("speed"))}
                />
              </div>
              <div className="flex justify-center">
                <SortButton
                  active={setterSort === "skill"}
                  label="Skill"
                  onClick={() => startTransition(() => setSetterSort("skill"))}
                />
              </div>
              <div className="flex justify-center">
                <SortButton
                  active={setterSort === "leads"}
                  label="Lead / Assist"
                  onClick={() => startTransition(() => setSetterSort("leads"))}
                />
              </div>
              <div className="flex justify-center">
                <SortButton
                  active={setterSort === "countries"}
                  label="Countries"
                  onClick={() => startTransition(() => setSetterSort("countries"))}
                />
              </div>
              <div className="flex justify-center">
                <SortButton
                  active={setterSort === "cities"}
                  label="Cities"
                  onClick={() => startTransition(() => setSetterSort("cities"))}
                />
              </div>
              <div className="flex justify-end pr-6">
                <SortButton
                  active={setterSort === "total"}
                  align="right"
                  label="Sets"
                  onClick={() => startTransition(() => setSetterSort("total"))}
                />
              </div>
            </div>
          ) : (
            <div className="flex-1 grid grid-cols-[1fr_84px_92px_84px_84px] pr-2 items-center">
              {renderDesktopStickyLeftCell("Coach")}
              <div className="flex justify-center">
                <SortButton
                  active={coachSort === "l1"}
                  label="LVL 1"
                  onClick={() => startTransition(() => toggleCoachSort("l1"))}
                />
              </div>
              <div className="flex justify-center">
                <SortButton
                  active={coachSort === "strength"}
                  label="Strength"
                  onClick={() => startTransition(() => toggleCoachSort("strength"))}
                />
              </div>
              <div className="flex justify-center">
                <SortButton
                  active={coachSort === "speed"}
                  label="Speed"
                  onClick={() => startTransition(() => toggleCoachSort("speed"))}
                />
              </div>
              <div className="flex justify-center">
                <SortButton
                  active={coachSort === "l2"}
                  label="LVL 2"
                  onClick={() => startTransition(() => toggleCoachSort("l2"))}
                />
              </div>
            </div>
          )}
          {onCompareAthlete && <div className="w-11 shrink-0" aria-hidden="true" />}
        </div>
      </div>

      {/* Virtualized Rows */}
      <div ref={listRef}>
        {filteredItems.length === 0 ? (
          <APWEmptyState
            title={`No ${mode} found`}
            description={
              mode === "players"
                ? "Try clearing filters or searching another name, course, city, or country."
                : mode === "setters"
                  ? "Try clearing filters or searching another setter, spot, city, or country."
                  : "Try clearing filters or searching another name, certification, city, or country."
            }
            actionLabel={
              hasAnyFilter ? "Clear filters" : hasNonDefaultSort ? "Show all" : undefined
            }
            onAction={
              hasAnyFilter
                ? resetAllFilters
                : hasNonDefaultSort
                  ? () => startTransition(() => updateParam("sort", null))
                  : undefined
            }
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
                    setterSort={setterSort}
                    isExplicitSetterSort={isExplicitSetterSort}
                    setterTrackFilter={setterTrackFilter}
                    setterRoleFilter={setterRoleFilter}
                    scopedSetterStats={
                      mode === "setters" ? getEffectiveSetterStats(athlete) : undefined
                    }
                    coachSort={coachSort}
                    rank={rank}
                    isPinned={isPinned}
                    isHighlighted={highlightedSlug === athlete.slug}
                    isLastVisible={isLastVisible}
                    showRoundedBottom={isLastVisible && filteredItems.length <= 25}
                    onSelectAthlete={onSelectAthlete}
                    onCompareAthlete={onCompareAthlete}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer summary + Back to Top */}
      {filteredItems.length > 25 && (
        <div className="px-4 sm:px-6 py-3.5 border-t border-zinc-200 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-zinc-900/50 rounded-b-2xl flex items-center justify-between gap-3">
          <div className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
            All {filteredItems.length.toLocaleString()} {mode} loaded
          </div>
          <button
            type="button"
            onClick={scrollToTopSmooth}
            className="min-h-[44px] px-3.5 rounded-xl text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/5 font-medium text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Top</span>
          </button>
        </div>
      )}
    </div>
  );
};
