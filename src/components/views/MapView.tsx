import React, { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Crosshair, ListChecks, Plus, X } from "lucide-react";
import { useDataStore } from "../../store/useDataStore";
import { useAppStore } from "../../store/useAppStore";
import {
  MAX_SESSION_QUEUE_SPOTS,
  cleanCircuitTitle,
  useSessionQueueStore,
} from "../../store/useSessionQueueStore";
import { useOnlineStatus } from "../../hooks/useOnlineStatus";
import { useUserLocation } from "../../hooks/useUserLocation";
import { ensureMapboxPreconnect } from "../../lib/route-preload";
import {
  cn,
  doesRunMatchSpot,
  getCollidingSpotNameKeys,
  getNextLevelTarget,
  hasAthleteClearedSpot,
  normalizeForSearch,
  normalizeSpotKey,
  parseUtcDateTimestamp,
  resolveCountryEntities,
} from "../../lib/apw-utils";
import { resolveAthleteLookup, resolveSpotLookup } from "../../lib/apw-meta";
import { APWEmptyState } from "../common/APWEmptyState";
import { LevelMark } from "../common/LevelMark";
import { MapCanvas, hasLoadedMapInSession, type MapCanvasHandle } from "./map/MapCanvas";
import { MapTopBar } from "./map/MapTopBar";
import { MapListView } from "./map/MapListView";
import { StackedSpotPicker } from "./map/StackedSpotPicker";
import { SpotPreviewCard } from "./map/SpotPreviewCard";
import { SpotInspectorDrawer } from "./map/SpotInspectorDrawer";
import { SessionQueueDrawer } from "./map/SessionQueueDrawer";
import {
  BASEMAP_STORAGE_KEY,
  HAS_VALID_MAPBOX_TOKEN,
  buildSelectedGeoJson,
  buildSessionRouteGeoJson,
  buildSpotFootprintGeoJson,
  buildSpotsGeoJson,
  buildUserAccuracyGeoJson,
  countSpotsInViewport,
  haversineKm,
  parseCircuitUrlParams,
  readStoredBasemap,
  type BasemapStyle,
  type CircuitElevationStats,
  type ClearedFilter,
  type GeoCoords,
  type ListSortKey,
  type LocationFollowMode,
  type MapDisplayMode,
  type TrackFilter,
  type ViewportBounds,
} from "./map/map-utils";
import type { Athlete, ProfileSection, SpotRecord } from "../../types";

interface MapViewProps {
  onSelectAthlete: (athlete: Athlete, preferredSection?: ProfileSection) => void;
  isActive?: boolean;
  activePathname?: string;
  activeSearch?: string;
}

