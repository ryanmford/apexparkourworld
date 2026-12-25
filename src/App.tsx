import React, { Suspense, lazy, startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { syncThemeDom, useAppStore } from "./store/useAppStore";
import { useDataStore } from "./store/useDataStore";
import { fetchAthleteDetail, useAPWData } from "./hooks/useAPWData";
import {
  captureIncomingUtmParams,
  formatEntityFlags,
  getAthleteDefaultSection,
  isAthleteDetailsHydrated,
  scrollToTopSmooth,
  type AuditSubmissionCategory,
  type SubmitModalMode,
} from "./lib/apw-utils";
import {
  OG_IMAGE_CACHE_BUST,
  buildAthleteJsonLd,
  buildDefaultWebApplicationJsonLd,
  buildSpotJsonLd,
  getStaticRouteTitle,
  isKnownAppRoute,
  resolveAthleteLookup,
  resolveSpotLookup,
  syncClientJsonLd,
} from "./lib/apw-meta";
import {
  hasActiveModalHistorySlot,
  hasBlockingModalForSearch,
  useHasOpenModal,
} from "./hooks/useModalBehavior";
import { useTouchZoomPolicy } from "./hooks/useTouchZoomPolicy";
import { APWHeader } from "./components/common/APWHeader";
import { APWNavDock, type APWNavKey } from "./components/common/APWNavDock";
import { APWBaseModal } from "./components/common/APWBaseModal";
import { APWFooter } from "./components/common/APWFooter";
import { APWEmptyState } from "./components/common/APWEmptyState";
import { OfflineIndicator } from "./components/common/OfflineIndicator";
import { ErrorBoundary } from "./components/common/ErrorBoundary";
import { ModalChunkErrorBoundary } from "./components/common/ModalChunkBoundary";
import { LeaderboardSkeleton } from "./components/common/Skeletons";
import {
  flushPendingSwUpdateReload,
  getLazyRetryEpoch,
  registerAutoReloadBusyCheck,
} from "./lib/pwa-reload-guard";
import {
  preloadRouteChunk,
  scheduleIdleCoreChunkWarmup,
} from "./lib/route-preload";
import type { Athlete, ProfileSection } from "./types";

async function retryImport<T>(factory: () => Promise<T>): Promise<T> {
  try {
    return await factory();
  } catch (firstErr) {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      throw firstErr;
    }
    await new Promise((resolve) => window.setTimeout(resolve, 350));
    try {
      return await factory();
    } catch {
      throw firstErr;
    }
  }
}

/**
 * Re-creates `React.lazy` whenever `bumpLazyRetryEpoch()` increments so tapping Retry
 * after an offline or dropped-signal chunk miss discards React's cached rejected promise.
 */
function createResettableLazy<T>(
  factory: () => Promise<{ default: T }>,
): T {
  const typedFactory = factory as unknown as () => Promise<{
    default: React.ComponentType<Record<string, unknown>>;
  }>;
  let cachedEpoch = -1;
  let LazyComp = lazy(() => retryImport(typedFactory));
  const ResettableLazy = (props: Record<string, unknown>) => {
    const epoch = getLazyRetryEpoch();
    if (epoch !== cachedEpoch) {
      cachedEpoch = epoch;
      LazyComp = lazy(() => retryImport(typedFactory));
    }
    return <LazyComp {...props} />;
  };
  return ResettableLazy as unknown as T;
}

