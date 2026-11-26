import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Award,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  HelpCircle,
} from "lucide-react";
import { useDataStore } from "../../store/useDataStore";
import { useAppStore } from "../../store/useAppStore";
import {
  CONFIG,
  PROGRESSION_LEVELS,
  cn,
  getEarnedPlayerBelts,
  getEventMilestoneLevel,
  getLevelConfig,
  getTrackBelt,
  pickDeterministic,
} from "../../lib/apw-utils";
import { CountUp } from "../common/CountUp";
import { HomeKpiSkeleton } from "../common/Skeletons";
import type { Athlete, TrendPoint } from "../../types";

interface HomeViewProps {
  onSelectAthlete: (athlete: Athlete, section?: "players" | "coaches") => void;
  onSelectSlug: (slug: string) => void;
}

const MiniSparkline: React.FC<{ data: TrendPoint[]; colorClass: string }> = React.memo(
  ({ data, colorClass }) => {
    const { strokeD, areaD } = useMemo(() => {
      if (!data || data.length === 0) return { strokeD: "", areaD: "" };
      const values = data.map((d) => Number(d.value) || 0);
      const min = Math.min(...values);
      const max = Math.max(...values);
      const range = max - min || 1;
      const padY = 4;
      const w = 100;
      const h = 28;
      const usableH = h - padY * 2;
      const pts = values.map((v, i) => ({
        x: values.length === 1 ? w : (i / (values.length - 1)) * w,
        y: padY + (1 - (v - min) / range) * usableH,
      }));
      if (pts.length === 1) {
        const line = `M 0 ${pts[0].y.toFixed(2)} L ${w} ${pts[0].y.toFixed(2)}`;
        return { strokeD: line, areaD: `${line} L ${w} ${h} L 0 ${h} Z` };
      }
      let d = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i];
        const p1 = pts[i + 1];
        const cx = ((p0.x + p1.x) / 2).toFixed(2);
        d += ` C ${cx} ${p0.y.toFixed(2)}, ${cx} ${p1.y.toFixed(2)}, ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
      }
      return { strokeD: d, areaD: `${d} L ${w} ${h} L 0 ${h} Z` };
    }, [data]);

    return (
      <svg
        viewBox="0 0 100 28"
        preserveAspectRatio="none"
        className={cn("w-full h-7 overflow-visible transition-opacity opacity-85 group-hover:opacity-100", colorClass)}
        aria-hidden="true"
      >
        {areaD && <path d={areaD} fill="currentColor" fillOpacity={0.12} />}
        <path
          d={strokeD}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.9}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    );
  },
);

export const HomeView: React.FC<HomeViewProps> = ({
  onSelectAthlete,
  onSelectSlug,
}) => {
  const navigate = useNavigate();
  const isLoading = useDataStore((s) => s.isLoading);
  const kpiStats = useDataStore((s) => s.kpiStats);
  const players = useDataStore((s) => s.players);
  const coaches = useDataStore((s) => s.coaches);
  const bySlug = useDataStore((s) => s.bySlug);
  const recentEvents = useDataStore((s) => s.recentEvents);
  const setOnboardingOpen = useAppStore((s) => s.setIsOnboardingOpen);
  const [showKey, setShowKey] = useState(true);

  const dailyPlayer = useMemo(() => {
    const eligible = players.filter((p) => p.totalRuns >= 10);
    return pickDeterministic(eligible.length ? eligible : players, 1);
  }, [players]);

  const dailyCoach = useMemo(() => {
    const eligible = coaches.filter((c) => (c.coaching?.total || 0) >= 50);
    return pickDeterministic(eligible.length ? eligible : coaches, 2);
  }, [coaches]);

  const dailyFoundations = useMemo(() => {
    const earned = [...players, ...coaches].filter(
      (a, idx, arr) => a.foundations?.earned && arr.findIndex((x) => x.slug === a.slug) === idx,
    );
    return pickDeterministic(earned, 3);
  }, [players, coaches]);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-12 sm:space-y-14">
      {/* Hero */}
      <section className="max-w-2xl space-y-5">
        <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-zinc-950 dark:text-white leading-[1.08] text-balance">
          Track your parkour progression on the public record.
        </h1>
        <p className="text-base text-zinc-600 dark:text-zinc-400 leading-relaxed">
          One open, permissionless ledger for Speed runs, Skill challenges, Style lines, Foundations video proofs, and Coaching Certifications.
        </p>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => navigate("/players")}
            className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 font-display text-xs font-bold uppercase tracking-wider hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer"
          >
            <span>Explore Leaderboards</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setOnboardingOpen(true)}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 font-display text-xs font-bold uppercase tracking-wider hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
          >
            <HelpCircle className="w-4 h-4" />
            <span>How It Works</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
          <span>Sister apps:</span>
          <a
            href={CONFIG.LINKS.SPEED_RUN}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 hover:text-zinc-950 dark:hover:text-white transition-colors"
          >
            Apex Speed Run <ExternalLink className="w-3 h-3" />
          </a>
          <span aria-hidden="true">·</span>
          <a
            href={CONFIG.LINKS.SKILL_RUN}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 hover:text-zinc-950 dark:hover:text-white transition-colors"
          >
            Apex Skill Run <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </section>

      {/* Mission KPI Grid */}
      <section aria-label="Network metrics" className="space-y-3.5">
        <h2 className="font-display text-xs font-bold uppercase tracking-[0.14em] text-zinc-500 dark:text-zinc-400">
          Global Network
        </h2>

        {isLoading || !kpiStats ? (
          <HomeKpiSkeleton />
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <button
              type="button"
              onClick={() => navigate("/players")}
              className="group text-left rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 p-4 sm:p-5 hover:border-blue-500/45 transition-colors flex flex-col justify-between gap-3 cursor-pointer"
            >
              <span className="font-display text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                Players
              </span>
              <div>
                <div className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-zinc-950 dark:text-white">
                  <CountUp value={kpiStats.totalPlayers} />
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-500 mt-0.5 font-mono tabular-nums">
                  Goal {CONFIG.MISSION.PLAYERS_GOAL.toLocaleString()}
                </div>
              </div>
              <MiniSparkline data={kpiStats.playersTrend} colorClass="text-blue-500" />
            </button>

            <button
              type="button"
              onClick={() => navigate("/hof")}
              className="group text-left rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 p-4 sm:p-5 hover:border-orange-500/45 transition-colors flex flex-col justify-between gap-3 cursor-pointer"
            >
              <span className="font-display text-[11px] font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
                Verified Runs
              </span>
              <div>
                <div className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-zinc-950 dark:text-white">
                  <CountUp value={kpiStats.totalRuns} />
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-500 mt-0.5 font-mono tabular-nums">
                  {kpiStats.totalSpeedRuns.toLocaleString()} Spd · {kpiStats.totalSkillRuns.toLocaleString()} Skl
                  {(kpiStats.totalStyleRuns || 0) > 0
                    ? ` · ${(kpiStats.totalStyleRuns || 0).toLocaleString()} Stl`
                    : ""}
                </div>
              </div>
              <MiniSparkline data={kpiStats.runsTrend} colorClass="text-orange-500" />
            </button>

            <button
              type="button"
              onClick={() => navigate("/hof")}
              className="group text-left rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 p-4 sm:p-5 hover:border-emerald-500/45 transition-colors flex flex-col justify-between gap-3 cursor-pointer"
            >
              <span className="font-display text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Countries
              </span>
              <div>
                <div className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-zinc-950 dark:text-white">
                  <CountUp value={kpiStats.totalCountries} />
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-500 mt-0.5 font-mono tabular-nums">
                  Goal {CONFIG.MISSION.COUNTRIES_GOAL} · {kpiStats.totalCities} cities
                </div>
              </div>
              <MiniSparkline data={kpiStats.countriesTrend} colorClass="text-emerald-500" />
            </button>

            <button
              type="button"
              onClick={() => navigate("/coaches")}
              className="group text-left rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 p-4 sm:p-5 hover:border-purple-500/45 transition-colors flex flex-col justify-between gap-3 cursor-pointer"
            >
              <span className="font-display text-[11px] font-bold uppercase tracking-wider text-purple-600 dark:text-purple-400">
                Coaches
              </span>
              <div>
                <div className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-zinc-950 dark:text-white">
                  <CountUp value={kpiStats.totalCoaches} />
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-500 mt-0.5 font-mono tabular-nums">
                  {kpiStats.totalFoundationsEarned} Foundations earned
                </div>
              </div>
              <MiniSparkline data={kpiStats.coachesTrend} colorClass="text-purple-500" />
            </button>
          </div>
        )}
      </section>

      {/* Daily Spotlights */}
      {(dailyPlayer || dailyCoach || dailyFoundations) && (
        <section aria-label="Daily spotlights" className="space-y-3.5">
          <h2 className="font-display text-xs font-bold uppercase tracking-[0.14em] text-zinc-500 dark:text-zinc-400">
            Daily Spotlights
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
            {dailyPlayer && (() => {
              const earnedBelts = getEarnedPlayerBelts(dailyPlayer);
              const spdCfg = getLevelConfig(dailyPlayer.speedLevel);
              const sklCfg = getLevelConfig(dailyPlayer.skillLevel);
              const stlCfg = getLevelConfig(dailyPlayer.styleLevel);
              return (
                <button
                  type="button"
                  onClick={() => onSelectAthlete(dailyPlayer, "players")}
                  className="text-left rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 p-5 hover:border-blue-500/45 transition-colors space-y-2 cursor-pointer"
                >
                  <div className="text-[11px] font-display font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                    Player of the Day
                  </div>
                  <div className="flex items-center gap-[0.35em] min-w-0 text-base sm:text-lg">
                    {dailyPlayer.flag && (
                      <span className="emoji-font text-lg leading-none shrink-0">
                        {dailyPlayer.flag.split(" ")[0]}
                      </span>
                    )}
                    <span className="font-display font-bold text-zinc-950 dark:text-white truncate">
                      {dailyPlayer.name}
                    </span>
                    {earnedBelts.length > 0 && (
                      <span className="inline-flex items-center gap-[0.35em] shrink-0">
                        {earnedBelts.map((b) => (
                          <span
                            key={b.trackLabel}
                            className="emoji-font text-sm leading-none"
                            title={`${b.trackLabel}: ${b.config.label} (Lvl ${b.level})`}
                          >
                            {b.config.emoji}
                          </span>
                        ))}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    <span className={cn("font-semibold", spdCfg.textColor)}>
                      {spdCfg.emoji} Spd {dailyPlayer.speedLevel}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className={cn("font-semibold", sklCfg.textColor)}>
                      {sklCfg.emoji} Skl {dailyPlayer.skillLevel}
                    </span>
                    {dailyPlayer.styleLevel > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className={cn("font-semibold", stlCfg.textColor)}>
                          {stlCfg.emoji} Stl {dailyPlayer.styleLevel}
                        </span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{dailyPlayer.totalRuns} runs</span>
                  </div>
                </button>
              );
            })()}

            {dailyCoach && (() => {
              const l1Cfg = getLevelConfig(dailyCoach.coaching?.l1 || 0);
              const l2Cfg = getLevelConfig(dailyCoach.coaching?.l2 || 0);
              return (
                <button
                  type="button"
                  onClick={() => onSelectAthlete(dailyCoach, "coaches")}
                  className="text-left rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 p-5 hover:border-purple-500/45 transition-colors space-y-2 cursor-pointer"
                >
                  <div className="text-[11px] font-display font-bold uppercase tracking-wider text-purple-600 dark:text-purple-400">
                    Coach of the Day
                  </div>
                  <div className="flex items-center gap-[0.35em] min-w-0 text-base sm:text-lg">
                    {dailyCoach.flag && (
                      <span className="emoji-font text-lg leading-none shrink-0">
                        {dailyCoach.flag.split(" ")[0]}
                      </span>
                    )}
                    <span className="font-display font-bold text-zinc-950 dark:text-white truncate">
                      {dailyCoach.name}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                      {dailyCoach.coaching?.total || 0}/400 pts
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className={cn("font-semibold", l1Cfg.textColor)}>
                      L1 {dailyCoach.coaching?.l1 || 0}%
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className={cn("font-semibold", l2Cfg.textColor)}>
                      L2 {dailyCoach.coaching?.l2 || 0}%
                    </span>
                  </div>
                </button>
              );
            })()}

            {dailyFoundations && (() => {
              const earnedBelts = getEarnedPlayerBelts(dailyFoundations);
              return (
                <button
                  type="button"
                  onClick={() => onSelectAthlete(dailyFoundations, "coaches")}
                  className="text-left rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 p-5 hover:border-emerald-500/45 transition-colors space-y-2 cursor-pointer"
                >
                  <div className="text-[11px] font-display font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                    <Award className="w-3.5 h-3.5" /> Foundations Graduate
                  </div>
                  <div className="flex items-center gap-[0.35em] min-w-0 text-base sm:text-lg">
                    {dailyFoundations.flag && (
                      <span className="emoji-font text-lg leading-none shrink-0">
                        {dailyFoundations.flag.split(" ")[0]}
                      </span>
                    )}
                    <span className="font-display font-bold text-zinc-950 dark:text-white truncate">
                      {dailyFoundations.name}
                    </span>
                    {earnedBelts.length > 0 && (
                      <span className="inline-flex items-center gap-[0.35em] shrink-0">
                        {earnedBelts.map((b) => (
                          <span
                            key={b.trackLabel}
                            className="emoji-font text-sm leading-none"
                            title={`${b.trackLabel}: ${b.config.label} (Lvl ${b.level})`}
                          >
                            {b.config.emoji}
                          </span>
                        ))}
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                      26/26 Verified Proofs
                    </span>
                    {dailyFoundations.totalRuns > 0 ? ` · ${dailyFoundations.totalRuns} runs` : ""}
                  </div>
                </button>
              );
            })()}
          </div>
        </section>
      )}

      {/* Recent Public Record Feed (Compact 6 rows) */}
      {recentEvents.length > 0 && (
        <section aria-label="Recent public record activity" className="space-y-3.5">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-xs font-bold uppercase tracking-[0.14em] text-zinc-500 dark:text-zinc-400">
              Latest Public Record
            </h2>
            <button
              type="button"
              onClick={() => navigate("/players")}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:opacity-80 transition-opacity cursor-pointer"
            >
              View all →
            </button>
          </div>
          <div className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 divide-y divide-zinc-100 dark:divide-white/[0.05] overflow-hidden">
            {recentEvents.slice(0, 6).map((ev) => {
              const athlete = bySlug[ev.athleteSlug];
              const trackBadge = athlete ? getTrackBelt(athlete, ev.track) : null;
              const milestoneLevel = getEventMilestoneLevel(ev);
              const milestoneCfg = milestoneLevel ? getLevelConfig(milestoneLevel) : null;

              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => onSelectSlug(ev.athleteSlug)}
                  className="w-full px-4 sm:px-5 py-3 flex items-center justify-between gap-4 text-left hover:bg-zinc-50 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-[0.35em] min-w-0 text-sm">
                    {ev.athleteFlag && (
                      <span className="emoji-font text-sm leading-none shrink-0">
                        {ev.athleteFlag.split(" ")[0]}
                      </span>
                    )}
                    <span className="font-medium text-zinc-900 dark:text-zinc-100 max-w-[52%] sm:max-w-none truncate shrink-0">
                      {ev.athleteName}
                    </span>
                    {trackBadge && (
                      <span
                        className="emoji-font text-xs leading-none shrink-0"
                        title={`${trackBadge.trackLabel}: ${trackBadge.config.label} (Lvl ${trackBadge.level})`}
                      >
                        {trackBadge.config.emoji}
                      </span>
                    )}
                    <span aria-hidden="true" className="text-zinc-400 dark:text-zinc-600 shrink-0">
                      ·
                    </span>
                    {milestoneCfg ? (
                      <span className={cn("font-semibold truncate", milestoneCfg.textColor)}>
                        {milestoneCfg.emoji} {ev.title}
                      </span>
                    ) : ev.type === "foundations" ? (
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400 truncate">
                        {ev.title}
                      </span>
                    ) : (
                      <span className="font-normal text-zinc-600 dark:text-zinc-400 truncate">
                        {ev.title}
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-xs text-zinc-500 dark:text-zinc-500 tabular-nums shrink-0">
                    {ev.date}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Belt Progression Key (Open by default, collapsible) */}
      <section
        aria-label="Belt progression key"
        className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 overflow-hidden"
      >
        <button
          type="button"
          onClick={() => setShowKey((v) => !v)}
          className="w-full px-5 sm:px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-zinc-50 dark:hover:bg-white/[0.02] transition-colors cursor-pointer"
        >
          <div>
            <h2 className="font-display text-sm sm:text-base font-bold text-zinc-950 dark:text-white">
              Belt Progression Key (0–100+)
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              12 tiers across Speed, Skill, Style, and Coaching certifications · Foundations 26/26 badge.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 dark:text-zinc-400 shrink-0">
            {showKey ? (
              <>
                Hide <ChevronUp className="w-4 h-4" />
              </>
            ) : (
              <>
                Show <ChevronDown className="w-4 h-4" />
              </>
            )}
          </span>
        </button>

        {showKey && (
          <div className="px-5 sm:px-6 pb-6 pt-3 border-t border-zinc-100 dark:border-white/[0.06] space-y-5">
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
              {PROGRESSION_LEVELS.map((level) => {
                const cfg = getLevelConfig(level);
                return (
                  <div
                    key={level}
                    className={cn(
                      "flex flex-col items-center justify-center py-2.5 px-2 border rounded-xl",
                      cfg.color,
                    )}
                  >
                    <span className="emoji-font text-base leading-none">{cfg.emoji}</span>
                    <span className="font-display text-[10px] uppercase tracking-widest font-bold opacity-90 mt-1">
                      {cfg.label}
                    </span>
                    <span className="font-mono text-sm sm:text-base font-bold tabular-nums leading-tight mt-0.5">
                      {cfg.rangeLabel}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="pt-4 border-t border-zinc-100 dark:border-white/[0.06] flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                <Award className="w-3.5 h-3.5" /> Foundations
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Earned by completing all 26 beginner curriculum assignments with verified public video proof.
              </span>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
