import React, { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { cn, getCoachCertSummary } from "../../lib/apw-utils";
import { useAppStore } from "../../store/useAppStore";
import { APWCompareDrawer } from "./APWCompareDrawer";
import { PassportHeader } from "./passport/PassportHeader";
import { PassportOverviewTab } from "./passport/PassportOverviewTab";
import { PassportMilestonesTab } from "./passport/PassportMilestonesTab";
import { PassportFoundationsTab } from "./passport/PassportFoundationsTab";
import { PassportCoachingTab } from "./passport/PassportCoachingTab";
import { PassportRunsTab, RUNS_PAGE_SIZE } from "./passport/PassportRunsTab";
import type { Athlete } from "../../types";

type PassportTab = "overview" | "milestones" | "foundations" | "coaching" | "runs";

interface PlayerPassportProps {
  athlete: Athlete;
  section?: "players" | "coaches";
  isDetailLoading?: boolean;
  onSelectAthlete: (athlete: Athlete) => void;
}

export const PlayerPassport: React.FC<PlayerPassportProps> = ({
  athlete,
  section,
  isDetailLoading = false,
  onSelectAthlete,
}) => {
  const openVideo = useAppStore((s) => s.openVideo);
  const isCompareOpen = useAppStore((s) => s.isCompareOpen);
  const setIsCompareOpen = useAppStore((s) => s.setIsCompareOpen);
  const setCompareOpponentSlug = useAppStore((s) => s.setCompareOpponentSlug);
  const pinnedAthleteSlug = useAppStore((s) => s.pinnedAthleteSlug);
  const setPinnedAthleteSlug = useAppStore((s) => s.setPinnedAthleteSlug);

  const hasRuns = athlete.totalRuns > 0;
  const coaching = athlete.coaching;
  const coachSummary = useMemo(() => getCoachCertSummary(coaching), [coaching]);
  const foundations = athlete.foundations;
  const detailsPending = Boolean(isDetailLoading || athlete.detailsLoaded === false);
  const isPinned = pinnedAthleteSlug === athlete.slug;
  const preferCoachReadout = section === "coaches" && Boolean(coaching);

  const availableTabs = useMemo<Array<{ id: PassportTab; label: string }>>(() => {
    const list: Array<{ id: PassportTab; label: string }> = [
      { id: "overview", label: "Overview" },
    ];
    if (athlete.audits.length > 0 || (hasRuns && detailsPending)) {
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
    if (coaching) {
      const earnedCount = coachSummary?.earnedCount || 0;
      list.push({
        id: "coaching",
        label: earnedCount > 0 ? `Coaching (${earnedCount})` : "Coaching",
      });
    }
    if (hasRuns) {
      list.push({ id: "runs", label: `Runs (${athlete.totalRuns})` });
    }
    return list;
  }, [
    athlete.audits.length,
    athlete.totalRuns,
    coaching,
    coachSummary?.earnedCount,
    detailsPending,
    foundations,
    hasRuns,
  ]);

  const [searchParams, setSearchParams] = useSearchParams();
  const [runQuery, setRunQuery] = useState("");
  const [proofOnly, setProofOnly] = useState(false);
  const [visibleRunsCount, setVisibleRunsCount] = useState(RUNS_PAGE_SIZE);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const urlCompareSlug = searchParams.get("compare");

  // Hydrate shareable ?compare=<slug> deep link
  useEffect(() => {
    if (urlCompareSlug && urlCompareSlug !== athlete.slug) {
      setCompareOpponentSlug(urlCompareSlug.toLowerCase());
      setIsCompareOpen(true);
    }
  }, [urlCompareSlug, athlete.slug, setCompareOpponentSlug, setIsCompareOpen]);

  // Reset run tab local filters when switching athletes
  useEffect(() => {
    setRunQuery("");
    setProofOnly(false);
    setVisibleRunsCount(RUNS_PAGE_SIZE);
  }, [athlete.slug]);

  const rawTab = searchParams.get("tab") as PassportTab | null;
  const currentTab: PassportTab =
    rawTab && availableTabs.some((t) => t.id === rawTab) ? rawTab : "overview";

  const rawTrack = searchParams.get("track");
  const runTrackFilter: "all" | "speed" | "skill" | "style" =
    rawTrack === "speed" || rawTrack === "skill" || rawTrack === "style" ? rawTrack : "all";

  const setActiveTab = (tab: PassportTab) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (tab === "overview") {
          next.delete("tab");
        } else {
          next.set("tab", tab);
        }
        if (tab !== "runs") {
          next.delete("track");
        }
        return next;
      },
      { replace: true },
    );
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

  const setRunTrackFilter = (track: "all" | "speed" | "skill" | "style") => {
    setVisibleRunsCount(RUNS_PAGE_SIZE);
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
      { replace: true },
    );
  };

  const handleInspectLocation = (locationQuery: string) => {
    if (!hasRuns) return;
    setRunQuery(locationQuery);
    setProofOnly(false);
    setVisibleRunsCount(RUNS_PAGE_SIZE);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("tab", "runs");
        next.delete("track");
        return next;
      },
      { replace: true },
    );
  };

  const toggleCompare = () => {
    if (isCompareOpen) {
      setIsCompareOpen(false);
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete("compare");
          return next;
        },
        { replace: true },
      );
    } else {
      setIsCompareOpen(true);
    }
  };

  return (
    <div className="space-y-6">
      <PassportHeader
        athlete={athlete}
        coachSummary={coachSummary}
        hasRuns={hasRuns}
        preferCoachReadout={preferCoachReadout}
        isCompareOpen={isCompareOpen}
        isPinned={isPinned}
        onToggleCompare={toggleCompare}
        onTogglePin={() => setPinnedAthleteSlug(isPinned ? null : athlete.slug)}
      />

      {/* Optional Compare Drawer */}
      <APWCompareDrawer
        athlete={athlete}
        onSelectOpponentProfile={(opp) => {
          setIsCompareOpen(false);
          onSelectAthlete(opp);
        }}
      />

      {/* WAI-ARIA Tabs */}
      {availableTabs.length > 1 && (
        <div
          role="tablist"
          aria-label="Profile sections"
          className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-1 border-b border-zinc-200 dark:border-white/10"
        >
          {availableTabs.map((tab, idx) => {
            const isSelected = currentTab === tab.id;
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
                  "min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-display font-bold uppercase tracking-wider whitespace-nowrap shrink-0 transition-colors cursor-pointer",
                  isSelected
                    ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-950"
                    : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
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
        id={`tabpanel-${currentTab}`}
        aria-labelledby={availableTabs.length > 1 ? `tab-${currentTab}` : undefined}
      >
        {currentTab === "overview" && (
          <PassportOverviewTab
            athlete={athlete}
            coachSummary={coachSummary}
            hasRuns={hasRuns}
            detailsPending={detailsPending}
            onSelectTab={(tab) => setActiveTab(tab)}
            onInspectLocation={handleInspectLocation}
          />
        )}

        {currentTab === "milestones" && (
          <PassportMilestonesTab
            key={athlete.slug}
            athlete={athlete}
            detailsPending={detailsPending}
            onOpenVideo={openVideo}
          />
        )}

        {currentTab === "foundations" && foundations && (
          <PassportFoundationsTab
            athlete={athlete}
            detailsPending={detailsPending}
            onOpenVideo={openVideo}
          />
        )}

        {currentTab === "coaching" && coachSummary && (
          <PassportCoachingTab coachSummary={coachSummary} />
        )}

        {currentTab === "runs" && hasRuns && (
          <PassportRunsTab
            athlete={athlete}
            detailsPending={detailsPending}
            runTrackFilter={runTrackFilter}
            runQuery={runQuery}
            proofOnly={proofOnly}
            visibleRunsCount={visibleRunsCount}
            onTrackFilterChange={setRunTrackFilter}
            onRunQueryChange={(next) => {
              setRunQuery(next);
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
    </div>
  );
};
