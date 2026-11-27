import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  HelpCircle,
  Pin,
  Search,
} from "lucide-react";
import { useDataStore } from "../../store/useDataStore";
import { useAppStore } from "../../store/useAppStore";
import { cancelPrefetchAthleteDetail, prefetchAthleteDetail } from "../../hooks/useAPWData";
import {
  CONFIG,
  PROGRESSION_LEVELS,
  buildSisterAppUrl,
  cn,
  formatCoachCredentials,
  getAthleteDefaultSection,
  getAthleteTotalClips,
  getCoachCertSummary,
  getEarnedCoachCertCount,
  getEarnedPlayerBelts,
  getEventMilestoneLevel,
  getGlobalTotalClips,
  getLevelConfig,
  getNextBeltTarget,
  getTrackBelt,
  pickDeterministic,
} from "../../lib/apw-utils";
import { CountUp } from "../common/CountUp";
import { HomeKpiSkeleton } from "../common/Skeletons";
import { APWEmptyState } from "../common/APWEmptyState";
import type { Athlete, TrendPoint } from "../../types";

const BELT_KEY_STORAGE = "apw_show_belt_key_v1";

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
        className={cn(
          "w-full h-7 overflow-visible transition-opacity opacity-85 group-hover:opacity-100",
          colorClass,
        )}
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

