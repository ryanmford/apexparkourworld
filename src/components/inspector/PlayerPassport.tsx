import React, { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  ExternalLink,
  Play,
  Swords,
} from "lucide-react";
import {
  CONFIG,
  cn,
  getEarnedPlayerBelts,
  getHighestCoachBelt,
  getLevelConfig,
  getNextBeltTarget,
  getTrackTextColor,
} from "../../lib/apw-utils";
import { useAppStore } from "../../store/useAppStore";
import { APWActivityChart } from "./APWActivityChart";
import { APWCompareDrawer } from "./APWCompareDrawer";
import type { Athlete } from "../../types";

type PassportTab = "overview" | "milestones" | "foundations" | "coaching" | "runs";

interface PlayerPassportProps {
  athlete: Athlete;
  onSelectAthlete: (athlete: Athlete) => void;
}

export const PlayerPassport: React.FC<PlayerPassportProps> = ({
  athlete,
  onSelectAthlete,
}) => {
  const openVideo = useAppStore((s) => s.openVideo);
  const isCompareOpen = useAppStore((s) => s.isCompareOpen);
  const setIsCompareOpen = useAppStore((s) => s.setIsCompareOpen);

  const hasRuns = athlete.totalRuns > 0;
  const coaching = athlete.coaching;
  const foundations = athlete.foundations;

  const availableTabs = useMemo<Array<{ id: PassportTab; label: string }>>(() => {
    const list: Array<{ id: PassportTab; label: string }> = [
      { id: "overview", label: "Overview" },
    ];
    if (athlete.audits.length > 0) {
      list.push({ id: "milestones", label: `Milestones (${athlete.audits.length})` });
    }
    if (foundations) {
      list.push({
        id: "foundations",
        label: `Foundations (${foundations.completedCount}/${foundations.totalCount})`,
      });
    }
    if (coaching) {
      list.push({ id: "coaching", label: "Coaching" });
    }
    if (hasRuns) {
      list.push({ id: "runs", label: `Runs (${athlete.totalRuns})` });
    }
    return list;
  }, [athlete.audits.length, athlete.totalRuns, coaching, foundations, hasRuns]);

  const [searchParams, setSearchParams] = useSearchParams();
  const [expandedAudit, setExpandedAudit] = useState<string | null>(null);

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

  const setRunTrackFilter = (track: "all" | "speed" | "skill" | "style") => {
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

  const speedNext = getNextBeltTarget(athlete.speedLevel);
  const skillNext = getNextBeltTarget(athlete.skillLevel);
  const styleNext = getNextBeltTarget(athlete.styleLevel);
  const earnedPlayerBelts = getEarnedPlayerBelts(athlete);
  const coachHighest = getHighestCoachBelt(coaching);
  const activeRunTracks = [
    ...(athlete.speedRuns > 0 ? (["speed"] as const) : []),
    ...(athlete.skillRuns > 0 ? (["skill"] as const) : []),
    ...(athlete.styleRuns > 0 ? (["style"] as const) : []),
  ];

  const filteredRuns = useMemo(() => {
    const list =
      runTrackFilter === "all"
        ? athlete.runs
        : athlete.runs.filter((r) => r.track === runTrackFilter);
    return [...list].sort((a, b) => {
      const ta = a.date !== "?" ? new Date(a.date).getTime() || 0 : 0;
      const tb = b.date !== "?" ? new Date(b.date).getTime() || 0 : 0;
      return tb - ta;
    });
  }, [athlete.runs, runTrackFilter]);

  const sortedAudits = useMemo(() => {
    return [...athlete.audits].sort((a, b) => {
      const da = a.date !== "?" ? new Date(a.date).getTime() || 0 : 0;
      const db = b.date !== "?" ? new Date(b.date).getTime() || 0 : 0;
      if (da === db) return b.level - a.level;
      return db - da;
    });
  }, [athlete.audits]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-zinc-200 dark:border-white/10">
        <div className="space-y-2.5 min-w-0">
          <div className="flex items-center gap-[0.35em] flex-wrap text-2xl sm:text-3xl">
            {athlete.flag && (
              <span className="emoji-font text-2xl leading-none shrink-0">
                {athlete.flag.split(" ")[0]}
              </span>
            )}
            <h2 className="font-display font-bold tracking-tight text-zinc-950 dark:text-white leading-tight">
              {athlete.name}
            </h2>
            {earnedPlayerBelts.length > 0 && (
              <span className="inline-flex items-center gap-[0.35em] shrink-0">
                {earnedPlayerBelts.map((badge) => (
                  <span
                    key={badge.trackLabel}
                    className="emoji-font text-xl leading-none"
                    title={`${badge.trackLabel}: ${badge.config.label} (Lvl ${badge.level})`}
                  >
                    {badge.config.emoji}
                  </span>
                ))}
              </span>
            )}
          </div>

          {(() => {
            const metaItems: React.ReactNode[] = [];
            if (hasRuns) {
              metaItems.push(
                <span key="runs" className="font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                  {athlete.totalRuns} total runs
                </span>,
              );
            }
            if (athlete.uniqueCountries > 0) {
              metaItems.push(
                <span key="geo">
                  {athlete.uniqueCities} {athlete.uniqueCities === 1 ? "city" : "cities"},{" "}
                  {athlete.uniqueCountries}{" "}
                  {athlete.uniqueCountries === 1 ? "country" : "countries"}
                </span>,
              );
            }
            if (coaching) {
              metaItems.push(
                <span key="coach" className="font-mono tabular-nums">
                  Coach {coaching.total}/400
                </span>,
              );
            }
            if (athlete.foundations?.earned) {
              metaItems.push(
                <span
                  key="foundations"
                  className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400"
                >
                  <Award className="w-3.5 h-3.5" /> Foundations 26/26
                </span>,
              );
            }
            if (metaItems.length === 0) return null;
            return (
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
                {metaItems.map((node, i) => (
                  <React.Fragment key={i}>
                    {i > 0 && <span aria-hidden="true">·</span>}
                    {node}
                  </React.Fragment>
                ))}
              </div>
            );
          })()}

          {/* Quiet action links */}
          <div className="flex flex-wrap items-center gap-3 pt-0.5 text-xs">
            <button
              type="button"
              onClick={() => setIsCompareOpen(!isCompareOpen)}
              className={cn(
                "inline-flex items-center gap-1.5 font-medium transition-colors cursor-pointer",
                isCompareOpen
                  ? "text-zinc-950 dark:text-white underline underline-offset-4"
                  : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
              )}
            >
              <Swords className="w-3.5 h-3.5" />
              <span>{isCompareOpen ? "Hide compare" : "Compare"}</span>
            </button>

            {athlete.speedRuns > 0 && (
              <>
                <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">
                  ·
                </span>
                <a
                  href={`${CONFIG.LINKS.SPEED_RUN}/players/${athlete.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors"
                >
                  <span>Speed Run</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </>
            )}

            {athlete.skillRuns > 0 && (
              <>
                <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">
                  ·
                </span>
                <a
                  href={`${CONFIG.LINKS.SKILL_RUN}/players/${athlete.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors"
                >
                  <span>Skill Run</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </>
            )}
          </div>
        </div>

        {/* Belt Readout Summary (the primary intentional color moment) */}
        {hasRuns ? (
          <div className="grid grid-cols-3 sm:flex sm:items-center gap-2 shrink-0 w-full sm:w-auto">
            {[
              { label: "Speed", level: athlete.speedLevel },
              { label: "Skill", level: athlete.skillLevel },
              { label: "Style", level: athlete.styleLevel },
            ].map(({ label, level }) => {
              const cfg = getLevelConfig(level);
              return (
                <div
                  key={label}
                  className={cn(
                    "flex flex-col items-center justify-center sm:min-w-[74px] px-2.5 py-2 rounded-xl border",
                    level === 0
                      ? "border-zinc-200 dark:border-white/10 text-zinc-400 dark:text-zinc-600 bg-transparent"
                      : cfg.color,
                  )}
                >
                  <span className="inline-flex items-center gap-[0.35em] text-[10px] font-display font-bold uppercase tracking-wider opacity-90">
                    <span className="emoji-font text-xs leading-none">{cfg.emoji}</span>
                    <span>{label}</span>
                  </span>
                  <span className="font-mono text-2xl font-bold tabular-nums leading-tight mt-0.5">
                    {level}
                  </span>
                  <span className="text-[10px] font-display font-semibold opacity-80 leading-none mt-0.5">
                    {cfg.label}
                  </span>
                </div>
              );
            })}
          </div>
        ) : coaching ? (
          <div className="grid grid-cols-4 sm:flex sm:items-center gap-1.5 sm:gap-2 shrink-0 w-full sm:w-auto">
            {[
              { label: "L1", value: coaching.l1 },
              { label: "Str", value: coaching.strength },
              { label: "Spd", value: coaching.speed },
              { label: "L2", value: coaching.l2 },
            ].map(({ label, value }) => {
              const cfg = getLevelConfig(value);
              return (
                <div
                  key={label}
                  className={cn(
                    "flex flex-col items-center justify-center min-w-[58px] px-2 py-2 rounded-xl border",
                    value === 0
                      ? "border-zinc-200 dark:border-white/10 text-zinc-400 dark:text-zinc-600 bg-transparent"
                      : cfg.color,
                  )}
                >
                  <span className="text-[10px] font-display font-bold uppercase tracking-wider opacity-90">
                    {label}
                  </span>
                  <span className="font-mono text-xl font-bold tabular-nums leading-tight mt-0.5">
                    {value}
                  </span>
                  <span className="text-[9px] font-display font-semibold opacity-80 leading-none mt-0.5">
                    {cfg.label}
                  </span>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>

      {/* Optional Compare Drawer */}
      <APWCompareDrawer
        athlete={athlete}
        onSelectOpponentProfile={(opp) => {
          setIsCompareOpen(false);
          onSelectAthlete(opp);
        }}
      />

      {/* Tabs */}
      {availableTabs.length > 1 && (
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-1 border-b border-zinc-200 dark:border-white/10">
          {availableTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-display font-bold uppercase tracking-wider whitespace-nowrap shrink-0 transition-colors cursor-pointer",
                currentTab === tab.id
                  ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-950"
                  : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {/* TAB: OVERVIEW (Trimmed to 3 calm, non-redundant blocks) */}
      {currentTab === "overview" && (
        <div className="space-y-5">
          {/* Next Milestones */}
          {(hasRuns || foundations || coaching) && (
            <div className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/40 p-4 sm:p-5 space-y-4">
              <h3 className="font-display text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Next Milestones
              </h3>

              <div className="space-y-3.5">
                {hasRuns && (
                  <>
                    {[
                      { label: "Speed", level: athlete.speedLevel, target: speedNext },
                      { label: "Skill", level: athlete.skillLevel, target: skillNext },
                      ...(athlete.styleLevel > 0
                        ? [{ label: "Style", level: athlete.styleLevel, target: styleNext }]
                        : []),
                    ].map(({ label, level, target }) => (
                      <div key={label} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs gap-2">
                          <span className="inline-flex items-center gap-1.5 font-medium text-zinc-800 dark:text-zinc-200">
                            <span className="emoji-font text-sm leading-none">
                              {target.currentTier.emoji}
                            </span>
                            <span>{label}</span>
                            <span aria-hidden="true" className="text-zinc-400">
                              ·
                            </span>
                            <span className={cn("font-semibold", target.currentTier.textColor)}>
                              {target.currentTier.label}
                            </span>
                          </span>
                          <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400 inline-flex items-center gap-1">
                            {target.isMax ? (
                              <span className={cn("font-semibold", target.currentTier.textColor)}>
                                {target.currentTier.emoji} Ether achieved
                              </span>
                            ) : (
                              <>
                                <span>{target.remaining} to</span>
                                <span className={cn("font-semibold", target.nextTier.textColor)}>
                                  {target.nextTier.emoji} {target.nextTier.label}
                                </span>
                                <span>({target.nextThreshold})</span>
                              </>
                            )}
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                          <div
                            className={cn(
                              "h-full rounded-full transition-all duration-300",
                              level > 0 ? target.currentTier.accentBg : target.nextTier.accentBg,
                            )}
                            style={{ width: `${target.progressPct}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </>
                )}

                {foundations && (
                  <button
                    type="button"
                    onClick={() => setActiveTab("foundations")}
                    className="w-full text-left space-y-1.5 group cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="inline-flex items-center gap-1.5 font-medium text-zinc-800 dark:text-zinc-200 group-hover:text-zinc-950 dark:group-hover:text-white transition-colors">
                        <Award className="w-3.5 h-3.5 text-emerald-500" />
                        <span>Foundations Badge</span>
                      </span>
                      <span
                        className={cn(
                          "font-mono tabular-nums",
                          foundations.earned
                            ? "font-semibold text-emerald-600 dark:text-emerald-400"
                            : "text-zinc-500 dark:text-zinc-400",
                        )}
                      >
                        {foundations.earned
                          ? "26/26 Verified"
                          : `${foundations.totalCount - foundations.completedCount} proofs remaining`}
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.round(
                            (foundations.completedCount / Math.max(1, foundations.totalCount)) * 100,
                          )}%`,
                        }}
                      />
                    </div>
                  </button>
                )}

                {coaching && (
                  <button
                    type="button"
                    onClick={() => setActiveTab("coaching")}
                    className="w-full text-left space-y-1.5 group cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="inline-flex items-center gap-1.5 font-medium text-zinc-800 dark:text-zinc-200 group-hover:text-zinc-950 dark:group-hover:text-white transition-colors">
                        <span>Coaching Certifications</span>
                        {coachHighest && (
                          <>
                            <span aria-hidden="true" className="text-zinc-400">
                              ·
                            </span>
                            <span className={cn("font-semibold", coachHighest.config.textColor)}>
                              {coachHighest.config.label}
                            </span>
                          </>
                        )}
                      </span>
                      <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                        {coaching.total}/400 pts
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all duration-300",
                          coachHighest ? coachHighest.config.accentBg : "bg-blue-500",
                        )}
                        style={{ width: `${Math.min(100, Math.round((coaching.total / 400) * 100))}%` }}
                      />
                    </div>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Monthly Activity Chart */}
          {hasRuns && <APWActivityChart runs={athlete.runs} />}

          {/* Recorded Geography */}
          {athlete.countries.length > 0 && (
            <div className="space-y-1 pt-1">
              <h3 className="font-display text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Locations Logged
              </h3>
              <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                {athlete.countries.join(" · ")}
                {athlete.cities.length > 0
                  ? ` — ${athlete.cities.slice(0, 10).join(", ")}${
                      athlete.cities.length > 10 ? ` (+${athlete.cities.length - 10} more)` : ""
                    }`
                  : ""}
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB: MILESTONES */}
      {currentTab === "milestones" && (
        <div className="space-y-2.5">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Logged at run #1 and every 10th run per track. Select a milestone to audit its runs.
          </p>
          {sortedAudits.map((audit, idx) => {
            const cfg = getLevelConfig(audit.level);
            const id = `${audit.track}-${audit.level}-${idx}`;
            const isExpanded = expandedAudit === id;

            return (
              <div
                key={id}
                className="rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/40 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setExpandedAudit(isExpanded ? null : id)}
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-zinc-100/70 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 font-mono text-xs sm:text-sm">
                    <span className="emoji-font text-base leading-none shrink-0">
                      {cfg.emoji}
                    </span>
                    <span className={cn("font-bold tabular-nums w-16 shrink-0", cfg.textColor)}>
                      Lvl {audit.level}
                    </span>
                    <span className={cn("font-bold w-9 shrink-0", getTrackTextColor(audit.track))}>
                      {audit.track}
                    </span>
                    <span className="text-zinc-700 dark:text-zinc-300 tabular-nums">
                      {audit.date}
                    </span>
                    <span className={cn("hidden sm:inline text-xs font-semibold", cfg.textColor)}>
                      · {cfg.label}
                    </span>
                  </div>
                  <div className="text-zinc-400 shrink-0">
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </div>
                </button>

                {isExpanded && audit.courses.length > 0 && (
                  <div className="px-4 pb-3 pt-2 border-t border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950/60">
                    <ul className="divide-y divide-zinc-100 dark:divide-white/5 text-xs">
                      {audit.courses.map((c, i) => (
                        <li
                          key={`${c.name}-${i}`}
                          className="py-2 flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono text-zinc-400 w-5 text-right shrink-0">
                              {i + 1}.
                            </span>
                            {c.flag && (
                              <span className="emoji-font text-sm shrink-0">
                                {c.flag.split(" ")[0]}
                              </span>
                            )}
                            <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate">
                              {c.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                              {c.date}
                            </span>
                            {c.videoUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  openVideo(c.videoUrl!, `${athlete.name} — ${c.name}`)
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 font-medium text-[11px] cursor-pointer"
                              >
                                <Play className="w-3 h-3" /> Proof
                              </button>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* TAB: FOUNDATIONS */}
      {currentTab === "foundations" && foundations && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-zinc-200 dark:border-white/10">
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {foundations.completedCount} of {foundations.totalCount} assignments verified with video proof.
            </p>
            <span
              className={cn(
                "font-mono text-xs font-bold tabular-nums",
                foundations.earned
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-zinc-500 dark:text-zinc-400",
              )}
            >
              {foundations.earned
                ? "Earned (26/26)"
                : `${foundations.completedCount}/${foundations.totalCount}`}
            </span>
          </div>

          <ul className="divide-y divide-zinc-100 dark:divide-white/[0.06] rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/40 overflow-hidden">
            {foundations.assignments.map((item) => (
              <li
                key={item.number}
                className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {item.completed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  ) : (
                    <Circle className="w-4 h-4 text-zinc-300 dark:text-zinc-700 shrink-0" />
                  )}
                  <span
                    className={cn(
                      "leading-snug break-words",
                      item.completed
                        ? "text-zinc-900 dark:text-zinc-100 font-medium"
                        : "text-zinc-500 dark:text-zinc-500",
                    )}
                  >
                    {item.title}
                  </span>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  {item.date && (
                    <span className="hidden sm:inline font-mono text-[11px] text-zinc-500 tabular-nums">
                      {item.date}
                    </span>
                  )}
                  {item.completed && item.videoUrl ? (
                    <button
                      type="button"
                      onClick={() =>
                        openVideo(item.videoUrl!, `${athlete.name} — ${item.title}`)
                      }
                      className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 text-[11px] font-display font-bold uppercase tracking-wider hover:opacity-90 transition-opacity cursor-pointer"
                    >
                      <Play className="w-3 h-3" /> Proof
                    </button>
                  ) : item.checkedWithoutProof ? (
                    <span className="font-mono text-[11px] text-zinc-500">No link</span>
                  ) : (
                    <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-600">—</span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* TAB: COACHING */}
      {currentTab === "coaching" && coaching && (
        <div className="space-y-4">
          {hasRuns && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[
                { label: "L1", value: coaching.l1 },
                { label: "Strength", value: coaching.strength },
                { label: "Speed", value: coaching.speed },
                { label: "L2", value: coaching.l2 },
              ].map(({ label, value }) => {
                const cfg = getLevelConfig(value);
                return (
                  <div
                    key={label}
                    className={cn(
                      "rounded-xl border p-3.5 flex flex-col items-center justify-center",
                      value === 0
                        ? "border-zinc-200 dark:border-white/10 text-zinc-400 dark:text-zinc-600 bg-transparent"
                        : cfg.color,
                    )}
                  >
                    <span className="font-display text-[10px] font-bold uppercase tracking-wider opacity-90">
                      {label}
                    </span>
                    <span className="font-mono text-2xl font-bold tabular-nums mt-1 leading-none">
                      {value}
                    </span>
                    <span className="font-display text-[10px] font-semibold opacity-80 mt-1">
                      {cfg.label} · {value}%
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          <div className="space-y-2.5">
            {[
              { label: "Level 1 (L1)", value: coaching.l1, desc: "Core parkour coaching fundamentals & safety." },
              { label: "Strength", value: coaching.strength, desc: "Applied parkour strength & physical preparation." },
              { label: "Speed", value: coaching.speed, desc: "Speed course programming & locomotion mechanics." },
              { label: "Level 2 (L2)", value: coaching.l2, desc: "Advanced coaching methodology & leadership." },
            ].map((track) => {
              const cfg = getLevelConfig(track.value);
              return (
                <div
                  key={track.label}
                  className="rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/40 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 font-display text-sm font-bold text-zinc-950 dark:text-white">
                        <span>{track.label}</span>
                        <span className={cn("text-xs font-semibold", cfg.textColor)}>
                          · {cfg.label}
                        </span>
                      </div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400">
                        {track.desc}
                      </div>
                    </div>
                    <span className={cn("font-mono text-sm font-bold tabular-nums shrink-0", cfg.textColor)}>
                      {track.value}%
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                    <div
                      className={cn("h-full rounded-full transition-all duration-300", cfg.accentBg)}
                      style={{ width: `${track.value}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB: RUN LOG */}
      {currentTab === "runs" && hasRuns && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            {activeRunTracks.length > 1 ? (
              <div className="inline-flex bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-white/10 rounded-lg p-0.5">
                {(["all", ...activeRunTracks] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setRunTrackFilter(t)}
                    className={cn(
                      "px-3 py-1.5 rounded-md text-xs font-display font-bold uppercase tracking-wider transition-colors cursor-pointer",
                      runTrackFilter === t
                        ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm"
                        : "text-zinc-500 dark:text-zinc-400",
                    )}
                  >
                    {t}
                  </button>
                ))}
              </div>
            ) : (
              <span className="font-display text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                {activeRunTracks[0] ? `${activeRunTracks[0]} runs` : "Runs"}
              </span>
            )}
            <span className="font-mono text-xs text-zinc-500 tabular-nums">
              {filteredRuns.length} logged
            </span>
          </div>

          <ul className="divide-y divide-zinc-100 dark:divide-white/[0.06] rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/40 max-h-[380px] overflow-y-auto">
            {filteredRuns.map((run) => (
              <li
                key={run.id}
                className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {run.flag && (
                      <span className="emoji-font text-sm shrink-0">
                        {run.flag.split(" ")[0]}
                      </span>
                    )}
                    <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                      {run.course}
                    </span>
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-500 truncate">
                    <span className={cn("font-semibold", getTrackTextColor(run.track))}>
                      {run.track.toUpperCase()}
                    </span>
                    {run.location && run.location !== "Unknown Location"
                      ? ` · ${run.location}`
                      : ""}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                    {run.date}
                  </span>
                  {run.videoUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        openVideo(run.videoUrl!, `${athlete.name} — ${run.course}`)
                      }
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 text-[11px] font-medium cursor-pointer"
                    >
                      <Play className="w-3 h-3" /> Proof
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