const HomeView = createResettableLazy(() =>
  import("./components/views/HomeView").then((m) => ({ default: m.HomeView })),
);
const MapView = createResettableLazy(() =>
  import("./components/views/MapView").then((m) => ({ default: m.MapView })),
);
const RankingsView = createResettableLazy(() =>
  import("./components/views/RankingsView").then((m) => ({ default: m.RankingsView })),
);
const HOFView = createResettableLazy(() =>
  import("./components/views/HOFView").then((m) => ({ default: m.HOFView })),
);
const NotFoundView = createResettableLazy(() =>
  import("./components/views/NotFoundView").then((m) => ({ default: m.NotFoundView })),
);
const PlayerPassport = createResettableLazy(() =>
  import("./components/inspector/PlayerPassport").then((m) => ({ default: m.PlayerPassport })),
);
const APWVideoModal = createResettableLazy(() =>
  import("./components/common/APWVideoModal").then((m) => ({ default: m.APWVideoModal })),
);
const APWSubmitModal = createResettableLazy(() =>
  import("./components/common/APWSubmitModal").then((m) => ({ default: m.APWSubmitModal })),
);
const APWOnboarding = createResettableLazy(() =>
  import("./components/common/APWOnboarding").then((m) => ({ default: m.APWOnboarding })),
);
const APWFoundationsModal = createResettableLazy(() =>
  import("./components/common/APWFoundationsModal").then((m) => ({
    default: m.APWFoundationsModal,
  })),
);
const APWGlobalSearch = createResettableLazy(() =>
  import("./components/common/APWGlobalSearch").then((m) => ({
    default: m.APWGlobalSearch,
  })),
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
  apwColdSeeded?: boolean;
}

const ViewFallback: React.FC = () => (
  <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
    <LeaderboardSkeleton />
  </div>
);

