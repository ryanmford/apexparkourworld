import React, { useCallback, useEffect, useId, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowUpRight, Circle, Play, X } from "lucide-react";
import { fetchAthleteDetail } from "../../hooks/useAPWData";
import { hasActiveModalHistorySlot } from "../../hooks/useModalBehavior";
import { resolveAthleteLookup } from "../../lib/apw-meta";
import {
  FOUNDATIONS_REQUIRED_CLIPS,
  cleanFoundationsAssignmentTitle,
  cn,
  formatEntityFlags,
  isAthleteDetailsHydrated,
  isSafeHttpUrl,
  normalizeForSearch,
} from "../../lib/apw-utils";
import { preloadRouteChunk } from "../../lib/route-preload";
import { useAppStore, type VideoPlaylistItem } from "../../store/useAppStore";
import { useDataStore } from "../../store/useDataStore";
import type { CurriculumAssignment, FoundationsCatalogItem } from "../../types";
import { APWEmptyState } from "./APWEmptyState";
import { APWModalShell } from "./APWModalShell";
import { APWSearchInput } from "./APWSearchInput";
import { FoundationsMark } from "./LevelMark";

type FoundationsFilterMode = "all" | "remaining" | "verified" | "samples";

interface MergedFoundationsRow {
  number: number;
  title: string;
  completedCount: number;
  proofCount: number;
  sampleVideoUrl?: string;
  sampleAthleteSlug?: string;
  sampleAthleteName?: string;
  sampleAthleteFlag?: string;
  personal: CurriculumAssignment | null;
}

