import React, { Suspense, lazy, startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeftRight, Pin } from "lucide-react";
import { syncThemeDom, useAppStore } from "./store/useAppStore";
import { useDataStore } from "./store/useDataStore";
import { fetchAthleteDetail, useAPWData } from "./hooks/useAPWData";
import { cn, getAthleteDefaultSection, scrollToTopSmooth } from "./lib/apw-utils";
import { getStaticRouteTitle } from "./lib/apw-meta";
import { APWHeader } from "./components/common/APWHeader";
import { APWGlobalSearch } from "./components/common/APWGlobalSearch";
import { APWNavDock, type APWNavKey } from "./components/common/APWNavDock";
import { APWBaseModal } from "./components/common/APWBaseModal";
import { APWFooter } from "./components/common/APWFooter";
import { APWEmptyState } from "./components/common/APWEmptyState";
import { OfflineIndicator } from "./components/common/OfflineIndicator";
import { ErrorBoundary } from "./components/common/ErrorBoundary";
import { LeaderboardSkeleton } from "./components/common/Skeletons";
import type { Athlete, ProfileSection } from "./types";

async function retryImport<T>(factory: () => Promise<T>): Promise<T> {
  try {
    return await factory();
  } catch (firstErr) {
    await new Promise((resolve) => window.setTimeout(resolve, 350));
    try {
      return await factory();
    } catch {
      throw firstErr;
    }
  }
}

const HomeView = lazy(() =>
  retryImport(() => import("./components/views/HomeView").then((m) => ({ default: m.HomeView }))),
);
const MapView = lazy(() =>
  retryImport(() => import("./components/views/MapView").then((m) => ({ default: m.MapView }))),
);
const RankingsView = lazy(() =>
  retryImport(() =>
    import("./components/views/RankingsView").then((m) => ({ default: m.RankingsView })),
  ),
);
const HOFView = lazy(() =>
  retryImport(() => import("./components/views/HOFView").then((m) => ({ default: m.HOFView }))),
);
const NotFoundView = lazy(() =>
  retryImport(() =>
    import("./components/views/NotFoundView").then((m) => ({ default: m.NotFoundView })),
  ),
);
const PlayerPassport = lazy(() =>
  retryImport(() =>
    import("./components/inspector/PlayerPassport").then((m) => ({ default: m.PlayerPassport })),
  ),
);
const APWVideoModal = lazy(() =>
  retryImport(() =>
    import("./components/common/APWVideoModal").then((m) => ({ default: m.APWVideoModal })),
  ),
);
const APWSubmitModal = lazy(() =>
  retryImport(() =>
    import("./components/common/APWSubmitModal").then((m) => ({ default: m.APWSubmitModal })),
  ),
);
const APWOnboarding = lazy(() =>
  retryImport(() =>
    import("./components/common/APWOnboarding").then((m) => ({ default: m.APWOnboarding })),
  ),
);

interface ProfileHistoryItem {
  slug: string;
  section: ProfileSection;
}

interface ProfileModalState {
  items: ProfileHistoryItem[];
  index: number;
}

interface RouteBackgroundState {
  backgroundPath?: string;
  backgroundSearch?: string;
  openedInApp?: boolean;
}

const ViewFallback: React.FC = () => (
  <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
    <LeaderboardSkeleton />
  </div>
);

