import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { syncThemeDom, useAppStore } from "./store/useAppStore";
import { useDataStore } from "./store/useDataStore";
import { fetchAthleteDetail, useAPWData } from "./hooks/useAPWData";
import { getAthleteDefaultSection } from "./lib/apw-utils";
import { APWHeader } from "./components/common/APWHeader";
import { APWGlobalSearch } from "./components/common/APWGlobalSearch";
import { APWLiveTicker } from "./components/common/APWLiveTicker";
import { APWNavDock, type APWNavKey } from "./components/common/APWNavDock";
import { APWBaseModal } from "./components/common/APWBaseModal";
import { APWFooter } from "./components/common/APWFooter";
import { APWEmptyState } from "./components/common/APWEmptyState";
import { OfflineIndicator } from "./components/common/OfflineIndicator";
import { ErrorBoundary } from "./components/common/ErrorBoundary";
import { LeaderboardSkeleton } from "./components/common/Skeletons";
import type { Athlete } from "./types";

const HomeView = lazy(() =>
  import("./components/views/HomeView").then((m) => ({ default: m.HomeView })),
);
const RankingsView = lazy(() =>
  import("./components/views/RankingsView").then((m) => ({ default: m.RankingsView })),
);
const HOFView = lazy(() =>
  import("./components/views/HOFView").then((m) => ({ default: m.HOFView })),
);
const PlayerPassport = lazy(() =>
  import("./components/inspector/PlayerPassport").then((m) => ({ default: m.PlayerPassport })),
);
const APWVideoModal = lazy(() =>
  import("./components/common/APWVideoModal").then((m) => ({ default: m.APWVideoModal })),
);
const APWSubmitModal = lazy(() =>
  import("./components/common/APWSubmitModal").then((m) => ({ default: m.APWSubmitModal })),
);
const APWOnboarding = lazy(() =>
  import("./components/common/APWOnboarding").then((m) => ({ default: m.APWOnboarding })),
);

