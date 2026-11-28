import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useDataStore } from "../../store/useDataStore";
import { useAppStore } from "../../store/useAppStore";
import { useOnlineStatus } from "../../hooks/useOnlineStatus";
import {
  doesRunMatchSpot,
  getCollidingSpotNameKeys,
  normalizeForSearch,
  normalizeSpotKey,
  parseUtcDateTimestamp,
} from "../../lib/apw-utils";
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
  const isSyncing = useDataStore((s) => s.isSyncing);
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
  const cityParam = searchParams.get("city")?.trim() || "";
  const clearedParam = searchParams.get("cleared");
  const sortParam = searchParams.get("sort");
  const viewParam = searchParams.get("view");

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
  const lastLocatedAtRef = useRef<number>(0);

  // Dynamic floating header measurement so mobile wrapping never obscures list/empty banners
  const topBarRef = useRef<HTMLDivElement>(null);
  const [topBarHeight, setTopBarHeight] = useState<number>(136);
  const mapCanvasRef = useRef<MapCanvasHandle>(null);
  const pushedSpotInSessionRef = useRef(false);

  const pinnedAthlete = pinnedAthleteSlug ? bySlug[pinnedAthleteSlug] || null : null;
  const activeSetter = setterParam ? bySlug[setterParam] || null : null;

  const clearedFilter: ClearedFilter =
    pinnedAthlete && (clearedParam === "cleared" || clearedParam === "uncleared")
      ? clearedParam
      : "all";

  const listSort: ListSortKey =
    sortParam === "name" || sortParam === "country" || sortParam === "points"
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

  // Build Cleared set for the pinned athlete using the same normalized spot-key + city disambiguation
  // as apw-compute.ts and SpotInspectorDrawer so map rings, counts, and rosters always agree.
  const clearedSpotIdSet = useMemo(() => {
    const set = new Set<string>();
    if (!pinnedAthlete) return set;

    if (pinnedAthlete.runs.length > 0) {
      const runsByTrackAndKey = new Map<string, Athlete["runs"]>();
      for (const run of pinnedAthlete.runs) {
        if (run.track !== "speed" && run.track !== "skill") continue;
        const key = `${run.track}:${normalizeSpotKey(run.course)}`;
        const bucket = runsByTrackAndKey.get(key);
        if (bucket) bucket.push(run);
        else runsByTrackAndKey.set(key, [run]);
      }
      for (const spot of spots) {
        const bucket = runsByTrackAndKey.get(`${spot.track}:${normalizeSpotKey(spot.name)}`);
        if (bucket && bucket.some((run) => doesRunMatchSpot(run, spot, collidingSpotKeys))) {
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
  }, [collidingSpotKeys, pinnedAthlete, spots]);

  // Clean up ?cleared= if user explicitly unpins their athlete
  useEffect(() => {
    if (!pinnedAthleteSlug && clearedParam) {
      updateUrlParam("cleared", null);
    }
  }, [clearedParam, pinnedAthleteSlug, updateUrlParam]);

  // Clean up dead ?sort=nearest when geolocation is not active
  useEffect(() => {
    if (sortParam === "nearest" && !userCoords && !isLocating) {
      updateUrlParam("sort", null);
    }
  }, [isLocating, sortParam, updateUrlParam, userCoords]);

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

  // Available countries contextualized to the active setter and discipline filter
  const { availableCountries, countryBaseTotal } = useMemo(() => {
    const countsByCountry = new Map<string, number>();
    let total = 0;
    for (const spot of spots) {
      if (
        setterParam &&
        !spot.leadSlugs.includes(setterParam) &&
        !spot.assistSlugs.includes(setterParam)
      ) {
        continue;
      }
      if (trackFilter !== "all" && spot.track !== trackFilter) continue;
      total += 1;
      const c = spot.country?.trim();
      if (!c) continue;
      countsByCountry.set(c, (countsByCountry.get(c) || 0) + 1);
    }
    const list = Array.from(countsByCountry.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    return { availableCountries: list, countryBaseTotal: total };
  }, [setterParam, spots, trackFilter]);

  // Base spots filtered by setter + country + city + search (used for track & cleared counts)
  const baseMatchingSpots = useMemo(() => {
    const norm = normalizeForSearch(deferredQuery);
    const terms = norm ? norm.split(/\s+/).filter(Boolean) : [];
    const normCountryFilter =
      countryFilter !== "all" ? normalizeForSearch(countryFilter) : "";
    const normCityFilter = cityFilter !== "all" ? normalizeForSearch(cityFilter) : "";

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
      if (normCityFilter && normalizeForSearch(spot.city) !== normCityFilter) {
        return false;
      }
      if (terms.length > 0) {
        const hay = spotSearchIndex.get(spot.id) || "";
        if (!terms.every((t) => hay.includes(t))) return false;
      }
      return true;
    });
  }, [cityFilter, countryFilter, deferredQuery, setterParam, spotSearchIndex, spots]);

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

  // Clear stale ?spot= or /map/:spotSlug only once live sync has settled so cached cold-boot
  // spots never erase a valid deep link to a newly added spot.
  useEffect(() => {
    if (spots.length === 0 || isSyncing) return;
    if (decodedSpotSlug && !selectedSpot) {
      const qs = searchParams.toString();
      navigate(qs ? `/map?${qs}` : "/map", { replace: true });
    } else if (spotParam && !selectedSpot) {
      updateUrlParam("spot", null);
    }
  }, [
    decodedSpotSlug,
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

  // Hide mobile bottom nav dock while spot inspector or stacked picker is open
  const isAnyDrawerOpen = Boolean(selectedSpot || stackedSpots.length > 0);
  useEffect(() => {
    setIsMapInspectorOpen(isAnyDrawerOpen);
    return () => {
      setIsMapInspectorOpen(false);
    };
  }, [isAnyDrawerOpen, setIsMapInspectorOpen]);

  // Reset session-pushed flag whenever no spot is active in the URL
  useEffect(() => {
    if (!decodedSpotSlug && !spotParam) {
      pushedSpotInSessionRef.current = false;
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

  const handleSelectSpot = useCallback(
    (
      spot: SpotRecord | null,
      options?: { keepStackBack?: boolean; targetView?: MapDisplayMode },
    ) => {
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

      const switchingToMap = options?.targetView === "map" && canUseInteractiveMap;
      if (switchingToMap) {
        setViewModeState("map");
      }

      // Push history once when opening a spot from bare /map so browser Back closes the drawer cleanly
      const replaceHistory = Boolean(selectedSpot || decodedSpotSlug || spotParam);
      if (!replaceHistory) {
        pushedSpotInSessionRef.current = true;
      }

      const next = new URLSearchParams(searchParams);
      next.delete("spot");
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
            updated.set("spot", spot.id);
            return updated;
          },
          { replace: replaceHistory },
        );
      }
    },
    [
      canUseInteractiveMap,
      clearSelectedSpotInUrl,
      decodedSpotSlug,
      navigate,
      searchParams,
      selectedSpot,
      setSearchParams,
      spotParam,
    ],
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

  const handleClearNearMe = useCallback(() => {
    setUserCoords(null);
    lastLocatedAtRef.current = 0;
    setGeoError(null);
    if (sortParam === "nearest") {
      updateUrlParam("sort", null);
    }
  }, [sortParam, updateUrlParam]);

  const handleNearMe = useCallback(() => {
    setGeoError(null);
    if (
      userCoords &&
      viewMode === "map" &&
      Date.now() - lastLocatedAtRef.current < 60_000
    ) {
      mapCanvasRef.current?.flyToCoords(userCoords, 9.5);
      return;
    }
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
        lastLocatedAtRef.current = Date.now();
        setUserCoords(coords);
        setIsLocating(false);
        if (viewMode === "list") {
          updateUrlParam("sort", "nearest");
        } else {
          mapCanvasRef.current?.flyToCoords(coords, 9.5);
        }
      },
      (err) => {
        setIsLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          const msg = (err.message || "").toLowerCase();
          if (msg.includes("permissions policy") || msg.includes("feature policy")) {
            setGeoError(
              "Location is blocked in this embedded preview. Open the app in its own browser tab to use Near me.",
            );
          } else {
            setGeoError("Location permission denied. Enable location access to find nearby spots.");
          }
        } else {
          setGeoError("Unable to determine your location right now.");
        }
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  }, [updateUrlParam, userCoords, viewMode]);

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
      } else if (listSort === "points") {
        const pa = a.points ?? -1;
        const pb = b.points ?? -1;
        if (pa !== pb) return pb - pa;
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
  }, [distanceBySpotId, filteredSpots, listSort]);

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
      setterParam,
  );

  const activeFitKey =
    setterParam || countryFilter !== "all" || cityFilter !== "all"
      ? `${setterParam}|${countryFilter}|${cityFilter}`
      : "";
  const hasFilterBounds = Boolean(
    setterParam || countryFilter !== "all" || cityFilter !== "all" || deferredQuery.trim(),
  );

  return (
    <div className="relative w-full h-[calc(100dvh-3.5rem-var(--safe-top))] sm:h-[calc(100dvh-4rem-var(--safe-top))] overflow-hidden bg-[#f8fafc] dark:bg-[#030303]">
      <div className="sr-only" role="status" aria-live="polite">
        {isLoading && spots.length === 0
          ? "Loading verified parkour spots."
          : `Showing ${filteredSpots.length} ${filteredSpots.length === 1 ? "spot" : "spots"}.`}
      </div>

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
      />

      {/* Loading / Error State Overlay */}
      {hasError && spots.length === 0 ? (
        <div className="absolute inset-0 z-40 flex items-center justify-center p-4 bg-[#f8fafc]/95 dark:bg-[#030303]/95">
          <APWEmptyState
            title="Unable to sync global spot map"
            description={errorMessage || "Check your connection and retry."}
            actionLabel="Retry sync"
            onAction={triggerRefresh}
          />
        </div>
      ) : isLoading && spots.length === 0 ? (
        <div className="absolute inset-0 z-40 flex items-center justify-center p-4 bg-[#f8fafc]/90 dark:bg-[#030303]/90">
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
        clearedFilter={clearedFilter}
        onClearedFilterChange={setClearedFilter}
        geoError={geoError}
        onDismissGeoError={() => setGeoError(null)}
      />

      {viewMode === "list" && (
        <MapListView
          topBarHeight={topBarHeight}
          sortedListSpots={sortedListSpots}
          selectedSpotId={selectedSpot?.id || null}
          clearedSpotIdSet={clearedSpotIdSet}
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
          onSelectSpot={(spot) => handleSelectSpot(spot)}
          onFocusPinFromList={handleFocusPinFromList}
        />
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
      )}
    </div>
  );
};
