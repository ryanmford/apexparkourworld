import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ClipboardPaste,
  Crosshair,
  Layers,
  Loader2,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Minus,
  Plus,
  Search,
  X,
} from "lucide-react";
import {
  HAS_VALID_MAPBOX_TOKEN,
  MAPBOX_STYLES,
  MAPBOX_TOKEN,
  getSoftProximityAnchor,
  haversineKm,
  resolveRegionalWorldView,
  type GeoCoords,
} from "../../views/map/map-utils";
import { ensureMapboxPreconnect } from "../../../lib/route-preload";
import { cn } from "../../../lib/cn";
import {
  extractCoordsFromMapsUrl,
  findClosestSpotWithinMeters,
  forwardGeocodeMapbox,
  parseAndFormatCoordinates,
  type PlaceSearchResult,
} from "../../../lib/submit-geo";
import type { SpotRecord, ThemeMode } from "../../../types";

interface SpotPinPickerProps {
  idPrefix: string;
  track: "speed" | "skill";
  theme: ThemeMode;
  spots: ReadonlyArray<SpotRecord>;
  coordsInput: string;
  onCoordsChange: (next: string) => void;
  onApplyCoordsAndGeocode: (lat: number, lng: number) => Promise<void>;
  onSelectGeocodedPlace: (place: PlaceSearchResult) => void;
  userCoords: GeoCoords | null;
  /** Optional plaza anchor carried over from the previous spot set in this modal session (`zoom: 17.5`). */
  sessionAnchorCoords?: GeoCoords | null;
  onUseCurrentGps: () => void;
  isLocatingCoords: boolean;
  isReverseGeocoding: boolean;
  coordsGeoError: string | null;
  onCoordsGeoError: (msg: string | null) => void;
  gpsButtonLabel?: string;
}