interface ProfileHistoryItem {
  slug: string;
  section: "players" | "coaches";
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
    const m = location.pathname.match(/^\/(players|coaches)\/([^/]+)\/?$/i);
    if (!m) return null;
    return {
      section: m[1].toLowerCase() as "players" | "coaches",
      slug: decodeURIComponent(m[2]).toLowerCase(),
    };
  }, [location.pathname]);

  useAPWData(profileMatch?.slug);

  const theme = useAppStore((s) => s.theme);
  const setSubmitModalOpen = useAppStore((s) => s.setIsSubmitModalOpen);
  const setIsCompareOpen = useAppStore((s) => s.setIsCompareOpen);
  const setCompareOpponentSlug = useAppStore((s) => s.setCompareOpponentSlug);
  const isSubmitModalOpen = useAppStore((s) => s.isSubmitModalOpen);
  const isOnboardingOpen = useAppStore((s) => s.isOnboardingOpen);
  const playingVideoUrl = useAppStore((s) => s.playingVideoUrl);
  const bySlug = useDataStore((s) => s.bySlug);
  const detailLoadingSlugs = useDataStore((s) => s.detailLoadingSlugs);
  const isLoading = useDataStore((s) => s.isLoading);

  // Keep <html class="dark"> and <meta name="theme-color"> synced with store
  useEffect(() => {
    syncThemeDom(theme);
  }, [theme]);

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

  // Hydrate full athlete runs/audits/foundations when opening a Passport
  useEffect(() => {
    if (!profileMatch) return;
    if (!activeAthlete || !activeAthlete.detailsLoaded) {
      void fetchAthleteDetail(profileMatch.slug, false);
    }
  }, [profileMatch, activeAthlete]);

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

  // Update document title dynamically on route changes
  useEffect(() => {
    if (activeAthlete) {
      document.title = `${activeAthlete.name} | APEX PARKOUR WORLD`;
    } else if (location.pathname.startsWith("/coaches")) {
      document.title = "Coaches | APEX PARKOUR WORLD";
    } else if (location.pathname.startsWith("/hof")) {
      document.title = "Hall of Fame | APEX PARKOUR WORLD";
    } else if (location.pathname.startsWith("/players")) {
      document.title = "Players | APEX PARKOUR WORLD";
    } else {
      document.title = "APEX PARKOUR WORLD";
    }
  }, [activeAthlete, location.pathname]);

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
    const isProfilePath = (p?: string) => Boolean(p && /^\/(players|coaches)\/[^/]+/i.test(p));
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
      section: "players" | "coaches" = "players",
      options?: { compareSlug?: string; openCompare?: boolean },
    ) => {
      const bg = profileMatch
        ? resolvedBackground
        : { pathname: location.pathname || "/home", search: location.search || "" };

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
    (athlete: Athlete, preferredSection?: "players" | "coaches") => {
      const section = preferredSection || getAthleteDefaultSection(athlete);
      openProfile(athlete.slug, section);
    },
    [openProfile],
  );

  const handleCompareAthlete = useCallback(
    (athlete: Athlete, preferredSection?: "players" | "coaches") => {
      const section = preferredSection || getAthleteDefaultSection(athlete);
      const pinned = useAppStore.getState().pinnedAthleteSlug;
      const compareSlug = pinned && pinned !== athlete.slug ? pinned : undefined;
      openProfile(athlete.slug, section, { openCompare: true, compareSlug });
    },
    [openProfile],
  );

  const handleSelectSlug = useCallback(
    (slug: string) => {
      const target = bySlug[slug];
      if (target) {
        handleSelectAthlete(target);
      } else {
        openProfile(slug, "players");
      }
    },
    [bySlug, handleSelectAthlete, openProfile],
  );

  const handleCloseModal = useCallback(() => {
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
    navigate,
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

  const activeNavKey: APWNavKey = useMemo(() => {
    if (resolvedBackground.pathname.startsWith("/coaches")) return "coaches";
    if (resolvedBackground.pathname.startsWith("/hof")) return "hof";
    if (resolvedBackground.pathname.startsWith("/players")) return "players";
    return "home";
  }, [resolvedBackground.pathname]);

  const handleNavDockSelect = useCallback(
    (key: APWNavKey) => {
      if (key === "submit") {
        setSubmitModalOpen(true);
        return;
      }
      if (key === "home") navigate("/home");
      else if (key === "players") navigate("/players");
      else if (key === "coaches") navigate("/coaches");
      else if (key === "hof") navigate("/hof");
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [navigate, setSubmitModalOpen],
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#f8fafc] dark:bg-[#030303] text-zinc-900 dark:text-zinc-100 font-sans selection:bg-zinc-500/20">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[200] focus:px-4 focus:py-2.5 focus:rounded-xl focus:bg-zinc-900 focus:text-white dark:focus:bg-white dark:focus:text-black focus:text-xs focus:font-display focus:font-bold focus:uppercase focus:tracking-wider focus:shadow-lg"
      >
        Skip to content
      </a>

      <APWHeader activeProfileSlug={profileMatch?.slug} />
      {activeNavKey !== "home" && <APWLiveTicker onSelectSlug={handleSelectSlug} />}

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
              <Route path="/" element={<Navigate to="/home" replace />} />
              <Route
                path="/home"
                element={
                  <HomeView
                    onSelectAthlete={handleSelectAthlete}
                    onSelectSlug={handleSelectSlug}
                  />
                }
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
              <Route path="*" element={<Navigate to="/home" replace />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </main>

      <APWFooter />
      <APWNavDock activeKey={activeNavKey} onSelect={handleNavDockSelect} />

      {/* Global Command Palette Search Modal (Cmd+K / /) */}
      <APWGlobalSearch onSelectAthlete={handleSelectAthlete} />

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
                onSelectAthlete={(target) => handleSelectAthlete(target)}
              />
            </Suspense>
          ) : isLoading || isActiveDetailLoading ? (
            <div className="py-16 text-center text-sm font-mono text-zinc-500 dark:text-zinc-400">
              Loading public record...
            </div>
          ) : (
            <APWEmptyState
              title="Profile not found"
              description={`No player or coach matching "${profileMatch?.slug}" was found on the public record.`}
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
