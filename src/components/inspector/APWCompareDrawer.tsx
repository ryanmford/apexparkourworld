import React, { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { ArrowRight, Check, Link2, Swords, X } from "lucide-react";
import { useDataStore } from "../../store/useDataStore";
import { useAppStore } from "../../store/useAppStore";
import {
  cn,
  copyTextWithFallback,
  getAthleteTotalClips,
  getCoachCertSummary,
  getEarnedCoachCertCount,
  getEarnedPlayerBelts,
  getLevelConfig,
  normalizeForSearch,
} from "../../lib/apw-utils";
import { APWSearchInput } from "../common/APWSearchInput";
import { BeltMark } from "../common/BeltMark";
import type { Athlete, ProfileSection } from "../../types";

interface APWCompareDrawerProps {
  athlete: Athlete;
  section?: ProfileSection;
  onSelectOpponentProfile: (opponent: Athlete) => void;
}

export const APWCompareDrawer: React.FC<APWCompareDrawerProps> = ({
  athlete,
  section,
  onSelectOpponentProfile,
}) => {
  const allAthletes = useDataStore((s) => s.allAthletes);
  const bySlug = useDataStore((s) => s.bySlug);
  const isOpen = useAppStore((s) => s.isCompareOpen);
  const setIsOpen = useAppStore((s) => s.setIsCompareOpen);
  const opponentSlug = useAppStore((s) => s.compareOpponentSlug);
  const setOpponentSlug = useAppStore((s) => s.setCompareOpponentSlug);
  const location = useLocation();
  const [, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const opponent =
    opponentSlug && opponentSlug !== athlete.slug ? bySlug[opponentSlug] : null;

  const updateCompareParam = (slug: string | null) => {
    setOpponentSlug(slug);
    setCopyState("idle");
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (!slug) {
          next.delete("compare");
        } else {
          next.set("compare", slug);
        }
        return next;
      },
      { replace: true, state: location.state },
    );
  };

  const handleClose = () => {
    setIsOpen(false);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("compare");
        return next;
      },
      { replace: true, state: location.state },
    );
  };

  const handleCopyMatchupLink = async () => {
    const ok = await copyTextWithFallback(window.location.href);
    setCopyState(ok ? "copied" : "failed");
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => setCopyState("idle"), 2000);
  };

  const isSetterContext =
    (section === "setters" && Boolean(athlete.setterStats && athlete.setterStats.totalSets > 0)) ||
    (athlete.totalRuns === 0 && Boolean(athlete.setterStats && athlete.setterStats.totalSets > 0));

  const candidates = useMemo(() => {
    const norm = normalizeForSearch(query);
    const pool = allAthletes.filter((a) => a.slug !== athlete.slug);
    if (!norm) {
      if (isSetterContext) {
        const setterPool = pool.filter((a) => a.setterStats && a.setterStats.totalSets > 0);
        const selfSets = athlete.setterStats?.totalSets || 0;
        return [...setterPool]
          .sort(
            (a, b) =>
              Math.abs((a.setterStats?.totalSets || 0) - selfSets) -
                Math.abs((b.setterStats?.totalSets || 0) - selfSets) ||
              (b.setterStats?.totalSets || 0) - (a.setterStats?.totalSets || 0),
          )
          .slice(0, 6);
      }
      // Suggest closest peers in total clips, coaching points, or courses set
      const selfScore =
        getAthleteTotalClips(athlete) +
        (athlete.coaching?.total || 0) +
        (athlete.setterStats?.totalSets || 0) * 5;
      return [...pool]
        .sort((a, b) => {
          const scoreA =
            getAthleteTotalClips(a) +
            (a.coaching?.total || 0) +
            (a.setterStats?.totalSets || 0) * 5;
          const scoreB =
            getAthleteTotalClips(b) +
            (b.coaching?.total || 0) +
            (b.setterStats?.totalSets || 0) * 5;
          return Math.abs(scoreA - selfScore) - Math.abs(scoreB - selfScore);
        })
        .slice(0, 6);
    }
    const terms = norm.split(/\s+/).filter(Boolean);
    return pool
      .filter(
        (a) =>
          terms.every((t) => a.searchKey.includes(t)) ||
          Boolean(a.setterSearchKey && terms.every((t) => a.setterSearchKey!.includes(t))) ||
          Boolean(a.coachSearchKey && terms.every((t) => a.coachSearchKey!.includes(t))),
      )
      .slice(0, 8);
  }, [allAthletes, athlete, isSetterContext, query]);

  if (!isOpen) return null;

  const athleteBelts = getEarnedPlayerBelts(athlete);
  const opponentBelts = opponent ? getEarnedPlayerBelts(opponent) : [];

  const foundationsDenom = Math.max(
    athlete.foundations?.totalCount || 0,
    opponent?.foundations?.totalCount || 0,
    26,
  );

  type CompareRow = {
    label: string;
    aVal: number;
    bVal: number;
    suffix?: string;
    scaleMax?: number;
    isLevel?: boolean;
    isCert?: boolean;
  };

  const hasAnyRuns = Boolean(opponent && (athlete.totalRuns > 0 || opponent.totalRuns > 0));
  const hasAnySets = Boolean(
    opponent &&
      ((athlete.setterStats?.totalSets || 0) > 0 || (opponent.setterStats?.totalSets || 0) > 0),
  );

  const playerRows: CompareRow[] =
    opponent && hasAnyRuns
      ? [
          { label: "Speed Level", aVal: athlete.speedLevel, bVal: opponent.speedLevel, isLevel: true },
          { label: "Skill Level", aVal: athlete.skillLevel, bVal: opponent.skillLevel, isLevel: true },
          ...(athlete.styleLevel > 0 || opponent.styleLevel > 0
            ? [{ label: "Style Level", aVal: athlete.styleLevel, bVal: opponent.styleLevel, isLevel: true }]
            : []),
          { label: "Total Runs", aVal: athlete.totalRuns, bVal: opponent.totalRuns },
          ...((athlete.foundations?.completedCount || 0) > 0 ||
          (opponent.foundations?.completedCount || 0) > 0
            ? [
                {
                  label: "Total Clips",
                  aVal: getAthleteTotalClips(athlete),
                  bVal: getAthleteTotalClips(opponent),
                },
              ]
            : []),
          { label: "Countries", aVal: athlete.uniqueCountries, bVal: opponent.uniqueCountries },
          { label: "Cities", aVal: athlete.uniqueCities, bVal: opponent.uniqueCities },
        ]
      : [];

  const setterRows: CompareRow[] =
    opponent && hasAnySets
      ? [
          {
            label: "Courses Set",
            aVal: athlete.setterStats?.totalSets || 0,
            bVal: opponent.setterStats?.totalSets || 0,
          },
          {
            label: "Lead Sets",
            aVal: athlete.setterStats?.leadSets || 0,
            bVal: opponent.setterStats?.leadSets || 0,
          },
          {
            label: "Speed Sets",
            aVal: athlete.setterStats?.speedSets || 0,
            bVal: opponent.setterStats?.speedSets || 0,
          },
          {
            label: "Skill Sets",
            aVal: athlete.setterStats?.skillSets || 0,
            bVal: opponent.setterStats?.skillSets || 0,
          },
          {
            label: "Cities Set",
            aVal: athlete.setterStats?.uniqueCities || 0,
            bVal: opponent.setterStats?.uniqueCities || 0,
          },
          {
            label: "Countries Set",
            aVal: athlete.setterStats?.uniqueCountries || 0,
            bVal: opponent.setterStats?.uniqueCountries || 0,
          },
        ]
      : [];

  const rows: CompareRow[] = opponent
    ? [
        ...(isSetterContext ? [...setterRows, ...playerRows] : [...playerRows, ...setterRows]),
        ...(athlete.coaching || opponent.coaching
          ? [
              {
                label: "Certs Earned",
                aVal: getEarnedCoachCertCount(athlete.coaching),
                bVal: getEarnedCoachCertCount(opponent.coaching),
                scaleMax: 4,
              },
              ...[
                {
                  label: "Coach LVL 1",
                  aVal: athlete.coaching?.l1 || 0,
                  bVal: opponent.coaching?.l1 || 0,
                },
                {
                  label: "Coach Strength",
                  aVal: athlete.coaching?.strength || 0,
                  bVal: opponent.coaching?.strength || 0,
                },
                {
                  label: "Coach Speed",
                  aVal: athlete.coaching?.speed || 0,
                  bVal: opponent.coaching?.speed || 0,
                },
                {
                  label: "Coach LVL 2",
                  aVal: athlete.coaching?.l2 || 0,
                  bVal: opponent.coaching?.l2 || 0,
                },
              ]
                .filter((row) => row.aVal > 0 || row.bVal > 0)
                .map((row) => ({ ...row, suffix: "%", scaleMax: 100, isCert: true })),
            ]
          : []),
        ...(athlete.foundations || opponent.foundations
          ? [
              {
                label: "Foundations Proofs",
                aVal: athlete.foundations?.completedCount || 0,
                bVal: opponent.foundations?.completedCount || 0,
                suffix: `/${foundationsDenom}`,
                scaleMax: foundationsDenom,
              },
            ]
          : []),
      ]
    : [];

  return (
    <div className="rounded-2xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-900/70 p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Swords className="w-4 h-4 text-zinc-600 dark:text-zinc-400" />
          <h3 className="font-display text-xs font-bold uppercase tracking-wider text-zinc-900 dark:text-white">
            Head-to-Head Comparison
          </h3>
        </div>
        <div className="flex items-center gap-1">
          {opponent && (
            <button
              type="button"
              onClick={handleCopyMatchupLink}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-2.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              {copyState === "copied" ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-emerald-600 dark:text-emerald-400">Copied</span>
                </>
              ) : copyState === "failed" ? (
                <span className="text-red-600 dark:text-red-400">Copy failed</span>
              ) : (
                <>
                  <Link2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Copy matchup link</span>
                  <span className="sm:hidden">Share</span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close comparison"
            className="min-w-[44px] min-h-[44px] -mr-2 rounded-full flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {!opponent ? (
        <div className="space-y-3">
          <APWSearchInput
            value={query}
            onValueChange={setQuery}
            placeholder="search an athlete, setter, or coach to compare..."
            aria-label="Search opponent to compare"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {candidates.map((cand) => {
              const candBelts = getEarnedPlayerBelts(cand);
              const candCoachSummary = getCoachCertSummary(cand.coaching);
              const candCertCount = candCoachSummary?.earnedCount || 0;
              const candHighestActive = candCoachSummary?.inProgress.reduce(
                (best, cur) => (cur.value > best.value ? cur : best),
                candCoachSummary.inProgress[0],
              );
              const candClips = getAthleteTotalClips(cand);
              const candSets = cand.setterStats?.totalSets || 0;
              const candMetricLabel =
                isSetterContext && candSets > 0
                  ? `${candSets} ${candSets === 1 ? "set" : "sets"}`
                  : cand.totalRuns > 0
                    ? `${cand.totalRuns} ${cand.totalRuns === 1 ? "run" : "runs"}`
                    : candClips > 0
                      ? `${candClips} ${candClips === 1 ? "clip" : "clips"}`
                      : candSets > 0 && !cand.coaching
                        ? `${candSets} ${candSets === 1 ? "set" : "sets"}`
                        : candCertCount > 0
                          ? `${candCertCount} ${candCertCount === 1 ? "cert" : "certs"}`
                          : candHighestActive
                            ? `${candHighestActive.value}%`
                            : candSets > 0
                              ? `${candSets} ${candSets === 1 ? "set" : "sets"}`
                              : "Coach";

              return (
                <button
                  key={cand.id}
                  type="button"
                  onClick={() => {
                    updateCompareParam(cand.slug);
                    setQuery("");
                  }}
                  className="flex items-center justify-between gap-2 min-h-[44px] px-3 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950 hover:border-zinc-400 dark:hover:border-white/25 text-left transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-[0.35em] text-xs sm:text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate min-w-0">
                    {cand.flag && (
                      <span className="emoji-font leading-none shrink-0">
                        {cand.flag.split(" ")[0]}
                      </span>
                    )}
                    <span className="truncate">{cand.name}</span>
                    {candBelts.length > 0 && (
                      <span className="inline-flex items-center gap-1 shrink-0">
                        {candBelts.map((b) => (
                          <BeltMark
                            key={b.trackLabel}
                            level={b.level}
                            size="xs"
                            title={`${b.trackLabel}: ${b.config.label} (LVL ${b.level})`}
                          />
                        ))}
                      </span>
                    )}
                  </span>
                  <span className="font-mono text-xs text-zinc-600 dark:text-zinc-400 tabular-nums shrink-0">
                    {candMetricLabel}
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
                <span className="inline-flex items-center gap-1 shrink-0">
                  {athleteBelts.map((b) => (
                    <BeltMark
                      key={b.trackLabel}
                      level={b.level}
                      size="xs"
                      title={`${b.trackLabel}: ${b.config.label} (LVL ${b.level})`}
                    />
                  ))}
                </span>
              )}
            </span>
            <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400 uppercase shrink-0">
              vs
            </span>
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                onClick={() => onSelectOpponentProfile(opponent)}
                className="min-h-[44px] px-1.5 font-bold text-zinc-950 dark:text-white hover:underline truncate inline-flex items-center gap-[0.35em] cursor-pointer"
              >
                <span className="truncate">{opponent.name}</span>
                {opponentBelts.length > 0 && (
                  <span className="inline-flex items-center gap-1 shrink-0">
                    {opponentBelts.map((b) => (
                      <BeltMark
                        key={b.trackLabel}
                        level={b.level}
                        size="xs"
                        title={`${b.trackLabel}: ${b.config.label} (LVL ${b.level})`}
                      />
                    ))}
                  </span>
                )}
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => updateCompareParam(null)}
                className="min-h-[44px] px-2 text-xs text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white underline shrink-0 cursor-pointer"
              >
                Change
              </button>
            </div>
          </div>

          <div className="divide-y divide-zinc-200/80 dark:divide-white/8">
            {rows.map((r) => {
              const aWins = r.aVal > r.bVal;
              const bWins = r.bVal > r.aVal;
              const delta = r.aVal - r.bVal;
              const maxVal = r.scaleMax ? Math.max(r.scaleMax, r.aVal, r.bVal) : Math.max(1, r.aVal, r.bVal);
              const aPct = Math.min(100, Math.round((r.aVal / maxVal) * 100));
              const bPct = Math.min(100, Math.round((r.bVal / maxVal) * 100));
              const aCfg = r.isLevel || r.isCert ? getLevelConfig(r.aVal) : null;
              const bCfg = r.isLevel || r.isCert ? getLevelConfig(r.bVal) : null;
              const aCertified = Boolean(r.isCert && r.aVal >= 100);
              const bCertified = Boolean(r.isCert && r.bVal >= 100);

              return (
                <div key={r.label} className="py-2.5 space-y-1.5">
                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                    <span
                      className={cn(
                        "inline-flex items-center gap-[0.35em] font-mono text-sm tabular-nums",
                        aCfg
                          ? cn(aCfg.textColor, aWins || aCertified ? "font-bold" : "font-medium opacity-85")
                          : aWins
                            ? "font-bold text-emerald-600 dark:text-emerald-400"
                            : "font-medium text-zinc-600 dark:text-zinc-400",
                      )}
                    >
                      {r.isLevel && aCfg && (
                        <BeltMark level={r.aVal} size="xs" title={aCfg.label} />
                      )}
                      {aCertified && (
                        <Check
                          className="w-3.5 h-3.5 stroke-[2.5] text-zinc-900 dark:text-white opacity-80 shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <span>
                        {r.isCert && r.aVal === 0
                          ? "—"
                          : aCertified
                            ? "Certified"
                            : `${r.aVal}${r.suffix || ""}`}
                      </span>
                    </span>

                    <div className="flex items-center gap-1.5 justify-center">
                      <span className="font-display text-[11px] font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400 text-center">
                        {r.label}
                      </span>
                      <span
                        className={cn(
                          "font-mono text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded",
                          delta > 0
                            ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-400"
                            : delta < 0
                              ? "bg-zinc-200/80 dark:bg-white/8 text-zinc-600 dark:text-zinc-400"
                              : "bg-zinc-200/60 dark:bg-white/5 text-zinc-500 dark:text-zinc-400",
                        )}
                      >
                        {delta > 0 ? `+${delta}` : delta === 0 ? "=" : `${delta}`}
                      </span>
                    </div>

                    <span
                      className={cn(
                        "inline-flex items-center justify-end gap-[0.35em] font-mono text-sm tabular-nums text-right",
                        bCfg
                          ? cn(bCfg.textColor, bWins || bCertified ? "font-bold" : "font-medium opacity-85")
                          : bWins
                            ? "font-bold text-emerald-600 dark:text-emerald-400"
                            : "font-medium text-zinc-600 dark:text-zinc-400",
                      )}
                    >
                      <span>
                        {r.isCert && r.bVal === 0
                          ? "—"
                          : bCertified
                            ? "Certified"
                            : `${r.bVal}${r.suffix || ""}`}
                      </span>
                      {bCertified && (
                        <Check
                          className="w-3.5 h-3.5 stroke-[2.5] text-zinc-900 dark:text-white opacity-80 shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      {r.isLevel && bCfg && (
                        <BeltMark level={r.bVal} size="xs" title={bCfg.label} />
                      )}
                    </span>
                  </div>

                  {/* Proportional head-to-head bars */}
                  <div className="grid grid-cols-2 gap-1.5" aria-hidden="true">
                    <div className="h-1.5 rounded-full bg-zinc-200/80 dark:bg-zinc-800 overflow-hidden flex justify-end">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all duration-300",
                          aWins ? "bg-emerald-500" : "bg-zinc-400 dark:bg-zinc-600",
                        )}
                        style={{ width: `${aPct}%` }}
                      />
                    </div>
                    <div className="h-1.5 rounded-full bg-zinc-200/80 dark:bg-zinc-800 overflow-hidden">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all duration-300",
                          bWins ? "bg-emerald-500" : "bg-zinc-400 dark:bg-zinc-600",
                        )}
                        style={{ width: `${bPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
