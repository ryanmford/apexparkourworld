import React, { startTransition, useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  Clock,
  Globe,
  ListChecks,
  ListPlus,
  Map as MapIcon,
  MapPin,
  Medal,
  Pin,
  Plus,
  TrendingUp,
  Trophy,
  Users,
  Waypoints,
  X,
} from "lucide-react";
import { useDataStore } from "../../store/useDataStore";
import { useAppStore } from "../../store/useAppStore";
import {
  MAX_SESSION_QUEUE_SPOTS,
  useSessionQueueStore,
} from "../../store/useSessionQueueStore";
import {
  hasActiveModalHistorySlot,
  useModalBehavior,
  useModalHistoryEntry,
} from "../../hooks/useModalBehavior";
import { useVisualViewportMaxHeight } from "../../hooks/useVisualViewportMaxHeight";
import { cancelPrefetchAthleteDetail, prefetchAthleteDetail } from "../../hooks/useAPWData";
import {
  formatCoachCredentials,
  formatEntityFlags,
  getAthleteDefaultSection,
  getAthleteFoundationsClips,
  getCoachCertSummary,
  getEarnedPlayerLevels,
  getSearchShortcutLabel,
} from "../../lib/apw-utils";
import { cn } from "../../lib/cn";
import { APWSearchInput } from "./APWSearchInput";
import { LevelMark, FoundationsMark } from "./LevelMark";
import {
  buildIndexedLocations,
  buildIndexedSpots,
  buildIndexedUnmappedCourses,
  computeGlobalSearchItems,
  type SearchActionIconKey,
  type SearchItem,
} from "./search-engine";
import type { Athlete, ProfileSection } from "../../types";

interface APWGlobalSearchProps {
  onSelectAthlete: (athlete: Athlete, preferredSection?: ProfileSection) => void;
  onCompareAthlete?: (athlete: Athlete, preferredSection?: ProfileSection) => void;
}

const SEARCH_ACTION_ICONS: Record<
  SearchActionIconKey,
  React.ComponentType<{ className?: string }>
> = {
  "arrow-left-right": ArrowLeftRight,
  "check-circle": CheckCircle2,
  globe: Globe,
  "list-plus": ListPlus,
  map: MapIcon,
  "map-pin": MapPin,
  medal: Medal,
  plus: Plus,
  "trending-up": TrendingUp,
  trophy: Trophy,
  users: Users,
  waypoints: Waypoints,
};

