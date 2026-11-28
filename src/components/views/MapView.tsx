import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useDataStore } from "../../store/useDataStore";
import { useAppStore } from "../../store/useAppStore";
import { useOnlineStatus } from "../../hooks/useOnlineStatus";
import { normalizeForSearch, parseUtcDateTimestamp } from "../../lib/apw-utils";
import { APWEmptyState } from "../common/APWEmptyState";
import { MapCanvas, type MapCanvasHandle } from "./map/MapCanvas";
import { MapTopBar } from "./map/MapTopBar";
import { MapListView } from "./map/MapListView";
import { StackedSpotPicker } from "./map/StackedSpotPicker";
import { SpotInspectorDrawer } from "./map/SpotInspectorDrawer";
import {
  BASEMAP_STORAGE_KEY,
  HAS_VALID_MAPBOX_TOKEN,
  buildSelectedGeoJson,
  buildSpotsGeoJson,
  buildUserLocationGeoJson,
  haversineKm,
  readStoredBasemap,
  type BasemapStyle,
  type ClearedFilter,
  type GeoCoords,
  type ListSortKey,
  type MapDisplayMode,
  type TrackFilter,
} from "./map/map-utils";
import type { Athlete, ProfileSection, SpotRecord } from "../../types";

interface MapViewProps {
  onSelectAthlete: (athlete: Athlete, preferredSection?: ProfileSection) => void;
}

