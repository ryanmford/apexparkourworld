import React, { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Pin } from "lucide-react";
import { useDataStore } from "../../store/useDataStore";
import { useAppStore } from "../../store/useAppStore";
import {
  getEarnedCoachCertCount,
  isSafeHttpUrl,
  pickDeterministic,
} from "../../lib/apw-utils";
import { resolveAthleteLookup } from "../../lib/apw-meta";
import { APWLiveTicker } from "../common/APWLiveTicker";
import { CompactPromoFooter } from "../common/CompactPromoFooter";
import { HomePinnedCardSkeleton } from "../common/Skeletons";
import { HomeHero } from "./home/HomeHero";
import { HomePinnedCard } from "./home/HomePinnedCard";
import { HomePinPromptCard } from "./home/HomePinPromptCard";
import { HomeKpiGrid } from "./home/HomeKpiGrid";
import { HomeSpotlights } from "./home/HomeSpotlights";
import { HomeRecentFeed } from "./home/HomeRecentFeed";
import { HomeLevelKey } from "./home/HomeLevelKey";
import type { Athlete, ProfileSection } from "../../types";

const preferPlayableClipPool = (pool: Athlete[]): Athlete[] => {
  const withClip = pool.filter(
    (a) => Boolean(a.featuredClip?.videoUrl && isSafeHttpUrl(a.featuredClip.videoUrl)),
  );
  return withClip.length > 0 ? withClip : pool;
};