export default function App() {
  const location = useLocation();
  const navigate = useNavigate();

  const profileMatch = useMemo(() => {
    const m = location.pathname.match(/^\/(players|setters|coaches)\/([^/]+)\/?$/i);
    if (!m) return null;
    let decodedSlug = m[2];
    try {
      decodedSlug = decodeURIComponent(m[2]);
    } catch {
      // Keep raw segment if URL contains malformed percent-encoding
    }
    return {
      section: m[1].toLowerCase() as ProfileSection,
      slug: decodedSlug.toLowerCase(),
    };
  }, [location.pathname]);

  useAPWData(profileMatch?.slug);

  const theme = useAppStore((s) => s.theme);
  const openSubmitModal = useAppStore((s) => s.openSubmitModal);
  const isCompareOpen = useAppStore((s) => s.isCompareOpen);
  const setIsCompareOpen = useAppStore((s) => s.setIsCompareOpen);
  const setCompareOpponentSlug = useAppStore((s) => s.setCompareOpponentSlug);
  const lastRankingsMode = useAppStore((s) => s.lastRankingsMode);
  const setLastRankingsMode = useAppStore((s) => s.setLastRankingsMode);
  const pinnedAthleteSlug = useAppStore((s) => s.pinnedAthleteSlug);
  const setPinnedAthleteSlug = useAppStore((s) => s.setPinnedAthleteSlug);
  const setIsMapInspectorOpen = useAppStore((s) => s.setIsMapInspectorOpen);
  const isSubmitModalOpen = useAppStore((s) => s.isSubmitModalOpen);
  const isOnboardingOpen = useAppStore((s) => s.isOnboardingOpen);
  const isSearchOpen = useAppStore((s) => s.isSearchOpen);
  const playingVideoUrl = useAppStore((s) => s.playingVideoUrl);
  const bySlug = useDataStore((s) => s.bySlug);
  const spots = useDataStore((s) => s.spots);
  const detailLoadingSlugs = useDataStore((s) => s.detailLoadingSlugs);
  const detailErrors = useDataStore((s) => s.detailErrors);
  const clearDetailError = useDataStore((s) => s.clearDetailError);
  const isLoading = useDataStore((s) => s.isLoading);

  // Keep <html class="dark"> and <meta name="theme-color"> synced with store
  useEffect(() => {
    syncThemeDom(theme);
  }, [theme]);

  // Prevent browser heuristic scroll restoration from dropping SPA route changes mid-page
  useEffect(() => {
    if (typeof window !== "undefined" && "scrollRestoration" in window.history) {
      window.history.scrollRestoration = "manual";
    }
  }, []);

  // Atomic modal history state (StrictMode-safe — never calls setState inside another updater)
  const [modalNav, setModalNav] = useState<ProfileModalState>({ items: [], index: -1 });
  const [returnTarget, setReturnTarget] = useState<{ pathname: string; search: string }>({
    pathname: "/players",
    search: "",
  });
  const openedInAppRef = useRef(false);

  const activeAthlete = profileMatch ? bySlug[profileMatch.slug] || null : null;
  const isActiveDetailLoading = profileMatch
    ? Boolean(detailLoadingSlugs[profileMatch.slug])
    : false;
  const activeDetailError = profileMatch ? detailErrors[profileMatch.slug] || null : null;

  // Hydrate full athlete runs/audits/foundations when opening a Passport
  useEffect(() => {
    if (!profileMatch) return;
    if (activeDetailError) return;
    if (!activeAthlete || !activeAthlete.detailsLoaded) {
      void fetchAthleteDetail(profileMatch.slug, false);
    }
  }, [profileMatch, activeAthlete, activeDetailError]);

  // Keep modal stack synchronized when browser Back/Forward changes the route
  useEffect(() => {
    if (!profileMatch) {
      setModalNav({ items: [], index: -1 });
      openedInAppRef.current = false;
      return;
    }
    setModalNav((prev) => {
      const current = prev.items[prev.index];
      if (
        current &&
        current.slug === profileMatch.slug &&
        current.section === profileMatch.section
      ) {
        return prev;
      }
      const existingIdx = prev.items.findIndex(
        (item) => item.slug === profileMatch.slug && item.section === profileMatch.section,
      );
      if (existingIdx !== -1) {
        return { items: prev.items, index: existingIdx };
      }
      return {
        items: [{ slug: profileMatch.slug, section: profileMatch.section }],
        index: 0,
      };
    });
  }, [profileMatch]);

  // Resolve active map spot (if viewing /map/:spotSlug or /map?spot=...) for title & sister app deep-links
  const activeMapSpot = useMemo(() => {
    const mapSpotMatch = location.pathname.match(/^\/map\/([^/]+)\/?$/i);
    if (!mapSpotMatch && location.pathname !== "/map") return null;
    const rawSlug = mapSpotMatch
      ? (() => {
          try {
            return decodeURIComponent(mapSpotMatch[1]).toLowerCase();
          } catch {
            return mapSpotMatch[1].toLowerCase();
          }
        })()
      : null;
    const spotParam = new URLSearchParams(location.search).get("spot");
    if (rawSlug) {
      return spots.find((s) => s.slug.toLowerCase() === rawSlug || s.id === rawSlug) || null;
    }
    if (spotParam) {
      return spots.find((s) => s.id === spotParam || s.slug === spotParam) || null;
    }
    return null;
  }, [location.pathname, location.search, spots]);

  // Update document title dynamically on route changes (matching server/prerender titles)
  useEffect(() => {
    if (activeAthlete) {
      document.title = `${activeAthlete.name} | APEX PARKOUR WORLD`;
      return;
    }

    if (activeMapSpot) {
      const trackLabel = activeMapSpot.track === "speed" ? "Speed" : "Skill";
      document.title = `${activeMapSpot.name} (${trackLabel}) | APEX PARKOUR WORLD`;
      return;
    }

    if (location.pathname === "/map") {
      const setterParam = new URLSearchParams(location.search).get("setter")?.toLowerCase();
      const matchedSetter = setterParam ? bySlug[setterParam] : null;
      if (matchedSetter) {
        document.title = `Spots set by ${matchedSetter.name} | APEX PARKOUR WORLD`;
        return;
      }
    }

    document.title = getStaticRouteTitle(location.pathname);
  }, [activeAthlete, activeMapSpot, bySlug, location.pathname, location.search]);

  // Reset compare drawer ONLY when the active athlete slug changes outside an explicit openCompare launch
  const prevProfileSlugRef = useRef<string | null>(profileMatch?.slug ?? null);
  const pendingCompareOpenRef = useRef(false);
  useEffect(() => {
    const nextSlug = profileMatch?.slug ?? null;
    if (prevProfileSlugRef.current !== nextSlug) {
      prevProfileSlugRef.current = nextSlug;
      if (pendingCompareOpenRef.current) {
        pendingCompareOpenRef.current = false;
        return;
      }
      const params = new URLSearchParams(location.search);
      if (!params.get("compare")) {
        setIsCompareOpen(false);
        setCompareOpponentSlug(null);
      }
    }
  }, [profileMatch?.slug, location.search, setIsCompareOpen, setCompareOpponentSlug]);

  const routeState = (location.state as RouteBackgroundState | null) || null;
  const resolvedBackground = useMemo(() => {
    const isProfilePath = (p?: string) =>
      Boolean(p && /^\/(players|setters|coaches)\/[^/]+/i.test(p));
    if (profileMatch) {
      if (routeState?.backgroundPath && !isProfilePath(routeState.backgroundPath)) {
        return {
          pathname: routeState.backgroundPath,
          search: routeState.backgroundSearch || "",
        };
      }
      if (returnTarget.pathname && !isProfilePath(returnTarget.pathname)) {
        return returnTarget;
      }
      return { pathname: `/${profileMatch.section}`, search: "" };
    }
    return { pathname: location.pathname, search: location.search };
  }, [
    profileMatch,
    routeState?.backgroundPath,
    routeState?.backgroundSearch,
    returnTarget,
    location.pathname,
    location.search,
  ]);

  const openProfile = useCallback(
    (
      slug: string,
      section: ProfileSection = "players",
      options?: { compareSlug?: string; openCompare?: boolean },
    ) => {
      clearDetailError(slug.toLowerCase());
      const bg = profileMatch
        ? resolvedBackground
        : { pathname: location.pathname || "/", search: location.search || "" };

      const alreadyInModal = Boolean(profileMatch);
      if (!alreadyInModal) {
        openedInAppRef.current = true;
        setReturnTarget(bg);
        setModalNav({ items: [{ slug, section }], index: 0 });
      } else {
        setModalNav((prev) => {
          const trimmed = prev.items.slice(0, prev.index + 1);
          const nextItems = [...trimmed, { slug, section }];
          return { items: nextItems, index: nextItems.length - 1 };
        });
      }

      if (options?.openCompare) {
        pendingCompareOpenRef.current = true;
        setCompareOpponentSlug(options.compareSlug || null);
        setIsCompareOpen(true);
      }

      const qs = options?.compareSlug
        ? `?compare=${encodeURIComponent(options.compareSlug)}`
        : "";

      // Push ONCE when opening modal from a background page; replace in-modal hops
      // so closing returns cleanly without leaving ghost entries in browser Back history.
      navigate(`/${section}/${slug}${qs}`, {
        replace: alreadyInModal,
        state: {
          backgroundPath: bg.pathname,
          backgroundSearch: bg.search,
          openedInApp: true,
        } satisfies RouteBackgroundState,
      });
    },
    [
      clearDetailError,
      location.pathname,
      location.search,
      navigate,
      profileMatch,
      resolvedBackground,
      setCompareOpponentSlug,
      setIsCompareOpen,
    ],
  );

  const handleSelectAthlete = useCallback(
    (athlete: Athlete, preferredSection?: ProfileSection) => {
      const section = preferredSection || getAthleteDefaultSection(athlete);
      openProfile(athlete.slug, section);
    },
    [openProfile],
  );

  const handleCompareAthlete = useCallback(
    (athlete: Athlete, preferredSection?: ProfileSection) => {
      const section = preferredSection || getAthleteDefaultSection(athlete);
      openProfile(athlete.slug, section, { openCompare: true });
    },
    [openProfile],
  );

  const handleSelectSlug = useCallback(
    (slug: string, preferredSection?: ProfileSection) => {
      const target = bySlug[slug];
      if (target) {
        handleSelectAthlete(target, preferredSection);
      } else {
        openProfile(slug, preferredSection || "players");
      }
    },
    [bySlug, handleSelectAthlete, openProfile],
  );

  const handleViewOnMap = useCallback(
    (params: {
      setterSlug?: string;
      spotId?: string;
      country?: string;
      city?: string;
      query?: string;
      track?: "speed" | "skill";
      cleared?: "cleared" | "uncleared";
    }) => {
      setModalNav({ items: [], index: -1 });
      setIsCompareOpen(false);
      openedInAppRef.current = false;
      const searchParams = new URLSearchParams();
      if (params.setterSlug) searchParams.set("setter", params.setterSlug);
      if (params.country) searchParams.set("country", params.country);
      if (params.city) searchParams.set("city", params.city);
      if (params.query) searchParams.set("q", params.query);
      if (params.track) searchParams.set("track", params.track);
      if (params.cleared) searchParams.set("cleared", params.cleared);
      if (params.spotId) {
        const matchedSpot = spots.find((s) => s.id === params.spotId || s.slug === params.spotId);
        if (
          matchedSpot &&
          !params.setterSlug &&
          !params.country &&
          !params.city &&
          !params.query &&
          !params.track &&
          !params.cleared
        ) {
          navigate(`/map/${encodeURIComponent(matchedSpot.slug)}`);
          return;
        }
        searchParams.set("spot", params.spotId);
      }
      const qs = searchParams.toString();
      navigate(qs ? `/map?${qs}` : "/map");
    },
    [navigate, setIsCompareOpen, spots],
  );

  const handleSelectSpot = useCallback(
    (spotId: string, options?: { setterSlug?: string; isMultiSpot?: boolean }) => {
      if (options?.isMultiSpot && options?.setterSlug) {
        navigate(`/map?setter=${encodeURIComponent(options.setterSlug)}`);
        return;
      }
      const matched = spots.find((s) => s.id === spotId || s.slug === spotId);
      if (matched) {
        navigate(`/map/${encodeURIComponent(matched.slug)}`);
      } else {
        navigate(`/map?spot=${encodeURIComponent(spotId)}`);
      }
    },
    [navigate, spots],
  );

  const handleCloseModal = useCallback(() => {
    if (profileMatch?.slug) {
      clearDetailError(profileMatch.slug);
    }
    setModalNav({ items: [], index: -1 });
    setIsCompareOpen(false);
    // Trust only the in-memory ref (never persisted location.state) so reloading or duplicating a tab
    // never calls navigate(-1) and ejects the user from the app.
    const wasOpenedInApp = openedInAppRef.current;
    openedInAppRef.current = false;
    if (wasOpenedInApp) {
      navigate(-1);
    } else {
      const dest = `${resolvedBackground.pathname}${resolvedBackground.search}`;
      navigate(dest, { replace: true });
    }
  }, [
    clearDetailError,
    navigate,
    profileMatch?.slug,
    resolvedBackground.pathname,
    resolvedBackground.search,
    setIsCompareOpen,
  ]);

  const handleModalBack = useCallback(() => {
    if (modalNav.index <= 0) return;
    const prev = modalNav.items[modalNav.index - 1];
    if (!prev) return;
    setModalNav((state) => ({ ...state, index: Math.max(0, state.index - 1) }));
    navigate(`/${prev.section}/${prev.slug}`, {
      replace: true,
      state: {
        backgroundPath: resolvedBackground.pathname,
        backgroundSearch: resolvedBackground.search,
        openedInApp: openedInAppRef.current || Boolean(routeState?.openedInApp),
      } satisfies RouteBackgroundState,
    });
  }, [
    modalNav.index,
    modalNav.items,
    navigate,
    resolvedBackground.pathname,
    resolvedBackground.search,
    routeState?.openedInApp,
  ]);

  const handleModalForward = useCallback(() => {
    if (modalNav.index >= modalNav.items.length - 1) return;
    const next = modalNav.items[modalNav.index + 1];
    if (!next) return;
    setModalNav((state) => ({
      ...state,
      index: Math.min(state.items.length - 1, state.index + 1),
    }));
    navigate(`/${next.section}/${next.slug}`, {
      replace: true,
      state: {
        backgroundPath: resolvedBackground.pathname,
        backgroundSearch: resolvedBackground.search,
        openedInApp: openedInAppRef.current || Boolean(routeState?.openedInApp),
      } satisfies RouteBackgroundState,
    });
  }, [
    modalNav.index,
    modalNav.items,
    navigate,
    resolvedBackground.pathname,
    resolvedBackground.search,
    routeState?.openedInApp,
  ]);

  // Remember last Rankings tab (Players | Setters | Coaches) for smart nav dock / header jumps
  useEffect(() => {
    const p = resolvedBackground.pathname;
    if (p === "/setters" || p.startsWith("/setters/")) {
      setLastRankingsMode("setters");
    } else if (p === "/coaches" || p.startsWith("/coaches/")) {
      setLastRankingsMode("coaches");
    } else if (p === "/players" || p.startsWith("/players/")) {
      setLastRankingsMode("players");
    }
  }, [resolvedBackground.pathname, setLastRankingsMode]);

  const activeNavKey: APWNavKey = useMemo(() => {
    const p = resolvedBackground.pathname;
    if (p === "/map" || p.startsWith("/map/")) return "map";
    if (p.startsWith("/players") || p.startsWith("/setters") || p.startsWith("/coaches")) {
      return "rankings";
    }
    if (p.startsWith("/hof")) return "hof";
    return "home";
  }, [resolvedBackground.pathname]);

  // Clear map inspector dock-hiding flag whenever leaving /map
  useEffect(() => {
    if (activeNavKey !== "map") {
      setIsMapInspectorOpen(false);
    }
  }, [activeNavKey, setIsMapInspectorOpen]);

  // Canonical page key: changes on real page navigations, stays stable across
  // profile modal open/close (/players -> /players/:slug) and map spot selection (/map -> /map/:slug).
  const pageScrollKey = useMemo(() => {
    const p = resolvedBackground.pathname;
    if (p === "/" || p === "/home" || p.startsWith("/home/")) return "/home";
    if (p === "/map" || p.startsWith("/map/")) return "/map";
    if (p.startsWith("/players")) return "/players";
    if (p.startsWith("/setters")) return "/setters";
    if (p.startsWith("/coaches")) return "/coaches";
    if (p === "/hof" || p.startsWith("/hof/")) return "/hof";
    return p;
  }, [resolvedBackground.pathname]);

  const prevPageScrollKeyRef = useRef(pageScrollKey);
  useLayoutEffect(() => {
    if (prevPageScrollKeyRef.current === pageScrollKey) return;
    prevPageScrollKeyRef.current = pageScrollKey;

    const resetScrollToTop = () => {
      window.scrollTo({ top: 0, left: 0, behavior: "auto" });
      if (document.documentElement) document.documentElement.scrollTop = 0;
      if (document.body) document.body.scrollTop = 0;
    };

    resetScrollToTop();
    if (!location.hash) {
      const rafId = window.requestAnimationFrame(resetScrollToTop);
      return () => window.cancelAnimationFrame(rafId);
    }
  }, [pageScrollKey, location.hash]);

  const handleNavDockSelect = useCallback(
    (key: APWNavKey) => {
      if (key === "submit") {
        openSubmitModal(null);
        return;
      }
      const isSameTab = key === activeNavKey;
      if (isSameTab) {
        if (key !== "map") {
          scrollToTopSmooth();
          if (window.scrollY < 40) {
            useDataStore.getState().triggerRefresh();
          }
        }
        return;
      }
      startTransition(() => {
        if (key === "home") navigate("/");
        else if (key === "map") navigate("/map");
        else if (key === "rankings") navigate(`/${lastRankingsMode}`);
        else if (key === "hof") navigate("/hof");
      });
    },
    [activeNavKey, lastRankingsMode, navigate, openSubmitModal],
  );

  const hasAnyModalOpen = Boolean(
    profileMatch || isSearchOpen || isSubmitModalOpen || isOnboardingOpen || playingVideoUrl,
  );
  const isMapView = activeNavKey === "map";

  return (
    <div className="min-h-screen flex flex-col bg-[#fafafa] dark:bg-[#030303] text-zinc-900 dark:text-zinc-100 font-sans selection:bg-zinc-900 selection:text-white dark:selection:bg-white dark:selection:text-zinc-950">
      <div
        inert={hasAnyModalOpen}
        aria-hidden={hasAnyModalOpen || undefined}
        className="min-h-screen flex flex-col flex-1"
      >
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[200] focus:px-4 focus:py-2.5 focus:rounded-xl focus:bg-zinc-950 focus:text-white dark:focus:bg-white dark:focus:text-black focus:text-xs focus:font-semibold focus:shadow-lg"
        >
          Skip to content
        </a>

        <APWHeader
          activeAthleteSlug={activeAthlete?.slug ?? null}
          activeAthleteName={activeAthlete?.name ?? null}
          hasSpeedRuns={Boolean(activeAthlete && activeAthlete.speedRuns > 0)}
          hasSkillRuns={Boolean(activeAthlete && activeAthlete.skillRuns > 0)}
          hasSpeedSets={Boolean(activeAthlete?.setterStats && activeAthlete.setterStats.speedSets > 0)}
          hasSkillSets={Boolean(activeAthlete?.setterStats && activeAthlete.setterStats.skillSets > 0)}
          activeSpotName={activeMapSpot?.name ?? null}
          activeSpotTrack={activeMapSpot?.track ?? null}
        />

        <main id="main-content" tabIndex={-1} className="flex-1 w-full focus:outline-none">
          <ErrorBoundary resetKey={resolvedBackground.pathname}>
            <Suspense fallback={<ViewFallback />}>
              <Routes
                location={{
                  ...location,
                  pathname: resolvedBackground.pathname,
                  search: resolvedBackground.search,
                }}
              >
                <Route
                  path="/"
                  element={
                    <HomeView
                      onSelectAthlete={handleSelectAthlete}
                      onCompareAthlete={handleCompareAthlete}
                      onSelectSlug={handleSelectSlug}
                      onSelectSpot={handleSelectSpot}
                    />
                  }
                />
                <Route path="/home" element={<Navigate to="/" replace />} />
                <Route
                  path="/map"
                  element={<MapView onSelectAthlete={handleSelectAthlete} />}
                />
                <Route
                  path="/map/:spotSlug"
                  element={<MapView onSelectAthlete={handleSelectAthlete} />}
                />
                <Route
                  path="/players"
                  element={
                    <RankingsView
                      mode="players"
                      onSelectAthlete={handleSelectAthlete}
                      onCompareAthlete={handleCompareAthlete}
                    />
                  }
                />
                <Route
                  path="/setters"
                  element={
                    <RankingsView
                      mode="setters"
                      onSelectAthlete={handleSelectAthlete}
                      onCompareAthlete={handleCompareAthlete}
                    />
                  }
                />
                <Route
                  path="/coaches"
                  element={
                    <RankingsView
                      mode="coaches"
                      onSelectAthlete={handleSelectAthlete}
                      onCompareAthlete={handleCompareAthlete}
                    />
                  }
                />
                <Route
                  path="/hof"
                  element={<HOFView onSelectAthlete={handleSelectAthlete} />}
                />
                <Route path="*" element={<NotFoundView />} />
              </Routes>
            </Suspense>
          </ErrorBoundary>
        </main>

        {!isMapView && <APWFooter />}
        <APWNavDock activeKey={activeNavKey} onSelect={handleNavDockSelect} />
      </div>

      {/* Global Command Palette Search Modal (Cmd+K / /) */}
      <APWGlobalSearch
        onSelectAthlete={handleSelectAthlete}
        onCompareAthlete={handleCompareAthlete}
      />

      {/* Deep-linkable Profile Passport Modal */}
      <APWBaseModal
        isOpen={Boolean(profileMatch)}
        onClose={handleCloseModal}
        title={activeAthlete?.name || "Public Record Profile"}
        canBack={modalNav.index > 0}
        canForward={modalNav.index >= 0 && modalNav.index < modalNav.items.length - 1}
        onBack={handleModalBack}
        onForward={handleModalForward}
        historyKey={profileMatch?.slug}
        headerActions={
          activeAthlete ? (
            <>
              <button
                type="button"
                onClick={() =>
                  setPinnedAthleteSlug(
                    pinnedAthleteSlug === activeAthlete.slug ? null : activeAthlete.slug,
                  )
                }
                aria-pressed={pinnedAthleteSlug === activeAthlete.slug}
                aria-label={
                  pinnedAthleteSlug === activeAthlete.slug
                    ? "Unpin profile"
                    : "Pin as my profile"
                }
                title={
                  pinnedAthleteSlug === activeAthlete.slug
                    ? "Pinned as your profile"
                    : "Pin as your profile"
                }
                className={cn(
                  "min-h-[44px] min-w-[44px] sm:min-w-0 px-3 sm:px-3.5 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-medium border transition-colors cursor-pointer",
                  pinnedAthleteSlug === activeAthlete.slug
                    ? "border-zinc-900/40 dark:border-white/35 bg-zinc-900/10 dark:bg-white/15 text-zinc-950 dark:text-white"
                    : "border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10",
                )}
              >
                <Pin
                  className="w-3.5 h-3.5"
                  fill={pinnedAthleteSlug === activeAthlete.slug ? "currentColor" : "none"}
                  aria-hidden="true"
                />
                <span className="hidden sm:inline">
                  {pinnedAthleteSlug === activeAthlete.slug ? "Pinned" : "Pin"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (isCompareOpen) {
                    setIsCompareOpen(false);
                    const nextParams = new URLSearchParams(location.search);
                    if (nextParams.has("compare")) {
                      nextParams.delete("compare");
                      const qs = nextParams.toString();
                      navigate(qs ? `${location.pathname}?${qs}` : location.pathname, {
                        replace: true,
                        state: location.state,
                      });
                    }
                  } else {
                    setIsCompareOpen(true);
                  }
                }}
                aria-pressed={isCompareOpen}
                aria-label={isCompareOpen ? "Hide comparison" : "Compare with another athlete"}
                title={isCompareOpen ? "Hide comparison" : "Compare side-by-side"}
                className={cn(
                  "min-h-[44px] min-w-[44px] sm:min-w-0 px-3 sm:px-3.5 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-medium border transition-colors cursor-pointer",
                  isCompareOpen
                    ? "border-zinc-900/40 dark:border-white/35 bg-zinc-900/10 dark:bg-white/15 text-zinc-950 dark:text-white"
                    : "border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10",
                )}
              >
                <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">
                  {isCompareOpen ? "Comparing" : "Compare"}
                </span>
              </button>
            </>
          ) : undefined
        }
      >
        <ErrorBoundary resetKey={profileMatch?.slug}>
          {activeAthlete ? (
            <Suspense
              fallback={
                <div className="py-16 text-center text-sm font-mono text-zinc-500 dark:text-zinc-400">
                  Loading passport...
                </div>
              }
            >
              <PlayerPassport
                athlete={activeAthlete}
                section={profileMatch?.section}
                isDetailLoading={isActiveDetailLoading}
                detailError={activeDetailError}
                onRetryDetail={() => {
                  if (profileMatch) void fetchAthleteDetail(profileMatch.slug, true);
                }}
                onViewOnMap={handleViewOnMap}
                onSelectAthlete={(target, preferredSection) =>
                  handleSelectAthlete(
                    target,
                    preferredSection ||
                      (profileMatch?.section === "coaches" && target.coaching
                        ? "coaches"
                        : profileMatch?.section === "setters" && target.setterStats
                          ? "setters"
                          : undefined),
                  )
                }
                onSwapComparison={(nextPrimary, nextOpponentSlug) =>
                  openProfile(
                    nextPrimary.slug,
                    profileMatch?.section === "coaches" && nextPrimary.coaching
                      ? "coaches"
                      : profileMatch?.section === "setters" && nextPrimary.setterStats
                        ? "setters"
                        : getAthleteDefaultSection(nextPrimary),
                    { openCompare: true, compareSlug: nextOpponentSlug },
                  )
                }
              />
            </Suspense>
          ) : isLoading || isActiveDetailLoading ? (
            <div className="py-16 text-center text-sm font-mono text-zinc-500 dark:text-zinc-400">
              Loading public record...
            </div>
          ) : (
            <APWEmptyState
              title="Profile not found"
              description={`No player, setter, or coach matching "${profileMatch?.slug}" was found on the public record.`}
              actionLabel="Back to leaderboards"
              onAction={handleCloseModal}
            />
          )}
        </ErrorBoundary>
      </APWBaseModal>

      <Suspense fallback={null}>
        {playingVideoUrl && <APWVideoModal />}
        {isSubmitModalOpen && <APWSubmitModal />}
        {isOnboardingOpen && <APWOnboarding />}
      </Suspense>
      <OfflineIndicator />
    </div>
  );
}