export const MapView: React.FC<MapViewProps> = ({
  onSelectAthlete,
  isActive = true,
  activePathname,
  activeSearch,
}) => {
  const spots = useDataStore((s) => s.spots);
  const bySlug = useDataStore((s) => s.bySlug);
  const allAthletes = useDataStore((s) => s.allAthletes);
  const isLoading = useDataStore((s) => s.isLoading);
  const isSyncing = useDataStore((s) => s.isSyncing);
  const hasError = useDataStore((s) => s.hasError);
  const errorMessage = useDataStore((s) => s.errorMessage);
  const triggerRefresh = useDataStore((s) => s.triggerRefresh);

  const theme = useAppStore((s) => s.theme);
  const pinnedAthleteSlug = useAppStore((s) => s.pinnedAthleteSlug);
  const setPinnedAthleteSlug = useAppStore((s) => s.setPinnedAthleteSlug);
  const openVideo = useAppStore((s) => s.openVideo);
  const openSubmitModal = useAppStore((s) => s.openSubmitModal);
  const setIsMapInspectorOpen = useAppStore((s) => s.setIsMapInspectorOpen);
  const mapResetTrigger = useAppStore((s) => s.mapResetTrigger);
  const sessionQueueIds = useSessionQueueStore((s) => s.spotIds);
  const setSessionQueueSpotIds = useSessionQueueStore((s) => s.setSpotIds);
  const circuitTitle = useSessionQueueStore((s) => s.circuitTitle);
  const setCircuitTitle = useSessionQueueStore((s) => s.setCircuitTitle);
  const circuitOnly = useSessionQueueStore((s) => s.circuitOnly);
  const setCircuitOnly = useSessionQueueStore((s) => s.setCircuitOnly);
  const isSessionQueueOpen = useSessionQueueStore((s) => s.isOpen);
  const setIsSessionQueueOpen = useSessionQueueStore((s) => s.setIsOpen);
  const lastCapRejectedAt = useSessionQueueStore((s) => s.lastCapRejectedAt);
  const dismissCapWarning = useSessionQueueStore((s) => s.dismissCapWarning);
  const isOnline = useOnlineStatus();

  const routerLocation = useLocation();
  const navigate = useNavigate();

  // Freeze effective map URL state while hidden on other routes so off-route ?q= searches never churn MapView
  const lastActiveMapUrlRef = useRef<{ pathname: string; search: string }>({
    pathname: activePathname ?? routerLocation.pathname,
    search: activeSearch ?? routerLocation.search,
  });
  if (isActive) {
    lastActiveMapUrlRef.current = {
      pathname: activePathname ?? routerLocation.pathname,
      search: activeSearch ?? routerLocation.search,
    };
  }
  const effectivePathname = lastActiveMapUrlRef.current.pathname;
  const effectiveSearch = lastActiveMapUrlRef.current.search;

  const searchParams = useMemo(() => new URLSearchParams(effectiveSearch), [effectiveSearch]);
  const latestMapRouteRef = useRef({ pathname: effectivePathname, search: effectiveSearch });
  latestMapRouteRef.current = { pathname: effectivePathname, search: effectiveSearch };

  const setSearchParams = useCallback(
    (
      updater: URLSearchParams | ((prev: URLSearchParams) => URLSearchParams),
      options?: { replace?: boolean },
    ) => {
      const current = new URLSearchParams(latestMapRouteRef.current.search);
      const next = typeof updater === "function" ? updater(current) : updater;
      const qs = next.toString();
      const nextSearch = qs ? `?${qs}` : "";
      if (nextSearch === latestMapRouteRef.current.search) return;
      const targetPath = latestMapRouteRef.current.pathname.startsWith("/map")
        ? latestMapRouteRef.current.pathname
        : "/map";
      navigate(`${targetPath}${nextSearch}`, { replace: options?.replace });
    },
    [navigate],
  );

  const decodedSpotSlug = useMemo(() => {
    const match = effectivePathname.match(/^\/map\/([^/]+)\/?$/i);
    if (!match) return "";
    try {
      return decodeURIComponent(match[1]).trim().toLowerCase();
    } catch {
      return match[1].trim().toLowerCase();
    }
  }, [effectivePathname]);

  const setterParam = searchParams.get("setter")?.trim() || "";
  const trackParam = searchParams.get("track");
  const spotParam = searchParams.get("spot")?.trim() || "";
  const qParam = searchParams.get("q") || "";
  const countryParam = searchParams.get("country")?.trim() || "";
  const cityParam = searchParams.get("city")?.trim() || "";
  const clearedParam = searchParams.get("cleared");
  const sortParam = searchParams.get("sort");
  const viewParam = searchParams.get("view");
  const parsedCircuitParam = useMemo(
    () => parseCircuitUrlParams(searchParams),
    [searchParams],
  );
  const queueParam = searchParams.get("queue")?.trim() || "";
  const circuitViewParam = searchParams.get("circuitView") === "1";

  const trackFilter: TrackFilter =
    trackParam === "speed" || trackParam === "skill" ? trackParam : "all";
  const countryFilter = countryParam || "all";
  const cityFilter = cityParam || "all";

  const [searchQuery, setSearchQuery] = useState(qParam);
  const deferredQuery = useDeferredValue(searchQuery);

  const [basemap, setBasemap] = useState<BasemapStyle>(readStoredBasemap);
  const [mapInitError, setMapInitError] = useState<string | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [retryEpoch, setRetryEpoch] = useState(0);
  const [viewportBounds, setViewportBounds] = useState<ViewportBounds | null>(null);

  const canUseInteractiveMap =
    HAS_VALID_MAPBOX_TOKEN &&
    !mapInitError &&
    (isOnline || mapReady || hasLoadedMapInSession());

  const [viewMode, setViewModeState] = useState<MapDisplayMode>(() => {
    if (viewParam === "list") return "list";
    if (!HAS_VALID_MAPBOX_TOKEN) return "list";
    if (typeof navigator !== "undefined" && !navigator.onLine && !hasLoadedMapInSession()) {
      return "list";
    }
    return "map";
  });
  const [hasVisitedList, setHasVisitedList] = useState<boolean>(() => viewMode === "list");
  useEffect(() => {
    if (viewMode === "list") {
      setHasVisitedList(true);
    }
  }, [viewMode]);

  // Co-located spot picker, mobile compact preview sheet & DEM circuit elevation state
  const [stackedSpots, setStackedSpots] = useState<SpotRecord[]>([]);
  const [previousStackedSpots, setPreviousStackedSpots] = useState<SpotRecord[]>([]);
  const [circuitElevation, setCircuitElevation] = useState<CircuitElevationStats | null>(null);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(max-width: 767px)").matches
      : false,
  );
  const [isMobileSpotExpanded, setIsMobileSpotExpanded] = useState<boolean>(() =>
    Boolean(decodedSpotSlug || spotParam),
  );

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mql = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsMobileViewport(mql.matches);
    sync();
    mql.addEventListener("change", sync);
    return () => mql.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!lastCapRejectedAt) return;
    const timer = window.setTimeout(() => {
      dismissCapWarning();
    }, 3400);
    return () => window.clearTimeout(timer);
  }, [dismissCapWarning, lastCapRejectedAt]);

  // Live user geolocation + compass POV tracking ("Near Me") — pauses off-tab & in background
  const {
    userLocation,
    isLocating,
    geoError,
    dismissGeoError,
    startTracking,
    stopTracking,
  } = useUserLocation({ isActive });
  const [followMode, setFollowMode] = useState<LocationFollowMode>("off");
  const userCoords: GeoCoords | null = useMemo(
    () => (userLocation ? { lat: userLocation.lat, lng: userLocation.lng } : null),
    [userLocation],
  );

  // Dynamic floating header measurement so mobile wrapping never obscures list/empty banners
  const topBarRef = useRef<HTMLDivElement>(null);
  const [topBarHeight, setTopBarHeight] = useState<number>(136);
  const mapCanvasRef = useRef<MapCanvasHandle>(null);
  const pushedSpotInSessionRef = useRef(false);
  const pushedCircuitViewRef = useRef(false);
  const prevCircuitViewParamRef = useRef(circuitViewParam);

  const pinnedAthlete = useMemo(
    () =>
      pinnedAthleteSlug
        ? resolveAthleteLookup(pinnedAthleteSlug, allAthletes, bySlug)
        : null,
    [allAthletes, bySlug, pinnedAthleteSlug],
  );
  const activeSetter = useMemo(
    () => (setterParam ? resolveAthleteLookup(setterParam, allAthletes, bySlug) : null),
    [allAthletes, bySlug, setterParam],
  );
  const effectiveSetterSlug = activeSetter?.slug || setterParam.toLowerCase();

  const clearedFilter: ClearedFilter =
    pinnedAthlete && (clearedParam === "cleared" || clearedParam === "uncleared")
      ? clearedParam
      : "all";

  const listSort: ListSortKey =
    sortParam === "name" || sortParam === "country" || sortParam === "cleared"
      ? sortParam
      : sortParam === "nearest" && userCoords
        ? "nearest"
        : "newest";

  const updateUrlParam = useCallback(
    (key: string, value: string | null) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (!value) {
            next.delete(key);
          } else {
            next.set(key, value);
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  // Keep searchQuery synced if ?q= changes externally (e.g., clicking a city on a Setter Passport)
  useEffect(() => {
    setSearchQuery((prev) => (prev === qParam ? prev : qParam));
  }, [qParam]);

  // Sync external ?view= URL changes WITHOUT creating a render loop against auto-fallback
  const prevViewParamRef = useRef<string | null>(viewParam);
  useEffect(() => {
    if (prevViewParamRef.current === viewParam) return;
    prevViewParamRef.current = viewParam;
    if (viewParam === "list") {
      setViewModeState("list");
    } else if (viewParam === "map" && canUseInteractiveMap) {
      setViewModeState("map");
    }
  }, [canUseInteractiveMap, viewParam]);

  // Auto-switch to List view if offline without a live map instance, missing token, or Mapbox error
  useEffect(() => {
    if (viewMode === "map" && !canUseInteractiveMap) {
      setViewModeState("list");
      if (isActive && viewParam === "map") {
        updateUrlParam("view", "list");
      }
    }
  }, [canUseInteractiveMap, isActive, updateUrlParam, viewMode, viewParam]);

  // Persist basemap preference in localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(BASEMAP_STORAGE_KEY, basemap);
    } catch {
      // Ignore storage quota / private mode failures
    }
  }, [basemap]);

  // Ensure Mapbox preconnect and resize WebGL canvas immediately when returning to kept-alive MapView
  useLayoutEffect(() => {
    if (!isActive) return;
    ensureMapboxPreconnect();
    mapCanvasRef.current?.resize();
    const rafId = window.requestAnimationFrame(() => {
      mapCanvasRef.current?.resize();
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [isActive]);

  // Measure top floating bar height dynamically
  useEffect(() => {
    if (!isActive) return;
    const el = topBarRef.current;
    if (!el) return;
    const measure = () => {
      const next = Math.ceil(el.getBoundingClientRect().height);
      if (next > 0) setTopBarHeight(next);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [isActive]);

  // Debounce syncing user search input to ?q= URL param while active
  useEffect(() => {
    if (!isActive) return;
    const trimmed = searchQuery.trim();
    const currentParam = qParam.trim();
    if (trimmed === currentParam) return;
    const timer = window.setTimeout(() => {
      updateUrlParam("q", trimmed || null);
    }, 260);
    return () => window.clearTimeout(timer);
  }, [isActive, qParam, searchQuery, updateUrlParam]);

  const setViewMode = useCallback(
    (next: MapDisplayMode) => {
      if (next === "map" && !canUseInteractiveMap) return;
      setViewModeState(next);
      updateUrlParam("view", next === "list" ? "list" : null);
    },
    [canUseInteractiveMap, updateUrlParam],
  );

  const setClearedFilter = useCallback(
    (next: ClearedFilter) => {
      updateUrlParam("cleared", next === "all" ? null : next);
    },
    [updateUrlParam],
  );

  const setListSort = useCallback(
    (next: ListSortKey) => {
      updateUrlParam("sort", next === "newest" ? null : next);
    },
    [updateUrlParam],
  );

  const handleRetryMap = useCallback(() => {
    mapCanvasRef.current?.teardownMap();
    setMapInitError(null);
    setRetryEpoch((n) => n + 1);
    setViewMode("map");
  }, [setViewMode]);

  const spotById = useMemo(() => {
    const map = new Map<string, SpotRecord>();
    for (const spot of spots) {
      map.set(spot.id, spot);
    }
    return map;
  }, [spots]);

  const collidingSpotKeys = useMemo(() => getCollidingSpotNameKeys(spots), [spots]);

  // Build Cleared set for the pinned athlete using the shared collision-safe spot matcher
  // so map rings, counts, HomePinnedCard, and SpotInspectorDrawer always agree 1:1.
  const clearedSpotIdSet = useMemo(() => {
    const set = new Set<string>();
    if (!pinnedAthlete) return set;
    for (const spot of spots) {
      if (hasAthleteClearedSpot(pinnedAthlete, spot, collidingSpotKeys)) {
        set.add(spot.id);
      }
    }
    return set;
  }, [collidingSpotKeys, pinnedAthlete, spots]);

  const queuedSpots = useMemo(() => {
    if (sessionQueueIds.length === 0 || spotById.size === 0) return [];
    const list: SpotRecord[] = [];
    for (const id of sessionQueueIds) {
      const found = spotById.get(id);
      if (found) list.push(found);
    }
    return list;
  }, [sessionQueueIds, spotById]);

  const queuedSpotIdSet = useMemo(() => new Set(sessionQueueIds), [sessionQueueIds]);

  const pendingSessionFitRef = useRef<SpotRecord[] | null>(null);

  // Hydrate shared named circuits from /map?circuit=slug1,slug2&title=... (and legacy ?session=) + /map?queue=open
  useEffect(() => {
    if (!isActive) return;

    if (parsedCircuitParam.paramKey) {
      if (spots.length === 0) return;

      const resolvedSpots: SpotRecord[] = [];
      const seenIds = new Set<string>();
      for (const token of parsedCircuitParam.tokens) {
        const matched = resolveSpotLookup(token, spots, spotById);
        if (matched && !seenIds.has(matched.id)) {
          seenIds.add(matched.id);
          resolvedSpots.push(matched);
        }
      }

      if (resolvedSpots.length > 0) {
        setSessionQueueSpotIds(resolvedSpots.map((s) => s.id));
        setCircuitTitle(parsedCircuitParam.title);
        setCircuitOnly(true);
        setStackedSpots([]);
        setPreviousStackedSpots([]);
        setIsSessionQueueOpen(true);
        if (mapReady) {
          mapCanvasRef.current?.fitToSpots(resolvedSpots);
        } else {
          pendingSessionFitRef.current = resolvedSpots;
        }
      }

      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete("circuit");
          next.delete("session");
          next.delete("title");
          if (resolvedSpots.length > 0) {
            next.delete("spot");
            next.set("circuitView", "1");
          }
          return next;
        },
        { replace: true },
      );
      return;
    }

    if (queueParam === "open") {
      setStackedSpots([]);
      setPreviousStackedSpots([]);
      const hasQueued = queuedSpots.length > 0;
      if (hasQueued) {
        setIsSessionQueueOpen(true);
        if (mapReady) {
          mapCanvasRef.current?.fitToSpots(queuedSpots);
        } else {
          pendingSessionFitRef.current = queuedSpots;
        }
      }
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete("queue");
          if (hasQueued) {
            next.delete("spot");
            next.set("circuitView", "1");
          }
          return next;
        },
        { replace: true },
      );
    }
  }, [
    isActive,
    mapReady,
    parsedCircuitParam,
    queueParam,
    queuedSpots,
    setCircuitOnly,
    setCircuitTitle,
    setIsSessionQueueOpen,
    setSearchParams,
    setSessionQueueSpotIds,
    spotById,
    spots,
  ]);

  // Synchronize SessionQueueDrawer open/close state with ?circuitView=1 browser Back/Forward history
  useEffect(() => {
    const wasCircuitView = prevCircuitViewParamRef.current;
    prevCircuitViewParamRef.current = circuitViewParam;

    if (!isActive) return;

    if (wasCircuitView && !circuitViewParam) {
      pushedCircuitViewRef.current = false;
      if (isSessionQueueOpen) {
        setIsSessionQueueOpen(false);
      }
      return;
    }

    if (circuitViewParam) {
      if (queuedSpots.length > 0) {
        if (!isSessionQueueOpen && !decodedSpotSlug && !spotParam) {
          setStackedSpots([]);
          setPreviousStackedSpots([]);
          setIsSessionQueueOpen(true);
        }
      } else if (spots.length > 0 && !isSyncing && !parsedCircuitParam.paramKey) {
        if (pushedCircuitViewRef.current) {
          pushedCircuitViewRef.current = false;
          navigate(-1);
        } else {
          updateUrlParam("circuitView", null);
        }
      }
    }
  }, [
    circuitViewParam,
    decodedSpotSlug,
    isActive,
    isSessionQueueOpen,
    isSyncing,
    navigate,
    parsedCircuitParam.paramKey,
    queuedSpots.length,
    setIsSessionQueueOpen,
    spotParam,
    spots.length,
    updateUrlParam,
  ]);

  useEffect(() => {
    if (!mapReady || !pendingSessionFitRef.current) return;
    const targets = pendingSessionFitRef.current;
    pendingSessionFitRef.current = null;
    if (targets.length > 0) {
      mapCanvasRef.current?.fitToSpots(targets);
    }
  }, [mapReady]);

  // Clean up ?cleared= if user explicitly unpins their athlete
  useEffect(() => {
    if (!isActive) return;
    if (!pinnedAthleteSlug && clearedParam) {
      updateUrlParam("cleared", null);
    }
  }, [clearedParam, isActive, pinnedAthleteSlug, updateUrlParam]);

  // Clean up dead ?sort=nearest when geolocation is not active
  useEffect(() => {
    if (!isActive) return;
    if (sortParam === "nearest" && !userCoords && !isLocating) {
      updateUrlParam("sort", null);
    }
  }, [isActive, isLocating, sortParam, updateUrlParam, userCoords]);

  // Precompute normalized search strings per spot
  const spotSearchIndex = useMemo(() => {
    const map = new Map<string, string>();
    for (const spot of spots) {
      map.set(
        spot.id,
        normalizeForSearch(
          `${spot.name} ${spot.city} ${spot.state || ""} ${spot.country} ${spot.track} ${spot.courseType || ""} ${spot.leadNames.join(" ")} ${spot.assistNames.join(" ")}`,
        ),
      );
    }
    return map;
  }, [spots]);

  const spotCountryNamesById = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const spot of spots) {
      const entities = resolveCountryEntities(spot.country, spot.flag);
      if (entities.length > 0) {
        map.set(
          spot.id,
          entities.map((e) => e.name),
        );
      } else {
        const fallback = spot.country?.trim();
        map.set(spot.id, fallback ? [fallback] : []);
      }
    }
    return map;
  }, [spots]);

  // Available countries contextualized to the active setter and discipline filter
  const { availableCountries, countryBaseTotal } = useMemo(() => {
    const countsByCountry = new Map<string, number>();
    let total = 0;
    for (const spot of spots) {
      if (
        effectiveSetterSlug &&
        !spot.leadSlugs.includes(effectiveSetterSlug) &&
        !spot.assistSlugs.includes(effectiveSetterSlug)
      ) {
        continue;
      }
      if (trackFilter !== "all" && spot.track !== trackFilter) continue;
      total += 1;
      const names = spotCountryNamesById.get(spot.id) || [];
      for (const c of names) {
        countsByCountry.set(c, (countsByCountry.get(c) || 0) + 1);
      }
    }
    const list = Array.from(countsByCountry.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    return { availableCountries: list, countryBaseTotal: total };
  }, [effectiveSetterSlug, spotCountryNamesById, spots, trackFilter]);

  // Base spots filtered by circuitOnly + setter + country + city + search (used for track & cleared counts)
  const baseMatchingSpots = useMemo(() => {
    const norm = normalizeForSearch(deferredQuery);
    const terms = norm ? norm.split(/\s+/).filter(Boolean) : [];
    const normCountryFilter =
      countryFilter !== "all" ? normalizeForSearch(countryFilter) : "";
    const normCityFilter = cityFilter !== "all" ? normalizeForSearch(cityFilter) : "";
    const enforceCircuitOnly = circuitOnly && queuedSpotIdSet.size > 0;

    return spots.filter((spot) => {
      if (enforceCircuitOnly && !queuedSpotIdSet.has(spot.id)) {
        return false;
      }
      if (
        effectiveSetterSlug &&
        !spot.leadSlugs.includes(effectiveSetterSlug) &&
        !spot.assistSlugs.includes(effectiveSetterSlug)
      ) {
        return false;
      }
      if (normCountryFilter) {
        const names = spotCountryNamesById.get(spot.id) || [];
        const matchesCountry =
          names.some((c) => normalizeForSearch(c) === normCountryFilter) ||
          normalizeForSearch(spot.country) === normCountryFilter;
        if (!matchesCountry) return false;
      }
      if (normCityFilter && normalizeForSearch(spot.city) !== normCityFilter) {
        return false;
      }
      if (terms.length > 0) {
        const hay = spotSearchIndex.get(spot.id) || "";
        if (!terms.every((t) => hay.includes(t))) return false;
      }
      return true;
    });
  }, [
    circuitOnly,
    cityFilter,
    countryFilter,
    deferredQuery,
    effectiveSetterSlug,
    queuedSpotIdSet,
    spotCountryNamesById,
    spotSearchIndex,
    spots,
  ]);

  const counts = useMemo(() => {
    let all = 0;
    let speed = 0;
    let skill = 0;
    let cleared = 0;
    let trackScopedTotal = 0;
    for (const spot of baseMatchingSpots) {
      const isClearedSpot = clearedSpotIdSet.has(spot.id);
      const passesCleared =
        !pinnedAthlete ||
        clearedFilter === "all" ||
        (clearedFilter === "cleared" ? isClearedSpot : !isClearedSpot);
      if (passesCleared) {
        all += 1;
        if (spot.track === "speed") speed += 1;
        else skill += 1;
      }
      if (trackFilter === "all" || spot.track === trackFilter) {
        trackScopedTotal += 1;
        if (isClearedSpot) cleared += 1;
      }
    }
    return {
      all,
      speed,
      skill,
      cleared,
      uncleared: trackScopedTotal - cleared,
    };
  }, [baseMatchingSpots, clearedFilter, clearedSpotIdSet, pinnedAthlete, trackFilter]);

  const filteredSpots = useMemo(() => {
    return baseMatchingSpots.filter((spot) => {
      if (trackFilter !== "all" && spot.track !== trackFilter) return false;
      if (pinnedAthlete && clearedFilter === "cleared" && !clearedSpotIdSet.has(spot.id)) {
        return false;
      }
      if (pinnedAthlete && clearedFilter === "uncleared" && clearedSpotIdSet.has(spot.id)) {
        return false;
      }
      return true;
    });
  }, [baseMatchingSpots, clearedFilter, clearedSpotIdSet, pinnedAthlete, trackFilter]);

  const filteredSpotById = useMemo(() => {
    const map = new Map<string, SpotRecord>();
    for (const spot of filteredSpots) {
      map.set(spot.id, spot);
    }
    return map;
  }, [filteredSpots]);

  // Resolve selectedSpot from either /map/:spotSlug or /map?spot=... against active filteredSpots
  const selectedSpot = useMemo(() => {
    if (spots.length === 0) return null;
    if (decodedSpotSlug) {
      return resolveSpotLookup(decodedSpotSlug, filteredSpots, filteredSpotById);
    }
    if (spotParam) {
      return resolveSpotLookup(spotParam, filteredSpots, filteredSpotById);
    }
    return null;
  }, [decodedSpotSlug, filteredSpotById, filteredSpots, spotParam, spots.length]);

  // Clear stale ?spot= or /map/:spotSlug only once live sync has settled so cached cold-boot
  // spots never erase a valid deep link to a newly added spot.
  useEffect(() => {
    if (!isActive || spots.length === 0 || isSyncing) return;
    if (decodedSpotSlug && !selectedSpot) {
      const qs = searchParams.toString();
      navigate(qs ? `/map?${qs}` : "/map", { replace: true });
    } else if (spotParam && !selectedSpot) {
      updateUrlParam("spot", null);
    }
  }, [
    decodedSpotSlug,
    isActive,
    isSyncing,
    navigate,
    searchParams,
    selectedSpot,
    spotParam,
    spots.length,
    updateUrlParam,
  ]);

  // Prune stackedSpots when filters change
  useEffect(() => {
    if (stackedSpots.length === 0) return;
    const next = stackedSpots.filter((s) => filteredSpotById.has(s.id));
    if (next.length !== stackedSpots.length) {
      setStackedSpots(next.length > 1 ? next : []);
    }
  }, [filteredSpotById, stackedSpots]);

  const showSessionQueueDrawer = isSessionQueueOpen && queuedSpots.length > 0;

  // Hide floating map overlays when any preview card or drawer is open; hide mobile bottom nav dock
  // only when the full SpotInspectorDrawer, StackedSpotPicker, or SessionQueueDrawer takes over the bottom sheet.
  const isAnyDrawerOpen = Boolean(
    selectedSpot || stackedSpots.length > 0 || showSessionQueueDrawer,
  );
  const shouldHideMobileNavDock = Boolean(
    (selectedSpot && isMobileSpotExpanded) || stackedSpots.length > 0 || showSessionQueueDrawer,
  );
  useEffect(() => {
    setIsMapInspectorOpen(isActive && shouldHideMobileNavDock);
    return () => {
      setIsMapInspectorOpen(false);
    };
  }, [isActive, setIsMapInspectorOpen, shouldHideMobileNavDock]);

  // Reset session-pushed flag & mobile preview expansion whenever no spot is active in the URL
  useEffect(() => {
    if (!decodedSpotSlug && !spotParam) {
      pushedSpotInSessionRef.current = false;
      setIsMobileSpotExpanded(false);
    }
  }, [decodedSpotSlug, spotParam]);

  const clearSelectedSpotInUrl = useCallback(() => {
    if (pushedSpotInSessionRef.current) {
      pushedSpotInSessionRef.current = false;
      navigate(-1);
      return;
    }
    if (decodedSpotSlug) {
      const next = new URLSearchParams(searchParams);
      next.delete("spot");
      const qs = next.toString();
      navigate(qs ? `/map?${qs}` : "/map", { replace: true });
    } else if (spotParam) {
      updateUrlParam("spot", null);
    }
  }, [decodedSpotSlug, navigate, searchParams, spotParam, updateUrlParam]);

  const closeSessionQueueDrawer = useCallback(() => {
    setIsSessionQueueOpen(false);
    if (pushedCircuitViewRef.current && circuitViewParam) {
      pushedCircuitViewRef.current = false;
      navigate(-1);
      return;
    }
    pushedCircuitViewRef.current = false;
    if (circuitViewParam) {
      updateUrlParam("circuitView", null);
    }
  }, [circuitViewParam, navigate, setIsSessionQueueOpen, updateUrlParam]);

  const openSessionQueueDrawer = useCallback(() => {
    setStackedSpots([]);
    setPreviousStackedSpots([]);
    setIsMobileSpotExpanded(false);
    setIsSessionQueueOpen(true);

    const replaceHistory = Boolean(pushedSpotInSessionRef.current || circuitViewParam);
    pushedSpotInSessionRef.current = false;
    if (!circuitViewParam) {
      pushedCircuitViewRef.current = true;
    }

    const next = new URLSearchParams(searchParams);
    next.delete("spot");
    next.set("circuitView", "1");
    navigate(`/map?${next.toString()}`, { replace: replaceHistory });
  }, [circuitViewParam, navigate, searchParams, setIsSessionQueueOpen]);

  const handleSelectSpot = useCallback(
    (
      spot: SpotRecord | null,
      options?: {
        keepStackBack?: boolean;
        targetView?: MapDisplayMode;
        expandMobile?: boolean;
      },
    ) => {
      if (!options?.keepStackBack) {
        setStackedSpots([]);
        setPreviousStackedSpots([]);
      } else {
        setStackedSpots([]);
      }
      if (!spot) {
        setIsMobileSpotExpanded(false);
        clearSelectedSpotInUrl();
        return;
      }

      setIsMobileSpotExpanded(Boolean(options?.expandMobile));
      setIsSessionQueueOpen(false);

      const switchingToMap = options?.targetView === "map" && canUseInteractiveMap;
      if (switchingToMap) {
        setViewModeState("map");
      }

      const hadPushedCircuit = pushedCircuitViewRef.current;
      pushedCircuitViewRef.current = false;

      // Push history once when opening a spot from bare /map so browser Back closes the drawer cleanly
      const replaceHistory = Boolean(
        selectedSpot || decodedSpotSlug || spotParam || circuitViewParam,
      );
      if (!replaceHistory || hadPushedCircuit) {
        pushedSpotInSessionRef.current = true;
      }

      const next = new URLSearchParams(searchParams);
      next.delete("spot");
      next.delete("circuitView");
      if (switchingToMap) {
        next.delete("view");
      }
      const hasOtherParams = next.toString().length > 0;
      if (!hasOtherParams) {
        navigate(`/map/${encodeURIComponent(spot.slug)}`, { replace: replaceHistory });
      } else if (decodedSpotSlug || switchingToMap) {
        next.set("spot", spot.id);
        navigate(`/map?${next.toString()}`, { replace: replaceHistory });
      } else {
        setSearchParams(
          (prev) => {
            const updated = new URLSearchParams(prev);
            updated.delete("circuitView");
            updated.set("spot", spot.id);
            return updated;
          },
          { replace: replaceHistory },
        );
      }
    },
    [
      canUseInteractiveMap,
      circuitViewParam,
      clearSelectedSpotInUrl,
      decodedSpotSlug,
      navigate,
      searchParams,
      selectedSpot,
      setIsSessionQueueOpen,
      setSearchParams,
      spotParam,
    ],
  );

  const handleOpenStackedPicker = useCallback(
    (matches: SpotRecord[]) => {
      setIsSessionQueueOpen(false);
      pushedCircuitViewRef.current = false;
      if (circuitViewParam) {
        updateUrlParam("circuitView", null);
      }
      setPreviousStackedSpots([]);
      setStackedSpots(matches);
      clearSelectedSpotInUrl();
    },
    [circuitViewParam, clearSelectedSpotInUrl, setIsSessionQueueOpen, updateUrlParam],
  );

  const handleToggleSessionQueue = useCallback(() => {
    if (isSessionQueueOpen) {
      closeSessionQueueDrawer();
      return;
    }
    openSessionQueueDrawer();
  }, [closeSessionQueueDrawer, isSessionQueueOpen, openSessionQueueDrawer]);

  const handleTrackChange = useCallback(
    (next: TrackFilter) => {
      updateUrlParam("track", next === "all" ? null : next);
    },
    [updateUrlParam],
  );

  const handleCountryChange = useCallback(
    (next: string) => {
      mapCanvasRef.current?.clearFitTracking();
      setSearchParams(
        (prev) => {
          const updated = new URLSearchParams(prev);
          if (next === "all") updated.delete("country");
          else updated.set("country", next);
          updated.delete("city");
          return updated;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const handleClearCity = useCallback(() => {
    mapCanvasRef.current?.clearFitTracking();
    updateUrlParam("city", null);
  }, [updateUrlParam]);

  const handleClearSetter = useCallback(() => {
    mapCanvasRef.current?.clearFitTracking();
    updateUrlParam("setter", null);
  }, [updateUrlParam]);

  const handleResetAllFilters = useCallback(() => {
    setSearchQuery("");
    setCircuitOnly(false);
    mapCanvasRef.current?.clearFitTracking();
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("q");
        next.delete("track");
        next.delete("setter");
        next.delete("country");
        next.delete("city");
        next.delete("cleared");
        return next;
      },
      { replace: true },
    );
  }, [setCircuitOnly, setSearchParams]);

  // Intentional Map reset when clicking active Map nav item (desktop header or mobile dock)
  const prevMapResetTriggerRef = useRef(mapResetTrigger);
  useEffect(() => {
    if (mapResetTrigger <= prevMapResetTriggerRef.current) return;
    prevMapResetTriggerRef.current = mapResetTrigger;
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setSearchQuery("");
    setCircuitOnly(false);
    setStackedSpots([]);
    setPreviousStackedSpots([]);
    setIsSessionQueueOpen(false);
    stopTracking();
    setFollowMode("off");
    pushedSpotInSessionRef.current = false;
    pushedCircuitViewRef.current = false;
    mapCanvasRef.current?.resetView();
    if (decodedSpotSlug || searchParams.toString() !== "") {
      navigate("/map", { replace: true });
    }
  }, [
    decodedSpotSlug,
    mapResetTrigger,
    navigate,
    searchParams,
    setCircuitOnly,
    setIsSessionQueueOpen,
    stopTracking,
  ]);

  // Close spot inspector, stacked picker, or session queue drawer on Escape if no higher-level modal is open
  useEffect(() => {
    if (!isActive || (!selectedSpot && stackedSpots.length === 0 && !showSessionQueueDrawer)) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const openDialog = document.querySelector('[role="dialog"][aria-modal="true"]');
      if (openDialog) return;
      e.preventDefault();
      if (showSessionQueueDrawer) {
        closeSessionQueueDrawer();
      } else {
        handleSelectSpot(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [closeSessionQueueDrawer, handleSelectSpot, isActive, selectedSpot, showSessionQueueDrawer, stackedSpots.length]);

  // Count how many athletes have cleared each mapped spot (uses O(|spots|) precomputed counts when present,
  // with fallback for legacy cached snapshots)
  const clearerCountBySpotId = useMemo(() => {
    const countsBySpotId = new Map<string, number>();
    const legacySpots: SpotRecord[] = [];
    for (const spot of spots) {
      if (typeof spot.clearerCount === "number") {
        if (spot.clearerCount > 0) countsBySpotId.set(spot.id, spot.clearerCount);
      } else {
        legacySpots.push(spot);
      }
    }
    if (legacySpots.length === 0) {
      return countsBySpotId;
    }

    const countsByCourseId = new Map<number, number>();
    const spotLookupByTrackKey = new Map<string, SpotRecord[]>();
    for (const spot of legacySpots) {
      const key = `${spot.track}:${normalizeSpotKey(spot.name)}`;
      const bucket = spotLookupByTrackKey.get(key);
      if (bucket) bucket.push(spot);
      else spotLookupByTrackKey.set(key, [spot]);
    }

    for (const athlete of allAthletes) {
      if (athlete.courseIds && athlete.courseIds.length > 0) {
        for (const cid of athlete.courseIds) {
          countsByCourseId.set(cid, (countsByCourseId.get(cid) || 0) + 1);
        }
      } else if (athlete.runs.length > 0) {
        const matched = new Set<string>();
        for (const run of athlete.runs) {
          if (run.track !== "speed" && run.track !== "skill") continue;
          const candidates = spotLookupByTrackKey.get(
            `${run.track}:${normalizeSpotKey(run.course)}`,
          );
          if (!candidates) continue;
          for (const spot of candidates) {
            if (!matched.has(spot.id) && doesRunMatchSpot(run, spot, collidingSpotKeys)) {
              matched.add(spot.id);
              countsBySpotId.set(spot.id, (countsBySpotId.get(spot.id) || 0) + 1);
            }
          }
        }
      }
    }

    for (const spot of legacySpots) {
      if (typeof spot.courseId === "number") {
        const fromCourseId = countsByCourseId.get(spot.courseId) || 0;
        if (fromCourseId > 0) {
          countsBySpotId.set(spot.id, (countsBySpotId.get(spot.id) || 0) + fromCourseId);
        }
      }
    }

    return countsBySpotId;
  }, [allAthletes, collidingSpotKeys, spots]);

  const { nextTierTargetTracks, pinnedTargetByTrack } = useMemo(() => {
    const tracks = new Set<"speed" | "skill">();
    if (!pinnedAthlete) {
      return {
        nextTierTargetTracks: tracks,
        pinnedTargetByTrack: undefined,
      };
    }
    const speedTarget = getNextLevelTarget(pinnedAthlete.speedLevel);
    const skillTarget = getNextLevelTarget(pinnedAthlete.skillLevel);
    if (!speedTarget.isMax && speedTarget.remaining <= 3) tracks.add("speed");
    if (!skillTarget.isMax && skillTarget.remaining <= 3) tracks.add("skill");

    return {
      nextTierTargetTracks: tracks,
      pinnedTargetByTrack: {
        speed: {
          remaining: speedTarget.remaining,
          nextTierLabel: speedTarget.nextTier.label,
          isMax: speedTarget.isMax,
        },
        skill: {
          remaining: skillTarget.remaining,
          nextTierLabel: skillTarget.nextTier.label,
          isMax: skillTarget.isMax,
        },
      },
    };
  }, [pinnedAthlete]);

  const spotsGeoJson = useMemo(
    () =>
      buildSpotsGeoJson(filteredSpots, clearedSpotIdSet, {
        clearerCountBySpotId,
        nextTierTargetTracks,
      }),
    [clearedSpotIdSet, clearerCountBySpotId, filteredSpots, nextTierTargetTracks],
  );

  const selectedGeoJson = useMemo(
    () => buildSelectedGeoJson(selectedSpot, clearedSpotIdSet),
    [clearedSpotIdSet, selectedSpot],
  );

  const selectedFootprintGeoJson = useMemo(
    () => buildSpotFootprintGeoJson(selectedSpot),
    [selectedSpot],
  );

  const userAccuracyGeoJson = useMemo(
    () => buildUserAccuracyGeoJson(userCoords, userLocation?.accuracy ?? null),
    [userCoords, userLocation?.accuracy],
  );

  const sessionRouteGeoJson = useMemo(
    () => buildSessionRouteGeoJson(queuedSpots, userCoords),
    [queuedSpots, userCoords],
  );

  const handleClearNearMe = useCallback(() => {
    stopTracking();
    setFollowMode("off");
    if (sortParam === "nearest") {
      updateUrlParam("sort", null);
    }
  }, [sortParam, stopTracking, updateUrlParam]);

  const handleNearMe = useCallback(() => {
    if (viewMode === "list") {
      startTracking(() => {
        updateUrlParam("sort", "nearest");
      });
      return;
    }

    if (userLocation) {
      // Google Maps-style Locate tap cycle:
      // passive -> follow (center & track) -> compass (heading-up POV, if heading available) -> follow (North-up)
      let nextMode: LocationFollowMode = "follow";
      if (followMode === "follow" && userLocation.heading !== null) {
        nextMode = "compass";
      } else if (followMode === "compass") {
        nextMode = "follow";
      }
      setFollowMode(nextMode);
      mapCanvasRef.current?.focusUserLocation(userLocation, nextMode);
      // Also ensure compass permission/listeners are attached on tap gesture
      startTracking();
      return;
    }

    startTracking((firstFix) => {
      setFollowMode("follow");
      mapCanvasRef.current?.focusUserLocation(firstFix, "follow");
    });
  }, [followMode, startTracking, updateUrlParam, userLocation, viewMode]);

  // Precompute distances when user location is active
  const distanceBySpotId = useMemo(() => {
    if (!userCoords) return null;
    const map = new Map<string, number>();
    for (const spot of filteredSpots) {
      map.set(spot.id, haversineKm(userCoords, { lat: spot.lat, lng: spot.lng }));
    }
    return map;
  }, [filteredSpots, userCoords]);

  // Build sorted list for accessible virtualized List view
  const sortedListSpots = useMemo(() => {
    const arr = [...filteredSpots];
    const futureCutoff = Date.now() + 86_400_000;
    arr.sort((a, b) => {
      if (listSort === "nearest" && distanceBySpotId) {
        const da = distanceBySpotId.get(a.id) ?? Number.POSITIVE_INFINITY;
        const db = distanceBySpotId.get(b.id) ?? Number.POSITIVE_INFINITY;
        if (da !== db) return da - db;
      } else if (listSort === "name") {
        return a.name.localeCompare(b.name);
      } else if (listSort === "country") {
        const ca = a.country || "zzz";
        const cb = b.country || "zzz";
        if (ca !== cb) return ca.localeCompare(cb);
        return a.name.localeCompare(b.name);
      } else if (listSort === "cleared") {
        const ca = clearerCountBySpotId.get(a.id) ?? 0;
        const cb = clearerCountBySpotId.get(b.id) ?? 0;
        if (ca !== cb) return cb - ca;
        return a.name.localeCompare(b.name);
      } else {
        const rawA = parseUtcDateTimestamp(a.dateSet);
        const rawB = parseUtcDateTimestamp(b.dateSet);
        const tsA = rawA > futureCutoff ? 0 : rawA;
        const tsB = rawB > futureCutoff ? 0 : rawB;
        if (tsA !== tsB) return tsB - tsA;
      }
      return a.name.localeCompare(b.name);
    });
    return arr;
  }, [clearerCountBySpotId, distanceBySpotId, filteredSpots, listSort]);

  const handleFocusPinFromList = useCallback(
    (spot: SpotRecord) => {
      mapCanvasRef.current?.scheduleFlyToSpot(spot.id);
      handleSelectSpot(spot, { targetView: "map" });
    },
    [handleSelectSpot],
  );

  const selectedIsCleared = selectedSpot ? clearedSpotIdSet.has(selectedSpot.id) : false;
  const selectedDistanceKm =
    selectedSpot && distanceBySpotId ? distanceBySpotId.get(selectedSpot.id) : undefined;

  const mapUnavailableReason = !HAS_VALID_MAPBOX_TOKEN
    ? "Interactive map is unavailable right now — browsing the full verified spot directory."
    : !isOnline && !mapReady
      ? "Offline mode — showing cached verified spots in List view."
      : mapInitError;

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
      trackFilter !== "all" ||
      clearedFilter !== "all" ||
      countryFilter !== "all" ||
      cityFilter !== "all" ||
      setterParam ||
      (circuitOnly && queuedSpots.length > 0),
  );

  const activeFitKey =
    setterParam || countryFilter !== "all" || cityFilter !== "all"
      ? `${setterParam}|${countryFilter}|${cityFilter}`
      : "";
  const hasFilterBounds = Boolean(
    setterParam ||
      countryFilter !== "all" ||
      cityFilter !== "all" ||
      deferredQuery.trim() ||
      (circuitOnly && queuedSpots.length > 0),
  );

  const inViewCount = useMemo(
    () => countSpotsInViewport(filteredSpots, viewportBounds),
    [filteredSpots, viewportBounds],
  );

  const levelRadar = useMemo(() => {
    if (!pinnedAthlete || spots.length === 0) return null;
    let unclearedSpeed = 0;
    let unclearedSkill = 0;
    for (const s of spots) {
      if (clearedSpotIdSet.has(s.id)) continue;
      if (s.track === "speed") unclearedSpeed += 1;
      else unclearedSkill += 1;
    }
    const speedTarget = getNextLevelTarget(pinnedAthlete.speedLevel);
    const skillTarget = getNextLevelTarget(pinnedAthlete.skillLevel);
    return {
      speedTarget,
      skillTarget,
      unclearedSpeed,
      unclearedSkill,
    };
  }, [clearedSpotIdSet, pinnedAthlete, spots]);

  const handleToggleLevelRadarFilter = useCallback(
    (track: "speed" | "skill") => {
      const isAlreadyActive = trackFilter === track && clearedFilter === "uncleared";
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (isAlreadyActive) {
            next.delete("track");
            next.delete("cleared");
          } else {
            next.set("track", track);
            next.set("cleared", "uncleared");
          }
          return next;
        },
        { replace: true },
      );
    },
    [clearedFilter, setSearchParams, trackFilter],
  );

  const handleFocusNextTierUp = useCallback(() => {
    if (!levelRadar) return;
    const speedRemaining = levelRadar.speedTarget.isMax
      ? Number.POSITIVE_INFINITY
      : levelRadar.speedTarget.remaining;
    const skillRemaining = levelRadar.skillTarget.isMax
      ? Number.POSITIVE_INFINITY
      : levelRadar.skillTarget.remaining;

    let targetTrack: "speed" | "skill" | null = null;
    if (levelRadar.unclearedSpeed > 0 && levelRadar.unclearedSkill > 0) {
      targetTrack = speedRemaining <= skillRemaining ? "speed" : "skill";
    } else if (levelRadar.unclearedSpeed > 0) {
      targetTrack = "speed";
    } else if (levelRadar.unclearedSkill > 0) {
      targetTrack = "skill";
    }
    if (!targetTrack) return;

    const candidates = spots.filter(
      (s) => s.track === targetTrack && !clearedSpotIdSet.has(s.id),
    );
    if (candidates.length === 0) return;

    if (userCoords) {
      let nearest = candidates[0];
      let nearestDist = haversineKm(userCoords, { lat: nearest.lat, lng: nearest.lng });
      for (let i = 1; i < candidates.length; i += 1) {
        const d = haversineKm(userCoords, { lat: candidates[i].lat, lng: candidates[i].lng });
        if (d < nearestDist) {
          nearest = candidates[i];
          nearestDist = d;
        }
      }
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set("track", targetTrack);
          next.set("cleared", "uncleared");
          next.set("spot", nearest.id);
          return next;
        },
        { replace: true },
      );
      mapCanvasRef.current?.scheduleFlyToSpot(nearest.id);
      return;
    }

    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("track", targetTrack);
        next.set("cleared", "uncleared");
        return next;
      },
      { replace: true },
    );
    mapCanvasRef.current?.fitToSpots(candidates);
  }, [clearedSpotIdSet, levelRadar, setSearchParams, spots, userCoords]);

  return (
    <div className="relative w-full h-[calc(100dvh-3.5rem-var(--safe-top))] sm:h-[calc(100dvh-4rem-var(--safe-top))] overflow-hidden bg-[#fafafa] dark:bg-[#030303]">
      <div className="sr-only" role="status" aria-live="polite">
        {isLoading && spots.length === 0
          ? "Loading verified parkour spots."
          : `Showing ${filteredSpots.length} ${filteredSpots.length === 1 ? "spot" : "spots"}.`}
      </div>

      <MapCanvas
        ref={mapCanvasRef}
        isActive={isActive}
        viewMode={viewMode}
        theme={theme}
        basemap={basemap}
        onToggleBasemap={() => setBasemap((prev) => (prev === "street" ? "satellite" : "street"))}
        isOnline={isOnline}
        mapReady={mapReady}
        onMapReadyChange={setMapReady}
        mapInitError={mapInitError}
        onMapInitError={setMapInitError}
        retryEpoch={retryEpoch}
        topBarHeight={topBarHeight}
        spotsGeoJson={spotsGeoJson}
        selectedGeoJson={selectedGeoJson}
        selectedFootprintGeoJson={selectedFootprintGeoJson}
        userAccuracyGeoJson={userAccuracyGeoJson}
        sessionRouteGeoJson={sessionRouteGeoJson}
        queuedSpots={queuedSpots}
        filteredSpots={filteredSpots}
        filteredSpotById={filteredSpotById}
        spotById={spotById}
        clearerCountBySpotId={clearerCountBySpotId}
        hasPinnedAthlete={Boolean(pinnedAthlete)}
        pinnedTargetByTrack={pinnedTargetByTrack}
        selectedSpot={selectedSpot}
        activeFitKey={activeFitKey}
        hasFilterBounds={hasFilterBounds}
        isAnyDrawerOpen={isAnyDrawerOpen}
        hasMobilePreviewCard={Boolean(selectedSpot && isMobileViewport && !isMobileSpotExpanded)}
        hasMobileRadarBar={Boolean(
          viewMode === "map" && levelRadar && !isAnyDrawerOpen && !isLoading && spots.length > 0,
        )}
        hasMobileStackSheet={Boolean(!selectedSpot && stackedSpots.length > 1)}
        hasMobileQueueSheet={Boolean(
          !selectedSpot && stackedSpots.length === 0 && showSessionQueueDrawer,
        )}
        userLocation={userLocation}
        followMode={followMode}
        onFollowModeChange={setFollowMode}
        isLocating={isLocating}
        onNearMe={handleNearMe}
        onSelectSpot={handleSelectSpot}
        onOpenStackedPicker={handleOpenStackedPicker}
        onViewportBoundsChange={setViewportBounds}
        onCircuitElevationChange={setCircuitElevation}
      />

      {/* Loading / Error State Overlay */}
      {hasError && spots.length === 0 ? (
        <div className="absolute inset-0 z-40 flex items-center justify-center p-4 bg-[#fafafa]/95 dark:bg-[#030303]/95">
          <APWEmptyState
            title="Unable to sync global spot map"
            description={errorMessage || "Check your connection and retry."}
            actionLabel="Retry sync"
            onAction={triggerRefresh}
          />
        </div>
      ) : isLoading && spots.length === 0 ? (
        <div className="absolute inset-0 z-40 flex items-center justify-center p-4 bg-[#fafafa]/90 dark:bg-[#030303]/90">
          <div className="w-full max-w-sm rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950 p-5 space-y-3 shadow-lg">
            <div className="h-4 w-36 rounded-lg bg-zinc-200 dark:bg-zinc-800 animate-pulse" />
            <div className="h-3 w-52 rounded-lg bg-zinc-200 dark:bg-zinc-800 animate-pulse" />
            <div className="flex gap-2 pt-1">
              <div className="h-11 flex-1 rounded-xl bg-zinc-200 dark:bg-zinc-800 animate-pulse" />
              <div className="h-11 flex-1 rounded-xl bg-zinc-200 dark:bg-zinc-800 animate-pulse" />
            </div>
          </div>
        </div>
      ) : null}

      <MapTopBar
        topBarRef={topBarRef}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        trackFilter={trackFilter}
        onTrackChange={handleTrackChange}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        canUseInteractiveMap={canUseInteractiveMap}
        counts={counts}
        totalSpotsCount={spots.length}
        filteredCount={filteredSpots.length}
        setterParam={setterParam}
        activeSetter={activeSetter}
        onSelectAthlete={onSelectAthlete}
        onClearSetter={handleClearSetter}
        availableCountries={availableCountries}
        countryBaseTotal={countryBaseTotal}
        countryFilter={countryFilter}
        onCountryChange={handleCountryChange}
        onClearCountry={() => handleCountryChange("all")}
        cityFilter={cityFilter}
        onClearCity={handleClearCity}
        userCoords={userCoords}
        onClearNearMe={handleClearNearMe}
        pinnedAthlete={pinnedAthlete}
        onUnpinAthlete={() => setPinnedAthleteSlug(null)}
        clearedFilter={clearedFilter}
        onClearedFilterChange={setClearedFilter}
        geoError={geoError}
        onDismissGeoError={dismissGeoError}
        sessionQueueCount={queuedSpots.length}
        sessionCircuitTitle={cleanCircuitTitle(circuitTitle)}
        isSessionQueueOpen={showSessionQueueDrawer}
        onToggleSessionQueue={handleToggleSessionQueue}
        circuitOnly={circuitOnly && queuedSpots.length > 0}
        onClearCircuitOnly={() => setCircuitOnly(false)}
      />

      {(viewMode === "list" || hasVisitedList) && (
        <MapListView
          isHidden={viewMode !== "list"}
          topBarHeight={topBarHeight}
          sortedListSpots={sortedListSpots}
          selectedSpotId={selectedSpot?.id || null}
          clearedSpotIdSet={clearedSpotIdSet}
          clearerCountBySpotId={clearerCountBySpotId}
          pinnedAthlete={pinnedAthlete}
          distanceBySpotId={distanceBySpotId}
          listSort={listSort}
          onListSortChange={setListSort}
          userCoords={userCoords}
          isLocating={isLocating}
          onNearMe={handleNearMe}
          onClearNearMe={handleClearNearMe}
          hasActiveFilters={hasActiveFilters}
          onResetAllFilters={handleResetAllFilters}
          mapUnavailableReason={mapUnavailableReason}
          isOnline={isOnline}
          mapInitError={mapInitError}
          canUseInteractiveMap={canUseInteractiveMap}
          onRetryMap={handleRetryMap}
          onSelectSpot={(spot) => handleSelectSpot(spot, { expandMobile: true })}
          onFocusPinFromList={handleFocusPinFromList}
        />
      )}

      {/* Non-blocking Session Queue 25-spot Cap Warning Toast */}
      {lastCapRejectedAt > 0 && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed md:absolute inset-x-0 z-[60] flex justify-center px-3"
          style={{ top: topBarHeight + 10 }}
        >
          <div className="pointer-events-auto inline-flex items-center gap-2 pl-3.5 pr-1 py-1 min-h-[44px] rounded-2xl border border-amber-500/35 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 text-xs shadow-xl">
            <ListChecks
              className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0"
              aria-hidden="true"
            />
            <span className="font-medium">
              Session queue max reached ({MAX_SESSION_QUEUE_SPOTS} spots)
            </span>
            {queuedSpots.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  dismissCapWarning();
                  openSessionQueueDrawer();
                }}
                className="min-h-[44px] px-2.5 rounded-xl font-semibold text-zinc-950 dark:text-white underline cursor-pointer whitespace-nowrap"
              >
                Open session
              </button>
            )}
            <button
              type="button"
              onClick={dismissCapWarning}
              aria-label="Dismiss session queue limit notice"
              className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-500 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Empty Filter Hint Banner in Map Mode */}
      {viewMode === "map" &&
        !isLoading &&
        spots.length > 0 &&
        filteredSpots.length === 0 && (
          <div
            className="pointer-events-none absolute inset-x-0 z-[25] flex justify-center px-4"
            style={{ top: topBarHeight + 12 }}
          >
            <div className="pointer-events-auto inline-flex flex-wrap items-center justify-center gap-2 pl-4 pr-1.5 py-1 min-h-[48px] rounded-2xl border border-zinc-200 dark:border-white/12 bg-white/95 dark:bg-zinc-950/95 shadow-lg text-xs text-zinc-700 dark:text-zinc-300">
              <span>No spots match your active filters.</span>
              <button
                type="button"
                onClick={handleResetAllFilters}
                className="min-h-[44px] px-2.5 font-semibold text-zinc-950 dark:text-white underline cursor-pointer"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() =>
                  openSubmitModal({
                    mode: "set-spot",
                    category: trackFilter === "skill" ? "skill" : "speed",
                    location:
                      [
                        cityFilter !== "all" ? cityFilter : "",
                        countryFilter !== "all" ? countryFilter : "",
                      ]
                        .filter(Boolean)
                        .join(", ") || undefined,
                  })
                }
                className="inline-flex items-center gap-1 min-h-[44px] px-3 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 font-semibold hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Set a spot here</span>
              </button>
            </div>
          </div>
        )}

      {/* Empty Viewport Recovery Banner when matching spots exist off-screen */}
      {viewMode === "map" &&
        mapReady &&
        !isLoading &&
        !isAnyDrawerOpen &&
        filteredSpots.length > 0 &&
        inViewCount === 0 && (
          <div
            className="pointer-events-none absolute inset-x-0 z-[25] flex justify-center px-4"
            style={{ top: topBarHeight + 12 }}
          >
            <div className="pointer-events-auto inline-flex flex-wrap items-center justify-center gap-2 pl-3.5 pr-1.5 py-1 min-h-[48px] rounded-2xl border border-zinc-200 dark:border-white/15 bg-white/95 dark:bg-zinc-950/95 shadow-lg text-xs text-zinc-700 dark:text-zinc-300">
              <span className="font-mono tabular-nums font-medium">0 spots in view</span>
              <button
                type="button"
                onClick={() => mapCanvasRef.current?.fitToSpots(filteredSpots)}
                className="min-h-[44px] px-3 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 font-semibold hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
              >
                Zoom to {filteredSpots.length}{" "}
                {filteredSpots.length === 1 ? "match" : "matches"}
              </button>
              <button
                type="button"
                onClick={() =>
                  openSubmitModal({
                    mode: "set-spot",
                    category: trackFilter === "skill" ? "skill" : "speed",
                    location:
                      [
                        cityFilter !== "all" ? cityFilter : "",
                        countryFilter !== "all" ? countryFilter : "",
                      ]
                        .filter(Boolean)
                        .join(", ") || undefined,
                  })
                }
                className="inline-flex items-center gap-1 min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 font-semibold hover:bg-zinc-100 dark:hover:bg-white/10 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Set a spot here</span>
              </button>
            </div>
          </div>
        )}

      {/* Pinned Athlete Level-Up Radar Strip */}
      {viewMode === "map" &&
        levelRadar &&
        !isAnyDrawerOpen &&
        !isLoading &&
        spots.length > 0 && (
          <div className="pointer-events-none fixed md:absolute inset-x-0 bottom-[calc(5.25rem+var(--safe-bottom))] md:bottom-4 z-[24] flex justify-center px-3">
            <div className="pointer-events-auto inline-flex items-center gap-1 p-1 rounded-2xl border border-zinc-200/90 dark:border-white/15 bg-white/95 dark:bg-[#09090b]/95 shadow-xl max-w-full md:max-w-[calc(100%-13rem)] overflow-x-auto overflow-y-hidden overscroll-x-contain no-scrollbar">
              <button
                type="button"
                onClick={() => handleToggleLevelRadarFilter("speed")}
                aria-pressed={trackFilter === "speed" && clearedFilter === "uncleared"}
                title="Filter to uncleared Speed spots"
                className={cn(
                  "inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[40px] px-2.5 rounded-xl text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer",
                  trackFilter === "speed" && clearedFilter === "uncleared"
                    ? "bg-orange-500/15 text-orange-700 dark:text-orange-300 ring-1 ring-orange-500/40"
                    : "text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10",
                )}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#f4792f] shrink-0" aria-hidden="true" />
                <LevelMark
                  level={
                    levelRadar.speedTarget.isMax
                      ? 100
                      : levelRadar.speedTarget.nextThreshold
                  }
                  size="xs"
                />
                <span className="font-mono tabular-nums">
                  {levelRadar.speedTarget.isMax
                    ? `Ether · ${levelRadar.unclearedSpeed} open`
                    : `${levelRadar.speedTarget.remaining} to ${levelRadar.speedTarget.nextTier.label} · ${levelRadar.unclearedSpeed} open`}
                </span>
              </button>

              <span className="h-4 w-px bg-zinc-200 dark:bg-white/10 shrink-0" aria-hidden="true" />

              <button
                type="button"
                onClick={() => handleToggleLevelRadarFilter("skill")}
                aria-pressed={trackFilter === "skill" && clearedFilter === "uncleared"}
                title="Filter to uncleared Skill spots"
                className={cn(
                  "inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[40px] px-2.5 rounded-xl text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer",
                  trackFilter === "skill" && clearedFilter === "uncleared"
                    ? "bg-blue-500/15 text-blue-700 dark:text-blue-300 ring-1 ring-blue-500/40"
                    : "text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10",
                )}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" aria-hidden="true" />
                <LevelMark
                  level={
                    levelRadar.skillTarget.isMax
                      ? 100
                      : levelRadar.skillTarget.nextThreshold
                  }
                  size="xs"
                />
                <span className="font-mono tabular-nums">
                  {levelRadar.skillTarget.isMax
                    ? `Ether · ${levelRadar.unclearedSkill} open`
                    : `${levelRadar.skillTarget.remaining} to ${levelRadar.skillTarget.nextTier.label} · ${levelRadar.unclearedSkill} open`}
                </span>
              </button>

              {(levelRadar.unclearedSpeed > 0 || levelRadar.unclearedSkill > 0) && (
                <>
                  <span className="h-4 w-px bg-zinc-200 dark:bg-white/10 shrink-0" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={handleFocusNextTierUp}
                    title={
                      userCoords
                        ? "Jump to your nearest uncleared next tier-up spot"
                        : "Focus uncleared spots for your closest tier-up"
                    }
                    className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[40px] px-2.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-[11px] font-semibold whitespace-nowrap hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer shrink-0"
                  >
                    <Crosshair className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{userCoords ? "Nearest" : "Focus next"}</span>
                  </button>
                </>
              )}
            </div>
          </div>
        )}

      {/* Co-Located Spots Picker Drawer */}
      {isActive && !selectedSpot && stackedSpots.length > 1 && (
        <StackedSpotPicker
          stackedSpots={stackedSpots}
          clearedSpotIdSet={clearedSpotIdSet}
          clearerCountBySpotId={clearerCountBySpotId}
          onSelectFromStack={(spot) => {
            setPreviousStackedSpots(stackedSpots);
            handleSelectSpot(spot, { keepStackBack: true, expandMobile: true });
          }}
          onClose={() => handleSelectSpot(null)}
        />
      )}

      {/* Mobile Compact Spot Preview Card -> expands to full SpotInspectorDrawer */}
      {selectedSpot && isMobileViewport && !isMobileSpotExpanded ? (
        <SpotPreviewCard
          spot={selectedSpot}
          pinnedAthlete={pinnedAthlete}
          isCleared={selectedIsCleared}
          clearerCount={clearerCountBySpotId.get(selectedSpot.id) ?? selectedSpot.clearerCount ?? 0}
          distanceKm={selectedDistanceKm}
          onExpand={() => setIsMobileSpotExpanded(true)}
          onOpenVideo={openVideo}
          onClose={() => handleSelectSpot(null)}
        />
      ) : selectedSpot ? (
        <SpotInspectorDrawer
          spot={selectedSpot}
          collidingSpotKeys={collidingSpotKeys}
          theme={theme}
          bySlug={bySlug}
          allAthletes={allAthletes}
          pinnedAthlete={pinnedAthlete}
          isCleared={selectedIsCleared}
          distanceKm={selectedDistanceKm}
          previousStackedSpots={previousStackedSpots}
          onBackToStack={() => {
            const group = previousStackedSpots;
            setPreviousStackedSpots([]);
            setStackedSpots(group);
            clearSelectedSpotInUrl();
          }}
          onClose={() => handleSelectSpot(null)}
          onSelectAthlete={onSelectAthlete}
          onOpenVideo={openVideo}
        />
      ) : null}

      {/* Session Queue Planner Drawer */}
      {!selectedSpot && stackedSpots.length === 0 && showSessionQueueDrawer && (
        <SessionQueueDrawer
          queuedSpots={queuedSpots}
          pinnedAthlete={pinnedAthlete}
          collidingSpotKeys={collidingSpotKeys}
          clearedSpotIdSet={clearedSpotIdSet}
          userCoords={userCoords}
          circuitElevation={circuitElevation}
          canUseInteractiveMap={canUseInteractiveMap}
          onSelectSpot={(spot) => {
            mapCanvasRef.current?.scheduleFlyToSpot(spot.id);
            handleSelectSpot(spot, { targetView: "map", expandMobile: true });
          }}
          onFitQueue={(targets) => {
            if (viewMode !== "map" && canUseInteractiveMap) {
              setViewMode("map");
            }
            mapCanvasRef.current?.fitToSpots(targets);
          }}
          onClose={closeSessionQueueDrawer}
        />
      )}
    </div>
  );
};
