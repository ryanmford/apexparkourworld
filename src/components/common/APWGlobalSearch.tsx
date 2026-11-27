import React, { useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Clock,
  Medal,
  Pin,
  Plus,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { useDataStore } from "../../store/useDataStore";
import { useAppStore } from "../../store/useAppStore";
import { hasOpenModal, useModalBehavior } from "../../hooks/useModalBehavior";
import { cancelPrefetchAthleteDetail, prefetchAthleteDetail } from "../../hooks/useAPWData";
import {
  cn,
  formatCoachCredentials,
  getAthleteDefaultSection,
  getAthleteTotalClips,
  getCoachCertSummary,
  getEarnedCoachCertCount,
  getEarnedPlayerBelts,
  getHighestPlayerBelt,
  getSearchShortcutLabel,
  normalizeForSearch,
} from "../../lib/apw-utils";
import { APWSearchInput } from "./APWSearchInput";
import type { Athlete } from "../../types";

interface APWGlobalSearchProps {
  onSelectAthlete: (athlete: Athlete, preferredSection?: "players" | "coaches") => void;
}

interface SearchItem {
  key: string;
  group: "Pinned" | "Recent" | "Players" | "Coaches" | "Courses & Spots" | "Quick Jump";
  athlete?: Athlete;
  section?: "players" | "coaches";
  matchedCourse?: string;
  actionLabel?: string;
  actionMeta?: string;
  actionRun?: () => void;
  actionIcon?: React.ComponentType<{ className?: string }>;
}

export const APWGlobalSearch: React.FC<APWGlobalSearchProps> = ({ onSelectAthlete }) => {
  const isOpen = useAppStore((s) => s.isSearchOpen);
  const setIsOpen = useAppStore((s) => s.setIsSearchOpen);
  const setSubmitModalOpen = useAppStore((s) => s.setIsSubmitModalOpen);
  const pinnedAthleteSlug = useAppStore((s) => s.pinnedAthleteSlug);
  const recentSearchSlugs = useAppStore((s) => s.recentSearchSlugs);
  const addRecentSearchSlug = useAppStore((s) => s.addRecentSearchSlug);
  const clearRecentSearches = useAppStore((s) => s.clearRecentSearches);

  const allAthletes = useDataStore((s) => s.allAthletes);
  const bySlug = useDataStore((s) => s.bySlug);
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
  const listboxId = useId();

  const handleClose = useCallback(() => {
    setIsOpen(false);
    setQuery("");
  }, [setIsOpen]);

  useModalBehavior(isOpen, handleClose, dialogRef);

  // Global Cmd/Ctrl+K and "/" shortcut — ignored whenever another modal is open
  useEffect(() => {
    const handleGlobalShortcut = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTypingTarget =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      const isModK = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k";
      const isSlash = !isTypingTarget && !e.metaKey && !e.ctrlKey && !e.altKey && e.key === "/";

      if (isModK) {
        if (!isOpen && hasOpenModal()) return;
        e.preventDefault();
        setIsOpen(!isOpen);
        return;
      }

      if (isSlash && !isOpen && !hasOpenModal()) {
        e.preventDefault();
        setIsOpen(true);
      }
    };
    window.addEventListener("keydown", handleGlobalShortcut);
    return () => window.removeEventListener("keydown", handleGlobalShortcut);
  }, [isOpen, setIsOpen]);

  useEffect(() => {
    if (isOpen) {
      const timer = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 20);
      return () => window.clearTimeout(timer);
    }
  }, [isOpen]);

  const selectAthlete = useCallback(
    (athlete: Athlete, preferredSection?: "players" | "coaches") => {
      addRecentSearchSlug(athlete.slug);
      setIsOpen(false);
      setQuery("");
      onSelectAthlete(athlete, preferredSection || getAthleteDefaultSection(athlete));
    },
    [addRecentSearchSlug, onSelectAthlete, setIsOpen],
  );

  const items = useMemo<SearchItem[]>(() => {
    const norm = normalizeForSearch(deferredQuery);

    if (!norm) {
      const list: SearchItem[] = [];
      if (pinnedAthleteSlug && bySlug[pinnedAthleteSlug]) {
        const pinned = bySlug[pinnedAthleteSlug];
        list.push({
          key: `pinned-${pinned.slug}`,
          group: "Pinned",
          athlete: pinned,
          section: getAthleteDefaultSection(pinned),
        });
      }

      for (const slug of recentSearchSlugs) {
        if (slug === pinnedAthleteSlug) continue;
        const recent = bySlug[slug];
        if (!recent) continue;
        list.push({
          key: `recent-${recent.slug}`,
          group: "Recent",
          athlete: recent,
          section: getAthleteDefaultSection(recent),
        });
      }

      const quickJumps: SearchItem[] = [
        {
          key: "jump-players",
          group: "Quick Jump",
          actionLabel: "Players Leaderboard",
          actionMeta: "Speed, Skill & Style belts",
          actionIcon: Users,
          actionRun: () => {
            handleClose();
            navigate("/players");
          },
        },
        {
          key: "jump-coaches",
          group: "Quick Jump",
          actionLabel: "Coaches Leaderboard",
          actionMeta: "LVL 1, Strength, Speed & LVL 2",
          actionIcon: Medal,
          actionRun: () => {
            handleClose();
            navigate("/coaches");
          },
        },
        {
          key: "jump-hof",
          group: "Quick Jump",
          actionLabel: "Hall of Fame",
          actionMeta: "All-time global records",
          actionIcon: Trophy,
          actionRun: () => {
            handleClose();
            navigate("/hof");
          },
        },
        {
          key: "jump-verify",
          group: "Quick Jump",
          actionLabel: "Verify Progress",
          actionMeta: "Submit a clip or coaching proof",
          actionIcon: Plus,
          actionRun: () => {
            handleClose();
            setSubmitModalOpen(true);
          },
        },
      ];
      return [...list, ...quickJumps];
    }

    const terms = norm.split(/\s+/).filter(Boolean);
    const playerMatches: SearchItem[] = [];
    const coachMatches: SearchItem[] = [];
    const courseMatches: SearchItem[] = [];

    for (const athlete of allAthletes) {
      const directMatch = terms.every((t) => athlete.searchKey.includes(t));
      if (directMatch) {
        const isCoachOnly = athlete.totalRuns === 0 && Boolean(athlete.coaching);
        if (isCoachOnly) {
          coachMatches.push({
            key: `coach-${athlete.slug}`,
            group: "Coaches",
            athlete,
            section: "coaches",
          });
        } else {
          playerMatches.push({
            key: `player-${athlete.slug}`,
            group: "Players",
            athlete,
            section: "players",
          });
        }
        continue;
      }

      if (norm.length >= 2) {
        let matchedCourseName: string | null = null;
        if (athlete.courseIds && athlete.courseIds.length > 0 && courseIndex.length > 0) {
          const hitId = athlete.courseIds.find((id) => {
            const cKey = courseIndex[id];
            return Boolean(cKey && terms.every((t) => cKey.includes(t)));
          });
          if (hitId !== undefined) {
            matchedCourseName = courseLabels[hitId] || courseIndex[hitId];
          }
        } else if (athlete.runs.length > 0) {
          const hitRun = athlete.runs.find((r) => {
            const cKey = normalizeForSearch(r.course);
            return terms.every((t) => cKey.includes(t));
          });
          if (hitRun) {
            matchedCourseName = hitRun.course;
          }
        } else if (
          athlete.courseSearchKey &&
          terms.every((t) => athlete.courseSearchKey!.includes(t))
        ) {
          matchedCourseName = deferredQuery.trim();
        }

        if (matchedCourseName) {
          courseMatches.push({
            key: `course-${athlete.slug}`,
            group: "Courses & Spots",
            athlete,
            section: "players",
            matchedCourse: matchedCourseName,
          });
        }
      }
    }

    const rankSort = (a: SearchItem, b: SearchItem) => {
      const aa = a.athlete!;
      const bb = b.athlete!;
      const aStarts = aa.name.toLowerCase().startsWith(norm) ? 1 : 0;
      const bStarts = bb.name.toLowerCase().startsWith(norm) ? 1 : 0;
      if (aStarts !== bStarts) return bStarts - aStarts;
      return (
        bb.totalRuns +
        getEarnedCoachCertCount(bb.coaching) * 100 +
        (bb.coaching?.total || 0) -
        (aa.totalRuns + getEarnedCoachCertCount(aa.coaching) * 100 + (aa.coaching?.total || 0))
      );
    };

    return [
      ...playerMatches.sort(rankSort).slice(0, 6),
      ...coachMatches.sort(rankSort).slice(0, 4),
      ...courseMatches.sort(rankSort).slice(0, 4),
    ];
  }, [
    allAthletes,
    bySlug,
    courseIndex,
    courseLabels,
    deferredQuery,
    handleClose,
    navigate,
    pinnedAthleteSlug,
    recentSearchSlugs,
    setSubmitModalOpen,
  ]);

  useEffect(() => {
    setActiveIndex(items.length > 0 ? 0 : -1);
  }, [deferredQuery, items.length, isOpen]);

  useEffect(() => {
    if (activeIndex >= 0 && optionRefs.current[activeIndex]) {
      optionRefs.current[activeIndex]?.scrollIntoView({ block: "nearest" });
    }
  }, [activeIndex]);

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
      setActiveIndex((prev) => (prev + 1) % items.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? items.length - 1 : prev - 1));
    } else if (e.key === "Enter" && activeIndex >= 0 && items[activeIndex]) {
      e.preventDefault();
      executeItem(items[activeIndex]);
    }
  };

  if (!isOpen) return null;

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

  return (
    <div
      className="fixed inset-0 z-[130] flex items-start justify-center pt-[8vh] sm:pt-[12vh] px-3 sm:px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Search APEX PARKOUR WORLD"
    >
      <div
        onClick={handleClose}
        className="apw-backdrop-in absolute inset-0 bg-black/65 backdrop-blur-sm"
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="apw-dialog-in relative w-full max-w-[560px] rounded-2xl border border-zinc-200 dark:border-white/12 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-2xl overflow-hidden flex flex-col max-h-[78dvh] outline-none"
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
                <div className="px-4 py-1.5 flex items-center justify-between">
                  <span className="font-display text-[10px] font-bold uppercase tracking-[0.16em] text-zinc-500 dark:text-zinc-400 inline-flex items-center gap-1.5">
                    {group === "Pinned" && <Pin className="w-3 h-3 text-zinc-900 dark:text-white" />}
                    {group === "Recent" && <Clock className="w-3 h-3" />}
                    {group}
                  </span>
                  {group === "Recent" && (
                    <button
                      type="button"
                      onClick={clearRecentSearches}
                      className="text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-white transition-colors cursor-pointer px-1.5 py-0.5"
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
                      const totalClips = getAthleteTotalClips(athlete);
                      const isCoachOnly = totalClips === 0 && Boolean(athlete.coaching);
                      const earnedBelts = getEarnedPlayerBelts(athlete);
                      const playerBadge = getHighestPlayerBelt(athlete);
                      const coachSummary = getCoachCertSummary(athlete.coaching);
                      const coachCertCount = coachSummary?.earnedCount || 0;
                      const coachHighestActive = coachSummary?.inProgress.reduce(
                        (best, cur) => (cur.value > best.value ? cur : best),
                        coachSummary.inProgress[0],
                      );

                      return (
                        <li key={item.key} role="presentation">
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
                            className={cn(
                              "w-full min-h-[52px] px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer",
                              isHighlighted
                                ? "bg-zinc-100 dark:bg-white/10"
                                : "hover:bg-zinc-50 dark:hover:bg-white/[0.05]",
                            )}
                          >
                            <div className="flex items-center gap-2 min-w-0 text-sm">
                              {athlete.flag && (
                                <span className="emoji-font text-base leading-none shrink-0">
                                  {athlete.flag.split(" ")[0]}
                                </span>
                              )}
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-semibold text-zinc-900 dark:text-white truncate">
                                    {athlete.name}
                                  </span>
                                  {earnedBelts.length > 0 && (
                                    <span className="inline-flex items-center gap-[0.3em] shrink-0">
                                      {earnedBelts.map((b) => (
                                        <span
                                          key={b.trackLabel}
                                          className="emoji-font text-xs leading-none"
                                          title={`${b.trackLabel}: ${b.config.label} (LVL ${b.level})`}
                                        >
                                          {b.config.emoji}
                                        </span>
                                      ))}
                                    </span>
                                  )}
                                  {athlete.foundations?.earned && (
                                    <span
                                      className="emoji-font text-xs leading-none shrink-0"
                                      title="Foundations earned"
                                      role="img"
                                      aria-label="Foundations earned"
                                    >
                                      ✅
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate flex items-center gap-1.5">
                                  {item.matchedCourse ? (
                                    <span className="text-zinc-700 dark:text-zinc-300 font-medium truncate">
                                      Course: {item.matchedCourse}
                                    </span>
                                  ) : (
                                    <>
                                      {playerBadge && (
                                        <span className={cn("font-semibold", playerBadge.config.textColor)}>
                                          {playerBadge.config.label}
                                        </span>
                                      )}
                                      {totalClips > 0 && (
                                        <span>
                                          {playerBadge ? "· " : ""}
                                          {totalClips} {totalClips === 1 ? "clip" : "clips"}
                                        </span>
                                      )}
                                      {athlete.coaching && (
                                        <span
                                          className={cn(
                                            coachCertCount > 0 && "font-medium text-sky-600 dark:text-sky-400",
                                          )}
                                        >
                                          {playerBadge || totalClips > 0 ? "· " : ""}
                                          {formatCoachCredentials(athlete.coaching, { compact: true })}
                                        </span>
                                      )}
                                      {athlete.countries[0] && (
                                        <span>· {athlete.countries[0]}</span>
                                      )}
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                            <span className="font-mono text-xs font-bold tabular-nums shrink-0 text-zinc-950 dark:text-white">
                              {isCoachOnly
                                ? coachCertCount > 0
                                  ? `${coachCertCount} ${coachCertCount === 1 ? "cert" : "certs"}`
                                  : coachHighestActive
                                    ? `${coachHighestActive.value}%`
                                    : "—"
                                : `${totalClips}`}
                            </span>
                          </button>
                        </li>
                      );
                    }

                    const ActionIcon = item.actionIcon || ArrowRight;
                    return (
                      <li key={item.key} role="presentation">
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
                            "w-full min-h-[48px] px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer",
                            isHighlighted
                              ? "bg-zinc-100 dark:bg-white/10"
                              : "hover:bg-zinc-50 dark:hover:bg-white/[0.05]",
                          )}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-white/[0.06] flex items-center justify-center text-zinc-700 dark:text-zinc-300 shrink-0">
                              <ActionIcon className="w-4 h-4" />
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
                          <ArrowRight className="w-4 h-4 text-zinc-400 shrink-0" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
          ) : (
            <div className="px-4 py-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
              No players, coaches, or courses match "{query.trim()}".
            </div>
          )}
        </div>

        {/* Keyboard Hint Footer */}
        <div className="hidden sm:flex items-center justify-between px-4 py-2 border-t border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-white/[0.02] text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
          <span>↑↓ Navigate · ↵ Open · Esc Close</span>
          <span>{shortcutLabel} or /</span>
        </div>
      </div>
    </div>
  );
};
