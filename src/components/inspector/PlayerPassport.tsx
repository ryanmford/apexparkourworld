import React, { Suspense, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { matchesMediaQuery } from "../../hooks/useMediaQuery";
import {
  cn,
  getAthleteTotalClips,
  getCoachCertSummary,
  isAthleteDetailsHydrated,
  normalizeForSearch,
} from "../../lib/apw-utils";
import { useAppStore } from "../../store/useAppStore";
import { useDataStore } from "../../store/useDataStore";
import { CompactPromoFooter } from "../common/CompactPromoFooter";
import { createResettableLazy } from "../../lib/lazy-with-retry";

const APWCompareDrawer = createResettableLazy(() =>
  import("./APWCompareDrawer").then((m) => ({ default: m.APWCompareDrawer })),
);
import { PassportHeader } from "./passport/PassportHeader";
import { PassportOverviewTab } from "./passport/PassportOverviewTab";
import { PassportMilestonesTab } from "./passport/PassportMilestonesTab";
import { PassportFoundationsTab } from "./passport/PassportFoundationsTab";
import { PassportCoachingTab } from "./passport/PassportCoachingTab";
import { PassportSettersTab } from "./passport/PassportSettersTab";
import {
  PassportRunsTab,
  RUNS_PAGE_SIZE,
  type ClipTrackFilter,
} from "./passport/PassportRunsTab";
import type { Athlete, ProfileSection, Track } from "../../types";

export interface LocationFilter {
  country?: string;
  city?: string;
  source?: "runs" | "sets";
}

type PassportTab = "overview" | "milestones" | "foundations" | "sets" | "coaching" | "clips";

interface PlayerPassportProps {
  athlete: Athlete;
  section?: ProfileSection;
  isDetailLoading?: boolean;
  detailError?: string | null;
  onRetryDetail?: () => void;
  onViewOnMap?: (params: {
    setterSlug?: string;
    spotId?: string;
    country?: string;
    city?: string;
    query?: string;
    track?: "speed" | "skill";
    cleared?: "cleared" | "uncleared";
    openQueue?: boolean;
  }) => void;
  onSelectAthlete: (athlete: Athlete, preferredSection?: ProfileSection) => void;
  onSwapComparison?: (nextPrimary: Athlete, nextOpponentSlug: string) => void;
}

export const PlayerPassport: React.FC<PlayerPassportProps> = ({
  athlete,
  section,
  isDetailLoading = false,
  detailError = null,
  onRetryDetail,
  onViewOnMap,
  onSelectAthlete,
  onSwapComparison,
}) => {
  const openVideo = useAppStore((s) => s.openVideo);
  const pinnedAthleteSlug = useAppStore((s) => s.pinnedAthleteSlug);
  const isCompareOpen = useAppStore((s) => s.isCompareOpen);
  const setIsCompareOpen = useAppStore((s) => s.setIsCompareOpen);
  const setCompareOpponentSlug = useAppStore((s) => s.setCompareOpponentSlug);

  const spots = useDataStore((s) => s.spots);
  const hasRuns = athlete.totalRuns > 0;
  const totalClips = getAthleteTotalClips(athlete);
  const hasClips = totalClips > 0 || athlete.runs.length > 0;
  const coaching = athlete.coaching;
  const setterStats = athlete.setterStats;
  const hasSets = Boolean(setterStats && setterStats.totalSets > 0);
  const hasMappedSpots = useMemo(() => {
    if (!hasSets) return false;
    return spots.some(
      (s) => s.leadSlugs.includes(athlete.slug) || s.assistSlugs.includes(athlete.slug),
    );
  }, [athlete.slug, hasSets, spots]);
  const coachSummary = useMemo(() => getCoachCertSummary(coaching), [coaching]);
  const foundations = athlete.foundations;
  const detailsPending = Boolean(
    isDetailLoading || (!isAthleteDetailsHydrated(athlete) && !detailError),
  );
  const preferCoachReadout = section === "coaches" && Boolean(coaching);
  const preferSetterReadout = section === "setters" && hasSets;

  const availableTabs = useMemo<Array<{ id: PassportTab; label: string }>>(() => {
    const list: Array<{ id: PassportTab; label: string }> = [
      { id: "overview", label: "Overview" },
    ];
    if (athlete.audits.length > 0 || (hasRuns && (detailsPending || Boolean(detailError)))) {
      list.push({
        id: "milestones",
        label: athlete.audits.length > 0 ? `Milestones (${athlete.audits.length})` : "Milestones",
      });
    }
    if (foundations) {
      list.push({
        id: "foundations",
        label: `Foundations (${foundations.completedCount}/${foundations.totalCount})`,
      });
    }
    if (hasSets && setterStats) {
      list.push({
        id: "sets",
        label: `Sets (${setterStats.totalSets})`,
      });
    }
    if (coaching) {
      const earnedCount = coachSummary?.earnedCount || 0;
      list.push({
        id: "coaching",
        label: earnedCount > 0 ? `Coaching (${earnedCount})` : "Coaching",
      });
    }
    if (hasClips) {
      list.push({ id: "clips", label: `Clips (${totalClips})` });
    }
    return list;
  }, [
    athlete.audits.length,
    coaching,
    coachSummary?.earnedCount,
    detailError,
    detailsPending,
    foundations,
    hasClips,
    hasRuns,
    hasSets,
    setterStats,
    totalClips,
  ]);

  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [, startTransition] = useTransition();
  const [runQuery, setRunQuery] = useState("");
  const [setsLocationQuery, setSetsLocationQuery] = useState("");
  const [locationFilter, setLocationFilter] = useState<LocationFilter | null>(null);
  const [proofOnly, setProofOnly] = useState(false);
  const [visibleRunsCount, setVisibleRunsCount] = useState(RUNS_PAGE_SIZE);
  const tablistRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const lastScrolledAthleteRef = useRef<string>(athlete.slug);

  const urlCompareSlug = searchParams.get("compare");

  // Hydrate shareable ?compare=<slug> (or ?compare=open) deep link
  useEffect(() => {
    if (!urlCompareSlug) return;
    const normalizedCompare = urlCompareSlug.trim().toLowerCase();
    if (normalizedCompare === "open") {
      setCompareOpponentSlug(null);
      setIsCompareOpen(true);
    } else if (normalizedCompare !== athlete.slug) {
      setCompareOpponentSlug(normalizedCompare);
      setIsCompareOpen(true);
    }
  }, [urlCompareSlug, athlete.slug, setCompareOpponentSlug, setIsCompareOpen]);

  // Reset run tab local filters when switching athletes
  useEffect(() => {
    setRunQuery("");
    setSetsLocationQuery("");
    setLocationFilter(null);
    setProofOnly(false);
    setVisibleRunsCount(RUNS_PAGE_SIZE);
  }, [athlete.slug]);

  const defaultTab: PassportTab = preferSetterReadout ? "sets" : "overview";
  const rawTabParam = searchParams.get("tab");
  const normalizedTab = (rawTabParam === "runs" ? "clips" : rawTabParam) as PassportTab | null;
  const currentTab: PassportTab =
    normalizedTab && availableTabs.some((t) => t.id === normalizedTab) ? normalizedTab : defaultTab;
  const [uiTab, setUiTab] = useState<PassportTab>(currentTab);

  useEffect(() => {
    setUiTab(currentTab);
  }, [currentTab]);

  const activeUiTab: PassportTab = availableTabs.some((t) => t.id === uiTab) ? uiTab : currentTab;

  // Keep the active tab comfortably visible along the X axis without ever scrolling vertically
  useEffect(() => {
    const container = tablistRef.current;
    const btn = tabRefs.current[activeUiTab];
    const switchedAthlete = lastScrolledAthleteRef.current !== athlete.slug;
    lastScrolledAthleteRef.current = athlete.slug;
    if (!container || !btn) return;
    if (container.scrollWidth <= container.clientWidth) return;

    const cRect = container.getBoundingClientRect();
    const bRect = btn.getBoundingClientRect();
    if (cRect.width <= 0) return;

    const btnCenterInScroll = bRect.left - cRect.left + container.scrollLeft + bRect.width / 2;
    const targetLeft = btnCenterInScroll - cRect.width / 2;
    const maxScrollLeft = Math.max(0, container.scrollWidth - container.clientWidth);
    const clampedLeft = Math.max(0, Math.min(targetLeft, maxScrollLeft));
    if (Math.abs(container.scrollLeft - clampedLeft) < 1) return;

    const reduced =
      switchedAthlete || matchesMediaQuery("(prefers-reduced-motion: reduce)");
    container.scrollTo({
      left: clampedLeft,
      behavior: reduced ? "auto" : "smooth",
    });
  }, [activeUiTab, athlete.slug, availableTabs.length]);

  const rawTrack = searchParams.get("track");
  const normalizedTrack = rawTrack === "style" ? "free" : rawTrack;
  const runTrackFilter: ClipTrackFilter =
    normalizedTrack === "speed" ||
    normalizedTrack === "skill" ||
    normalizedTrack === "free" ||
    normalizedTrack === "foundations"
      ? normalizedTrack
      : "all";

  const setActiveTab = (tab: PassportTab) => {
    setUiTab(tab);
    startTransition(() => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (tab === defaultTab) {
            next.delete("tab");
          } else {
            next.set("tab", tab);
          }
          if (tab !== "clips") {
            next.delete("track");
          }
          return next;
        },
        { replace: true, preventScrollReset: true, state: location.state },
      );
    });
  };

  const handleTabKeyDown = (e: React.KeyboardEvent, index: number) => {
    if (availableTabs.length <= 1) return;
    let nextIndex = -1;
    if (e.key === "ArrowRight") {
      nextIndex = (index + 1) % availableTabs.length;
    } else if (e.key === "ArrowLeft") {
      nextIndex = (index - 1 + availableTabs.length) % availableTabs.length;
    } else if (e.key === "Home") {
      nextIndex = 0;
    } else if (e.key === "End") {
      nextIndex = availableTabs.length - 1;
    }
    if (nextIndex >= 0) {
      e.preventDefault();
      const nextTab = availableTabs[nextIndex];
      setActiveTab(nextTab.id);
      tabRefs.current[nextTab.id]?.focus();
    }
  };

  const setRunTrackFilter = (track: ClipTrackFilter) => {
    setVisibleRunsCount(RUNS_PAGE_SIZE);
    startTransition(() => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (track === "all") {
            next.delete("track");
          } else {
            next.set("track", track);
          }
          return next;
        },
        { replace: true, preventScrollReset: true, state: location.state },
      );
    });
  };

  const handleInspectTrack = (track: Track) => {
    if (!hasClips) return;
    setUiTab("clips");
    setLocationFilter(null);
    setRunQuery("");
    setProofOnly(false);
    setVisibleRunsCount(RUNS_PAGE_SIZE);
    startTransition(() => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set("tab", "clips");
          next.set("track", track);
          return next;
        },
        { replace: true, preventScrollReset: true, state: location.state },
      );
    });
  };

  const handleInspectMonth = (monthKey: string) => {
    if (!hasClips) return;
    setUiTab("clips");
    setLocationFilter(null);
    setRunQuery(monthKey);
    setProofOnly(false);
    setVisibleRunsCount(RUNS_PAGE_SIZE);
    startTransition(() => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set("tab", "clips");
          next.delete("track");
          return next;
        },
        { replace: true, preventScrollReset: true, state: location.state },
      );
    });
  };

  const handleInspectLocation = (filter: LocationFilter) => {
    if (filter.source === "sets" || !hasClips) {
      if (hasSets) {
        const normCountry = filter.country ? normalizeForSearch(filter.country) : "";
        const normCity = filter.city ? normalizeForSearch(filter.city) : "";
        const hasMatchingMappedSpot =
          hasMappedSpots &&
          spots.some((s) => {
            const isSetter =
              s.leadSlugs.includes(athlete.slug) || s.assistSlugs.includes(athlete.slug);
            if (!isSetter) return false;
            if (normCountry && normalizeForSearch(s.country) !== normCountry) return false;
            if (normCity && normalizeForSearch(s.city) !== normCity) return false;
            return true;
          });
        if (hasMatchingMappedSpot && onViewOnMap) {
          onViewOnMap({
            setterSlug: athlete.slug,
            country: filter.country,
            city: filter.city,
          });
        } else {
          setSetsLocationQuery(filter.city || filter.country || "");
          setActiveTab("sets");
        }
      }
      return;
    }
    setUiTab("clips");
    setLocationFilter({ country: filter.country, city: filter.city });
    setRunQuery("");
    setProofOnly(false);
    setVisibleRunsCount(RUNS_PAGE_SIZE);
    startTransition(() => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set("tab", "clips");
          next.delete("track");
          return next;
        },
        { replace: true, preventScrollReset: true, state: location.state },
      );
    });
  };

  return (
    <div className="space-y-6">
      <PassportHeader
        athlete={athlete}
        coachSummary={coachSummary}
        hasRuns={hasRuns}
        hasMappedSpots={hasMappedSpots}
        preferCoachReadout={preferCoachReadout}
        preferSetterReadout={preferSetterReadout}
        onSelectTab={(tab) => setActiveTab(tab)}
        onInspectTrack={hasClips ? handleInspectTrack : undefined}
        onViewOnMap={onViewOnMap}
      />

      {/* Optional Lazy Compare Drawer */}
      {(isCompareOpen || Boolean(urlCompareSlug)) && (
        <Suspense fallback={null}>
          <APWCompareDrawer
            athlete={athlete}
            section={section}
            onViewOnMap={onViewOnMap}
            onSwapComparison={onSwapComparison}
            onSelectOpponentProfile={(opp) => {
              setIsCompareOpen(false);
              onSelectAthlete(
                opp,
                section === "coaches" && opp.coaching
                  ? "coaches"
                  : section === "setters" && opp.setterStats
                    ? "setters"
                    : undefined,
              );
            }}
          />
        </Suspense>
      )}

      {/* WAI-ARIA Tabs */}
      {availableTabs.length > 1 && (
        <div
          ref={tablistRef}
          role="tablist"
          aria-label="Profile sections"
          className="flex items-center gap-1 overflow-x-auto overflow-y-hidden overscroll-x-contain no-scrollbar border-b border-zinc-200 dark:border-white/10"
        >
          {availableTabs.map((tab, idx) => {
            const isSelected = activeUiTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(node) => {
                  tabRefs.current[tab.id] = node;
                }}
                id={`tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-controls={`tabpanel-${tab.id}`}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={cn(
                  "min-h-[44px] px-3.5 py-2 border-b-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:-outline-offset-2",
                  isSelected
                    ? "border-zinc-950 dark:border-white text-zinc-950 dark:text-white"
                    : "border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      <div
        role="tabpanel"
        id={`tabpanel-${activeUiTab}`}
        aria-labelledby={availableTabs.length > 1 ? `tab-${activeUiTab}` : undefined}
      >
        {activeUiTab === "overview" && (
          <PassportOverviewTab
            athlete={athlete}
            coachSummary={coachSummary}
            hasRuns={hasRuns}
            hasMappedSpots={hasMappedSpots}
            isPinned={pinnedAthleteSlug === athlete.slug}
            detailsPending={detailsPending}
            detailError={detailError}
            onRetryDetail={onRetryDetail}
            onSelectTab={(tab) => setActiveTab(tab)}
            onInspectTrack={handleInspectTrack}
            onInspectMonth={hasClips ? handleInspectMonth : undefined}
            onInspectLocation={handleInspectLocation}
            onViewOnMap={onViewOnMap}
          />
        )}

        {activeUiTab === "milestones" && (
          <PassportMilestonesTab
            key={athlete.slug}
            athlete={athlete}
            detailsPending={detailsPending}
            detailError={detailError}
            onRetryDetail={onRetryDetail}
            onOpenVideo={openVideo}
          />
        )}

        {activeUiTab === "foundations" && foundations && (
          <PassportFoundationsTab
            athlete={athlete}
            detailsPending={detailsPending}
            detailError={detailError}
            onRetryDetail={onRetryDetail}
            onOpenVideo={openVideo}
          />
        )}

        {activeUiTab === "sets" && hasSets && (
          <PassportSettersTab
            athlete={athlete}
            initialQuery={setsLocationQuery}
            detailsPending={detailsPending}
            detailError={detailError}
            onRetryDetail={onRetryDetail}
            onOpenVideo={openVideo}
            onViewOnMap={onViewOnMap}
          />
        )}

        {activeUiTab === "coaching" && coachSummary && (
          <PassportCoachingTab
            coachSummary={coachSummary}
            athleteName={athlete.name}
            isPinned={pinnedAthleteSlug === athlete.slug}
          />
        )}

        {activeUiTab === "clips" && hasClips && (
          <PassportRunsTab
            athlete={athlete}
            detailsPending={detailsPending}
            detailError={detailError}
            onRetryDetail={onRetryDetail}
            runTrackFilter={runTrackFilter}
            runQuery={runQuery}
            locationFilter={locationFilter}
            proofOnly={proofOnly}
            visibleRunsCount={visibleRunsCount}
            onTrackFilterChange={setRunTrackFilter}
            onRunQueryChange={(next) => {
              setRunQuery(next);
              setVisibleRunsCount(RUNS_PAGE_SIZE);
            }}
            onClearLocationFilter={() => {
              setLocationFilter(null);
              setVisibleRunsCount(RUNS_PAGE_SIZE);
            }}
            onToggleProofOnly={() => {
              setProofOnly((v) => !v);
              setVisibleRunsCount(RUNS_PAGE_SIZE);
            }}
            onShowMore={() => setVisibleRunsCount((c) => c + RUNS_PAGE_SIZE)}
            onOpenVideo={openVideo}
          />
        )}
      </div>

      <CompactPromoFooter
        scope="player"
        entityKey={athlete.slug}
        isCertifiedSetter={hasSets}
        onSubmitClick={() =>
          useAppStore.getState().openSubmitModal({
            athleteName: pinnedAthleteSlug === athlete.slug ? athlete.name : undefined,
          })
        }
      />
    </div>
  );
};