export const APWGlobalSearch: React.FC<APWGlobalSearchProps> = ({
  onSelectAthlete,
  onCompareAthlete,
}) => {
  const isOpen = useAppStore((s) => s.isSearchOpen);
  const setIsOpen = useAppStore((s) => s.setIsSearchOpen);
  const openSubmitModal = useAppStore((s) => s.openSubmitModal);
  const setIsFoundationsModalOpen = useAppStore((s) => s.setIsFoundationsModalOpen);
  const pinnedAthleteSlug = useAppStore((s) => s.pinnedAthleteSlug);
  const setPinnedAthleteSlug = useAppStore((s) => s.setPinnedAthleteSlug);
  const recentSearches = useAppStore((s) => s.recentSearches);
  const addRecentSearch = useAppStore((s) => s.addRecentSearch);
  const clearRecentSearches = useAppStore((s) => s.clearRecentSearches);
  const userLocation = useAppStore((s) => s.userLocation);
  const queuedSpotIds = useSessionQueueStore((s) => s.spotIds);
  const toggleQueueSpot = useSessionQueueStore((s) => s.toggleSpot);
  const lastCapRejectedAt = useSessionQueueStore((s) => s.lastCapRejectedAt);
  const dismissCapWarning = useSessionQueueStore((s) => s.dismissCapWarning);
  const setSessionQueueOpen = useSessionQueueStore((s) => s.setIsOpen);
  const queuedSpotCount = queuedSpotIds.length;

  const allAthletes = useDataStore((s) => s.allAthletes);
  const bySlug = useDataStore((s) => s.bySlug);
  const spots = useDataStore((s) => s.spots);
  const unmappedCourses = useDataStore((s) => s.unmappedCourses);
  const courseIndex = useDataStore((s) => s.courseIndex);
  const courseLabels = useDataStore((s) => s.courseLabels);
  const navigate = useNavigate();
  const shortcutLabel = useMemo(() => getSearchShortcutLabel(), []);

  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [activeIndex, setActiveIndex] = useState(0);

  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const keyboardNavRef = useRef(false);
  const listboxId = useId();

  const handleClose = useCallback(() => {
    setIsOpen(false);
    setQuery("");
  }, [setIsOpen]);

  const navigateFromSearch = useCallback(
    (to: string) => {
      const replace = hasActiveModalHistorySlot();
      handleClose();
      startTransition(() => {
        navigate(to, { replace });
      });
    },
    [handleClose, navigate],
  );

  const modalHistoryId = useId();
  useModalBehavior(isOpen, handleClose, dialogRef);
  useModalHistoryEntry(isOpen, modalHistoryId, handleClose, { kind: "shell" });
  useVisualViewportMaxHeight(isOpen, dialogRef, "--apw-search-max-h", {
    bottomGapPx: 12,
    minHeightPx: 180,
  });

  useEffect(() => {
    if (isOpen) {
      const timer = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 20);
      return () => window.clearTimeout(timer);
    }
    setQuery("");
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !lastCapRejectedAt) return;
    const timer = window.setTimeout(() => {
      dismissCapWarning();
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [dismissCapWarning, isOpen, lastCapRejectedAt]);

  const selectAthlete = useCallback(
    (athlete: Athlete, preferredSection?: ProfileSection) => {
      addRecentSearch({ kind: "athlete", slug: athlete.slug });
      setIsOpen(false);
      setQuery("");
      onSelectAthlete(athlete, preferredSection || getAthleteDefaultSection(athlete));
    },
    [addRecentSearch, onSelectAthlete, setIsOpen],
  );

  const spotBySlug = useMemo(() => {
    const map = new Map<string, (typeof spots)[number]>();
    if (!isOpen) return map;
    for (const s of spots) map.set(s.slug, s);
    return map;
  }, [isOpen, spots]);

  const indexedSpots = useMemo(() => (isOpen ? buildIndexedSpots(spots) : []), [isOpen, spots]);

  const indexedLocations = useMemo(
    () => (isOpen ? buildIndexedLocations(spots, allAthletes) : []),
    [allAthletes, isOpen, spots],
  );

  const indexedUnmappedCourses = useMemo(
    () => (isOpen ? buildIndexedUnmappedCourses(unmappedCourses, bySlug) : []),
    [bySlug, isOpen, unmappedCourses],
  );

  const items = useMemo<SearchItem[]>(() => {
    if (!isOpen) return [];
    return computeGlobalSearchItems({
      query: deferredQuery,
      allAthletes,
      bySlug,
      spots,
      spotBySlug,
      indexedSpots,
      indexedLocations,
      indexedUnmappedCourses,
      courseIndex,
      courseLabels,
      pinnedAthleteSlug,
      recentSearches,
      userLocation,
      queuedSpotCount,
      handlers: {
        navigateFromSearch,
        selectAthlete,
        onCompareAthlete,
        addRecentSearch,
        openSubmitModal,
        openFoundationsModal: () => setIsFoundationsModalOpen(true),
        closeSearch: handleClose,
      },
    });
  }, [
    addRecentSearch,
    allAthletes,
    bySlug,
    courseIndex,
    courseLabels,
    deferredQuery,
    handleClose,
    indexedLocations,
    indexedSpots,
    indexedUnmappedCourses,
    isOpen,
    navigateFromSearch,
    onCompareAthlete,
    openSubmitModal,
    pinnedAthleteSlug,
    queuedSpotCount,
    recentSearches,
    selectAthlete,
    setIsFoundationsModalOpen,
    spotBySlug,
    spots,
    userLocation,
  ]);

  useEffect(() => {
    optionRefs.current.length = items.length;
    setActiveIndex(items.length > 0 ? 0 : -1);
  }, [deferredQuery, items.length, isOpen]);

  useEffect(() => {
    if (!keyboardNavRef.current) return;
    keyboardNavRef.current = false;
    if (activeIndex >= 0 && optionRefs.current[activeIndex]) {
      optionRefs.current[activeIndex]?.scrollIntoView({ block: "nearest" });
    }
  }, [activeIndex]);

  // Debounced prefetch of the keyboard-highlighted athlete so pressing Enter feels instant
  useEffect(() => {
    if (!isOpen || activeIndex < 0) return;
    const activeSlug = items[activeIndex]?.athlete?.slug;
    if (!activeSlug) return;
    const timer = window.setTimeout(() => {
      prefetchAthleteDetail(activeSlug);
    }, 120);
    return () => {
      window.clearTimeout(timer);
      cancelPrefetchAthleteDetail(activeSlug);
    };
  }, [activeIndex, isOpen, items]);

  const executeItem = useCallback(
    (item: SearchItem) => {
      if (item.athlete) {
        selectAthlete(item.athlete, item.section);
      } else if (item.actionRun) {
        item.actionRun();
      }
    },
    [selectAthlete],
  );

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (items.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      keyboardNavRef.current = true;
      setActiveIndex((prev) => (prev + 1) % items.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      keyboardNavRef.current = true;
      setActiveIndex((prev) => (prev <= 0 ? items.length - 1 : prev - 1));
    } else if (e.key === "Enter" && activeIndex >= 0 && items[activeIndex]) {
      e.preventDefault();
      const activeItem = items[activeIndex];
      if (e.metaKey || e.ctrlKey) {
        if (activeItem.secondaryMapAction) {
          activeItem.secondaryMapAction();
          return;
        }
        if (activeItem.spotId) {
          toggleQueueSpot(activeItem.spotId);
          return;
        }
      }
      executeItem(activeItem);
    }
  };

  if (!isOpen || typeof document === "undefined") return null;

  // Group items preserving flat indices for keyboard navigation
  const groupedSections: Array<{
    group: SearchItem["group"];
    entries: Array<{ item: SearchItem; flatIndex: number }>;
  }> = [];

  items.forEach((item, flatIndex) => {
    const last = groupedSections[groupedSections.length - 1];
    if (last && last.group === item.group) {
      last.entries.push({ item, flatIndex });
    } else {
      groupedSections.push({ group: item.group, entries: [{ item, flatIndex }] });
    }
  });

  return createPortal(
    <div
      data-apw-no-page-zoom="true"
      className="fixed inset-0 z-[130] flex items-start justify-center pt-[max(12px,calc(var(--safe-top)+8px))] sm:pt-[12vh] px-3 sm:px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Search APEX PARKOUR WORLD"
    >
      <div
        onClick={handleClose}
        className="apw-backdrop-in absolute inset-0 touch-none bg-black/75 sm:bg-black/65 sm:backdrop-blur-sm"
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="apw-dialog-in relative w-full max-w-[560px] rounded-2xl border border-zinc-200 dark:border-white/12 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-2xl overflow-hidden flex flex-col max-h-[min(78dvh,var(--apw-search-max-h,78dvh))] outline-none"
      >
        {/* Search Input Header */}
        <div className="flex items-center gap-2 p-3 border-b border-zinc-200 dark:border-white/10">
          <APWSearchInput
            ref={inputRef}
            role="combobox"
            aria-expanded={items.length > 0}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={
              activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined
            }
            value={query}
            clearOnEscape={false}
            onKeyDown={handleInputKeyDown}
            onValueChange={setQuery}
            onClear={() => {
              setQuery("");
              inputRef.current?.focus();
            }}
            placeholder="search Apex Parkour World..."
            aria-label="Search Apex Parkour World"
            containerClassName="flex-1"
          />
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close search"
            className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results / Quick Jumps */}
        <div
          id={listboxId}
          role="listbox"
          aria-label="Search results"
          className="overflow-y-auto overscroll-contain py-2"
        >
          {groupedSections.length > 0 ? (
            groupedSections.map(({ group, entries }) => (
              <div key={group} className="mb-2 last:mb-0">
                <div className="px-4 py-0.5 min-h-[32px] flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400 inline-flex items-center gap-1.5">
                    {group === "Pinned" && <Pin className="w-3 h-3 text-zinc-900 dark:text-white" />}
                    {group === "Recent" && <Clock className="w-3 h-3" />}
                    {group}
                  </span>
                  {group === "Recent" && (
                    <button
                      type="button"
                      onClick={clearRecentSearches}
                      className="min-h-[44px] sm:min-h-[32px] px-2 inline-flex items-center text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-white transition-colors cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>

                <ul className="px-2 space-y-0.5">
                  {entries.map(({ item, flatIndex }) => {
                    const isHighlighted = flatIndex === activeIndex;

                    if (item.athlete) {
                      const athlete = item.athlete;
                      const foundationsCount = getAthleteFoundationsClips(athlete);
                      const isCoachOnly = athlete.totalRuns === 0 && Boolean(athlete.coaching);
                      const setterTotal = athlete.setterStats?.totalSets || 0;
                      const isSetterView =
                        item.section === "setters" ||
                        (athlete.totalRuns === 0 && !athlete.coaching && setterTotal > 0);
                      const earnedLevels = getEarnedPlayerLevels(athlete);
                      const coachSummary = getCoachCertSummary(athlete.coaching);
                      const coachCertCount = coachSummary?.earnedCount || 0;
                      const coachHighestActive = coachSummary?.inProgress.reduce(
                        (best, cur) => (cur.value > best.value ? cur : best),
                        coachSummary.inProgress[0],
                      );

                      const isPinnedRow = pinnedAthleteSlug === athlete.slug;
                      return (
                        <li
                          key={item.key}
                          role="presentation"
                          className={cn(
                            "rounded-xl flex items-center gap-1 pr-1 transition-colors",
                            isHighlighted
                              ? "bg-zinc-100 dark:bg-white/10"
                              : "hover:bg-zinc-50 dark:hover:bg-white/[0.05]",
                          )}
                        >
                          <button
                            ref={(el) => {
                              optionRefs.current[flatIndex] = el;
                            }}
                            id={`${listboxId}-opt-${flatIndex}`}
                            role="option"
                            aria-selected={isHighlighted}
                            type="button"
                            onMouseEnter={() => {
                              setActiveIndex(flatIndex);
                              prefetchAthleteDetail(athlete.slug);
                            }}
                            onMouseLeave={() => cancelPrefetchAthleteDetail(athlete.slug)}
                            onFocus={() => prefetchAthleteDetail(athlete.slug)}
                            onClick={() => executeItem(item)}
                            className="flex-1 min-w-0 min-h-[52px] pl-3 pr-2 py-2.5 rounded-xl flex items-center justify-between gap-2 text-left cursor-pointer"
                          >
                            <div className="flex items-center gap-2 min-w-0 text-sm">
                              {athlete.flag && (
                                <span className="emoji-font text-base leading-none shrink-0">
                                  {formatEntityFlags(athlete.flag)}
                                </span>
                              )}
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-semibold text-zinc-900 dark:text-white truncate">
                                    {athlete.name}
                                  </span>
                                  {earnedLevels.length > 0 && (
                                    <span className="inline-flex items-center gap-1 shrink-0">
                                      {earnedLevels.map((b) => (
                                        <span
                                          key={b.trackLabel}
                                          className="inline-flex items-center"
                                          title={`${b.trackLabel}: ${b.config.label} (LVL ${b.level})`}
                                        >
                                          <LevelMark level={b.level} size="xs" />
                                        </span>
                                      ))}
                                    </span>
                                  )}
                                  {athlete.foundations?.earned && (
                                    <span
                                      className="inline-flex items-center shrink-0"
                                      title="Foundations earned"
                                    >
                                      <FoundationsMark size="xs" decorative={false} />
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5 min-w-0 overflow-hidden">
                                  {item.matchedCourse ? (
                                    <span className="text-zinc-700 dark:text-zinc-300 font-medium truncate">
                                      Course: {item.matchedCourse}
                                    </span>
                                  ) : item.matchedSetCourse ? (
                                    <span className="text-zinc-700 dark:text-zinc-300 font-medium truncate">
                                      Set: {item.matchedSetCourse}
                                    </span>
                                  ) : (
                                    <span className="truncate">
                                      {athlete.totalRuns > 0 && (
                                        <span>
                                          {athlete.totalRuns} {athlete.totalRuns === 1 ? "run" : "runs"}
                                          {foundationsCount > 0 ? ` · ${foundationsCount} foundations` : ""}
                                        </span>
                                      )}
                                      {setterTotal > 0 && (
                                        <span>
                                          {athlete.totalRuns > 0 ? " · " : ""}
                                          {setterTotal} {setterTotal === 1 ? "set" : "sets"}
                                        </span>
                                      )}
                                      {athlete.coaching && (
                                        <span
                                          className={cn(
                                            coachCertCount > 0 && "font-medium text-sky-600 dark:text-sky-400",
                                          )}
                                        >
                                          {athlete.totalRuns > 0 || setterTotal > 0 ? " · " : ""}
                                          {formatCoachCredentials(athlete.coaching, { compact: true })}
                                        </span>
                                      )}
                                      {(() => {
                                        const countryList = isSetterView
                                          ? athlete.setterStats?.countries?.length
                                            ? athlete.setterStats.countries
                                            : athlete.countries
                                          : athlete.countries;
                                        const displayCountry = countryList.slice(0, 2).join(", ");
                                        if (!displayCountry) return null;
                                        return (
                                          <span>
                                            {athlete.totalRuns > 0 || setterTotal > 0 || athlete.coaching
                                              ? " · "
                                              : ""}
                                            {displayCountry}
                                          </span>
                                        );
                                      })()}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                            <span className="font-mono text-xs font-bold tabular-nums shrink-0 text-zinc-950 dark:text-white">
                              {isSetterView
                                ? `${setterTotal} ${setterTotal === 1 ? "set" : "sets"}`
                                : isCoachOnly
                                  ? coachCertCount > 0
                                    ? `${coachCertCount} ${coachCertCount === 1 ? "cert" : "certs"}`
                                    : coachHighestActive
                                      ? `${coachHighestActive.value}%`
                                      : "—"
                                  : `${athlete.totalRuns}`}
                            </span>
                          </button>

                          <div className="flex items-center shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setPinnedAthleteSlug(isPinnedRow ? null : athlete.slug)
                              }
                              aria-pressed={isPinnedRow}
                              aria-label={
                                isPinnedRow
                                  ? `Unpin ${athlete.name}`
                                  : `Pin ${athlete.name} as my profile`
                              }
                              title={isPinnedRow ? "Pinned as your profile" : "Pin as your profile"}
                              className={cn(
                                "min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] rounded-lg inline-flex items-center justify-center transition-colors cursor-pointer",
                                isPinnedRow
                                  ? "text-zinc-950 dark:text-white bg-zinc-200/80 dark:bg-white/15"
                                  : "text-zinc-400 dark:text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10",
                              )}
                            >
                              <Pin
                                className="w-3.5 h-3.5"
                                fill={isPinnedRow ? "currentColor" : "none"}
                                aria-hidden="true"
                              />
                            </button>

                            {onCompareAthlete && (
                              <button
                                type="button"
                                onClick={() => {
                                  addRecentSearch({ kind: "athlete", slug: athlete.slug });
                                  handleClose();
                                  onCompareAthlete(
                                    athlete,
                                    item.section || getAthleteDefaultSection(athlete),
                                  );
                                }}
                                aria-label={`Compare ${athlete.name}`}
                                title={`Compare ${athlete.name}`}
                                className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] rounded-lg inline-flex items-center justify-center text-zinc-400 dark:text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors cursor-pointer"
                              >
                                <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </li>
                      );
                    }

                    const ActionIcon =
                      (item.actionIconKey && SEARCH_ACTION_ICONS[item.actionIconKey]) || ArrowRight;
                    const isSpotRow = Boolean(item.spotId);
                    const isQueuedSpot = Boolean(
                      item.spotId && queuedSpotIds.includes(item.spotId),
                    );
                    const isQueueFullForSpot = Boolean(
                      item.spotId &&
                        !isQueuedSpot &&
                        queuedSpotIds.length >= MAX_SESSION_QUEUE_SPOTS,
                    );
                    const spotLabel = item.spotName || item.actionLabel || "spot";
                    return (
                      <li
                        key={item.key}
                        role="presentation"
                        className={cn(
                          isSpotRow &&
                            "rounded-xl flex items-center gap-1 pr-1 transition-colors",
                          isSpotRow &&
                            (isHighlighted
                              ? "bg-zinc-100 dark:bg-white/10"
                              : "hover:bg-zinc-50 dark:hover:bg-white/[0.05]"),
                        )}
                      >
                        <button
                          ref={(el) => {
                            optionRefs.current[flatIndex] = el;
                          }}
                          id={`${listboxId}-opt-${flatIndex}`}
                          role="option"
                          aria-selected={isHighlighted}
                          type="button"
                          onMouseEnter={() => setActiveIndex(flatIndex)}
                          onClick={() => executeItem(item)}
                          className={cn(
                            "min-h-[48px] py-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer",
                            isSpotRow
                              ? "flex-1 min-w-0 pl-3 pr-2"
                              : cn(
                                  "w-full px-3",
                                  isHighlighted
                                    ? "bg-zinc-100 dark:bg-white/10"
                                    : "hover:bg-zinc-50 dark:hover:bg-white/[0.05]",
                                ),
                          )}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-white/[0.06] flex items-center justify-center text-zinc-700 dark:text-zinc-300 shrink-0">
                              {item.actionFlag ? (
                                <span className="emoji-font text-base leading-none">
                                  {item.actionFlag}
                                </span>
                              ) : (
                                <ActionIcon className="w-4 h-4" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-zinc-900 dark:text-white truncate">
                                {item.actionLabel}
                              </div>
                              {item.actionMeta && (
                                <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                                  {item.actionMeta}
                                </div>
                              )}
                            </div>
                          </div>
                          {!isSpotRow && (
                            <ArrowRight className="w-4 h-4 text-zinc-400 shrink-0" />
                          )}
                        </button>
                        {item.spotId && (
                          <button
                            type="button"
                            aria-disabled={isQueueFullForSpot}
                            aria-pressed={isQueuedSpot}
                            aria-label={
                              isQueuedSpot
                                ? `Remove ${spotLabel} from session queue`
                                : `Add ${spotLabel} to session queue`
                            }
                            title={
                              isQueueFullForSpot
                                ? `Session queue limit (${MAX_SESSION_QUEUE_SPOTS} spots) reached`
                                : isQueuedSpot
                                  ? "Remove from session queue"
                                  : "Add to session queue"
                            }
                            onClick={() => toggleQueueSpot(item.spotId!)}
                            className={cn(
                              "min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] rounded-lg inline-flex items-center justify-center transition-colors shrink-0 cursor-pointer",
                              isQueueFullForSpot
                                ? "text-zinc-300 dark:text-zinc-700"
                                : isQueuedSpot
                                  ? "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10"
                                  : "text-zinc-400 dark:text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10",
                            )}
                          >
                            {isQueuedSpot ? (
                              <ListChecks className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <ListPlus className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
          ) : (
            <div className="px-4 py-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
              No players, setters, coaches, or spots match "{query.trim()}".
            </div>
          )}
        </div>

        {lastCapRejectedAt > 0 && (
          <div
            role="status"
            aria-live="polite"
            className="px-3 py-1.5 border-t border-amber-500/30 bg-amber-500/10 flex items-center justify-between gap-2 text-xs text-zinc-900 dark:text-zinc-100"
          >
            <span className="inline-flex items-center gap-1.5 min-w-0 font-medium">
              <ListChecks
                className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0"
                aria-hidden="true"
              />
              <span className="truncate">
                Session queue max reached ({MAX_SESSION_QUEUE_SPOTS} spots)
              </span>
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  dismissCapWarning();
                  setSessionQueueOpen(true);
                  navigateFromSearch("/map");
                }}
                className="min-h-[44px] sm:min-h-[36px] px-2 rounded-lg font-semibold text-zinc-950 dark:text-white underline cursor-pointer whitespace-nowrap"
              >
                Open session
              </button>
              <button
                type="button"
                onClick={dismissCapWarning}
                aria-label="Dismiss session queue limit notice"
                className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] rounded-lg inline-flex items-center justify-center text-zinc-500 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Keyboard Hint Footer */}
        <div className="hidden sm:flex items-center justify-between px-4 py-2 border-t border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-white/[0.02] text-xs text-zinc-500 dark:text-zinc-400">
          <span>
            ↑↓ Navigate · ↵ Open
            {activeIndex >= 0 && items[activeIndex]?.secondaryMapAction
              ? ` · ${shortcutLabel.startsWith("⌘") ? "⌘↵" : "Ctrl+↵"} Map`
              : activeIndex >= 0 && items[activeIndex]?.spotId
                ? ` · ${shortcutLabel.startsWith("⌘") ? "⌘↵" : "Ctrl+↵"} Queue`
                : ""}
            {" · Esc Close"}
          </span>
          <span className="font-mono text-[11px]">{shortcutLabel} or /</span>
        </div>
      </div>
    </div>,
    document.body,
  );
};