const MiniBarChart: React.FC<{ data: TrendPoint[] }> = React.memo(({ data }) => {
  const max = Math.max(1, ...data.map((d) => Number(d.value) || 0));
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
        <span>Certified per track</span>
      </div>
      <div className="grid grid-cols-4 gap-1.5 items-end h-7" aria-hidden="true">
        {data.slice(0, 4).map((pt) => {
          const val = Number(pt.value) || 0;
          const pct = val > 0 ? Math.max(20, Math.round((val / max) * 100)) : 8;
          return (
            <div key={pt.label} className="flex flex-col items-center gap-0.5 h-full justify-end">
              <div className="w-full h-4 flex items-end">
                <div
                  className={cn(
                    "w-full rounded-sm transition-colors",
                    val > 0
                      ? "bg-sky-500/80 group-hover:bg-sky-500"
                      : "bg-zinc-300/70 dark:bg-zinc-700/70",
                  )}
                  style={{ height: `${pct}%` }}
                  title={`${pt.label}: ${val} certified`}
                />
              </div>
              <span className="font-mono text-[9px] leading-none text-zinc-500 dark:text-zinc-400">
                {pt.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
});

const getInitialShowKey = (): boolean => {
  try {
    const saved = localStorage.getItem(BELT_KEY_STORAGE);
    if (saved === "1") return true;
    if (saved === "0") return false;
  } catch {
    // ignore storage errors
  }
  return typeof window !== "undefined" ? window.innerWidth >= 768 : true;
};

export const HomeView: React.FC<HomeViewProps> = ({
  onSelectAthlete,
  onSelectSlug,
}) => {
  const navigate = useNavigate();
  const isLoading = useDataStore((s) => s.isLoading);
  const hasError = useDataStore((s) => s.hasError);
  const errorMessage = useDataStore((s) => s.errorMessage);
  const triggerRefresh = useDataStore((s) => s.triggerRefresh);
  const kpiStats = useDataStore((s) => s.kpiStats);
  const players = useDataStore((s) => s.players);
  const coaches = useDataStore((s) => s.coaches);
  const allAthletes = useDataStore((s) => s.allAthletes);
  const bySlug = useDataStore((s) => s.bySlug);
  const recentEvents = useDataStore((s) => s.recentEvents);

  const setOnboardingOpen = useAppStore((s) => s.setIsOnboardingOpen);
  const setSearchOpen = useAppStore((s) => s.setIsSearchOpen);
  const pinnedAthleteSlug = useAppStore((s) => s.pinnedAthleteSlug);
  const theme = useAppStore((s) => s.theme);

  const [showKey, setShowKey] = useState<boolean>(getInitialShowKey);

  const toggleShowKey = () => {
    setShowKey((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(BELT_KEY_STORAGE, next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  };

  const pinnedAthlete = pinnedAthleteSlug ? bySlug[pinnedAthleteSlug] || null : null;

  const dailyPlayer = useMemo(() => {
    const eligible = players.filter((p) => p.totalRuns >= 10);
    return pickDeterministic(eligible.length ? eligible : players, 1);
  }, [players]);

  const dailyCoach = useMemo(() => {
    const certified = coaches.filter((c) => getEarnedCoachCertCount(c.coaching) >= 1);
    const active = coaches.filter((c) => (c.coaching?.total || 0) >= 50);
    const pool = certified.length ? certified : active.length ? active : coaches;
    return pickDeterministic(pool, 2);
  }, [coaches]);

  const dailyFoundations = useMemo(() => {
    const earned = allAthletes.filter((a) => a.foundations?.earned);
    return pickDeterministic(earned, 3);
  }, [allAthletes]);

  const missionProgress = useMemo(() => {
    if (!kpiStats) return null;
    const spots = kpiStats.totalSpots ?? kpiStats.totalCities;
    const toPct = (current: number, goal: number) =>
      current > 0 ? Math.max(2, Math.min(100, Math.round((current / goal) * 100))) : 0;
    return {
      playersPct: toPct(kpiStats.totalPlayers, CONFIG.MISSION.PLAYERS_GOAL),
      countriesPct: toPct(kpiStats.totalCountries, CONFIG.MISSION.COUNTRIES_GOAL),
      spots,
      spotsPct: toPct(spots, CONFIG.MISSION.SPOTS_GOAL),
    };
  }, [kpiStats]);

  // Compute closest next belt target for pinned athlete card
  const pinnedNextTrack = useMemo(() => {
    if (!pinnedAthlete || pinnedAthlete.totalRuns === 0) return null;
    const candidates = [
      { label: "Speed", level: pinnedAthlete.speedLevel, target: getNextBeltTarget(pinnedAthlete.speedLevel) },
      { label: "Skill", level: pinnedAthlete.skillLevel, target: getNextBeltTarget(pinnedAthlete.skillLevel) },
      ...(pinnedAthlete.styleLevel > 0
        ? [{ label: "Style", level: pinnedAthlete.styleLevel, target: getNextBeltTarget(pinnedAthlete.styleLevel) }]
        : []),
    ].filter((c) => !c.target.isMax);
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.target.remaining - b.target.remaining);
    return candidates[0];
  }, [pinnedAthlete]);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-12 sm:space-y-14">
      {/* Hero */}
      <section className="space-y-5 max-w-3xl">
        <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-zinc-950 dark:text-white leading-[1.06] text-balance">
          Track your parkour progression on the public record.
        </h1>
        <p className="text-base text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-2xl">
          The open, permissionless ledger for Speed Runs, Skill Challenges, Style Lines, Foundations, and Coaching Certifications.
        </p>

        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 pt-1">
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
            onClick={() => setSearchOpen(true)}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-white/12 bg-white dark:bg-zinc-900/70 text-zinc-800 dark:text-zinc-200 font-display text-xs font-bold uppercase tracking-wider hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Find your profile</span>
          </button>

          <button
            type="button"
            onClick={() => setOnboardingOpen(true)}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/40 text-zinc-700 dark:text-zinc-300 font-display text-xs font-bold uppercase tracking-wider hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
          >
            <HelpCircle className="w-4 h-4" />
            <span>How It Works</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-zinc-600 dark:text-zinc-400">
          <a
            href={buildSisterAppUrl(CONFIG.LINKS.SPEED_RUN, { theme })}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 hover:text-zinc-950 dark:hover:text-white transition-colors"
          >
            <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" aria-hidden="true" />
            <span>Apex Speed Run</span>
            <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href={buildSisterAppUrl(CONFIG.LINKS.SKILL_RUN, { theme })}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 hover:text-zinc-950 dark:hover:text-white transition-colors"
          >
            <span className="w-2 h-2 rounded-full bg-purple-500 shrink-0" aria-hidden="true" />
            <span>Apex Skill Run</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </section>

      {/* Pinned "Your Record" Card */}
      {pinnedAthlete && (
        <section aria-label="Your pinned record">
          <button
            type="button"
            onMouseEnter={() => prefetchAthleteDetail(pinnedAthlete.slug)}
            onMouseLeave={() => cancelPrefetchAthleteDetail(pinnedAthlete.slug)}
            onFocus={() => prefetchAthleteDetail(pinnedAthlete.slug)}
            onClick={() =>
              onSelectAthlete(pinnedAthlete, getAthleteDefaultSection(pinnedAthlete))
            }
            className="group w-full text-left rounded-2xl border border-zinc-900/25 dark:border-white/25 bg-zinc-900/[0.03] dark:bg-white/[0.04] hover:border-zinc-900/45 dark:hover:border-white/45 p-4 sm:p-5 transition-colors cursor-pointer"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="inline-flex items-center gap-1.5 font-display text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-900 dark:text-white">
                  <Pin className="w-3 h-3" />
                  <span>Your Pinned Record</span>
                </div>
                <div className="flex items-center gap-[0.35em] flex-wrap text-lg sm:text-xl">
                  {pinnedAthlete.flag && (
                    <span className="emoji-font text-xl leading-none shrink-0">
                      {pinnedAthlete.flag.split(" ")[0]}
                    </span>
                  )}
                  <span className="font-display font-bold text-zinc-950 dark:text-white truncate">
                    {pinnedAthlete.name}
                  </span>
                  {getEarnedPlayerBelts(pinnedAthlete).map((b) => (
                    <span
                      key={b.trackLabel}
                      className="emoji-font text-base leading-none"
                      title={`${b.trackLabel}: ${b.config.label} (LVL ${b.level})`}
                    >
                      {b.config.emoji}
                    </span>
                  ))}
                  {pinnedAthlete.foundations?.earned && (
                    <span
                      className="emoji-font text-base leading-none shrink-0"
                      title="Foundations earned"
                      role="img"
                      aria-label="Foundations earned"
                    >
                      ✅
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs font-mono tabular-nums text-zinc-600 dark:text-zinc-400">
                  {getAthleteTotalClips(pinnedAthlete) > 0 && (
                    <span>
                      {pinnedAthlete.totalRuns > 0 && (
                        <>
                          Spd {pinnedAthlete.speedLevel} · Skl {pinnedAthlete.skillLevel}
                          {pinnedAthlete.styleLevel > 0 ? ` · Stl ${pinnedAthlete.styleLevel}` : ""}{" "}
                          ·{" "}
                        </>
                      )}
                      {getAthleteTotalClips(pinnedAthlete)}{" "}
                      {getAthleteTotalClips(pinnedAthlete) === 1 ? "clip" : "clips"}
                    </span>
                  )}
                  {pinnedAthlete.coaching && (
                    <span>
                      {getAthleteTotalClips(pinnedAthlete) > 0 ? "· " : ""}
                      {formatCoachCredentials(pinnedAthlete.coaching, {
                        compact: true,
                        includeInProgress: true,
                      })}
                    </span>
                  )}
                  {pinnedNextTrack && (
                    <span className={cn("font-semibold", pinnedNextTrack.target.nextTier.textColor)}>
                      · {pinnedNextTrack.target.remaining} {pinnedNextTrack.label} to{" "}
                      {pinnedNextTrack.target.nextTier.emoji} {pinnedNextTrack.target.nextTier.label}
                    </span>
                  )}
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-wider text-zinc-900 dark:text-white shrink-0">
                <span>Open Passport</span>
                <ArrowUpRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </span>
            </div>
          </button>
        </section>
      )}

      {/* Unified Global Network & Mission KPI Grid */}
      <section aria-label="Network metrics" className="space-y-3.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1.5">
          <h2 className="font-display text-xs font-bold uppercase tracking-[0.14em] text-zinc-600 dark:text-zinc-400">
            Global Network
          </h2>
          <span className="font-mono text-[clamp(9.5px,2.75vw,11px)] sm:text-[11px] text-zinc-500 dark:text-zinc-400 whitespace-nowrap tabular-nums">
            Mission · 100 countries · 1K spots · 10K players
          </span>
        </div>

        {hasError && !kpiStats ? (
          <APWEmptyState
            title="Unable to sync public record"
            description={errorMessage || "Check your connection and retry."}
            actionLabel="Retry sync"
            onAction={triggerRefresh}
          />
        ) : isLoading || !kpiStats || !missionProgress ? (
          <HomeKpiSkeleton />
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <button
              type="button"
              onClick={() => navigate("/players")}
              className="group text-left rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 p-4 sm:p-5 hover:border-zinc-900/40 dark:hover:border-white/35 transition-colors flex flex-col justify-between gap-3 cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-[11px] font-bold uppercase tracking-wider text-zinc-900 dark:text-white">
                  Players
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-zinc-400 group-hover:text-zinc-950 dark:group-hover:text-white transition-colors" />
              </div>
              <div className="space-y-1.5">
                <div className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-zinc-950 dark:text-white">
                  <CountUp value={kpiStats.totalPlayers} cacheKey="kpi-players" />
                </div>
                <div className="flex items-center justify-between text-[11px] text-zinc-600 dark:text-zinc-400 font-mono tabular-nums">
                  <span>/ {CONFIG.MISSION.PLAYERS_GOAL.toLocaleString()}</span>
                  <span>{Math.min(100, Math.round((kpiStats.totalPlayers / CONFIG.MISSION.PLAYERS_GOAL) * 100))}%</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-zinc-900 dark:bg-white transition-all duration-500"
                    style={{ width: `${missionProgress.playersPct}%` }}
                  />
                </div>
              </div>
              <MiniSparkline data={kpiStats.playersTrend} colorClass="text-zinc-900 dark:text-zinc-200" />
            </button>

            <button
              type="button"
              onClick={() => navigate("/players")}
              className="group text-left rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 p-4 sm:p-5 hover:border-orange-500/45 transition-colors flex flex-col justify-between gap-3 cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-[11px] font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
                  Verified Clips
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-zinc-400 group-hover:text-orange-500 transition-colors" />
              </div>
              <div>
                <div className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-zinc-950 dark:text-white">
                  <CountUp value={getGlobalTotalClips(kpiStats)} cacheKey="kpi-clips" />
                </div>
                <div className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-1 font-mono tabular-nums">
                  {kpiStats.totalSpeedRuns.toLocaleString()} Spd · {kpiStats.totalSkillRuns.toLocaleString()} Skl
                  {(kpiStats.totalStyleRuns || 0) > 0
                    ? ` · ${(kpiStats.totalStyleRuns || 0).toLocaleString()} Stl`
                    : ""}
                  {(kpiStats.totalFoundationsProofs || 0) > 0
                    ? ` · ${(kpiStats.totalFoundationsProofs || 0).toLocaleString()} Fnd`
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
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  Countries &amp; Spots
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-zinc-400 group-hover:text-emerald-500 transition-colors" />
              </div>
              <div className="space-y-1.5">
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-zinc-950 dark:text-white">
                    <CountUp value={kpiStats.totalCountries} cacheKey="kpi-countries" />
                  </span>
                  <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                    / {CONFIG.MISSION.COUNTRIES_GOAL}
                  </span>
                </div>
                <div className="text-[11px] text-zinc-600 dark:text-zinc-400 font-mono tabular-nums">
                  {missionProgress.spots.toLocaleString()} / {CONFIG.MISSION.SPOTS_GOAL.toLocaleString()} spots · {kpiStats.totalCities} cities
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <div className="h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden" title="Countries goal">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                      style={{ width: `${missionProgress.countriesPct}%` }}
                    />
                  </div>
                  <div className="h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden" title="Spots goal">
                    <div
                      className="h-full rounded-full bg-orange-500 transition-all duration-500"
                      style={{ width: `${missionProgress.spotsPct}%` }}
                    />
                  </div>
                </div>
              </div>
              <MiniSparkline data={kpiStats.countriesTrend} colorClass="text-emerald-500" />
            </button>

            <button
              type="button"
              onClick={() => navigate("/coaches")}
              className="group text-left rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 p-4 sm:p-5 hover:border-sky-500/45 transition-colors flex flex-col justify-between gap-3 cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-[11px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                  Coaches
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-zinc-400 group-hover:text-sky-500 transition-colors" />
              </div>
              <div>
                <div className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-zinc-950 dark:text-white">
                  <CountUp value={kpiStats.totalCoaches} cacheKey="kpi-coaches" />
                </div>
                <div className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-1 font-mono tabular-nums">
                  {kpiStats.totalFoundationsEarned} Foundations earned
                </div>
              </div>
              <MiniBarChart data={kpiStats.coachesTrend} />
            </button>
          </div>
        )}
      </section>

      {/* Daily Spotlights */}
      {(dailyPlayer || dailyCoach || dailyFoundations) && (
        <section aria-label="Daily spotlights" className="space-y-3.5">
          <h2 className="font-display text-xs font-bold uppercase tracking-[0.14em] text-zinc-600 dark:text-zinc-400">
            Daily Spotlights
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
            {dailyPlayer &&
              (() => {
                const earnedBelts = getEarnedPlayerBelts(dailyPlayer);
                const spdCfg = getLevelConfig(dailyPlayer.speedLevel);
                const sklCfg = getLevelConfig(dailyPlayer.skillLevel);
                const stlCfg = getLevelConfig(dailyPlayer.styleLevel);
                return (
                  <button
                    type="button"
                    onMouseEnter={() => prefetchAthleteDetail(dailyPlayer.slug)}
                    onMouseLeave={() => cancelPrefetchAthleteDetail(dailyPlayer.slug)}
                    onFocus={() => prefetchAthleteDetail(dailyPlayer.slug)}
                    onClick={() => onSelectAthlete(dailyPlayer, "players")}
                    className="text-left rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 p-5 hover:border-zinc-900/40 dark:hover:border-white/35 transition-colors space-y-2 cursor-pointer"
                  >
                    <div className="text-[11px] font-display font-bold uppercase tracking-wider text-zinc-900 dark:text-white">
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
                              title={`${b.trackLabel}: ${b.config.label} (LVL ${b.level})`}
                            >
                              {b.config.emoji}
                            </span>
                          ))}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono tabular-nums text-zinc-600 dark:text-zinc-400">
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
                      <span>
                        {getAthleteTotalClips(dailyPlayer)}{" "}
                        {getAthleteTotalClips(dailyPlayer) === 1 ? "clip" : "clips"}
                      </span>
                    </div>
                  </button>
                );
              })()}

            {dailyCoach &&
              (() => {
                const coachSummary = getCoachCertSummary(dailyCoach.coaching);
                return (
                  <button
                    type="button"
                    onMouseEnter={() => prefetchAthleteDetail(dailyCoach.slug)}
                    onMouseLeave={() => cancelPrefetchAthleteDetail(dailyCoach.slug)}
                    onFocus={() => prefetchAthleteDetail(dailyCoach.slug)}
                    onClick={() => onSelectAthlete(dailyCoach, "coaches")}
                    className="text-left rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 p-5 hover:border-sky-500/45 transition-colors space-y-2 cursor-pointer"
                  >
                    <div className="text-[11px] font-display font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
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
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono tabular-nums text-zinc-600 dark:text-zinc-400">
                      {coachSummary && coachSummary.earned.length > 0 && (
                        <>
                          {coachSummary.earned.map((track, idx) => (
                            <React.Fragment key={track.id}>
                              {idx > 0 && <span aria-hidden="true">·</span>}
                              <span className="inline-flex items-center gap-1 font-semibold text-sky-600 dark:text-sky-400">
                                <Check
                                  className="w-3 h-3 stroke-[2.5] text-zinc-900 dark:text-white opacity-80 shrink-0"
                                  aria-hidden="true"
                                />
                                <span>{track.shortLabel}</span>
                              </span>
                            </React.Fragment>
                          ))}
                        </>
                      )}
                      {coachSummary &&
                        coachSummary.inProgress.map((track, idx) => {
                          const cfg = getLevelConfig(track.value);
                          return (
                            <React.Fragment key={track.id}>
                              {(coachSummary.earned.length > 0 || idx > 0) && (
                                <span aria-hidden="true">·</span>
                              )}
                              <span className={cn("font-semibold", cfg.textColor)}>
                                {track.compactLabel} {track.value}%
                              </span>
                            </React.Fragment>
                          );
                        })}
                      {(!coachSummary ||
                        (coachSummary.earned.length === 0 &&
                          coachSummary.inProgress.length === 0)) && (
                        <span>Coach on record</span>
                      )}
                    </div>
                  </button>
                );
              })()}

            {dailyFoundations &&
              (() => {
                const earnedBelts = getEarnedPlayerBelts(dailyFoundations);
                return (
                  <button
                    type="button"
                    onMouseEnter={() => prefetchAthleteDetail(dailyFoundations.slug)}
                    onMouseLeave={() => cancelPrefetchAthleteDetail(dailyFoundations.slug)}
                    onFocus={() => prefetchAthleteDetail(dailyFoundations.slug)}
                    onClick={() =>
                      onSelectAthlete(
                        dailyFoundations,
                        getAthleteDefaultSection(dailyFoundations),
                      )
                    }
                    className="text-left rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 p-5 hover:border-green-500/45 transition-colors space-y-2 cursor-pointer"
                  >
                    <div className="text-[11px] font-display font-bold uppercase tracking-wider text-green-600 dark:text-green-400 flex items-center gap-1.5">
                      <span className="emoji-font text-xs leading-none" aria-hidden="true">✅</span> Foundations Graduate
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
                              title={`${b.trackLabel}: ${b.config.label} (LVL ${b.level})`}
                            >
                              {b.config.emoji}
                            </span>
                          ))}
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-mono tabular-nums text-zinc-600 dark:text-zinc-400">
                      <span className="font-semibold text-green-600 dark:text-green-400">
                        {dailyFoundations.foundations?.completedCount ?? 26}/
                        {dailyFoundations.foundations?.totalCount ?? 26} Verified Proofs
                      </span>
                      {getAthleteTotalClips(dailyFoundations) > 0
                        ? ` · ${getAthleteTotalClips(dailyFoundations)} ${getAthleteTotalClips(dailyFoundations) === 1 ? "clip" : "clips"}`
                        : ""}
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
            <h2 className="font-display text-xs font-bold uppercase tracking-[0.14em] text-zinc-600 dark:text-zinc-400">
              Latest Public Record
            </h2>
            <button
              type="button"
              onClick={() => navigate("/players")}
              className="min-h-[44px] inline-flex items-center text-xs font-medium text-zinc-900 dark:text-white hover:opacity-80 transition-opacity cursor-pointer"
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
                  onMouseEnter={() => prefetchAthleteDetail(ev.athleteSlug)}
                  onMouseLeave={() => cancelPrefetchAthleteDetail(ev.athleteSlug)}
                  onFocus={() => prefetchAthleteDetail(ev.athleteSlug)}
                  onClick={() => onSelectSlug(ev.athleteSlug)}
                  className="w-full min-h-[48px] px-4 sm:px-5 py-3 flex items-center justify-between gap-4 text-left hover:bg-zinc-50 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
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
                        title={`${trackBadge.trackLabel}: ${trackBadge.config.label} (LVL ${trackBadge.level})`}
                      >
                        {trackBadge.config.emoji}
                      </span>
                    )}
                    <span aria-hidden="true" className="text-zinc-400 dark:text-zinc-500 shrink-0">
                      ·
                    </span>
                    {milestoneCfg ? (
                      <span className={cn("font-semibold truncate", milestoneCfg.textColor)}>
                        {milestoneCfg.emoji} {ev.title}
                      </span>
                    ) : ev.type === "foundations" ? (
                      <span className="font-semibold text-green-600 dark:text-green-400 truncate">
                        {ev.title}
                      </span>
                    ) : (
                      <span className="font-normal text-zinc-600 dark:text-zinc-300 truncate">
                        {ev.title}
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-xs text-zinc-600 dark:text-zinc-400 tabular-nums shrink-0">
                    {ev.date}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Interactive Belt Progression Key (Collapsed by default on phones, open on desktop) */}
      <section
        aria-label="Belt progression key"
        className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 overflow-hidden"
      >
        <button
          type="button"
          onClick={toggleShowKey}
          aria-expanded={showKey}
          className="w-full min-h-[56px] px-5 sm:px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-zinc-50 dark:hover:bg-white/[0.02] transition-colors cursor-pointer"
        >
          <div>
            <h2 className="font-display text-sm sm:text-base font-bold text-zinc-950 dark:text-white">
              Belt Progression Key (0–100+)
            </h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
              12 tiers across Speed, Skill, and Style (plus coaching progress up to 100% Certified) · Select any tier to filter players.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-medium text-zinc-600 dark:text-zinc-400 shrink-0">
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
                  <button
                    key={level}
                    type="button"
                    onClick={() => navigate(`/players?belt=${level}`)}
                    className={cn(
                      "flex flex-col items-center justify-center py-2.5 px-2 border rounded-xl transition-transform hover:scale-[1.02] active:scale-[0.98] cursor-pointer",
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
                  </button>
                );
              })}
            </div>

            <div className="pt-4 border-t border-zinc-100 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-600 dark:text-zinc-400">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 font-semibold text-green-600 dark:text-green-400">
                  <span className="emoji-font text-xs leading-none" aria-hidden="true">✅</span> Foundations
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Earned by completing all 26 beginner curriculum assignments with verified public video proof.
                </span>
              </div>
              <button
                type="button"
                onClick={() => navigate("/players?belt=foundations")}
                className="min-h-[44px] inline-flex items-center font-medium text-green-600 dark:text-green-400 hover:underline cursor-pointer"
              >
                View graduates →
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