export const APWFoundationsModal: React.FC = () => {
  const titleId = useId();
  const navigate = useNavigate();
  const isOpen = useAppStore((s) => s.isFoundationsModalOpen);
  const setIsOpen = useAppStore((s) => s.setIsFoundationsModalOpen);
  const pinnedAthleteSlug = useAppStore((s) => s.pinnedAthleteSlug);
  const openVideo = useAppStore((s) => s.openVideo);
  const openSubmitModal = useAppStore((s) => s.openSubmitModal);

  const foundationsCatalog = useDataStore((s) => s.foundationsCatalog);
  const kpiStats = useDataStore((s) => s.kpiStats);
  const allAthletes = useDataStore((s) => s.allAthletes);
  const bySlug = useDataStore((s) => s.bySlug);
  const detailLoadingSlugs = useDataStore((s) => s.detailLoadingSlugs);

  const [query, setQuery] = useState("");
  const [filterMode, setFilterMode] = useState<FoundationsFilterMode>("all");

  const handleClose = useCallback(() => {
    setIsOpen(false);
  }, [setIsOpen]);

  useEffect(() => {
    if (!isOpen) {
      setQuery("");
      setFilterMode("all");
    }
  }, [isOpen]);

  const pinnedAthlete = useMemo(
    () =>
      pinnedAthleteSlug
        ? resolveAthleteLookup(pinnedAthleteSlug, allAthletes, bySlug)
        : null,
    [pinnedAthleteSlug, allAthletes, bySlug],
  );

  // Hydrate pinned athlete's personal Foundations assignments when opening
  useEffect(() => {
    if (!isOpen || !pinnedAthlete) return;
    if (!isAthleteDetailsHydrated(pinnedAthlete) && !detailLoadingSlugs[pinnedAthlete.slug]) {
      void fetchAthleteDetail(pinnedAthlete.slug, false);
    }
  }, [isOpen, pinnedAthlete, detailLoadingSlugs]);

  // Fallback for offline/worker snapshots without pre-aggregated catalog: hydrate one Foundations earner
  useEffect(() => {
    if (!isOpen || foundationsCatalog.length > 0 || allAthletes.length === 0) return;
    const candidate =
      (pinnedAthlete && (pinnedAthlete.foundations?.totalCount ?? 0) >= FOUNDATIONS_REQUIRED_CLIPS
        ? pinnedAthlete
        : null) ||
      allAthletes.find((a) => a.foundations?.earned) ||
      allAthletes.find((a) => (a.foundations?.completedCount ?? 0) > 0);
    if (candidate && !isAthleteDetailsHydrated(candidate) && !detailLoadingSlugs[candidate.slug]) {
      void fetchAthleteDetail(candidate.slug, false);
    }
  }, [isOpen, foundationsCatalog.length, allAthletes, pinnedAthlete, detailLoadingSlugs]);

  const rows = useMemo<MergedFoundationsRow[]>(() => {
    if (!isOpen) return [];
    const catalogByNum = new Map<number, FoundationsCatalogItem>();
    for (const item of foundationsCatalog) {
      if (item.number >= 1) {
        catalogByNum.set(item.number, item);
      }
    }

    const personalByNum = new Map<number, CurriculumAssignment>();
    const personalAssignments = pinnedAthlete?.foundations?.assignments || [];
    for (const item of personalAssignments) {
      if (item.number >= 1) {
        personalByNum.set(item.number, item);
      }
    }

    const maxNum = Math.max(
      FOUNDATIONS_REQUIRED_CLIPS,
      ...Array.from(catalogByNum.keys()),
      ...Array.from(personalByNum.keys()),
    );

    const merged: MergedFoundationsRow[] = [];
    for (let num = 1; num <= maxNum; num++) {
      const cat = catalogByNum.get(num);
      const personal = personalByNum.get(num) || null;
      const rawTitle = cat?.title || personal?.title || `Assignment ${num}`;
      const cleanedTitle = cleanFoundationsAssignmentTitle(rawTitle, num) || `Assignment ${num}`;
      merged.push({
        number: num,
        title: cleanedTitle,
        completedCount: cat?.completedCount ?? 0,
        proofCount: cat?.proofCount ?? 0,
        sampleVideoUrl: isSafeHttpUrl(cat?.sampleVideoUrl) ? cat?.sampleVideoUrl : undefined,
        sampleAthleteSlug: cat?.sampleAthleteSlug,
        sampleAthleteName: cat?.sampleAthleteName,
        sampleAthleteFlag: cat?.sampleAthleteFlag,
        personal,
      });
    }
    return merged;
  }, [isOpen, foundationsCatalog, pinnedAthlete]);

  const hasPersonalAssignments = Boolean(
    pinnedAthlete && (pinnedAthlete.foundations?.assignments?.length ?? 0) > 0,
  );
  const isPinnedDetailLoading = Boolean(
    pinnedAthlete && !hasPersonalAssignments && detailLoadingSlugs[pinnedAthlete.slug],
  );

  const personalVerifiedCount = useMemo(() => {
    if (!pinnedAthlete) return 0;
    if (hasPersonalAssignments) {
      return rows.filter((r) => r.personal?.completed).length;
    }
    return pinnedAthlete.foundations?.completedCount ?? 0;
  }, [pinnedAthlete, hasPersonalAssignments, rows]);

  const remainingCount = useMemo(
    () => (hasPersonalAssignments ? rows.filter((r) => !r.personal?.completed).length : 0),
    [hasPersonalAssignments, rows],
  );

  const sampleClipCount = useMemo(
    () => rows.filter((r) => Boolean(r.sampleVideoUrl || isSafeHttpUrl(r.personal?.videoUrl))).length,
    [rows],
  );

  const filteredRows = useMemo(() => {
    const norm = normalizeForSearch(query);
    const terms = norm ? norm.split(/\s+/).filter(Boolean) : [];
    return rows.filter((row) => {
      if (filterMode === "remaining" && hasPersonalAssignments && row.personal?.completed) {
        return false;
      }
      if (filterMode === "verified" && hasPersonalAssignments && !row.personal?.completed) {
        return false;
      }
      if (
        filterMode === "samples" &&
        !row.sampleVideoUrl &&
        !isSafeHttpUrl(row.personal?.videoUrl)
      ) {
        return false;
      }
      if (terms.length > 0) {
        const hay = normalizeForSearch(
          `${row.number} #${row.number} ${row.title} ${row.sampleAthleteName || ""}`,
        );
        if (!terms.every((t) => hay.includes(t))) return false;
      }
      return true;
    });
  }, [rows, query, filterMode, hasPersonalAssignments]);

  const modalPlaylist = useMemo<VideoPlaylistItem[]>(() => {
    const items: VideoPlaylistItem[] = [];
    for (const row of filteredRows) {
      const personalVideoUrl = isSafeHttpUrl(row.personal?.videoUrl)
        ? row.personal?.videoUrl
        : undefined;
      const activeProofUrl = personalVideoUrl || row.sampleVideoUrl;
      if (!activeProofUrl) continue;
      const isOwnClip = Boolean(personalVideoUrl);
      const proofTitle = isOwnClip
        ? `${pinnedAthlete?.name || "Verified"} — #${row.number} ${row.title}`
        : `${row.sampleAthleteName ? `${row.sampleAthleteName} — ` : ""}#${row.number} ${row.title}`;
      items.push({
        url: activeProofUrl,
        title: proofTitle,
        subtitle: `#${row.number}`,
        badge: `#${row.number}`,
      });
    }
    return items;
  }, [filteredRows, pinnedAthlete?.name]);

  const totalBadgeEarners = kpiStats?.totalFoundationsEarned ?? 0;
  const personalEarned = Boolean(
    pinnedAthlete?.foundations?.earned ||
      (personalVerifiedCount >= FOUNDATIONS_REQUIRED_CLIPS && rows.length > 0),
  );
  const progressPct = Math.min(
    100,
    Math.round((personalVerifiedCount / FOUNDATIONS_REQUIRED_CLIPS) * 100),
  );

  const handleViewEarners = () => {
    const shouldReplaceModalSlot = hasActiveModalHistorySlot();
    handleClose();
    navigate("/players?level=foundations", { replace: shouldReplaceModalSlot });
  };

  return (
    <APWModalShell
      isOpen={isOpen}
      onClose={handleClose}
      ariaLabel="Foundations Curriculum"
      ariaLabelledBy={titleId}
      maxWidthClass="max-w-2xl"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 py-3.5 border-b border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950">
        <div className="flex items-center gap-2.5 min-w-0">
          <FoundationsMark size="md" />
          <div className="min-w-0">
            <h2
              id={titleId}
              className="font-display text-base sm:text-lg font-bold tracking-tight text-zinc-950 dark:text-white truncate"
            >
              Foundations Curriculum
            </h2>
            <p className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
              {FOUNDATIONS_REQUIRED_CLIPS} beginner parkour assignments
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close Foundations curriculum"
          className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="p-4 sm:p-6 space-y-4">
        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.05] dark:bg-emerald-500/[0.07] p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <p className="text-xs sm:text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
              Complete all {FOUNDATIONS_REQUIRED_CLIPS} assignments with verified video proof to earn the{" "}
              <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                Foundations Badge
              </span>
              .
            </p>
            {totalBadgeEarners > 0 && (
              <button
                type="button"
                onClick={handleViewEarners}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3 rounded-xl border border-emerald-600/30 dark:border-emerald-400/30 bg-white/80 dark:bg-zinc-900/80 hover:bg-emerald-600 hover:text-white dark:hover:bg-emerald-400 dark:hover:text-zinc-950 text-xs font-semibold text-emerald-800 dark:text-emerald-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span className="font-mono tabular-nums">{totalBadgeEarners}</span>
                <span>earners</span>
                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {pinnedAthlete && (
            <div className="pt-2.5 border-t border-emerald-500/20 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate">
                  {pinnedAthlete.flag ? `${formatEntityFlags(pinnedAthlete.flag)} ` : ""}
                  {pinnedAthlete.name}
                  {isPinnedDetailLoading ? " · syncing..." : ""}
                </span>
                <span
                  className={cn(
                    "font-mono font-bold tabular-nums shrink-0",
                    personalEarned
                      ? "text-emerald-700 dark:text-emerald-300"
                      : "text-zinc-700 dark:text-zinc-300",
                  )}
                >
                  {personalEarned
                    ? `Earned (${personalVerifiedCount}/${FOUNDATIONS_REQUIRED_CLIPS})`
                    : `${personalVerifiedCount}/${FOUNDATIONS_REQUIRED_CLIPS} verified`}
                </span>
              </div>
              <div
                className="flex items-center gap-0.5 h-1.5 w-full"
                role="progressbar"
                aria-valuenow={personalVerifiedCount}
                aria-valuemin={0}
                aria-valuemax={FOUNDATIONS_REQUIRED_CLIPS}
                aria-label={`${pinnedAthlete.name} Foundations progress (${progressPct}%)`}
              >
                {Array.from({ length: FOUNDATIONS_REQUIRED_CLIPS }, (_, idx) => (
                  <span
                    key={idx}
                    className={cn(
                      "flex-1 h-full rounded-full transition-colors",
                      idx < personalVerifiedCount
                        ? "bg-emerald-500"
                        : "bg-zinc-200/90 dark:bg-white/10",
                    )}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-2.5">
          <APWSearchInput
            value={query}
            onValueChange={setQuery}
            placeholder="search assignments..."
            aria-label="Search Foundations assignments"
          />

          <div
            className="flex items-center gap-1.5 overflow-x-auto overflow-y-hidden overscroll-x-contain no-scrollbar pb-0.5"
            role="group"
            aria-label="Filter Foundations assignments"
          >
            {(
              [
                { id: "all" as const, label: `All (${rows.length})`, show: true },
                {
                  id: "remaining" as const,
                  label: `Remaining (${remainingCount})`,
                  show: hasPersonalAssignments,
                },
                {
                  id: "verified" as const,
                  label: `Verified (${personalVerifiedCount})`,
                  show: hasPersonalAssignments,
                },
                {
                  id: "samples" as const,
                  label: `With Proof (${sampleClipCount})`,
                  show: sampleClipCount > 0,
                },
              ] as const
            )
              .filter((tab) => tab.show)
              .map((tab) => {
                const active = filterMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFilterMode(tab.id)}
                    className={cn(
                      "min-h-[44px] sm:min-h-[34px] px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0",
                      active
                        ? "border-zinc-900 dark:border-white bg-zinc-950 text-white dark:bg-white dark:text-zinc-950"
                        : "border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/70 text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white",
                    )}
                  >
                    {tab.label}
                  </button>
                );
              })}
          </div>
        </div>

        {filteredRows.length === 0 ? (
          <APWEmptyState
            title="No matching assignments"
            description="Clear your search or switch filter tabs to view all 24 Foundations assignments."
            actionLabel="Show all assignments"
            onAction={() => {
              setQuery("");
              setFilterMode("all");
            }}
          />
        ) : (
          <ul className="divide-y divide-zinc-200/80 dark:divide-white/[0.07] rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50/60 dark:bg-zinc-900/40 overflow-hidden">
            {filteredRows.map((row) => {
              const personalVerified = Boolean(row.personal?.completed);
              const personalVideoUrl = isSafeHttpUrl(row.personal?.videoUrl)
                ? row.personal?.videoUrl
                : undefined;
              const activeProofUrl = personalVideoUrl || row.sampleVideoUrl;
              const isOwnClip = Boolean(personalVideoUrl);
              const proofTitle = isOwnClip
                ? `${pinnedAthlete?.name || "Verified"} — #${row.number} ${row.title}`
                : `${row.sampleAthleteName ? `${row.sampleAthleteName} — ` : ""}#${row.number} ${row.title}`;

              return (
                <li
                  key={row.number}
                  className="px-3.5 sm:px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="pt-0.5 shrink-0 flex items-center gap-1.5">
                      {personalVerified ? (
                        <FoundationsMark size="sm" decorative={false} />
                      ) : hasPersonalAssignments ? (
                        <Circle
                          className="w-4 h-4 text-zinc-400 dark:text-zinc-600"
                          aria-hidden="true"
                        />
                      ) : null}
                      <span className="font-mono text-xs font-bold tabular-nums text-zinc-500 dark:text-zinc-400 w-6">
                        #{String(row.number).padStart(2, "0")}
                      </span>
                    </div>

                    <div className="min-w-0 space-y-0.5">
                      <div
                        className={cn(
                          "text-xs sm:text-sm leading-snug break-words",
                          personalVerified
                            ? "font-semibold text-zinc-950 dark:text-white"
                            : "font-medium text-zinc-800 dark:text-zinc-200",
                        )}
                      >
                        {row.title}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                        {row.completedCount > 0 && (
                          <span>
                            {row.completedCount} {row.completedCount === 1 ? "athlete" : "athletes"} verified
                          </span>
                        )}
                        {row.personal?.checkedWithoutProof && !personalVerified && (
                          <span className="text-amber-600 dark:text-amber-400 font-sans font-medium">
                            Needs video link
                          </span>
                        )}
                        {personalVerified && row.personal?.date && (
                          <span className="text-emerald-700 dark:text-emerald-400">
                            Verified {row.personal.date}
                          </span>
                        )}
                        {!isOwnClip && row.sampleVideoUrl && row.sampleAthleteName && (
                          <span className="font-sans truncate max-w-[200px]">
                            Sample:{" "}
                            {row.sampleAthleteFlag
                              ? `${formatEntityFlags(row.sampleAthleteFlag)} `
                              : ""}
                            {row.sampleAthleteName}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {activeProofUrl && (
                      <button
                        type="button"
                        onMouseEnter={() => preloadRouteChunk("video")}
                        onFocus={() => preloadRouteChunk("video")}
                        onClick={() => {
                          const idx = modalPlaylist.findIndex(
                            (p) => p.url === activeProofUrl && p.title === proofTitle,
                          );
                          openVideo(
                            activeProofUrl,
                            proofTitle,
                            modalPlaylist.length > 1 && idx >= 0
                              ? { playlist: modalPlaylist, initialIndex: idx }
                              : undefined,
                          );
                        }}
                        title={isOwnClip ? "Watch your verified clip" : `Watch sample proof clip`}
                        aria-label={
                          isOwnClip
                            ? `Watch your verified clip for assignment ${row.number}`
                            : `Watch sample proof clip for assignment ${row.number}`
                        }
                        className={cn(
                          "inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer",
                          isOwnClip
                            ? "border-emerald-500/35 bg-emerald-500/[0.08] hover:bg-emerald-500/[0.16] text-emerald-800 dark:text-emerald-300"
                            : "border-zinc-200 dark:border-white/12 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-white/10 text-zinc-700 dark:text-zinc-200",
                        )}
                      >
                        <Play className="w-3 h-3 fill-current shrink-0" aria-hidden="true" />
                        <span>{isOwnClip ? "Proof" : "Sample"}</span>
                      </button>
                    )}

                    {!personalVerified && (
                      <button
                        type="button"
                        onClick={() =>
                          openSubmitModal({
                            category: "foundations",
                            athleteName: pinnedAthlete?.name,
                            targetName: `#${row.number} — ${row.title}`,
                          })
                        }
                        title={`Verify assignment #${row.number}`}
                        className="min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-zinc-900 hover:bg-zinc-950 hover:text-white dark:hover:bg-white dark:hover:text-zinc-950 text-xs font-semibold text-zinc-800 dark:text-zinc-200 transition-colors cursor-pointer"
                      >
                        Verify
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </APWModalShell>
  );
};