interface HomeViewProps {
  onSelectAthlete: (athlete: Athlete, section?: ProfileSection) => void;
  onSelectSlug: (slug: string, preferredSection?: ProfileSection) => void;
  onSelectSpot?: (spotId: string, options?: { setterSlug?: string; isMultiSpot?: boolean }) => void;
  onCompareAthlete?: (athlete: Athlete, section?: ProfileSection) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  onSelectAthlete,
  onSelectSlug,
  onSelectSpot,
  onCompareAthlete,
}) => {
  const navigate = useNavigate();
  const isLoading = useDataStore((s) => s.isLoading);
  const hasError = useDataStore((s) => s.hasError);
  const errorMessage = useDataStore((s) => s.errorMessage);
  const triggerRefresh = useDataStore((s) => s.triggerRefresh);
  const kpiStats = useDataStore((s) => s.kpiStats);
  const players = useDataStore((s) => s.players);
  const setters = useDataStore((s) => s.setters);
  const coaches = useDataStore((s) => s.coaches);
  const allAthletes = useDataStore((s) => s.allAthletes);
  const bySlug = useDataStore((s) => s.bySlug);
  const recentEvents = useDataStore((s) => s.recentEvents);

  const setOnboardingOpen = useAppStore((s) => s.setIsOnboardingOpen);
  const pinnedAthleteSlug = useAppStore((s) => s.pinnedAthleteSlug);
  const setPinnedAthleteSlug = useAppStore((s) => s.setPinnedAthleteSlug);
  const pinPromptDismissed = useAppStore((s) => s.pinPromptDismissed);
  const dismissPinPrompt = useAppStore((s) => s.dismissPinPrompt);
  const restorePinPrompt = useAppStore((s) => s.restorePinPrompt);

  const pinnedAthlete = useMemo(
    () => (pinnedAthleteSlug ? resolveAthleteLookup(pinnedAthleteSlug, allAthletes, bySlug) : null),
    [allAthletes, bySlug, pinnedAthleteSlug],
  );

  const { dailyPlayer, dailySetter, dailyCoach, dailyFoundations } = useMemo(() => {
    const usedSlugs = new Set<string>();

    const eligiblePlayers = players.filter((p) => p.totalRuns >= 10);
    const playerPool = preferPlayableClipPool(eligiblePlayers.length ? eligiblePlayers : players);
    const pickedPlayer = pickDeterministic(playerPool, 1);
    if (pickedPlayer) usedSlugs.add(pickedPlayer.slug);

    const activeSetters = setters.filter((s) => (s.setterStats?.totalSets || 0) >= 3);
    const baseSetterPool = activeSetters.length ? activeSetters : setters;
    const distinctSetterPool = baseSetterPool.filter((s) => !usedSlugs.has(s.slug));
    const pickedSetter = pickDeterministic(
      preferPlayableClipPool(distinctSetterPool.length ? distinctSetterPool : baseSetterPool),
      4,
    );
    if (pickedSetter) usedSlugs.add(pickedSetter.slug);

    const certifiedCoaches = coaches.filter((c) => getEarnedCoachCertCount(c.coaching) >= 1);
    const activeCoaches = coaches.filter((c) => (c.coaching?.total || 0) >= 50);
    const baseCoachPool = certifiedCoaches.length
      ? certifiedCoaches
      : activeCoaches.length
        ? activeCoaches
        : coaches;
    const distinctCoachPool = baseCoachPool.filter((c) => !usedSlugs.has(c.slug));
    const pickedCoach = pickDeterministic(
      preferPlayableClipPool(distinctCoachPool.length ? distinctCoachPool : baseCoachPool),
      2,
    );
    if (pickedCoach) usedSlugs.add(pickedCoach.slug);

    const earnedFoundations = allAthletes.filter((a) => a.foundations?.earned);
    const distinctFoundations = earnedFoundations.filter((a) => !usedSlugs.has(a.slug));
    const pickedFoundations = pickDeterministic(
      preferPlayableClipPool(
        distinctFoundations.length ? distinctFoundations : earnedFoundations,
      ),
      3,
    );

    return {
      dailyPlayer: pickedPlayer,
      dailySetter: pickedSetter,
      dailyCoach: pickedCoach,
      dailyFoundations: pickedFoundations,
    };
  }, [players, setters, coaches, allAthletes]);

  return (
    <div className="w-full">
      {/* Full-bleed editorial Hero (calibrated on mobile so Live Ticker sits right above APWNavDock) */}
      <HomeHero
        kpiStats={kpiStats}
        onExploreLeaderboards={() => navigate("/players")}
        onExploreMap={() => navigate("/map")}
        onOpenOnboarding={() => setOnboardingOpen(true)}
      />
      <APWLiveTicker onSelectSlug={onSelectSlug} onSelectSpot={onSelectSpot} />

      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-12 sm:space-y-14">
        {pinnedAthlete ? (
          <HomePinnedCard
            athlete={pinnedAthlete}
            onSelectAthlete={onSelectAthlete}
            onCompareAthlete={onCompareAthlete}
            onFindSpots={(track) => navigate(`/map?track=${track}&cleared=uncleared`)}
            onUnpin={() => setPinnedAthleteSlug(null)}
          />
        ) : pinnedAthleteSlug && isLoading && allAthletes.length === 0 ? (
          <HomePinnedCardSkeleton />
        ) : allAthletes.length > 0 || (isLoading && !hasError) ? (
          pinPromptDismissed ? (
            <section aria-label="Pin your profile">
              <div className="rounded-2xl border border-zinc-200 dark:border-white/[0.09] bg-white dark:bg-[#09090b] px-4 py-2 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <Pin className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" aria-hidden="true" />
                  <span className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 truncate">
                    Pin your profile to track level-ups and uncleared map spots.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={restorePinPrompt}
                  className="min-h-[44px] px-3 rounded-xl text-xs font-semibold text-zinc-950 dark:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors shrink-0 cursor-pointer whitespace-nowrap"
                >
                  Pin profile
                </button>
              </div>
            </section>
          ) : (
            <HomePinPromptCard
              allAthletes={allAthletes}
              isLoading={isLoading}
              totalPlayers={kpiStats?.totalPlayers}
              onPinAthlete={(slug) => setPinnedAthleteSlug(slug)}
              onSelectAthlete={onSelectAthlete}
              onDismiss={dismissPinPrompt}
            />
          )
        ) : null}

        <HomeKpiGrid
          kpiStats={kpiStats}
          isLoading={isLoading}
          hasError={hasError}
          errorMessage={errorMessage}
          onRetry={triggerRefresh}
          onNavigate={(path) => navigate(path)}
        />

        <HomeSpotlights
          dailyPlayer={dailyPlayer}
          dailySetter={dailySetter}
          dailyCoach={dailyCoach}
          dailyFoundations={dailyFoundations}
          onSelectAthlete={onSelectAthlete}
        />

        <HomeRecentFeed
          recentEvents={recentEvents}
          bySlug={bySlug}
          onSelectSlug={onSelectSlug}
          onSelectSpot={onSelectSpot}
          onExploreLeaderboard={() => navigate("/players")}
        />

        <HomeLevelKey
          onSelectLevel={(level) => navigate(`/players?level=${level}`)}
          onViewFoundationsGraduates={() => navigate("/hof#foundations")}
        />

        <CompactPromoFooter scope="page" pageKind="home" entityKey="home" />
      </div>
    </div>
  );
};