export default function App() {
  useTouchZoomPolicy();
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();

  // Capture incoming campaign UTMs synchronously before child links compute hrefs
  if (location.search && location.search.includes("utm_")) {
    captureIncomingUtmParams(location.search);
  }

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
  const setIsCompareOpen = useAppStore((s) => s.setIsCompareOpen);
  const setCompareOpponentSlug = useAppStore((s) => s.setCompareOpponentSlug);
  const lastRankingsMode = useAppStore((s) => s.lastRankingsMode);
  const setLastRankingsMode = useAppStore((s) => s.setLastRankingsMode);
  const setIsMapInspectorOpen = useAppStore((s) => s.setIsMapInspectorOpen);
  const triggerMapReset = useAppStore((s) => s.triggerMapReset);
  const isSubmitModalOpen = useAppStore((s) => s.isSubmitModalOpen);
  const isOnboardingOpen = useAppStore((s) => s.isOnboardingOpen);
  const isFoundationsModalOpen = useAppStore((s) => s.isFoundationsModalOpen);
  const isSearchOpen = useAppStore((s) => s.isSearchOpen);
  const setIsSearchOpen = useAppStore((s) => s.setIsSearchOpen);
  const setIsSubmitModalOpen = useAppStore((s) => s.setIsSubmitModalOpen);
  const setIsOnboardingOpen = useAppStore((s) => s.setIsOnboardingOpen);
  const setIsFoundationsModalOpen = useAppStore((s) => s.setIsFoundationsModalOpen);
  const closeVideo = useAppStore((s) => s.closeVideo);
  const playingVideoUrl = useAppStore((s) => s.playingVideoUrl);
  const spots = useDataStore((s) => s.spots);
  const kpiStats = useDataStore((s) => s.kpiStats);
  const clearDetailError = useDataStore((s) => s.clearDetailError);
  const isLoading = useDataStore((s) => s.isLoading);

  const [hasOpenedSearch, setHasOpenedSearch] = useState(() => isSearchOpen);
  useEffect(() => {
    if (isSearchOpen && !hasOpenedSearch) {
      setHasOpenedSearch(true);
    }
  }, [hasOpenedSearch, isSearchOpen]);

  // Global Cmd/Ctrl+K and "/" shortcut — registered in shell so lazy APWGlobalSearch opens on cold boot
  useEffect(() => {
    document.documentElement.dataset.apwShortcutsReady = "true";
    const handleGlobalShortcut = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isVisibleField =
        Boolean(target) &&
        !target!.closest("[hidden], [inert]") &&
        target!.getClientRects().length > 0;
      const isTypingTarget =
        isVisibleField &&
        (target!.tagName === "INPUT" ||
          target!.tagName === "TEXTAREA" ||
          target!.tagName === "SELECT" ||
          target!.isContentEditable);

      const isModK = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k";
      const isSlash = !isTypingTarget && !e.metaKey && !e.ctrlKey && !e.altKey && e.key === "/";

      if (isModK) {
        if (!isSearchOpen && hasBlockingModalForSearch()) return;
        e.preventDefault();
        setIsSearchOpen(!isSearchOpen);
        return;
      }

      if (isSlash && !isSearchOpen && !hasBlockingModalForSearch()) {
        e.preventDefault();
        setIsSearchOpen(true);
      }
    };
    window.addEventListener("keydown", handleGlobalShortcut);
    return () => {
      delete document.documentElement.dataset.apwShortcutsReady;
      window.removeEventListener("keydown", handleGlobalShortcut);
    };
  }, [isSearchOpen, setIsSearchOpen]);

  // Keep <html class="dark">, color-scheme, and <meta name="theme-color"> synced with store
  useEffect(() => {
    syncThemeDom(theme);
  }, [theme]);

  // Prevent browser heuristic scroll restoration from dropping SPA route changes mid-page
  // and schedule low-priority idle warmup for core modal chunks (`passport`, `search`, `submit`, `video`)
  useEffect(() => {
    if (typeof window !== "undefined" && "scrollRestoration" in window.history) {
      window.history.scrollRestoration = "manual";
    }
    return scheduleIdleCoreChunkWarmup();
  }, []);

  // Handle shareable /submit deep links (/submit?spot=...&category=...&mode=set-spot)
  const pendingSubmitSpotQueryRef = useRef<{
    rawSpot: string;
    mode: SubmitModalMode;
    explicitCategory?: AuditSubmissionCategory;
  } | null>(null);

  useEffect(() => {
    const cleanPath = location.pathname.replace(/\/+$/, "") || "/";
    if (cleanPath !== "/submit") return;

    const params = new URLSearchParams(location.search);
    const mode: SubmitModalMode = params.get("mode") === "set-spot" ? "set-spot" : "verify";
    const rawCategory = (params.get("category") || params.get("track") || "").trim().toLowerCase();
    const validCategories = new Set<AuditSubmissionCategory>([
      "speed",
      "skill",
      "free",
      "foundations",
      "coaching",
    ]);
    const explicitCategory = validCategories.has(rawCategory as AuditSubmissionCategory)
      ? (rawCategory as AuditSubmissionCategory)
      : undefined;
    const rawSpot = (params.get("spot") || "").trim();
    const matchedSpot = rawSpot && spots.length > 0 ? resolveSpotLookup(rawSpot, spots) : null;

    if (rawSpot && !matchedSpot && spots.length === 0) {
      pendingSubmitSpotQueryRef.current = { rawSpot, mode, explicitCategory };
    } else {
      pendingSubmitSpotQueryRef.current = null;
    }

    const spotLocation = matchedSpot
      ? [matchedSpot.city, matchedSpot.country].filter(Boolean).join(", ")
      : undefined;

    const utmParams = new URLSearchParams();
    params.forEach((value, key) => {
      if (key.toLowerCase().startsWith("utm_") && value.trim()) {
        utmParams.set(key, value.trim());
      }
    });
    const utmSearch = utmParams.toString();

    navigate(utmSearch ? `/?${utmSearch}` : "/", { replace: true });
    openSubmitModal({
      mode,
      category: explicitCategory ?? matchedSpot?.track,
      targetName: matchedSpot?.name ?? (rawSpot || undefined),
      location: spotLocation || undefined,
    });
  }, [location.pathname, location.search, navigate, openSubmitModal, spots]);

  // Upgrade /submit?spot=<slug> prefill once directory spots finish hydrating on cold boot
  useEffect(() => {
    const pending = pendingSubmitSpotQueryRef.current;
    if (!pending || spots.length === 0) return;
    pendingSubmitSpotQueryRef.current = null;
    if (!isSubmitModalOpen) return;
    const matchedSpot = resolveSpotLookup(pending.rawSpot, spots);
    if (!matchedSpot) return;
    openSubmitModal({
      mode: pending.mode,
      category: pending.explicitCategory ?? matchedSpot.track,
      targetName: matchedSpot.name,
      location: [matchedSpot.city, matchedSpot.country].filter(Boolean).join(", ") || undefined,
    });
  }, [isSubmitModalOpen, openSubmitModal, spots]);

  // Atomic modal history state (StrictMode-safe — never calls setState inside another updater)
  const [modalNav, setModalNav] = useState<ProfileModalState>({ items: [], index: -1 });
  const [returnTarget, setReturnTarget] = useState<{ pathname: string; search: string }>({
    pathname: "/players",
    search: "",
  });
  const initialRouteState = (location.state as RouteBackgroundState | null) || null;
  const openedInAppRef = useRef(
    Boolean(
      initialRouteState?.apwColdSeeded &&
        typeof window !== "undefined" &&
        window.history.length > 1,
    ),
  );

  const activeAthlete = useDataStore(
    useCallback(
      (s) => (profileMatch ? resolveAthleteLookup(profileMatch.slug, s.allAthletes, s.bySlug) : null),
      [profileMatch],
    ),
  );
  const activeDetailKey = activeAthlete?.slug || profileMatch?.slug || "";
  const isActiveDetailLoading = useDataStore(
    useCallback(
      (s) => (activeDetailKey ? Boolean(s.detailLoadingSlugs[activeDetailKey]) : false),
      [activeDetailKey],
    ),
  );
  const activeDetailError = useDataStore(
    useCallback(
      (s) => (activeDetailKey ? s.detailErrors[activeDetailKey] || null : null),
      [activeDetailKey],
    ),
  );

  // Hydrate full athlete runs/audits/foundations when opening a Passport
  useEffect(() => {
    if (!profileMatch) return;
    if (activeDetailError) return;
    const targetSlug = activeAthlete?.slug || profileMatch.slug;
    if (!isAthleteDetailsHydrated(activeAthlete)) {
      void fetchAthleteDetail(targetSlug, false);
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
      return resolveSpotLookup(rawSlug, spots);
    }
    if (spotParam) {
      return resolveSpotLookup(spotParam, spots);
    }
    return null;
  }, [location.pathname, location.search, spots]);

  const mapSetterParam = useMemo(
    () =>
      location.pathname === "/map" ? new URLSearchParams(location.search).get("setter") : null,
    [location.pathname, location.search],
  );
  const matchedMapSetterName = useDataStore(
    useCallback(
      (s) =>
        mapSetterParam
          ? resolveAthleteLookup(mapSetterParam, s.allAthletes, s.bySlug)?.name ?? null
          : null,
      [mapSetterParam],
    ),
  );

  // Update document title and Schema.org JSON-LD dynamically on SPA route changes
  useEffect(() => {
    const cleanPath = location.pathname.replace(/\/+$/, "") || "/";
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const isStaticDeploy = import.meta.env.VITE_STATIC_DEPLOY === "true";
    const basePrefix = (import.meta.env.BASE_URL || "/").replace(/\/+$/, "");

    if (activeAthlete) {
      document.title = `${activeAthlete.name} | APEX PARKOUR WORLD`;
      const sectionSingular: "player" | "setter" | "coach" =
        profileMatch?.section === "coaches"
          ? "coach"
          : profileMatch?.section === "setters"
            ? "setter"
            : "player";
      const sectionPlural =
        sectionSingular === "coach"
          ? "coaches"
          : sectionSingular === "setter"
            ? "setters"
            : "players";
      const canonicalUrl = `${origin}${basePrefix}/${sectionPlural}/${activeAthlete.slug}`;
      const imageUrl = isStaticDeploy
        ? `${origin}${basePrefix}/og/${sectionSingular}-${activeAthlete.slug}.png?v=${OG_IMAGE_CACHE_BUST}`
        : `${origin}/api/og.png?slug=${encodeURIComponent(activeAthlete.slug)}&type=${sectionSingular}&v=${OG_IMAGE_CACHE_BUST}`;
      syncClientJsonLd(
        document,
        buildAthleteJsonLd(activeAthlete, canonicalUrl, imageUrl, sectionSingular),
        { preservePrerendered: !isAthleteDetailsHydrated(activeAthlete) },
      );
      return;
    }

    if (profileMatch) {
      if (!isLoading && !isActiveDetailLoading) {
        document.title = "Record Not Found | APEX PARKOUR WORLD";
        syncClientJsonLd(document, null);
      }
      return;
    }

    if (activeMapSpot) {
      const trackLabel = activeMapSpot.track === "speed" ? "Speed Course" : "Skill Challenge";
      document.title = `${activeMapSpot.name} (${trackLabel}) | APEX PARKOUR WORLD`;
      const canonicalUrl = `${origin}${basePrefix}/map/${encodeURIComponent(activeMapSpot.slug)}`;
      const imageUrl = isStaticDeploy
        ? `${origin}${basePrefix}/og/spot-${activeMapSpot.slug}.png?v=${OG_IMAGE_CACHE_BUST}`
        : `${origin}/api/og.png?spot=${encodeURIComponent(activeMapSpot.id)}&v=${OG_IMAGE_CACHE_BUST}`;
      syncClientJsonLd(document, buildSpotJsonLd(activeMapSpot, canonicalUrl, imageUrl));
      return;
    }

    if (/^\/map\/[^/]+\/?$/i.test(cleanPath)) {
      if (!isLoading && spots.length > 0) {
        document.title = "Spot Not Found | APEX PARKOUR WORLD";
        syncClientJsonLd(document, null);
      }
      return;
    }

    if (cleanPath === "/map" && matchedMapSetterName) {
      document.title = `Spots set by ${matchedMapSetterName} | APEX PARKOUR WORLD`;
      syncClientJsonLd(
        document,
        buildDefaultWebApplicationJsonLd(`${origin}${basePrefix}/map`, kpiStats),
      );
      return;
    }

    document.title = getStaticRouteTitle(cleanPath);
    if (!isKnownAppRoute(cleanPath)) {
      syncClientJsonLd(document, null);
      return;
    }
    const canonicalPath =
      cleanPath === "/" || cleanPath === "/home"
        ? `${basePrefix}/`
        : `${basePrefix}${cleanPath === "/stats" ? "/players" : cleanPath}`;
    syncClientJsonLd(
      document,
      buildDefaultWebApplicationJsonLd(`${origin}${canonicalPath}`, kpiStats),
    );
  }, [
    activeAthlete,
    activeMapSpot,
    isActiveDetailLoading,
    isLoading,
    kpiStats,
    location.pathname,
    matchedMapSetterName,
    profileMatch,
    spots.length,
  ]);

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
      // Fire lazy chunk preload and detail JSON fetch synchronously on tap/click to eliminate serial waterfall
      preloadRouteChunk("passport");
      if (options?.openCompare || options?.compareSlug) {
        preloadRouteChunk("compare");
      }
      clearDetailError(slug.toLowerCase());
      void fetchAthleteDetail(slug, false);
      if (options?.compareSlug) {
        void fetchAthleteDetail(options.compareSlug, false);
      }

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

      // Push ONCE when opening modal from a background page; replace in-modal hops or
      // active temporary modal history slots so closing returns cleanly without ghost entries.
      navigate(`/${section}/${slug}${qs}`, {
        replace: alreadyInModal || hasActiveModalHistorySlot(),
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
      const target = useDataStore.getState().bySlug[slug];
      if (target) {
        handleSelectAthlete(target, preferredSection);
      } else {
        openProfile(slug, preferredSection || "players");
      }
    },
    [handleSelectAthlete, openProfile],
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
      openQueue?: boolean;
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
      if (params.openQueue) searchParams.set("queue", "open");
      const replaceModalSlot = hasActiveModalHistorySlot();
      if (params.spotId) {
        const matchedSpot = spots.find((s) => s.id === params.spotId || s.slug === params.spotId);
        if (
          matchedSpot &&
          !params.setterSlug &&
          !params.country &&
          !params.city &&
          !params.query &&
          !params.track &&
          !params.cleared &&
          !params.openQueue
        ) {
          navigate(`/map/${encodeURIComponent(matchedSpot.slug)}`, { replace: replaceModalSlot });
          return;
        }
        searchParams.set("spot", params.spotId);
      }
      const qs = searchParams.toString();
      navigate(qs ? `/map?${qs}` : "/map", { replace: replaceModalSlot });
    },
    [navigate, setIsCompareOpen, spots],
  );

  const handleSelectSpot = useCallback(
    (spotId: string, options?: { setterSlug?: string; isMultiSpot?: boolean }) => {
      const replaceModalSlot = hasActiveModalHistorySlot();
      if (options?.isMultiSpot && options?.setterSlug) {
        navigate(`/map?setter=${encodeURIComponent(options.setterSlug)}`, {
          replace: replaceModalSlot,
        });
        return;
      }
      const matched = spots.find((s) => s.id === spotId || s.slug === spotId);
      if (matched) {
        navigate(`/map/${encodeURIComponent(matched.slug)}`, { replace: replaceModalSlot });
      } else {
        navigate(`/map?spot=${encodeURIComponent(spotId)}`, { replace: replaceModalSlot });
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

  // Remember last Rankings tab (Players | Setters | Coaches | HOF) for smart nav dock jumps
  useEffect(() => {
    const p = resolvedBackground.pathname;
    if (p === "/setters" || p.startsWith("/setters/")) {
      setLastRankingsMode("setters");
    } else if (p === "/coaches" || p.startsWith("/coaches/")) {
      setLastRankingsMode("coaches");
    } else if (p === "/players" || p.startsWith("/players/")) {
      setLastRankingsMode("players");
    } else if (p === "/hof" || p.startsWith("/hof/")) {
      setLastRankingsMode("hof");
    }
  }, [resolvedBackground.pathname, setLastRankingsMode]);

  const activeNavKey: APWNavKey = useMemo(() => {
    const p = resolvedBackground.pathname;
    if (p === "/map" || p.startsWith("/map/")) return "map";
    if (
      p.startsWith("/players") ||
      p.startsWith("/setters") ||
      p.startsWith("/coaches") ||
      p.startsWith("/hof")
    ) {
      return "rankings";
    }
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
    if (p === "/" || p === "/home" || p.startsWith("/home/") || p === "/submit") return "/home";
    if (p === "/map" || p.startsWith("/map/")) return "/map";
    if (p.startsWith("/players")) return "/players";
    if (p.startsWith("/setters")) return "/setters";
    if (p.startsWith("/coaches")) return "/coaches";
    if (p === "/hof" || p.startsWith("/hof/")) return "/hof";
    return p;
  }, [resolvedBackground.pathname]);

  const scrollPositionsRef = useRef<Map<string, number>>(new Map());
  const currentPageScrollKeyRef = useRef(pageScrollKey);
  currentPageScrollKeyRef.current = pageScrollKey;
  const hasProfileModalRef = useRef(Boolean(profileMatch));
  hasProfileModalRef.current = Boolean(profileMatch);

  useEffect(() => {
    const onScroll = () => {
      if (hasProfileModalRef.current) return;
      scrollPositionsRef.current.set(currentPageScrollKeyRef.current, window.scrollY);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const prevPageScrollKeyRef = useRef(pageScrollKey);
  useLayoutEffect(() => {
    if (prevPageScrollKeyRef.current === pageScrollKey) return;
    prevPageScrollKeyRef.current = pageScrollKey;

    const targetTop =
      navigationType === "POP" && !location.hash
        ? (scrollPositionsRef.current.get(pageScrollKey) ?? 0)
        : 0;

    const applyScroll = () => {
      window.scrollTo({ top: targetTop, left: 0, behavior: "auto" });
      if (document.documentElement) document.documentElement.scrollTop = targetTop;
      if (document.body) document.body.scrollTop = targetTop;
    };

    applyScroll();
    if (!location.hash) {
      const rafId = window.requestAnimationFrame(applyScroll);
      return () => window.cancelAnimationFrame(rafId);
    }
  }, [pageScrollKey, location.hash, navigationType]);

  const handleNavDockSelect = useCallback(
    (key: APWNavKey) => {
      if (key === "submit") {
        openSubmitModal(null);
        return;
      }
      if (key === "search") {
        setIsSearchOpen(true);
        return;
      }
      const isSameTab = key === activeNavKey;
      if (isSameTab) {
        if (key === "map") {
          triggerMapReset();
          if (location.pathname !== "/map" || location.search !== "") {
            startTransition(() => {
              navigate("/map");
            });
          }
          return;
        }
        scrollToTopSmooth();
        if (window.scrollY < 40) {
          useDataStore.getState().triggerRefresh();
        }
        return;
      }
      startTransition(() => {
        if (key === "home") navigate("/");
        else if (key === "map") navigate("/map");
        else if (key === "rankings") navigate(`/${lastRankingsMode}`);
      });
    },
    [
      activeNavKey,
      lastRankingsMode,
      location.pathname,
      location.search,
      navigate,
      openSubmitModal,
      setIsSearchOpen,
      triggerMapReset,
    ],
  );

  const hasRegisteredModalOpen = useHasOpenModal();
  const hasAnyModalOpen = Boolean(
    hasRegisteredModalOpen ||
      profileMatch ||
      isSearchOpen ||
      isSubmitModalOpen ||
      isOnboardingOpen ||
      isFoundationsModalOpen ||
      playingVideoUrl,
  );
  const hasAnyModalOpenRef = useRef(hasAnyModalOpen);
  hasAnyModalOpenRef.current = hasAnyModalOpen;

  useEffect(() => {
    return registerAutoReloadBusyCheck(() => hasAnyModalOpenRef.current);
  }, []);

  useEffect(() => {
    if (!hasAnyModalOpen) {
      flushPendingSwUpdateReload();
    }
  }, [hasAnyModalOpen]);

  const isMapView = activeNavKey === "map";
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (isMapView) {
      document.documentElement.dataset.apwMapActive = "true";
    } else {
      delete document.documentElement.dataset.apwMapActive;
    }
    return () => {
      delete document.documentElement.dataset.apwMapActive;
    };
  }, [isMapView]);

  const [hasVisitedMap, setHasVisitedMap] = useState(() => isMapView);
  useEffect(() => {
    if (isMapView && !hasVisitedMap) {
      setHasVisitedMap(true);
    }
  }, [hasVisitedMap, isMapView]);

  // Immediately release off-route kept-alive MapView on mobile when Submit Modal opens so
  // SpotPinPicker's satellite WebGL2 canvas never collides with iOS Safari's GPU context cap
  useEffect(() => {
    if (
      !isMapView &&
      hasVisitedMap &&
      isSubmitModalOpen &&
      typeof window !== "undefined" &&
      window.innerWidth < 768
    ) {
      setHasVisitedMap(false);
    }
  }, [hasVisitedMap, isMapView, isSubmitModalOpen]);

  // Reclaim ~150-300MB Mapbox WebGL GPU context after 5 minutes away from /map
  useEffect(() => {
    if (isMapView || !hasVisitedMap || playingVideoUrl) return;
    const idleTimer = window.setTimeout(() => {
      setHasVisitedMap(false);
    }, 5 * 60 * 1000);
    return () => window.clearTimeout(idleTimer);
  }, [hasVisitedMap, isMapView, playingVideoUrl]);

  const shouldMountMapView = isMapView || hasVisitedMap;

  return (
    <div className="min-h-dvh flex flex-col bg-[#fafafa] dark:bg-[#030303] text-zinc-900 dark:text-zinc-100 font-sans selection:bg-zinc-900 selection:text-white dark:selection:bg-white dark:selection:text-zinc-950">
      <div
        inert={hasAnyModalOpen}
        aria-hidden={hasAnyModalOpen || undefined}
        className="min-h-dvh flex flex-col flex-1"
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
          {shouldMountMapView && (
            <div
              hidden={!isMapView}
              inert={!isMapView}
              aria-hidden={!isMapView || undefined}
            >
              <ErrorBoundary resetKey="persistent-map">
                <Suspense fallback={<ViewFallback />}>
                  <MapView
                    isActive={isMapView}
                    activePathname={resolvedBackground.pathname}
                    activeSearch={resolvedBackground.search}
                    onSelectAthlete={handleSelectAthlete}
                  />
                </Suspense>
              </ErrorBoundary>
            </div>
          )}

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
                  path="/submit"
                  element={
                    <HomeView
                      onSelectAthlete={handleSelectAthlete}
                      onCompareAthlete={handleCompareAthlete}
                      onSelectSlug={handleSelectSlug}
                      onSelectSpot={handleSelectSpot}
                    />
                  }
                />
                <Route path="/stats" element={<Navigate to="/players" replace />} />
                <Route path="/map" element={null} />
                <Route path="/map/:spotSlug" element={null} />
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
      <ModalChunkErrorBoundary
        modalKey="global-search"
        isOpen={Boolean(isSearchOpen || hasOpenedSearch)}
        onDismiss={() => {
          setIsSearchOpen(false);
          setHasOpenedSearch(false);
        }}
      >
        <Suspense fallback={null}>
          {(isSearchOpen || hasOpenedSearch) && (
            <APWGlobalSearch
              onSelectAthlete={handleSelectAthlete}
              onCompareAthlete={handleCompareAthlete}
            />
          )}
        </Suspense>
      </ModalChunkErrorBoundary>

      {/* Deep-linkable Profile Passport Modal */}
      <APWBaseModal
        isOpen={Boolean(profileMatch)}
        onClose={handleCloseModal}
        title={activeAthlete?.name || "Public Record Profile"}
        titlePrefix={activeAthlete?.flag ? formatEntityFlags(activeAthlete.flag) : undefined}
        canBack={modalNav.index > 0}
        canForward={modalNav.index >= 0 && modalNav.index < modalNav.items.length - 1}
        prevSlug={modalNav.index > 0 ? modalNav.items[modalNav.index - 1]?.slug : undefined}
        nextSlug={
          modalNav.index >= 0 && modalNav.index < modalNav.items.length - 1
            ? modalNav.items[modalNav.index + 1]?.slug
            : undefined
        }
        onBack={handleModalBack}
        onForward={handleModalForward}
        historyKey={
          profileMatch ? `${modalNav.index}:${profileMatch.section}:${profileMatch.slug}` : undefined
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
                  if (profileMatch) {
                    void fetchAthleteDetail(activeAthlete.slug || profileMatch.slug, true);
                  }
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

      <ModalChunkErrorBoundary
        modalKey="onboarding"
        isOpen={isOnboardingOpen}
        onDismiss={() => setIsOnboardingOpen(false)}
      >
        <Suspense fallback={null}>{isOnboardingOpen && <APWOnboarding />}</Suspense>
      </ModalChunkErrorBoundary>

      <ModalChunkErrorBoundary
        modalKey="foundations"
        isOpen={isFoundationsModalOpen}
        onDismiss={() => setIsFoundationsModalOpen(false)}
      >
        <Suspense fallback={null}>{isFoundationsModalOpen && <APWFoundationsModal />}</Suspense>
      </ModalChunkErrorBoundary>

      <ModalChunkErrorBoundary
        modalKey="submit"
        isOpen={isSubmitModalOpen}
        onDismiss={() => setIsSubmitModalOpen(false)}
      >
        <Suspense fallback={null}>{isSubmitModalOpen && <APWSubmitModal />}</Suspense>
      </ModalChunkErrorBoundary>

      <ModalChunkErrorBoundary
        modalKey="video"
        isOpen={Boolean(playingVideoUrl)}
        onDismiss={closeVideo}
      >
        <Suspense fallback={null}>{playingVideoUrl && <APWVideoModal />}</Suspense>
      </ModalChunkErrorBoundary>
      <OfflineIndicator />
    </div>
  );
}