export const SpotPinPicker: React.FC<SpotPinPickerProps> = ({
  idPrefix,
  track,
  theme,
  spots,
  coordsInput,
  onCoordsChange,
  onApplyCoordsAndGeocode,
  onSelectGeocodedPlace,
  userCoords,
  sessionAnchorCoords = null,
  onUseCurrentGps,
  isLocatingCoords,
  isReverseGeocoding,
  coordsGeoError,
  onCoordsGeoError,
  gpsButtonLabel = "Use GPS",
}) => {
  const [placeQuery, setPlaceQuery] = useState("");
  const [placeResults, setPlaceResults] = useState<PlaceSearchResult[]>([]);
  const [isSearchingPlaces, setIsSearchingPlaces] = useState(false);
  const [showInteractiveMap, setShowInteractiveMap] = useState(false);
  const [basemapMode, setBasemapMode] = useState<"satellite" | "street">("satellite");
  const [mapReady, setMapReady] = useState(false);
  const [contextRecoveryEpoch, setContextRecoveryEpoch] = useState(0);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<{
    remove: () => void;
    resize: () => void;
    flyTo: (opts: { center: [number, number]; zoom?: number }) => void;
    zoomIn: (opts?: { duration?: number }) => void;
    zoomOut: (opts?: { duration?: number }) => void;
    getCenter: () => { lng: number; lat: number };
    getZoom: () => number;
    getCanvas: () => HTMLCanvasElement;
    setStyle: (style: string) => void;
  } | null>(null);
  const mapboxglModuleRef = useRef<typeof import("mapbox-gl").default | null>(null);
  const markerRef = useRef<{
    setLngLat: (lngLat: [number, number]) => void;
    remove: () => void;
  } | null>(null);
  const nearbyMarkersRef = useRef<Array<{ remove: () => void }>>([]);
  const geocodeTimerRef = useRef<number | null>(null);
  const geocodeAbortRef = useRef<AbortController | null>(null);
  const geocodeSeqRef = useRef(0);
  const skipNextFlyToRef = useRef(false);
  const currentStyleRef = useRef("");
  const onApplyRef = useRef(onApplyCoordsAndGeocode);
  onApplyRef.current = onApplyCoordsAndGeocode;

  const parsedCoords = useMemo(() => parseAndFormatCoordinates(coordsInput), [coordsInput]);
  const pinColor = track === "speed" ? "#f4792f" : "#3b82f6";

  const closestExistingSpot = useMemo(
    () =>
      parsedCoords
        ? findClosestSpotWithinMeters(parsedCoords.lat, parsedCoords.lng, spots, 25)
        : null,
    [parsedCoords, spots],
  );

  const softAnchor = useMemo(() => getSoftProximityAnchor(userCoords), [userCoords]);

  const nearbyContextSpots = useMemo(() => {
    const anchor: GeoCoords | null =
      parsedCoords ??
      sessionAnchorCoords ??
      (softAnchor.source !== "region" ? softAnchor.coords : null);
    if (!anchor || spots.length === 0) return [];
    const within: Array<{ spot: SpotRecord; km: number }> = [];
    for (const s of spots) {
      if (!Number.isFinite(s.lat) || !Number.isFinite(s.lng)) continue;
      const km = haversineKm(anchor, { lat: s.lat, lng: s.lng });
      if (km <= 15) {
        within.push({ spot: s, km });
      }
    }
    within.sort((a, b) => a.km - b.km);
    return within.slice(0, 24).map((w) => w.spot);
  }, [parsedCoords, sessionAnchorCoords, softAnchor, spots]);

  // Debounced Mapbox place search with AbortController + sequence guard
  useEffect(() => {
    const q = placeQuery.trim();
    if (geocodeTimerRef.current !== null) {
      window.clearTimeout(geocodeTimerRef.current);
    }
    if (geocodeAbortRef.current) {
      geocodeAbortRef.current.abort();
      geocodeAbortRef.current = null;
    }

    const extracted = extractCoordsFromMapsUrl(q);
    if (extracted) {
      setPlaceResults([]);
      setIsSearchingPlaces(false);
      return;
    }

    if (
      !HAS_VALID_MAPBOX_TOKEN ||
      q.length < 2 ||
      /^https?:\/\//i.test(q) ||
      /maps\.app\.goo\.gl|google\.com\/maps|goo\.gl/i.test(q)
    ) {
      setPlaceResults([]);
      setIsSearchingPlaces(false);
      return;
    }

    const reqSeq = ++geocodeSeqRef.current;
    setIsSearchingPlaces(true);
    geocodeTimerRef.current = window.setTimeout(async () => {
      const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
      geocodeAbortRef.current = controller;
      const results = await forwardGeocodeMapbox(
        q,
        parsedCoords ?? sessionAnchorCoords ?? softAnchor.coords,
        controller?.signal,
      );
      if (reqSeq !== geocodeSeqRef.current) return;
      setPlaceResults(results);
      setIsSearchingPlaces(false);
    }, 260);

    return () => {
      if (geocodeTimerRef.current !== null) {
        window.clearTimeout(geocodeTimerRef.current);
      }
      if (geocodeAbortRef.current) {
        geocodeAbortRef.current.abort();
        geocodeAbortRef.current = null;
      }
    };
  }, [parsedCoords, placeQuery, sessionAnchorCoords, softAnchor]);

  const desiredStyleUrl =
    basemapMode === "satellite"
      ? MAPBOX_STYLES.satellite
      : theme === "dark"
        ? MAPBOX_STYLES.dark
        : MAPBOX_STYLES.light;
  const desiredStyleRef = useRef(desiredStyleUrl);
  desiredStyleRef.current = desiredStyleUrl;
  const latestCoordsRef = useRef(parsedCoords);
  latestCoordsRef.current = parsedCoords;
  const sessionAnchorRef = useRef(sessionAnchorCoords);
  sessionAnchorRef.current = sessionAnchorCoords;
  const pinColorRef = useRef(pinColor);
  pinColorRef.current = pinColor;

  // Lazy-mount interactive draggable Mapbox satellite map on demand
  useEffect(() => {
    if (!showInteractiveMap || !HAS_VALID_MAPBOX_TOKEN || !mapContainerRef.current) return;
    ensureMapboxPreconnect();
    let cancelled = false;
    let resizeObserver: ResizeObserver | null = null;
    let resizeTimers: number[] = [];
    let removeContextListener: (() => void) | null = null;
    let recoveryTimer: number | null = null;

    const current = latestCoordsRef.current;
    const plazaAnchor = sessionAnchorRef.current;
    const regional = resolveRegionalWorldView({ userLocation: userCoords });
    const startLng = current?.lng ?? plazaAnchor?.lng ?? softAnchor.coords.lng;
    const startLat = current?.lat ?? plazaAnchor?.lat ?? softAnchor.coords.lat;
    const startZoom = current
      ? 18
      : plazaAnchor
        ? 17.5
        : softAnchor.source === "gps"
          ? 15.5
          : softAnchor.source === "anchor"
            ? 11.5
            : Math.max(2.6, regional.zoom);
    const initialStyle = desiredStyleRef.current;

    (async () => {
      try {
        const [mapboxMod] = await Promise.all([
          import("mapbox-gl"),
          import("mapbox-gl/dist/mapbox-gl.css"),
        ]);
        const containerEl = mapContainerRef.current;
        if (cancelled || !containerEl) return;
        const mapboxgl = mapboxMod.default;
        mapboxgl.accessToken = MAPBOX_TOKEN;
        mapboxglModuleRef.current = mapboxgl;

        const map = new mapboxgl.Map({
          container: containerEl,
          style: initialStyle,
          center: [startLng, startLat],
          zoom: startZoom,
          maxZoom: 21,
          attributionControl: false,
        });
        currentStyleRef.current = initialStyle;
        map.addControl(new mapboxgl.AttributionControl({ compact: true }), "bottom-left");

        const marker = new mapboxgl.Marker({ color: pinColorRef.current, draggable: true })
          .setLngLat([startLng, startLat])
          .addTo(map);

        marker.on("dragend", () => {
          const pos = marker.getLngLat();
          skipNextFlyToRef.current = true;
          void onApplyRef.current(pos.lat, pos.lng);
        });

        map.on("click", (evt) => {
          marker.setLngLat([evt.lngLat.lng, evt.lngLat.lat]);
          skipNextFlyToRef.current = true;
          void onApplyRef.current(evt.lngLat.lat, evt.lngLat.lng);
        });

        // Re-measure canvas across modal entrance animations & mobile keyboard layout shifts
        if (typeof ResizeObserver !== "undefined") {
          resizeObserver = new ResizeObserver(() => {
            try {
              map.resize();
            } catch {
              // ignore resize during teardown
            }
          });
          resizeObserver.observe(containerEl);
        }
        resizeTimers = [60, 220].map((ms) =>
          window.setTimeout(() => {
            if (!cancelled) {
              try {
                map.resize();
              } catch {
                // ignore
              }
            }
          }, ms),
        );

        // Auto-recover if iOS Safari briefly evicts the WebGL context while backgrounding
        const canvasEl = map.getCanvas();
        const handleContextLost = (evt: Event) => {
          evt.preventDefault();
          if (cancelled) return;
          recoveryTimer = window.setTimeout(() => {
            if (!cancelled && document.visibilityState === "visible") {
              setContextRecoveryEpoch((n) => n + 1);
            }
          }, 350);
        };
        canvasEl.addEventListener("webglcontextlost", handleContextLost, false);
        removeContextListener = () => {
          canvasEl.removeEventListener("webglcontextlost", handleContextLost, false);
        };

        mapInstanceRef.current = map;
        markerRef.current = marker;
        setMapReady(true);
      } catch {
        // Gracefully keep coordinate input usable if WebGL initialization fails
      }
    })();

    return () => {
      cancelled = true;
      setMapReady(false);
      resizeObserver?.disconnect();
      for (const t of resizeTimers) window.clearTimeout(t);
      if (recoveryTimer !== null) window.clearTimeout(recoveryTimer);
      removeContextListener?.();
      for (const m of nearbyMarkersRef.current) m.remove();
      nearbyMarkersRef.current = [];
      markerRef.current?.remove();
      markerRef.current = null;
      try {
        mapInstanceRef.current?.remove();
      } catch {
        // ignore broken WebGL teardown
      }
      mapInstanceRef.current = null;
      currentStyleRef.current = "";
    };
  }, [contextRecoveryEpoch, showInteractiveMap, softAnchor, userCoords]);

  // Rebuild draggable marker color when switching Speed Course <-> Skill Challenge
  useEffect(() => {
    if (!showInteractiveMap || !mapReady || !mapInstanceRef.current || !mapboxglModuleRef.current) {
      return;
    }
    const mapboxgl = mapboxglModuleRef.current;
    const map = mapInstanceRef.current;
    const current = latestCoordsRef.current;
    const plazaAnchor = sessionAnchorRef.current;
    const lng = current?.lng ?? plazaAnchor?.lng ?? softAnchor.coords.lng;
    const lat = current?.lat ?? plazaAnchor?.lat ?? softAnchor.coords.lat;
    markerRef.current?.remove();
    const nextMarker = new mapboxgl.Marker({ color: pinColor, draggable: true })
      .setLngLat([lng, lat])
      .addTo(map as never);
    nextMarker.on("dragend", () => {
      const pos = nextMarker.getLngLat();
      skipNextFlyToRef.current = true;
      void onApplyRef.current(pos.lat, pos.lng);
    });
    markerRef.current = nextMarker;
  }, [mapReady, pinColor, showInteractiveMap, softAnchor]);

  // Swap Satellite <-> Street style without destroying WebGL canvas
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapReady) return;
    if (currentStyleRef.current === desiredStyleUrl) return;
    currentStyleRef.current = desiredStyleUrl;
    map.setStyle(desiredStyleUrl);
  }, [desiredStyleUrl, mapReady]);

  // Render nearby existing Speed & Skill spots so setters avoid duplicate pins
  useEffect(() => {
    for (const m of nearbyMarkersRef.current) m.remove();
    nearbyMarkersRef.current = [];
    if (!showInteractiveMap || !mapReady || !mapInstanceRef.current || !mapboxglModuleRef.current) {
      return;
    }
    const mapboxgl = mapboxglModuleRef.current;
    const map = mapInstanceRef.current;
    const nextDots: Array<{ remove: () => void }> = [];
    for (const item of nearbyContextSpots) {
      const el = document.createElement("div");
      el.className = cn(
        "w-3 h-3 rounded-full border-2 border-white shadow-sm cursor-pointer",
        item.track === "speed" ? "bg-[#f4792f]" : "bg-[#3b82f6]",
      );
      const trackLabel = item.track === "speed" ? "Speed Course" : "Skill Challenge";
      el.title = `${item.name} (${trackLabel})`;
      const popup = new mapboxgl.Popup({ offset: 10, closeButton: false }).setText(
        `${item.name} · ${trackLabel}`,
      );
      const marker = new mapboxgl.Marker({ element: el })
        .setLngLat([item.lng, item.lat])
        .setPopup(popup)
        .addTo(map as never);
      nextDots.push(marker);
    }
    nearbyMarkersRef.current = nextDots;
    return () => {
      for (const m of nearbyMarkersRef.current) m.remove();
      nearbyMarkersRef.current = [];
    };
  }, [mapReady, nearbyContextSpots, showInteractiveMap]);

  // Sync pin position when coordinates update from GPS, search, Google Maps URL paste, or plaza reset
  useEffect(() => {
    if (!markerRef.current || !mapInstanceRef.current) return;
    if (!parsedCoords) {
      if (sessionAnchorCoords) {
        markerRef.current.setLngLat([sessionAnchorCoords.lng, sessionAnchorCoords.lat]);
        mapInstanceRef.current.flyTo({
          center: [sessionAnchorCoords.lng, sessionAnchorCoords.lat],
          zoom: Math.max(mapInstanceRef.current.getZoom(), 17.5),
        });
      }
      return;
    }
    markerRef.current.setLngLat([parsedCoords.lng, parsedCoords.lat]);
    if (skipNextFlyToRef.current) {
      skipNextFlyToRef.current = false;
      return;
    }
    const nextZoom = Math.max(mapInstanceRef.current.getZoom(), 18);
    mapInstanceRef.current.flyTo({
      center: [parsedCoords.lng, parsedCoords.lat],
      zoom: nextZoom,
    });
  }, [parsedCoords, sessionAnchorCoords]);

  const handlePinMapCenter = useCallback(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const center = map.getCenter();
    markerRef.current?.setLngLat([center.lng, center.lat]);
    skipNextFlyToRef.current = true;
    void onApplyRef.current(center.lat, center.lng);
  }, []);

  const handleTryExtractMapsLink = async (rawValue: string): Promise<boolean> => {
    const trimmed = rawValue.trim();
    if (!trimmed) return false;
    const extracted = extractCoordsFromMapsUrl(trimmed);
    if (extracted) {
      onCoordsGeoError(null);
      setPlaceQuery("");
      setPlaceResults([]);
      await onApplyCoordsAndGeocode(extracted.lat, extracted.lng);
      return true;
    }
    if (/maps\.app\.goo\.gl|goo\.gl\/maps/i.test(trimmed)) {
      onCoordsGeoError(
        "Short Maps links hide coordinates — open the link in Maps and copy the full URL, or search the place name.",
      );
      return true;
    }
    return false;
  };

  const handlePasteFromClipboard = async () => {
    onCoordsGeoError(null);
    if (typeof navigator === "undefined" || !navigator.clipboard?.readText) {
      onCoordsGeoError("Clipboard paste isn't available in this browser — tap the input and paste directly.");
      return;
    }
    try {
      const pasted = (await navigator.clipboard.readText()).trim();
      if (!pasted) {
        onCoordsGeoError("Your clipboard is empty — copy a Google Maps link or coordinates first.");
        return;
      }
      const handled = await handleTryExtractMapsLink(pasted);
      if (!handled) {
        setPlaceQuery(pasted);
      }
    } catch {
      onCoordsGeoError("Clipboard permission was blocked — tap the search input and paste directly.");
    }
  };

  return (
    <div className="sm:col-span-2 space-y-2.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <label
          htmlFor={`${idPrefix}-gps-coords`}
          className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
        >
          Exact spot pin &amp; GPS coordinates
        </label>
        {HAS_VALID_MAPBOX_TOKEN && (
          <button
            type="button"
            onClick={() => {
              ensureMapboxPreconnect();
              setShowInteractiveMap((prev) => !prev);
            }}
            aria-expanded={showInteractiveMap}
            className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[34px] px-2.5 rounded-lg border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-white/10 text-xs font-semibold text-zinc-800 dark:text-zinc-200 transition-colors cursor-pointer"
          >
            <MapIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{showInteractiveMap ? "Hide satellite map" : "Drop pin on map"}</span>
          </button>
        )}
      </div>

      {/* Place search or Google Maps link resolver with sibling 1-tap Paste button */}
      {HAS_VALID_MAPBOX_TOKEN && (
        <div className="relative">
          <div className="flex items-stretch gap-2">
            <div className="relative flex-1 min-w-0">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400 dark:text-zinc-500"
                aria-hidden="true"
              />
              <input
                type="text"
                value={placeQuery}
                onChange={(e) => {
                  const val = e.target.value;
                  setPlaceQuery(val);
                  if (extractCoordsFromMapsUrl(val)) {
                    void handleTryExtractMapsLink(val);
                  }
                }}
                onPaste={(e) => {
                  const pasted = e.clipboardData?.getData("text")?.trim();
                  if (
                    pasted &&
                    (/maps\.app\.goo\.gl|google\.com\/maps|maps\.google\.com/i.test(pasted) ||
                      Boolean(extractCoordsFromMapsUrl(pasted)))
                  ) {
                    e.preventDefault();
                    void handleTryExtractMapsLink(pasted);
                  }
                }}
                placeholder="search a park, address, or paste a google maps link..."
                aria-label="Search a place or paste a Google Maps link"
                autoComplete="off"
                className="w-full min-h-[44px] pl-9 pr-11 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 apw-input-text text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-white"
              />
              {isSearchingPlaces ? (
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400">
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                </span>
              ) : placeQuery.trim().length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setPlaceQuery("");
                    setPlaceResults([]);
                  }}
                  aria-label="Clear place search"
                  className="absolute right-0 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              ) : null}
            </div>

            <button
              type="button"
              onClick={() => {
                void handlePasteFromClipboard();
              }}
              aria-label="Paste Google Maps link or coordinates from clipboard"
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-white/10 text-xs font-semibold text-zinc-800 dark:text-zinc-200 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            >
              <ClipboardPaste className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Paste</span>
            </button>
          </div>

          {placeResults.length > 0 && (
            <div
              role="listbox"
              aria-label="Matching places"
              className="absolute left-0 right-0 z-30 mt-1 rounded-xl border border-zinc-200 dark:border-white/12 bg-white dark:bg-zinc-950 divide-y divide-zinc-200/70 dark:divide-white/[0.06] overflow-hidden shadow-xl"
            >
              {placeResults.map((place) => (
                <button
                  key={place.id}
                  type="button"
                  role="option"
                  aria-selected={false}
                  onClick={() => {
                    onSelectGeocodedPlace(place);
                    setPlaceQuery("");
                    setPlaceResults([]);
                    setShowInteractiveMap(true);
                  }}
                  className="w-full min-h-[44px] px-3 py-2 flex items-start gap-2 text-left hover:bg-zinc-50 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  <MapPin
                    className={cn(
                      "w-4 h-4 mt-0.5 shrink-0",
                      track === "speed"
                        ? "text-orange-600 dark:text-orange-400"
                        : "text-blue-600 dark:text-blue-400",
                    )}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {place.name}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      {place.placeName}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Interactive Satellite / Street Draggable Pin Canvas (Zero backdrop-blur over WebGL) */}
      {showInteractiveMap && HAS_VALID_MAPBOX_TOKEN && (
        <div
          data-no-swipe="true"
          data-apw-no-page-zoom="true"
          className="rounded-xl border border-zinc-200 dark:border-white/12 overflow-hidden bg-zinc-950"
        >
          <div className="relative h-52 sm:h-60 w-full touch-none">
            <div ref={mapContainerRef} className="h-full w-full touch-none" />
            {/* Subtle center crosshair target for 1-tap Pin center accuracy */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center z-[5]"
            >
              <div className="w-5 h-5 rounded-full border border-white/55 shadow-[0_0_0_1px_rgba(0,0,0,0.45)] flex items-center justify-center">
                <div className="w-1 h-1 rounded-full bg-white/90" />
              </div>
            </div>
            <div className="absolute top-2 left-2 z-10 flex items-center gap-1.5">
              <button
                type="button"
                onClick={handlePinMapCenter}
                aria-label="Move pin to map center"
                title="Snap pin to map center"
                className="min-h-[44px] px-2.5 rounded-xl border border-white/20 bg-zinc-950/90 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 hover:bg-zinc-900 transition-colors cursor-pointer"
              >
                <Crosshair className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Pin center</span>
              </button>
            </div>
            <div className="absolute top-2 right-2 z-10 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setBasemapMode((prev) => (prev === "satellite" ? "street" : "satellite"))
                }
                aria-label="Toggle satellite or street basemap"
                className="min-h-[44px] px-2.5 rounded-xl border border-white/20 bg-zinc-950/90 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 hover:bg-zinc-900 transition-colors cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{basemapMode === "satellite" ? "Street" : "Satellite"}</span>
              </button>
            </div>
            <div className="absolute bottom-2 right-2 z-10 flex flex-col gap-1">
              <button
                type="button"
                onClick={() => mapInstanceRef.current?.zoomIn({ duration: 180 })}
                aria-label="Zoom in pin map"
                title="Zoom in"
                className="w-11 h-11 rounded-xl border border-white/20 bg-zinc-950/90 text-white flex items-center justify-center hover:bg-zinc-900 transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => mapInstanceRef.current?.zoomOut({ duration: 180 })}
                aria-label="Zoom out pin map"
                title="Zoom out"
                className="w-11 h-11 rounded-xl border border-white/20 bg-zinc-950/90 text-white flex items-center justify-center hover:bg-zinc-900 transition-colors cursor-pointer"
              >
                <Minus className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
          <div className="px-3 py-2 bg-zinc-50 dark:bg-zinc-900 border-t border-zinc-200 dark:border-white/10 text-[11px] text-zinc-600 dark:text-zinc-400 flex items-center justify-between gap-2">
            <span>
              Tap or drag the {track === "speed" ? "orange" : "blue"} pin onto the exact{" "}
              {track === "speed" ? "start block" : "takeoff"}.
              {nearbyContextSpots.length > 0 ? " Colored dots show verified spots nearby." : ""}
            </span>
            {isReverseGeocoding && (
              <span className="inline-flex items-center gap-1 font-mono text-[10px] text-zinc-500 shrink-0">
                <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                <span>Geocoding</span>
              </span>
            )}
          </div>
        </div>
      )}

      {/* Direct GPS Coordinates / Google Maps URL Input + 1-Tap Use GPS */}
      <div className="flex items-center gap-1.5">
        <input
          id={`${idPrefix}-gps-coords`}
          type="text"
          value={coordsInput}
          onChange={(e) => {
            const val = e.target.value;
            onCoordsChange(val);
            onCoordsGeoError(null);
            if (!parseAndFormatCoordinates(val) && extractCoordsFromMapsUrl(val)) {
              void handleTryExtractMapsLink(val);
            }
          }}
          onPaste={(e) => {
            const pasted = e.clipboardData?.getData("text")?.trim();
            if (
              pasted &&
              !parseAndFormatCoordinates(pasted) &&
              (/maps\.app\.goo\.gl|google\.com\/maps|maps\.google\.com/i.test(pasted) ||
                Boolean(extractCoordsFromMapsUrl(pasted)))
            ) {
              e.preventDefault();
              void handleTryExtractMapsLink(pasted);
            }
          }}
          onBlur={() => {
            const trimmed = coordsInput.trim();
            if (!trimmed) return;
            if (!parseAndFormatCoordinates(trimmed)) {
              void handleTryExtractMapsLink(trimmed);
              return;
            }
            const p = parseAndFormatCoordinates(trimmed);
            if (p) {
              void onApplyCoordsAndGeocode(p.lat, p.lng);
            }
          }}
          placeholder="39.739200, -104.990300 or paste Maps URL"
          className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 apw-input-text font-mono text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-white"
        />
        <button
          type="button"
          disabled={isLocatingCoords}
          onClick={onUseCurrentGps}
          title="Fill coordinates from your current GPS location"
          aria-label="Use current GPS coordinates"
          className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-white/10 disabled:opacity-60 text-xs font-semibold text-zinc-800 dark:text-zinc-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <LocateFixed
            className={cn("w-3.5 h-3.5 shrink-0", isLocatingCoords && "animate-pulse")}
            aria-hidden="true"
          />
          <span>{isLocatingCoords ? "Locating..." : gpsButtonLabel}</span>
        </button>
      </div>

      {coordsGeoError && (
        <p role="status" className="text-[11px] text-amber-600 dark:text-amber-400">
          {coordsGeoError}
        </p>
      )}

      {/* Cross-discipline 25m duplicate/co-located spot proximity notice */}
      {closestExistingSpot && (
        <div
          role="status"
          className="rounded-xl border border-amber-500/35 bg-amber-500/[0.08] px-3 py-2 flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200"
        >
          <AlertTriangle
            className="w-4 h-4 mt-0.5 shrink-0 text-amber-600 dark:text-amber-400"
            aria-hidden="true"
          />
          <span className="leading-snug">
            <strong className="font-semibold">{closestExistingSpot.spot.name}</strong> (
            {closestExistingSpot.spot.track === "speed" ? "Speed Course" : "Skill Challenge"}) is
            already mapped{" "}
            <span className="font-mono tabular-nums font-semibold">
              {closestExistingSpot.meters}m
            </span>{" "}
            from this pin. Confirm this is a distinct line before posting.
          </span>
        </div>
      )}
    </div>
  );
};