export const MapView: React.FC<MapViewProps> = ({ onSelectAthlete }) => {
  const spots = useDataStore((s) => s.spots);
  const bySlug = useDataStore((s) => s.bySlug);
  const allAthletes = useDataStore((s) => s.allAthletes);
  const isLoading = useDataStore((s) => s.isLoading);
  const hasError = useDataStore((s) => s.hasError);
  const errorMessage = useDataStore((s) => s.errorMessage);
  const triggerRefresh = useDataStore((s) => s.triggerRefresh);

  const theme = useAppStore((s) => s.theme);
  const pinnedAthleteSlug = useAppStore((s) => s.pinnedAthleteSlug);
  const openVideo = useAppStore((s) => s.openVideo);
  const setIsMapInspectorOpen = useAppStore((s) => s.setIsMapInspectorOpen);
  const isOnline = useOnlineStatus();

  const navigate = useNavigate();
  const { spotSlug: rawSpotSlug } = useParams<{ spotSlug?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();

  const decodedSpotSlug = useMemo(() => {
    if (!rawSpotSlug) return "";
    try {
      return decodeURIComponent(rawSpotSlug).trim().toLowerCase();
    } catch {
      return rawSpotSlug.trim().toLowerCase();
    }
  }, [rawSpotSlug]);

  const setterParam = searchParams.get("setter")?.trim() || "";
  const trackParam = searchParams.get("track");
  const spotParam = searchParams.get("spot")?.trim() || "";
  const qParam = searchParams.get("q") || "";
  const countryParam = searchParams.get("country")?.trim() || "";
  const viewParam = searchParams.get("view");

  const trackFilter: TrackFilter =
    trackParam === "speed" || trackParam === "skill" ? trackParam : "all";
  const countryFilter = countryParam || "all";

  const [searchQuery, setSearchQuery] = useState(qParam);
  const deferredQuery = useDeferredValue(searchQuery);
  const [clearedFilter, setClearedFilter] = useState<ClearedFilter>("all");
  const [listSort, setListSort] = useState<ListSortKey>("newest");

  const [basemap, setBasemap] = useState<BasemapStyle>(readStoredBasemap);
  const [mapInitError, setMapInitError] = useState<string | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [retryEpoch, setRetryEpoch] = useState(0);

  const canUseInteractiveMap = HAS_VALID_MAPBOX_TOKEN && !mapInitError && (isOnline || mapReady);

  const [viewMode, setViewModeState] = useState<MapDisplayMode>(() => {
    if (viewParam === "list") return "list";
    if (!HAS_VALID_MAPBOX_TOKEN) return "list";
    if (typeof navigator !== "undefined" && !navigator.onLine) return "list";
    return "map";
  });

  // Co-located spot picker state
  const [stackedSpots, setStackedSpots] = useState<SpotRecord[]>([]);
  const [previousStackedSpots, setPreviousStackedSpots] = useState<SpotRecord[]>([]);

  // User geolocation ("Near Me") state
  const [userCoords, setUserCoords] = useState<GeoCoords | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  // Dynamic floating header measurement so mobile wrapping never obscures list/empty banners
  const topBarRef = useRef<HTMLDivElement>(null);
  const [topBarHeight, setTopBarHeight] = useState<number>(136);
  const mapCanvasRef = useRef<MapCanvasHandle>(null);

  const pinnedAthlete = pinnedAthleteSlug ? bySlug[pinnedAthleteSlug] || null : null;
  const activeSetter = setterParam ? bySlug[setterParam] || null : null;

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
      if (viewParam === "map") {
        updateUrlParam("view", "list");
      }
    }
  }, [canUseInteractiveMap, updateUrlParam, viewMode, viewParam]);

  // Persist basemap preference in localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(BASEMAP_STORAGE_KEY, basemap);
    } catch {
      // Ignore storage quota / private mode failures
    }
  }, [basemap]);

  // Measure top floating bar height dynamically
  useEffect(() => {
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
  }, []);

  // Debounce syncing user search input to ?q= URL param
  useEffect(() => {
    const trimmed = searchQuery.trim();
    const currentParam = qParam.trim();
    if (trimmed === currentParam) return;
    const timer = window.setTimeout(() => {
      updateUrlParam("q", trimmed || null);
    }, 260);
    return () => window.clearTimeout(timer);
  }, [qParam, searchQuery, updateUrlParam]);

  const setViewMode = useCallback(
    (next: MapDisplayMode) => {
      setViewModeState(next);
      updateUrlParam("view", next === "list" ? "list" : null);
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

  // Build Cleared set for the pinned athlete.
  // When full runs are hydrated, match exclusively via normalized track+course name so
  // cross-dictionary courseId drift can never mark an uncleared spot as Cleared.
  const clearedSpotIdSet = useMemo(() => {
    const set = new Set<string>();
    if (!pinnedAthlete) return set;

    if (pinnedAthlete.runs.length > 0) {
      const runNameSet = new Set<string>();
      for (const run of pinnedAthlete.runs) {
        if (run.track === "speed" || run.track === "skill") {
          runNameSet.add(`${run.track}:${normalizeForSearch(run.course)}`);
        }
      }
      for (const spot of spots) {
        if (runNameSet.has(`${spot.track}:${normalizeForSearch(spot.name)}`)) {
          set.add(spot.id);
        }
      }
      return set;
    }

    const courseIdSet = new Set<number>(pinnedAthlete.courseIds || []);
    for (const spot of spots) {
      if (typeof spot.courseId === "number" && courseIdSet.has(spot.courseId)) {
        set.add(spot.id);
      }
    }
    return set;
  }, [pinnedAthlete, spots]);

  // Reset clearedFilter if pinned athlete is unpinned
  useEffect(() => {
    if (!pinnedAthlete && clearedFilter !== "all") {
      setClearedFilter("all");
    }
  }, [pinnedAthlete, clearedFilter]);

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

  // Available countries for List view country filter
  const availableCountries = useMemo(() => {
    const countsByCountry = new Map<string, number>();
    for (const spot of spots) {
      const c = spot.country?.trim();
      if (!c) continue;
      countsByCountry.set(c, (countsByCountry.get(c) || 0) + 1);
    }
    return Array.from(countsByCountry.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [spots]);

  // Base spots filtered by setter + country + search (used for track & cleared counts)
  const baseMatchingSpots = useMemo(() => {
    const norm = normalizeForSearch(deferredQuery);
    const terms = norm ? norm.split(/\s+/).filter(Boolean) : [];
    const normCountryFilter =
      countryFilter !== "all" ? normalizeForSearch(countryFilter) : "";

    return spots.filter((spot) => {
      if (
        setterParam &&
        !spot.leadSlugs.includes(setterParam) &&
        !spot.assistSlugs.includes(setterParam)
      ) {
        return false;
      }
      if (normCountryFilter && normalizeForSearch(spot.country) !== normCountryFilter) {
        return false;
      }
      if (terms.length > 0) {
        const hay = spotSearchIndex.get(spot.id) || "";
        if (!terms.every((t) => hay.includes(t))) return false;
      }
      return true;
    });
  }, [countryFilter, deferredQuery, setterParam, spotSearchIndex, spots]);

  const counts = useMemo(() => {
    let speed = 0;
    let skill = 0;
    let cleared = 0;
    for (const spot of baseMatchingSpots) {
      if (spot.track === "speed") speed++;
      else skill++;
      if (clearedSpotIdSet.has(spot.id)) cleared++;
    }
    return {
      all: baseMatchingSpots.length,
      speed,
      skill,
      cleared,
      uncleared: baseMatchingSpots.length - cleared,
    };
  }, [baseMatchingSpots, clearedSpotIdSet]);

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
      return (
        filteredSpots.find(
          (s) => s.slug.toLowerCase() === decodedSpotSlug || s.id === decodedSpotSlug,
        ) || null
      );
    }
    if (spotParam) {
      return (
        filteredSpotById.get(spotParam) ||
        filteredSpots.find((s) => s.slug.toLowerCase() === spotParam.toLowerCase()) ||
        null
      );
    }
    return null;
  }, [decodedSpotSlug, filteredSpotById, filteredSpots, spotParam, spots.length]);

  // Clear stale ?spot= or /map/:spotSlug when active filters exclude it
  useEffect(() => {
    if (spots.length === 0) return;
    if (decodedSpotSlug && !selectedSpot) {
      const qs = searchParams.toString();
      navigate(qs ? `/map?${qs}` : "/map", { replace: true });
    } else if (spotParam && !selectedSpot) {
      updateUrlParam("spot", null);
    }
  }, [decodedSpotSlug, navigate, searchParams, selectedSpot, spotParam, spots.length, updateUrlParam]);

  // Prune stackedSpots when filters change
  useEffect(() => {
    if (stackedSpots.length === 0) return;
    const next = stackedSpots.filter((s) => filteredSpotById.has(s.id));
    if (next.length !== stackedSpots.length) {
      setStackedSpots(next.length > 1 ? next : []);
    }
  }, [filteredSpotById, stackedSpots]);

  // Hide mobile bottom nav dock while spot inspector or stacked picker is open
  const isAnyDrawerOpen = Boolean(selectedSpot || stackedSpots.length > 0);
  useEffect(() => {
    setIsMapInspectorOpen(isAnyDrawerOpen);
    return () => {
      setIsMapInspectorOpen(false);
    };
  }, [isAnyDrawerOpen, setIsMapInspectorOpen]);

  const clearSelectedSpotInUrl = useCallback(() => {
    if (decodedSpotSlug) {
      const next = new URLSearchParams(searchParams);
      next.delete("spot");
      const qs = next.toString();
      navigate(qs ? `/map?${qs}` : "/map", { replace: true });
    } else if (spotParam) {
      updateUrlParam("spot", null);
    }
  }, [decodedSpotSlug, navigate, searchParams, spotParam, updateUrlParam]);

  const handleSelectSpot = useCallback(
    (spot: SpotRecord | null, options?: { keepStackBack?: boolean }) => {
      if (!options?.keepStackBack) {
        setStackedSpots([]);
        setPreviousStackedSpots([]);
      } else {
        setStackedSpots([]);
      }
      if (!spot) {
        clearSelectedSpotInUrl();
        return;
      }

      const next = new URLSearchParams(searchParams);
      next.delete("spot");
      const hasOtherParams = next.toString().length > 0;
      if (!hasOtherParams) {
        navigate(`/map/${encodeURIComponent(spot.slug)}`, { replace: true });
      } else if (decodedSpotSlug) {
        next.set("spot", spot.id);
        navigate(`/map?${next.toString()}`, { replace: true });
      } else {
        updateUrlParam("spot", spot.id);
      }
    },
    [clearSelectedSpotInUrl, decodedSpotSlug, navigate, searchParams, updateUrlParam],
  );

  const handleOpenStackedPicker = useCallback(
    (matches: SpotRecord[]) => {
      setPreviousStackedSpots([]);
      setStackedSpots(matches);
      clearSelectedSpotInUrl();
    },
    [clearSelectedSpotInUrl],
  );

  const handleTrackChange = useCallback(
    (next: TrackFilter) => {
      updateUrlParam("track", next === "all" ? null : next);
    },
    [updateUrlParam],
  );

  const handleCountryChange = useCallback(
    (next: string) => {
      mapCanvasRef.current?.clearFitTracking();
      updateUrlParam("country", next === "all" ? null : next);
    },
    [updateUrlParam],
  );

  const handleClearSetter = useCallback(() => {
    mapCanvasRef.current?.clearFitTracking();
    updateUrlParam("setter", null);
  }, [updateUrlParam]);

  const handleResetAllFilters = useCallback(() => {
    setSearchQuery("");
    setClearedFilter("all");
    mapCanvasRef.current?.clearFitTracking();
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("q");
        next.delete("track");
        next.delete("setter");
        next.delete("country");
        return next;
      },
      { replace: true },
    );
  }, [setSearchParams]);

  // Close spot inspector or stacked picker on Escape if no higher-level modal is open
  useEffect(() => {
    if (!selectedSpot && stackedSpots.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const openDialog = document.querySelector('[role="dialog"][aria-modal="true"]');
      if (openDialog) return;
      e.preventDefault();
      handleSelectSpot(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSelectSpot, selectedSpot, stackedSpots.length]);

  const spotsGeoJson = useMemo(
    () => buildSpotsGeoJson(filteredSpots, clearedSpotIdSet),
    [clearedSpotIdSet, filteredSpots],
  );

  const selectedGeoJson = useMemo(
    () => buildSelectedGeoJson(selectedSpot, clearedSpotIdSet),
    [clearedSpotIdSet, selectedSpot],
  );

  const userLocationGeoJson = useMemo(
    () => buildUserLocationGeoJson(userCoords),
    [userCoords],
  );

  const handleNearMe = useCallback(() => {
    setGeoError(null);
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGeoError("Location access is unavailable on this browser.");
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords: GeoCoords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        setUserCoords(coords);
        setIsLocating(false);

        if (viewMode === "list") {
          setListSort("nearest");
        } else {
          mapCanvasRef.current?.flyToCoords(coords, 9.5);
        }
      },
      (err) => {
        setIsLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGeoError("Location permission denied. Enable location access to find nearby spots.");
        } else {
          setGeoError("Unable to determine your location right now.");
        }
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  }, [viewMode]);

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
      } else if (listSort === "points") {
        const pa = a.points ?? -1;
        const pb = b.points ?? -1;
        if (pa !== pb) return pb - pa;
        return a.name.localeCompare(b.name);
      } else {
        const tsA = parseUtcDateTimestamp(a.dateSet);
        const tsB = parseUtcDateTimestamp(b.dateSet);
        if (tsA !== tsB) return tsB - tsA;
      }
      return a.name.localeCompare(b.name);
    });
    return arr;
  }, [distanceBySpotId, filteredSpots, listSort]);

  const handleFocusPinFromList = useCallback(
    (spot: SpotRecord) => {
      mapCanvasRef.current?.scheduleFlyToSpot(spot.id);
      setViewMode("map");
      handleSelectSpot(spot);
    },
    [handleSelectSpot, setViewMode],
  );

  const selectedIsCleared = selectedSpot ? clearedSpotIdSet.has(selectedSpot.id) : false;
  const selectedDistanceKm =
    selectedSpot && distanceBySpotId ? distanceBySpotId.get(selectedSpot.id) : undefined;

  const mapUnavailableReason = !HAS_VALID_MAPBOX_TOKEN
    ? "Mapbox token not configured — browsing the full verified spot directory."
    : !isOnline && !mapReady
      ? "Offline mode — showing cached verified spots in List view."
      : mapInitError;

  const showMapUnavailableOverlay = viewMode === "map" && !canUseInteractiveMap;

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
      trackFilter !== "all" ||
      clearedFilter !== "all" ||
      countryFilter !== "all" ||
      setterParam,
  );

  const activeFitKey =
    setterParam || countryFilter !== "all" ? `${setterParam}|${countryFilter}` : "";
  const hasFilterBounds = Boolean(
    setterParam || countryFilter !== "all" || deferredQuery.trim(),
  );

  return (
    <div className="relative w-full h-[calc(100dvh-3.5rem-var(--safe-top))] sm:h-[calc(100dvh-4rem-var(--safe-top))] overflow-hidden bg-[#f8fafc] dark:bg-[#030303]">
      <MapCanvas
        ref={mapCanvasRef}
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
        userLocationGeoJson={userLocationGeoJson}
        filteredSpots={filteredSpots}
        filteredSpotById={filteredSpotById}
        spotById={spotById}
        selectedSpot={selectedSpot}
        activeFitKey={activeFitKey}
        hasFilterBounds={hasFilterBounds}
        isAnyDrawerOpen={isAnyDrawerOpen}
        userCoords={userCoords}
        isLocating={isLocating}
        onNearMe={handleNearMe}
        onSelectSpot={handleSelectSpot}
        onOpenStackedPicker={handleOpenStackedPicker}
        showMapUnavailableOverlay={showMapUnavailableOverlay}
        mapUnavailableReason={mapUnavailableReason}
        onSwitchToList={() => setViewMode("list")}
      />

      {/* Loading / Error State Overlay */}
      {hasError && spots.length === 0 ? (
        <div className="absolute inset-0 z-[460] flex items-center justify-center p-4 bg-[#f8fafc]/95 dark:bg-[#030303]/95">
          <APWEmptyState
            title="Unable to sync global spot map"
            description={errorMessage || "Check your connection and retry."}
            actionLabel="Retry sync"
            onAction={triggerRefresh}
          />
        </div>
      ) : isLoading && spots.length === 0 ? (
        <div className="absolute inset-0 z-[460] flex items-center justify-center p-4 bg-[#f8fafc]/90 dark:bg-[#030303]/90">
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
        counts={counts}
        filteredCount={filteredSpots.length}
        setterParam={setterParam}
        activeSetter={activeSetter}
        onSelectAthlete={onSelectAthlete}
        onClearSetter={handleClearSetter}
        countryFilter={countryFilter}
        onClearCountry={() => handleCountryChange("all")}
        pinnedAthlete={pinnedAthlete}
        clearedFilter={clearedFilter}
        onClearedFilterChange={setClearedFilter}
        geoError={geoError}
        onDismissGeoError={() => setGeoError(null)}
      />

      {viewMode === "list" && (
        <MapListView
          topBarHeight={topBarHeight}
          spotsTotalCount={spots.length}
          sortedListSpots={sortedListSpots}
          selectedSpotId={selectedSpot?.id || null}
          clearedSpotIdSet={clearedSpotIdSet}
          pinnedAthlete={pinnedAthlete}
          distanceBySpotId={distanceBySpotId}
          availableCountries={availableCountries}
          countryFilter={countryFilter}
          onCountryChange={handleCountryChange}
          listSort={listSort}
          onListSortChange={setListSort}
          userCoords={userCoords}
          isLocating={isLocating}
          onNearMe={handleNearMe}
          hasActiveFilters={hasActiveFilters}
          onResetAllFilters={handleResetAllFilters}
          mapUnavailableReason={mapUnavailableReason}
          isOnline={isOnline}
          mapInitError={mapInitError}
          canUseInteractiveMap={canUseInteractiveMap}
          onRetryMap={handleRetryMap}
          onSelectSpot={(spot) => handleSelectSpot(spot)}
          onFocusPinFromList={handleFocusPinFromList}
        />
      )}

      {/* Empty Filter Hint Banner in Map Mode */}
      {viewMode === "map" &&
        !showMapUnavailableOverlay &&
        !isLoading &&
        spots.length > 0 &&
        filteredSpots.length === 0 && (
          <div
            className="pointer-events-none absolute inset-x-0 z-[445] flex justify-center px-4"
            style={{ top: topBarHeight + 12 }}
          >
            <div className="pointer-events-auto inline-flex items-center gap-3 pl-4 pr-2 min-h-[44px] rounded-2xl border border-zinc-200 dark:border-white/12 bg-white/95 dark:bg-zinc-950/95 shadow-lg text-xs text-zinc-700 dark:text-zinc-300">
              <span>No spots match your active filters.</span>
              <button
                type="button"
                onClick={handleResetAllFilters}
                className="min-h-[44px] px-2 font-display font-bold uppercase tracking-wider text-zinc-950 dark:text-white underline cursor-pointer"
              >
                Reset
              </button>
            </div>
          </div>
        )}

      {/* Co-Located Spots Picker Drawer */}
      {!selectedSpot && stackedSpots.length > 1 && (
        <StackedSpotPicker
          stackedSpots={stackedSpots}
          clearedSpotIdSet={clearedSpotIdSet}
          onSelectFromStack={(spot) => {
            setPreviousStackedSpots(stackedSpots);
            handleSelectSpot(spot, { keepStackBack: true });
          }}
          onClose={() => handleSelectSpot(null)}
        />
      )}

      {/* Spot Inspector Drawer */}
      {selectedSpot && (
        <SpotInspectorDrawer
          spot={selectedSpot}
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
      )}
    </div>
  );
};
