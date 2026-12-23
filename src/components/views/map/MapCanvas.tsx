import React, {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  GeoJSONSource,
  Map as MapboxMap,
  MapLayerMouseEvent,
  Marker as MapboxMarker,
  PaddingOptions,
  PointLike,
  Popup as MapboxPopup,
} from "mapbox-gl";
import { Globe, Layers, LocateFixed, Navigation } from "lucide-react";
import { matchesMediaQuery } from "../../../hooks/useMediaQuery";
import { cn } from "../../../lib/cn";
import { useAppStore } from "../../../store/useAppStore";
import type { SpotRecord, ThemeMode } from "../../../types";
import "./map-mapbox.css";
import {
  createClusterHoverPopupNode,
  createHoverPopupNode,
  createUserLocationMarkerDom,
  type PinnedTrackTargetInfo,
} from "./map-hover-popup";
import { syncMapLayersOnInstance } from "./map-layers";
import {
  CLUSTER_CLICK_MAX_ZOOM,
  CLUSTER_LAYER_ID,
  CLUSTER_RING_LAYER_ID,
  HAS_VALID_MAPBOX_TOKEN,
  MAPBOX_TOKEN,
  POINT_LAYER_ID,
  SELECTED_DOT_LAYER_ID,
  SELECTED_FOOTPRINT_SOURCE_ID,
  SELECTED_SOURCE_ID,
  SESSION_ROUTE_SOURCE_ID,
  SESSION_STOP_CIRCLE_LAYER_ID,
  SINGLE_SPOT_FOCUS_ZOOM,
  SPOT_LABEL_LAYER_ID,
  SPOTS_SOURCE_ID,
  TERRAIN_DEM_SOURCE_ID,
  USER_LOCATION_SOURCE_ID,
  buildApwClusterDonutExpression,
  computeCircuitTerrainStats,
  computeClusterExtent,
  getStyleUrl,
  haversineKm,
  renderApwClusterDonutSprite,
  resolveClusterClickCamera,
  resolveRegionalWorldView,
  shortestAngleDelta,
  type BasemapStyle,
  type CircuitElevationStats,
  type GeoCoords,
  type LocationFollowMode,
  type MapDisplayMode,
  type SessionRouteFeatureCollection,
  type SpotFeatureCollection,
  type SpotFootprintGeoJson,
  type UserAccuracyGeoJson,
  type UserLocationState,
  type ViewportBounds,
} from "./map-utils";

export type { PinnedTrackTargetInfo };

export interface MapCanvasHandle {
  flyToCoords: (
    coords: GeoCoords,
    zoom?: number,
    options?: { bearing?: number; pitch?: number },
  ) => void;
  focusUserLocation: (loc: UserLocationState, mode: LocationFollowMode) => void;
  fitToSpots: (spots: SpotRecord[]) => void;
  resetView: () => void;
  scheduleFlyToSpot: (spotId: string) => void;
  clearFitTracking: () => void;
  resize: () => void;
  teardownMap: () => void;
}

let sessionHasLoadedMap = false;

/** Street-level zoom threshold (`z >= 14`) at which the metric distance caliper appears. */
export const STREET_SCALE_MIN_ZOOM = 14;

export function hasLoadedMapInSession(): boolean {
  return sessionHasLoadedMap;
}

interface MapCanvasProps {
  isActive?: boolean;
  viewMode: MapDisplayMode;
  theme: ThemeMode;
  basemap: BasemapStyle;
  onToggleBasemap: () => void;
  isOnline: boolean;
  mapReady: boolean;
  onMapReadyChange: (ready: boolean) => void;
  mapInitError: string | null;
  onMapInitError: (err: string | null) => void;
  retryEpoch: number;
  topBarHeight: number;
  spotsGeoJson: SpotFeatureCollection;
  selectedGeoJson: SpotFeatureCollection;
  selectedFootprintGeoJson: SpotFootprintGeoJson;
  userAccuracyGeoJson: UserAccuracyGeoJson;
  sessionRouteGeoJson: SessionRouteFeatureCollection;
  queuedSpots: SpotRecord[];
  filteredSpots: SpotRecord[];
  filteredSpotById: Map<string, SpotRecord>;
  spotById: Map<string, SpotRecord>;
  clearerCountBySpotId?: Map<string, number>;
  hasPinnedAthlete?: boolean;
  pinnedTargetByTrack?: {
    speed?: PinnedTrackTargetInfo;
    skill?: PinnedTrackTargetInfo;
  };
  selectedSpot: SpotRecord | null;
  activeFitKey: string;
  hasFilterBounds: boolean;
  isAnyDrawerOpen: boolean;
  hasMobilePreviewCard?: boolean;
  hasMobileRadarBar?: boolean;
  hasMobileStackSheet?: boolean;
  hasMobileQueueSheet?: boolean;
  userLocation: UserLocationState | null;
  followMode: LocationFollowMode;
  onFollowModeChange: (mode: LocationFollowMode) => void;
  isLocating: boolean;
  onNearMe: () => void;
  onSelectSpot: (spot: SpotRecord | null) => void;
  onOpenStackedPicker: (spots: SpotRecord[]) => void;
  onViewportBoundsChange?: (bounds: ViewportBounds) => void;
  onCircuitElevationChange?: (stats: CircuitElevationStats | null) => void;
}

export const MapCanvas = React.forwardRef<MapCanvasHandle, MapCanvasProps>(
  (
    {
      isActive = true,
      viewMode,
      theme,
      basemap,
      onToggleBasemap,
      isOnline,
      mapReady,
      onMapReadyChange,
      mapInitError,
      onMapInitError,
      retryEpoch,
      topBarHeight,
      spotsGeoJson,
      selectedGeoJson,
      selectedFootprintGeoJson,
      userAccuracyGeoJson,
      sessionRouteGeoJson,
      queuedSpots,
      filteredSpots,
      filteredSpotById,
      spotById,
      clearerCountBySpotId,
      hasPinnedAthlete = false,
      pinnedTargetByTrack,
      selectedSpot,
      activeFitKey,
      hasFilterBounds,
      isAnyDrawerOpen,
      hasMobilePreviewCard = false,
      hasMobileRadarBar = false,
      hasMobileStackSheet = false,
      hasMobileQueueSheet = false,
      userLocation,
      followMode,
      onFollowModeChange,
      isLocating,
      onNearMe,
      onSelectSpot,
      onOpenStackedPicker,
      onViewportBoundsChange,
      onCircuitElevationChange,
    },
    ref,
  ) => {
    const mapContainerRef = useRef<HTMLDivElement>(null);
    const mapRef = useRef<MapboxMap | null>(null);
    const popupRef = useRef<MapboxPopup | null>(null);
    const userMarkerRef = useRef<MapboxMarker | null>(null);
    const userPovElRef = useRef<HTMLDivElement | null>(null);
    const povAngleUnwrappedRef = useRef<number | null>(null);
    const lastFollowedCoordsRef = useRef<GeoCoords | null>(null);
    const mapboxModuleRef = useRef<typeof import("mapbox-gl").default | null>(null);
    const currentStyleUrlRef = useRef<string>("");
    const lastFocusedSpotRef = useRef<string>("");
    const hadSelectedSpotRef = useRef(false);
    const pendingFlySpotIdRef = useRef<string | null>(null);
    const lastFittedKeyRef = useRef<string>("");
    const styleLoadTimeoutRef = useRef<number | null>(null);
    const moveBoundsRafRef = useRef<number | null>(null);
    const contextLostCleanupRef = useRef<(() => void) | null>(null);
    const clusterClickSeqRef = useRef(0);
    const programmaticCameraRef = useRef(false);
    const isSubmitModalOpen = useAppStore((s) => s.isSubmitModalOpen);
    const playingVideoUrl = useAppStore((s) => s.playingVideoUrl);
    const isMapOccluded = !isActive || isSubmitModalOpen || Boolean(playingVideoUrl);
    const isOccludedRef = useRef(isMapOccluded);
    isOccludedRef.current = isMapOccluded;
    const wasEvictedWhileOccludedRef = useRef(false);
    const [silentRecoveryEpoch, setSilentRecoveryEpoch] = useState(0);
    const [showStreetScale, setShowStreetScale] = useState(false);
    const [cameraPose, setCameraPose] = useState<{ bearing: number; pitch: number }>({
      bearing: 0,
      pitch: 0,
    });

    // Seamlessly remount Mapbox at the saved viewport after a silent background/occluded WebGL eviction
    useEffect(() => {
      const attemptSilentRemount = () => {
        if (
          !wasEvictedWhileOccludedRef.current ||
          isOccludedRef.current ||
          viewMode !== "map" ||
          (typeof document !== "undefined" && document.visibilityState !== "visible")
        ) {
          return;
        }
        wasEvictedWhileOccludedRef.current = false;
        setSilentRecoveryEpoch((n) => n + 1);
      };
      attemptSilentRemount();
      if (typeof document === "undefined") return;
      document.addEventListener("visibilitychange", attemptSilentRemount);
      return () => {
        document.removeEventListener("visibilitychange", attemptSilentRemount);
      };
    }, [isMapOccluded, viewMode]);

    const getFlyToPadding = useCallback(
      (withInspector: boolean): PaddingOptions => {
        const top = Math.max(96, topBarHeight + 16);
        if (typeof window === "undefined") {
          return { top, bottom: 80, left: 48, right: 48 };
        }
        const isDesktop = window.innerWidth >= 768;
        if (withInspector) {
          if (isDesktop) {
            return { top, bottom: 48, left: 428, right: 72 };
          }
          const maxSafeBottom = Math.max(240, window.innerHeight - top - 140);
          return {
            top,
            bottom: Math.min(Math.round(window.innerHeight * 0.62), maxSafeBottom),
            left: 24,
            right: 24,
          };
        }
        return isDesktop
          ? { top, bottom: 64, left: 56, right: 72 }
          : { top, bottom: 112, left: 28, right: 28 };
      },
      [topBarHeight],
    );

    const teardownMap = useCallback(() => {
      if (styleLoadTimeoutRef.current !== null) {
        window.clearTimeout(styleLoadTimeoutRef.current);
        styleLoadTimeoutRef.current = null;
      }
      if (moveBoundsRafRef.current !== null) {
        window.cancelAnimationFrame(moveBoundsRafRef.current);
        moveBoundsRafRef.current = null;
      }
      if (contextLostCleanupRef.current) {
        contextLostCleanupRef.current();
        contextLostCleanupRef.current = null;
      }
      if (popupRef.current) {
        popupRef.current.remove();
        popupRef.current = null;
      }
      if (userMarkerRef.current) {
        userMarkerRef.current.remove();
        userMarkerRef.current = null;
      }
      userPovElRef.current = null;
      povAngleUnwrappedRef.current = null;
      lastFollowedCoordsRef.current = null;
      if (mapRef.current) {
        if (!programmaticCameraRef.current) {
          try {
            const c = mapRef.current.getCenter();
            const z = mapRef.current.getZoom();
            if (c && Number.isFinite(c.lng) && Number.isFinite(c.lat) && Number.isFinite(z)) {
              useAppStore.getState().setMapViewport({
                center: [c.lng, c.lat],
                zoom: z,
              });
            }
          } catch {
            // Ignore viewport read failures if context is already lost
          }
        }
        try {
          mapRef.current.remove();
        } catch {
          // Ignore teardown errors on broken WebGL contexts
        }
        mapRef.current = null;
      }
      clusterClickSeqRef.current += 1;
      currentStyleUrlRef.current = "";
      onMapReadyChange(false);
    }, [onMapReadyChange]);

    useImperativeHandle(
      ref,
      () => ({
        flyToCoords: (coords, zoom = 14.5, options) => {
          mapRef.current?.flyTo({
            center: [coords.lng, coords.lat],
            zoom,
            bearing: options?.bearing,
            pitch: options?.pitch,
            padding: getFlyToPadding(Boolean(selectedSpot)),
            duration: 750,
            essential: true,
          });
        },
        focusUserLocation: (loc, mode) => {
          const map = mapRef.current;
          if (!map) return;
          const currentZoom = map.getZoom();
          const padding = getFlyToPadding(Boolean(selectedSpot));
          lastFollowedCoordsRef.current = { lat: loc.lat, lng: loc.lng };

          if (mode === "compass" && loc.heading !== null) {
            map.easeTo({
              center: [loc.lng, loc.lat],
              zoom: Math.max(currentZoom, 15.5),
              bearing: loc.heading,
              pitch: 35,
              padding,
              duration: 550,
              essential: true,
            });
            return;
          }

          // Smooth Google Maps-style snap: zoom into neighborhood/street level or zoom closer if already centered
          const targetZoom = currentZoom < 14 ? 14.5 : currentZoom;
          map.easeTo({
            center: [loc.lng, loc.lat],
            zoom: targetZoom,
            bearing: 0,
            pitch: 0,
            padding,
            duration: 650,
            essential: true,
          });
        },
        fitToSpots: (targets: SpotRecord[]) => {
          const map = mapRef.current;
          const mapboxgl = mapboxModuleRef.current;
          if (!map || targets.length === 0) return;
          if (targets.length === 1) {
            map.flyTo({
              center: [targets[0].lng, targets[0].lat],
              zoom: 15,
              padding: getFlyToPadding(false),
              duration: 650,
              essential: true,
            });
            return;
          }
          const extent = computeClusterExtent(targets.map((s) => [s.lng, s.lat] as const));
          if (extent?.type === "point") {
            map.flyTo({
              center: extent.center,
              zoom: 15,
              padding: getFlyToPadding(false),
              duration: 650,
              essential: true,
            });
            return;
          }
          if (extent?.type === "bounds" && mapboxgl) {
            map.fitBounds([extent.sw, extent.ne], {
              padding: getFlyToPadding(false),
              maxZoom: 13.5,
              duration: 650,
              essential: true,
            });
            return;
          }
          programmaticCameraRef.current = true;
          const fallbackView = resolveRegionalWorldView({
            userLocation: useAppStore.getState().userLocation,
          });
          map.flyTo({
            center: fallbackView.center,
            zoom: fallbackView.zoom,
            pitch: 0,
            bearing: 0,
            padding: { top: 0, bottom: 0, left: 0, right: 0 },
            duration: 650,
            essential: true,
          });
        },
        resetView: () => {
          const map = mapRef.current;
          latestDataRef.current.onFollowModeChange("off");
          lastFittedKeyRef.current = "";
          lastFocusedSpotRef.current = "";
          pendingFlySpotIdRef.current = null;
          programmaticCameraRef.current = true;
          const regionalView = resolveRegionalWorldView({
            userLocation: useAppStore.getState().userLocation,
          });
          useAppStore.getState().setMapViewport({
            center: regionalView.center,
            zoom: regionalView.zoom,
          });
          map?.flyTo({
            center: regionalView.center,
            zoom: regionalView.zoom,
            pitch: 0,
            bearing: 0,
            padding: { top: 0, bottom: 0, left: 0, right: 0 },
            duration: 650,
            essential: true,
          });
        },
        scheduleFlyToSpot: (spotId: string) => {
          pendingFlySpotIdRef.current = spotId;
          lastFocusedSpotRef.current = "";
        },
        clearFitTracking: () => {
          lastFittedKeyRef.current = "";
        },
        resize: () => {
          mapRef.current?.resize();
        },
        teardownMap,
      }),
      [getFlyToPadding, selectedSpot, teardownMap],
    );

    // Refs kept fresh so style.load and map click/hover callbacks always read latest data
    const latestDataRef = useRef({
      spotsGeoJson,
      selectedGeoJson,
      selectedFootprintGeoJson,
      userAccuracyGeoJson,
      sessionRouteGeoJson,
      queuedSpots,
      userLocation,
      followMode,
      onFollowModeChange,
      theme,
      basemap,
      filteredSpotById,
      spotById,
      clearerCountBySpotId,
      hasPinnedAthlete,
      pinnedTargetByTrack,
      selectedSpot,
      hasFilterBounds,
      isAnyDrawerOpen,
      getFlyToPadding,
      onSelectSpot,
      onOpenStackedPicker,
      onViewportBoundsChange,
      onCircuitElevationChange,
    });
    latestDataRef.current = {
      spotsGeoJson,
      selectedGeoJson,
      selectedFootprintGeoJson,
      userAccuracyGeoJson,
      sessionRouteGeoJson,
      queuedSpots,
      userLocation,
      followMode,
      onFollowModeChange,
      theme,
      basemap,
      filteredSpotById,
      spotById,
      clearerCountBySpotId,
      hasPinnedAthlete,
      pinnedTargetByTrack,
      selectedSpot,
      hasFilterBounds,
      isAnyDrawerOpen,
      getFlyToPadding,
      onSelectSpot,
      onOpenStackedPicker,
      onViewportBoundsChange,
      onCircuitElevationChange,
    };

    const syncPovConeTransform = useCallback((map: MapboxMap, heading: number | null) => {
      const povEl = userPovElRef.current;
      if (!povEl) return;
      if (heading === null) {
        povEl.classList.remove("is-visible");
        povAngleUnwrappedRef.current = null;
        return;
      }
      const relative = heading - map.getBearing();
      const prev = povAngleUnwrappedRef.current;
      const nextAngle = prev === null ? relative : prev + shortestAngleDelta(prev, relative);
      povAngleUnwrappedRef.current = nextAngle;
      povEl.style.transform = `rotate(${nextAngle.toFixed(1)}deg)`;
      povEl.classList.add("is-visible");
    }, []);

    const syncMapLayers = useCallback((map: MapboxMap) => {
      const {
        spotsGeoJson,
        selectedGeoJson,
        selectedFootprintGeoJson,
        userAccuracyGeoJson,
        sessionRouteGeoJson,
        queuedSpots,
        hasPinnedAthlete,
        theme: activeTheme,
        basemap: activeBasemap,
      } = latestDataRef.current;

      syncMapLayersOnInstance(map, {
        spotsGeoJson,
        selectedGeoJson,
        selectedFootprintGeoJson,
        userAccuracyGeoJson,
        sessionRouteGeoJson,
        queuedSpots,
        hasPinnedAthlete,
        theme: activeTheme,
        basemap: activeBasemap,
      });
    }, []);

    // Dynamically import & initialize Mapbox GL JS when Map view is active, token is valid, and online (or already cached in session)
    useEffect(() => {
      if (
        viewMode !== "map" ||
        !HAS_VALID_MAPBOX_TOKEN ||
        (!isOnline && !sessionHasLoadedMap) ||
        mapInitError
      ) {
        return;
      }
      const container = mapContainerRef.current;
      if (!container || mapRef.current) return;

      let cancelled = false;
      let mapInstance: MapboxMap | null = null;

      const initMap = async () => {
        let mapboxgl: typeof import("mapbox-gl").default;
        try {
          const [mod] = await Promise.all([
            import("mapbox-gl"),
            import("mapbox-gl/dist/mapbox-gl.css"),
          ]);
          mapboxgl = mod.default;
          mapboxModuleRef.current = mapboxgl;
        } catch {
          if (!cancelled) {
            onMapInitError(
              "Unable to load the interactive map offline. All verified spots remain browsable in List view.",
            );
          }
          return;
        }

        if (cancelled || !mapContainerRef.current) return;

        if (!mapboxgl.supported()) {
          onMapInitError("WebGL is unavailable on this device. Browse spots in List view.");
          return;
        }

        mapboxgl.accessToken = MAPBOX_TOKEN;
        const initialStyle = getStyleUrl(
          latestDataRef.current.theme,
          latestDataRef.current.basemap,
        );
        currentStyleUrlRef.current = initialStyle;

        try {
          const savedViewport =
            !latestDataRef.current.selectedSpot && !latestDataRef.current.hasFilterBounds
              ? useAppStore.getState().mapViewport
              : null;
          const initialRegionalView = resolveRegionalWorldView({
            userLocation: useAppStore.getState().userLocation,
          });
          mapInstance = new mapboxgl.Map({
            container: mapContainerRef.current,
            style: initialStyle,
            projection: "globe",
            center: savedViewport ? savedViewport.center : initialRegionalView.center,
            zoom: savedViewport ? savedViewport.zoom : initialRegionalView.zoom,
            minZoom: 1,
            maxZoom: 21,
            attributionControl: false,
          });
          mapInstance.addControl(
            new mapboxgl.AttributionControl({ compact: true }),
            "bottom-left",
          );
          mapInstance.addControl(
            new mapboxgl.ScaleControl({ maxWidth: 76, unit: "metric" }),
            "bottom-right",
          );
          mapInstance.on("styleimagemissing", (e: { id: string }) => {
            const id = e?.id;
            if (!id || !mapInstance || mapInstance.hasImage(id)) return;
            const sprite = renderApwClusterDonutSprite(id);
            if (!sprite) return;
            try {
              mapInstance.addImage(id, sprite, { pixelRatio: 2 });
            } catch {
              // Ignore concurrent duplicate image registration
            }
          });
        } catch {
          onMapInitError("Unable to initialize Mapbox WebGL canvas. Browse spots in List view.");
          return;
        }

        // Handle WebGL context loss: recover silently when backgrounded/occluded by a modal or off-tab
        const canvasEl = mapInstance.getCanvas();
        const handleContextLost = (event: Event) => {
          event.preventDefault();
          const evictedInBackground =
            isOccludedRef.current ||
            (typeof document !== "undefined" && document.visibilityState !== "visible");
          teardownMap();
          if (evictedInBackground) {
            wasEvictedWhileOccludedRef.current = true;
            return;
          }
          onMapInitError(
            "WebGL map context was interrupted. Tap Retry map or browse spots in List view.",
          );
        };
        const handleContextRestored = () => {
          if (!cancelled && mapInstance && mapRef.current === mapInstance) {
            syncMapLayers(mapInstance);
            onMapReadyChange(true);
          }
        };
        canvasEl.addEventListener("webglcontextlost", handleContextLost, false);
        canvasEl.addEventListener("webglcontextrestored", handleContextRestored, false);
        contextLostCleanupRef.current = () => {
          canvasEl.removeEventListener("webglcontextlost", handleContextLost, false);
          canvasEl.removeEventListener("webglcontextrestored", handleContextRestored, false);
        };

        // Timeout guard if style tiles never finish loading (e.g., restricted network/firewall)
        if (styleLoadTimeoutRef.current !== null) {
          window.clearTimeout(styleLoadTimeoutRef.current);
        }
        styleLoadTimeoutRef.current = window.setTimeout(() => {
          styleLoadTimeoutRef.current = null;
          if (!cancelled && mapRef.current === mapInstance) {
            teardownMap();
            onMapInitError(
              "Interactive map timed out while loading. Tap Retry map or browse spots in List view.",
            );
          }
        }, 12000);

        // Lightweight fine-pointer hover popup (supports desktop + hybrid touch/trackpad devices)
        const supportsFinePointer = matchesMediaQuery("(any-pointer: fine)");
        const hoverPopup = supportsFinePointer
          ? new mapboxgl.Popup({
              closeButton: false,
              closeOnClick: false,
              offset: 14,
              className: "apw-map-popup",
            })
          : null;
        popupRef.current = hoverPopup;

        const hideHoverPopup = () => {
          hoverPopup?.remove();
        };

        const publishBoundsOnly = () => {
          if (!mapInstance) return;
          const cb = latestDataRef.current.onViewportBoundsChange;
          if (!cb) return;
          const b = mapInstance.getBounds();
          if (!b) return;
          cb({
            west: b.getWest(),
            south: b.getSouth(),
            east: b.getEast(),
            north: b.getNorth(),
          });
        };

        const scheduleLiveBounds = () => {
          if (moveBoundsRafRef.current !== null) return;
          moveBoundsRafRef.current = window.requestAnimationFrame(() => {
            moveBoundsRafRef.current = null;
            publishBoundsOnly();
          });
        };

        const syncStreetScaleGate = () => {
          if (!mapInstance) return;
          const nextShow = mapInstance.getZoom() >= STREET_SCALE_MIN_ZOOM;
          setShowStreetScale((prev) => (prev === nextShow ? prev : nextShow));
        };

        const emitViewportBounds = () => {
          if (!mapInstance) return;
          if (moveBoundsRafRef.current !== null) {
            window.cancelAnimationFrame(moveBoundsRafRef.current);
            moveBoundsRafRef.current = null;
          }
          programmaticCameraRef.current = false;
          const c = mapInstance.getCenter();
          const z = mapInstance.getZoom();
          if (c && Number.isFinite(c.lng) && Number.isFinite(c.lat) && Number.isFinite(z)) {
            useAppStore.getState().setMapViewport({
              center: [c.lng, c.lat],
              zoom: z,
            });
          }
          syncStreetScaleGate();
          publishBoundsOnly();
        };

        mapInstance.on("style.load", () => {
          if (styleLoadTimeoutRef.current !== null) {
            window.clearTimeout(styleLoadTimeoutRef.current);
            styleLoadTimeoutRef.current = null;
          }
          if (mapInstance && !cancelled) {
            sessionHasLoadedMap = true;
            syncMapLayers(mapInstance);
            onMapReadyChange(true);
            syncStreetScaleGate();
            emitViewportBounds();
          }
        });

        mapInstance.on("error", (ev) => {
          const err = ev?.error as { status?: number; message?: string } | undefined;
          if (err?.status === 401 || err?.status === 403) {
            teardownMap();
            onMapInitError(
              "Mapbox rejected the configured access token (401/403). Verify token scopes and allowed URLs.",
            );
          }
        });

        // Unified canvas click with distance-aware hit testing between clusters & pins
        mapInstance.on("click", (e) => {
          hideHoverPopup();
          if (!mapInstance) return;
          const isCoarse =
            matchesMediaQuery("(pointer: coarse)") ||
            (typeof window !== "undefined" && window.innerWidth < 768);
          const pointLayers = [
            SESSION_STOP_CIRCLE_LAYER_ID,
            SELECTED_DOT_LAYER_ID,
            POINT_LAYER_ID,
            SPOT_LABEL_LAYER_ID,
          ].filter((id) => Boolean(mapInstance!.getLayer(id)));
          const clusterLayers = mapInstance.getLayer(CLUSTER_LAYER_ID) ? [CLUSTER_LAYER_ID] : [];

          const distSqToPoint = (coords: [number, number]): number => {
            const projected = mapInstance!.project(coords);
            const dx = projected.x - e.point.x;
            const dy = projected.y - e.point.y;
            return dx * dx + dy * dy;
          };

          let bestCluster: {
            clusterId: number;
            pointCount: number;
            center: [number, number];
            distSq: number;
          } | null = null;
          if (clusterLayers.length > 0) {
            const rCluster = isCoarse ? 18 : 10;
            const clusterBbox: [PointLike, PointLike] = [
              [e.point.x - rCluster, e.point.y - rCluster],
              [e.point.x + rCluster, e.point.y + rCluster],
            ];
            const clusterHits = mapInstance.queryRenderedFeatures(clusterBbox, {
              layers: clusterLayers,
            });
            for (const hit of clusterHits) {
              const clusterId = hit.properties?.cluster_id;
              if (typeof clusterId !== "number" || hit.geometry.type !== "Point") continue;
              const center = hit.geometry.coordinates as [number, number];
              const pointCount =
                typeof hit.properties?.point_count === "number"
                  ? hit.properties.point_count
                  : 0;
              const dSq = distSqToPoint(center);
              if (!bestCluster || dSq < bestCluster.distSq) {
                bestCluster = { clusterId, pointCount, center, distSq: dSq };
              }
            }
          }

          const matchedSpots: SpotRecord[] = [];
          let closestPinDistSq = Number.POSITIVE_INFINITY;
          if (pointLayers.length > 0) {
            const rPin = isCoarse ? 18 : 12;
            const bbox: [PointLike, PointLike] = [
              [e.point.x - rPin, e.point.y - rPin],
              [e.point.x + rPin, e.point.y + rPin],
            ];

            const hits = mapInstance.queryRenderedFeatures(bbox, { layers: pointLayers });
            if (hits.length > 0) {
              const seen = new Set<string>();
              for (const f of hits) {
                const sid = f.properties?.spotId;
                if (typeof sid !== "string" || seen.has(sid)) continue;
                const spot =
                  latestDataRef.current.filteredSpotById.get(sid) ||
                  latestDataRef.current.spotById.get(sid);
                if (spot) {
                  seen.add(sid);
                  matchedSpots.push(spot);
                  const dSq = distSqToPoint([spot.lng, spot.lat]);
                  if (dSq < closestPinDistSq) closestPinDistSq = dSq;
                }
              }
            }
          }

          // Prefer cluster only when strictly closer than any hit unclustered pin
          if (bestCluster && bestCluster.distSq < closestPinDistSq) {
            const { clusterId, pointCount, center } = bestCluster;
            const source = mapInstance.getSource(SPOTS_SOURCE_ID) as GeoJSONSource | undefined;
            if (!source) return;

            const clickSeq = ++clusterClickSeqRef.current;
            const leafLimit = Math.min(Math.max(pointCount, 100), 5000);
            let leavesDone = false;
            let zoomDone = false;
            let leafCoords: Array<[number, number]> = [];
            let expansionZoom: number | null = null;

            const applyClusterCamera = () => {
              if (!leavesDone || !zoomDone) return;
              const activeMap = mapInstance;
              if (!activeMap || clickSeq !== clusterClickSeqRef.current || mapRef.current !== activeMap) {
                return;
              }
              const currentZoom = activeMap.getZoom();
              const extent = computeClusterExtent(leafCoords);
              const basePadding = latestDataRef.current.getFlyToPadding(
                latestDataRef.current.isAnyDrawerOpen,
              );

              let boundsCamera: { center: [number, number]; zoom: number } | null = null;
              if (extent?.type === "bounds") {
                const rect = activeMap.getCanvas().getBoundingClientRect();
                const margin = rect.width >= 768 ? 28 : 18;
                const bTop = (basePadding.top ?? 0) + margin;
                const bBottom = (basePadding.bottom ?? 0) + margin;
                const bLeft = (basePadding.left ?? 0) + margin;
                const bRight = (basePadding.right ?? 0) + margin;
                const fitsMargin =
                  rect.width > 0 &&
                  rect.height > 0 &&
                  bLeft + bRight < rect.width * 0.72 &&
                  bTop + bBottom < rect.height * 0.72;
                const boundsPadding: PaddingOptions = fitsMargin
                  ? { top: bTop, bottom: bBottom, left: bLeft, right: bRight }
                  : basePadding;

                try {
                  const cam = activeMap.cameraForBounds([extent.sw, extent.ne], {
                    padding: boundsPadding,
                    maxZoom: CLUSTER_CLICK_MAX_ZOOM,
                  });
                  if (cam?.center && typeof cam.zoom === "number" && Number.isFinite(cam.zoom)) {
                    const lngLat = mapboxgl.LngLat.convert(cam.center);
                    boundsCamera = {
                      center: [lngLat.lng, lngLat.lat],
                      zoom: cam.zoom,
                    };
                  }
                } catch {
                  // Fall back to expansionZoom + centroid step if bounds projection fails
                }
              }

              const target = resolveClusterClickCamera({
                currentZoom,
                clusterCenter: center,
                extent,
                boundsCamera,
                expansionZoom,
              });
              const zoomDelta = Math.max(0, target.zoom - currentZoom);
              const duration = Math.round(Math.min(700, Math.max(380, 340 + zoomDelta * 55)));

              activeMap.easeTo({
                center: target.center,
                zoom: target.zoom,
                padding: basePadding,
                duration,
                essential: true,
              });
            };

            source.getClusterLeaves(clusterId, leafLimit, 0, (err, features) => {
              if (!err && Array.isArray(features)) {
                leafCoords = features.flatMap((f) =>
                  f.geometry?.type === "Point"
                    ? [[f.geometry.coordinates[0], f.geometry.coordinates[1]] as [number, number]]
                    : [],
                );
              }
              leavesDone = true;
              applyClusterCamera();
            });

            source.getClusterExpansionZoom(clusterId, (err, zoom) => {
              if (!err && typeof zoom === "number" && Number.isFinite(zoom)) {
                expansionZoom = zoom;
              }
              zoomDone = true;
              applyClusterCamera();
            });
            return;
          }

          if (matchedSpots.length > 1) {
            matchedSpots.sort((a, b) => a.name.localeCompare(b.name));
            latestDataRef.current.onOpenStackedPicker(matchedSpots);
            return;
          }
          if (matchedSpots.length === 1) {
            latestDataRef.current.onSelectSpot(matchedSpots[0]);
            return;
          }

          latestDataRef.current.onSelectSpot(null);
        });

        const setPointer = () => {
          if (mapInstance) mapInstance.getCanvas().style.cursor = "pointer";
        };
        const clearPointer = () => {
          if (mapInstance) mapInstance.getCanvas().style.cursor = "";
        };

        const handlePinHover = (e: MapLayerMouseEvent) => {
          setPointer();
          if (!hoverPopup || !mapInstance) return;
          const props = e.features?.[0]?.properties;
          const sid = props?.spotId;
          if (typeof sid !== "string") return;
          const spot =
            latestDataRef.current.filteredSpotById.get(sid) ||
            latestDataRef.current.spotById.get(sid);
          if (!spot) return;
          const stackCount = Number(props?.stackCount) || 1;
          const clearerCount =
            latestDataRef.current.clearerCountBySpotId?.get(spot.id) ??
            (Number(props?.clearerCount) || 0);
          const isCleared = Number(props?.cleared) === 1;
          const trackTarget = latestDataRef.current.pinnedTargetByTrack?.[spot.track];
          hoverPopup
            .setLngLat([spot.lng, spot.lat])
            .setDOMContent(
              createHoverPopupNode(spot, {
                stackCount,
                clearerCount,
                isCleared,
                hasPinnedAthlete: latestDataRef.current.hasPinnedAthlete,
                trackTarget,
              }),
            )
            .addTo(mapInstance);
        };

        const handlePinLeave = () => {
          clearPointer();
          hideHoverPopup();
        };

        const handleClusterHover = (e: MapLayerMouseEvent) => {
          setPointer();
          if (!hoverPopup || !mapInstance) return;
          const feature = e.features?.[0];
          if (!feature || feature.geometry.type !== "Point") return;
          const props = feature.properties || {};
          const totalCount = Number(props.point_count) || 0;
          if (totalCount <= 0) return;
          const speedCount = Number(props.speedCount) || 0;
          const skillCount = Number(props.skillCount) || 0;
          const clearedCount = Number(props.clearedCount) || 0;
          const coords = feature.geometry.coordinates as [number, number];
          hoverPopup
            .setLngLat(coords)
            .setDOMContent(
              createClusterHoverPopupNode({
                totalCount,
                speedCount,
                skillCount,
                clearedCount,
                hasPinnedAthlete: latestDataRef.current.hasPinnedAthlete,
              }),
            )
            .addTo(mapInstance);
        };

        const cancelPendingClusterClick = (ev?: { originalEvent?: unknown }) => {
          clusterClickSeqRef.current += 1;
          hideHoverPopup();
          if (ev?.originalEvent) {
            const currentFollow = latestDataRef.current.followMode;
            if (currentFollow === "follow" || currentFollow === "compass") {
              latestDataRef.current.onFollowModeChange("passive");
            }
          }
        };

        const syncCameraCompass = () => {
          if (!mapInstance) return;
          const bearing = mapInstance.getBearing();
          const pitch = mapInstance.getPitch();
          syncPovConeTransform(mapInstance, latestDataRef.current.userLocation?.heading ?? null);
          setCameraPose((prev) =>
            Math.abs(prev.bearing - bearing) < 0.4 && Math.abs(prev.pitch - pitch) < 0.4
              ? prev
              : { bearing, pitch },
          );
        };

        const handleRotateStart = (ev?: { originalEvent?: unknown }) => {
          if (ev?.originalEvent && latestDataRef.current.followMode === "compass") {
            latestDataRef.current.onFollowModeChange("passive");
          }
        };

        mapInstance.on("mouseenter", CLUSTER_LAYER_ID, handleClusterHover);
        mapInstance.on("mousemove", CLUSTER_LAYER_ID, handleClusterHover);
        mapInstance.on("mouseleave", CLUSTER_LAYER_ID, handlePinLeave);
        mapInstance.on("dblclick", CLUSTER_LAYER_ID, (e) => {
          e.preventDefault();
        });
        mapInstance.on("mouseenter", POINT_LAYER_ID, handlePinHover);
        mapInstance.on("mousemove", POINT_LAYER_ID, handlePinHover);
        mapInstance.on("mouseleave", POINT_LAYER_ID, handlePinLeave);
        mapInstance.on("mouseenter", SPOT_LABEL_LAYER_ID, handlePinHover);
        mapInstance.on("mouseleave", SPOT_LABEL_LAYER_ID, handlePinLeave);
        mapInstance.on("mouseenter", SELECTED_DOT_LAYER_ID, handlePinHover);
        mapInstance.on("mouseleave", SELECTED_DOT_LAYER_ID, handlePinLeave);
        mapInstance.on("dragstart", cancelPendingClusterClick);
        mapInstance.on("rotatestart", handleRotateStart);
        mapInstance.on("rotate", syncCameraCompass);
        mapInstance.on("pitch", syncCameraCompass);
        mapInstance.on("zoomstart", hideHoverPopup);
        mapInstance.on("zoom", syncStreetScaleGate);
        mapInstance.on("move", scheduleLiveBounds);
        mapInstance.on("moveend", emitViewportBounds);
        mapInstance.on("zoomend", emitViewportBounds);

        mapRef.current = mapInstance;
      };

      void initMap();

      return () => {
        cancelled = true;
      };
    }, [
      isOnline,
      mapInitError,
      onMapInitError,
      onMapReadyChange,
      retryEpoch,
      silentRecoveryEpoch,
      syncMapLayers,
      syncPovConeTransform,
      teardownMap,
      viewMode,
    ]);

    // Clean up Mapbox WebGL instance only when MapCanvas unmounts
    useEffect(() => {
      return () => {
        teardownMap();
      };
    }, [teardownMap]);

    // Swap Mapbox style seamlessly when APW theme or Street/Satellite toggle changes (deferred while off-tab)
    useEffect(() => {
      if (!isActive) return;
      const map = mapRef.current;
      if (!map) return;
      const nextStyleUrl = getStyleUrl(theme, basemap);
      if (currentStyleUrlRef.current === nextStyleUrl) return;
      currentStyleUrlRef.current = nextStyleUrl;
      popupRef.current?.remove();
      map.setStyle(nextStyleUrl);
    }, [basemap, isActive, theme]);

    // Push updated GeoJSON directly to Mapbox GPU sources while active (skipping off-tab WebGL churn)
    useEffect(() => {
      if (!isActive) return;
      const map = mapRef.current;
      if (!map) return;
      const source = map.getSource(SPOTS_SOURCE_ID) as GeoJSONSource | undefined;
      if (source) {
        source.setData(spotsGeoJson);
      } else if (map.isStyleLoaded()) {
        syncMapLayers(map);
      }
    }, [isActive, spotsGeoJson, syncMapLayers]);

    useEffect(() => {
      if (!isActive) return;
      const map = mapRef.current;
      if (!map) return;
      const source = map.getSource(SELECTED_SOURCE_ID) as GeoJSONSource | undefined;
      if (source) {
        source.setData(selectedGeoJson);
      }
    }, [isActive, selectedGeoJson]);

    useEffect(() => {
      if (!isActive) return;
      const map = mapRef.current;
      if (!map) return;
      const source = map.getSource(SELECTED_FOOTPRINT_SOURCE_ID) as GeoJSONSource | undefined;
      if (source) {
        source.setData(selectedFootprintGeoJson);
      }
    }, [isActive, selectedFootprintGeoJson]);

    // Keep GPU cluster donut ring expression synced when pinned athlete or visual surface changes
    const isDarkVisualSurface = theme === "dark" || basemap === "satellite";
    useEffect(() => {
      if (!isActive) return;
      const map = mapRef.current;
      if (!map || !mapReady || !map.getLayer(CLUSTER_RING_LAYER_ID)) return;
      try {
        map.setLayoutProperty(
          CLUSTER_RING_LAYER_ID,
          "icon-image",
          buildApwClusterDonutExpression(hasPinnedAthlete, isDarkVisualSurface),
        );
      } catch {
        // Ignore transient style reload errors
      }
    }, [hasPinnedAthlete, isActive, isDarkVisualSurface, mapReady]);

    // Mount silent near-zero-exaggeration DEM terrain strictly when 2+ circuit stops need climb/descent sampling
    useEffect(() => {
      if (!isActive) return;
      const map = mapRef.current;
      if (!map || !mapReady) return;
      try {
        if (map.getSource(TERRAIN_DEM_SOURCE_ID)) {
          if (queuedSpots.length >= 2) {
            map.setTerrain({ source: TERRAIN_DEM_SOURCE_ID, exaggeration: 0.0001 });
          } else {
            map.setTerrain(null);
          }
        }
      } catch {
        // Ignore if terrain unsupported
      }
    }, [basemap, isActive, mapReady, queuedSpots.length, theme]);

    const circuitCoordsList = useMemo(
      () =>
        queuedSpots.length >= 2
          ? queuedSpots
              .filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lng))
              .map((s) => [s.lat, s.lng] as const)
          : [],
      [queuedSpots],
    );
    const circuitKey = useMemo(
      () => queuedSpots.map((s) => s.id).join("|"),
      [queuedSpots],
    );
    const lastElevationSigRef = useRef<string>("");

    const sampleCircuitElevation = useCallback(() => {
      const cb = latestDataRef.current.onCircuitElevationChange;
      if (!cb) return;
      if (circuitCoordsList.length < 2) {
        if (lastElevationSigRef.current !== "") {
          lastElevationSigRef.current = "";
          cb(null);
        }
        return;
      }
      const map = mapRef.current;
      if (!map || !mapReady) return;
      try {
        const stats = computeCircuitTerrainStats(
          circuitCoordsList,
          (lngLat) => map.queryTerrainElevation(lngLat, { exaggerated: false }),
          8,
        );
        if (!stats) return;
        const sig = `${circuitKey}::${stats.gainMeters}:${stats.lossMeters}:${stats.sampledStops}`;
        if (sig !== lastElevationSigRef.current) {
          lastElevationSigRef.current = sig;
          cb(stats);
        }
      } catch {
        // Ignore while DEM tiles are still streaming
      }
    }, [circuitCoordsList, circuitKey, mapReady]);

    useEffect(() => {
      if (!isActive) return;
      sampleCircuitElevation();
      const map = mapRef.current;
      if (!map) return;
      const onSample = () => sampleCircuitElevation();
      map.on("idle", onSample);
      map.on("moveend", onSample);
      return () => {
        map.off("idle", onSample);
        map.off("moveend", onSample);
      };
    }, [isActive, sampleCircuitElevation]);

    useEffect(() => {
      if (!isActive) return;
      const map = mapRef.current;
      if (!map) return;
      const source = map.getSource(USER_LOCATION_SOURCE_ID) as GeoJSONSource | undefined;
      if (source) {
        source.setData(userAccuracyGeoJson);
      }
    }, [isActive, userAccuracyGeoJson]);

    useEffect(() => {
      if (!isActive) return;
      const map = mapRef.current;
      if (!map) return;
      const source = map.getSource(SESSION_ROUTE_SOURCE_ID) as GeoJSONSource | undefined;
      if (source) {
        source.setData(sessionRouteGeoJson);
      }
    }, [isActive, sessionRouteGeoJson]);

    // Sync Google Maps-style pulsing blue dot + POV viewing cone marker & live camera follow
    useEffect(() => {
      const map = mapRef.current;
      const mapboxgl = mapboxModuleRef.current;
      if (!map || !mapboxgl || !mapReady) return;

      if (!userLocation) {
        if (userMarkerRef.current) {
          userMarkerRef.current.remove();
          userMarkerRef.current = null;
        }
        userPovElRef.current = null;
        povAngleUnwrappedRef.current = null;
        lastFollowedCoordsRef.current = null;
        return;
      }

      if (!userMarkerRef.current) {
        const { root, povEl } = createUserLocationMarkerDom();
        userPovElRef.current = povEl;
        userMarkerRef.current = new mapboxgl.Marker({
          element: root,
          anchor: "center",
        })
          .setLngLat([userLocation.lng, userLocation.lat])
          .addTo(map);
      } else {
        userMarkerRef.current.setLngLat([userLocation.lng, userLocation.lat]);
      }

      syncPovConeTransform(map, userLocation.heading);

      if (viewMode !== "map") return;

      if (followMode === "compass" && userLocation.heading !== null) {
        const prev = lastFollowedCoordsRef.current;
        const movedMeters = prev ? haversineKm(prev, userLocation) * 1000 : 999;
        const bearingDiff = Math.abs(shortestAngleDelta(map.getBearing(), userLocation.heading));
        if (movedMeters >= 2 || bearingDiff >= 3) {
          lastFollowedCoordsRef.current = { lat: userLocation.lat, lng: userLocation.lng };
          map.easeTo({
            center: [userLocation.lng, userLocation.lat],
            bearing: userLocation.heading,
            duration: 280,
            essential: true,
          });
        }
      } else if (followMode === "follow") {
        const prev = lastFollowedCoordsRef.current;
        const movedMeters = prev ? haversineKm(prev, userLocation) * 1000 : 999;
        if (movedMeters >= 3) {
          lastFollowedCoordsRef.current = { lat: userLocation.lat, lng: userLocation.lng };
          map.easeTo({
            center: [userLocation.lng, userLocation.lat],
            duration: 400,
            essential: true,
          });
        }
      }
    }, [followMode, mapReady, syncPovConeTransform, userLocation, viewMode]);

    // Resize cleanly when returning to Map view, and execute any pending List -> Pin flyTo
    useEffect(() => {
      if (viewMode !== "map" || !mapReady || !mapRef.current) return;
      const timer = window.setTimeout(() => {
        const map = mapRef.current;
        if (!map) return;
        map.resize();

        const pendingId = pendingFlySpotIdRef.current;
        if (pendingId) {
          pendingFlySpotIdRef.current = null;
          const target = filteredSpotById.get(pendingId) || spotById.get(pendingId);
          if (target) {
            lastFocusedSpotRef.current = target.id;
            map.flyTo({
              center: [target.lng, target.lat],
              zoom: Math.max(map.getZoom(), SINGLE_SPOT_FOCUS_ZOOM),
              padding: getFlyToPadding(true),
              duration: 650,
              essential: true,
            });
          }
        }
      }, 50);
      return () => window.clearTimeout(timer);
    }, [filteredSpotById, getFlyToPadding, mapReady, spotById, viewMode]);

    // Observe container dimension changes (foldable unfold, split-screen, Chrome address bar) via rAF-coalesced ResizeObserver
    useEffect(() => {
      if (!isActive || viewMode !== "map" || !mapReady) return;
      const container = mapContainerRef.current;
      if (!container || typeof ResizeObserver === "undefined") return;
      let rafId: number | null = null;
      const ro = new ResizeObserver(() => {
        if (rafId !== null) return;
        rafId = window.requestAnimationFrame(() => {
          rafId = null;
          mapRef.current?.resize();
        });
      });
      ro.observe(container);
      return () => {
        ro.disconnect();
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
        }
      };
    }, [isActive, mapReady, viewMode]);

    // Smooth flyTo when selectedSpot changes while Map view is visible, and reset camera padding on close
    useEffect(() => {
      const map = mapRef.current;
      if (!selectedSpot) {
        const wasOpen = hadSelectedSpotRef.current;
        hadSelectedSpotRef.current = false;
        lastFocusedSpotRef.current = "";
        if (wasOpen && map && mapReady && viewMode === "map") {
          map.easeTo({
            padding: getFlyToPadding(false),
            duration: 320,
          });
        }
        return;
      }
      hadSelectedSpotRef.current = true;
      if (!map || !mapReady || viewMode !== "map") return;
      if (pendingFlySpotIdRef.current === selectedSpot.id) return;
      if (lastFocusedSpotRef.current === selectedSpot.id) return;
      lastFocusedSpotRef.current = selectedSpot.id;

      map.flyTo({
        center: [selectedSpot.lng, selectedSpot.lat],
        zoom: Math.max(map.getZoom(), SINGLE_SPOT_FOCUS_ZOOM),
        padding: getFlyToPadding(true),
        duration: 650,
        essential: true,
      });
    }, [getFlyToPadding, mapReady, selectedSpot, viewMode]);

    // Auto-fit bounds when filtering by ?setter= or ?country=
    useEffect(() => {
      const map = mapRef.current;
      const mapboxgl = mapboxModuleRef.current;
      if (!map || !mapboxgl || !mapReady || !activeFitKey) {
        if (!activeFitKey) lastFittedKeyRef.current = "";
        return;
      }
      if (selectedSpot) {
        // Mark deep-linked filtered spots as already fitted so closing the drawer doesn't yank the camera
        lastFittedKeyRef.current = activeFitKey;
        return;
      }
      if (viewMode !== "map" || filteredSpots.length === 0) return;
      if (lastFittedKeyRef.current === activeFitKey) return;
      lastFittedKeyRef.current = activeFitKey;

      if (filteredSpots.length === 1) {
        map.flyTo({
          center: [filteredSpots[0].lng, filteredSpots[0].lat],
          zoom: 11.5,
          padding: getFlyToPadding(false),
          duration: 650,
        });
        return;
      }

      const bounds = new mapboxgl.LngLatBounds();
      for (const spot of filteredSpots) {
        bounds.extend([spot.lng, spot.lat]);
      }
      if (!bounds.isEmpty()) {
        map.fitBounds(bounds, {
          padding: getFlyToPadding(false),
          maxZoom: 11.5,
          duration: 650,
        });
      }
    }, [activeFitKey, filteredSpots, getFlyToPadding, mapReady, selectedSpot, viewMode]);

    const handleResetView = useCallback(() => {
      const map = mapRef.current;
      onFollowModeChange("off");
      lastFittedKeyRef.current = "";
      programmaticCameraRef.current = true;
      const regionalView = resolveRegionalWorldView({
        userLocation: useAppStore.getState().userLocation,
      });
      useAppStore.getState().setMapViewport({
        center: regionalView.center,
        zoom: regionalView.zoom,
      });
      if (!map) return;
      map.flyTo({
        center: regionalView.center,
        zoom: regionalView.zoom,
        pitch: 0,
        bearing: 0,
        padding: { top: 0, bottom: 0, left: 0, right: 0 },
        duration: 650,
        essential: true,
      });
    }, [onFollowModeChange]);

    const handleResetNorth = useCallback(() => {
      const map = mapRef.current;
      if (!map) return;
      if (followMode === "compass") {
        onFollowModeChange("follow");
      }
      map.easeTo({
        bearing: 0,
        pitch: 0,
        duration: 420,
        essential: true,
      });
    }, [followMode, onFollowModeChange]);

    const showCompassReset = Math.abs(cameraPose.bearing) > 1 || cameraPose.pitch > 1;
    const isFollowActive = followMode === "follow" || followMode === "compass";
    const locateLabel =
      followMode === "compass"
        ? "Exit compass heading mode"
        : followMode === "follow" && userLocation?.heading !== null
          ? "Enable compass heading view"
          : userLocation
            ? "Re-center on my location"
            : "Show my location";

    return (
      <>
        {/* Mapbox GL JS Interactive 3D Globe Canvas */}
        <div
          ref={mapContainerRef}
          aria-label="Global verified parkour spots map"
          className={cn(
            "apw-mapbox-map absolute inset-0 w-full h-full z-0",
            isAnyDrawerOpen && "apw-map-drawer-open",
            hasMobilePreviewCard && "apw-map-preview-open",
            hasMobileRadarBar && "apw-map-radar-open",
            hasMobileStackSheet && "apw-map-stack-open",
            hasMobileQueueSheet && "apw-map-queue-open",
            showStreetScale && "apw-map-street-scale",
            (isAnyDrawerOpen ||
              hasMobilePreviewCard ||
              hasMobileStackSheet ||
              hasMobileQueueSheet) &&
              "apw-map-br-occluded",
            basemap === "satellite" && "apw-map-satellite",
            viewMode === "list" && "invisible pointer-events-none",
          )}
        />

        {/* Mapbox Controls: Compass Reset, Google Maps-style Locate, Satellite Toggle, Reset Globe */}
        {viewMode === "map" && (
          <div
            className={cn(
              "absolute right-3 sm:right-4 z-20 flex flex-col gap-1.5 transition-opacity",
              hasMobileRadarBar
                ? "bottom-[calc(9rem+var(--safe-bottom))] md:bottom-5"
                : "bottom-[calc(5.25rem+var(--safe-bottom))] md:bottom-5",
              isAnyDrawerOpen && "hidden md:flex",
            )}
          >
            {showCompassReset && (
              <button
                type="button"
                onClick={handleResetNorth}
                aria-label="Reset map orientation to North"
                title="Reset North"
                className="w-11 h-11 rounded-xl border border-zinc-200/90 dark:border-white/12 bg-white/95 dark:bg-zinc-950/95 shadow-md flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="w-5 h-5 transition-transform duration-75"
                  style={{ transform: `rotate(${-cameraPose.bearing}deg)` }}
                  aria-hidden="true"
                >
                  <path d="M12 3L15.2 12H8.8L12 3Z" fill="#EA4335" />
                  <path
                    d="M12 21L8.8 12H15.2L12 21Z"
                    className="fill-zinc-400 dark:fill-zinc-500"
                  />
                  <circle cx="12" cy="12" r="1.4" className="fill-white dark:fill-zinc-950" />
                </svg>
              </button>
            )}

            <button
              type="button"
              onClick={onNearMe}
              disabled={isLocating}
              aria-label={locateLabel}
              aria-pressed={isFollowActive}
              title={locateLabel}
              className={cn(
                "w-11 h-11 rounded-xl border shadow-md flex items-center justify-center transition-colors cursor-pointer",
                isFollowActive
                  ? "border-[#4285F4]/50 bg-white/95 dark:bg-zinc-950/95 text-[#1A73E8] dark:text-[#4285F4] ring-1 ring-[#4285F4]/30 hover:bg-zinc-50 dark:hover:bg-zinc-900"
                  : userLocation || isLocating
                    ? "border-[#4285F4]/35 bg-white/95 dark:bg-zinc-950/95 text-[#1A73E8] dark:text-[#669DF6] hover:bg-zinc-100 dark:hover:bg-white/10"
                    : "border-zinc-200/90 dark:border-white/12 bg-white/95 dark:bg-zinc-950/95 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10",
              )}
            >
              {followMode === "compass" ? (
                <Navigation className="w-4 h-4 fill-current" />
              ) : (
                <LocateFixed className={cn("w-4 h-4", isLocating && "animate-pulse")} />
              )}
            </button>

            <button
              type="button"
              onClick={onToggleBasemap}
              aria-pressed={basemap === "satellite"}
              aria-label={
                basemap === "satellite" ? "Switch to street map" : "Switch to satellite view"
              }
              title={basemap === "satellite" ? "Street map" : "Satellite view"}
              className={cn(
                "w-11 h-11 rounded-xl border shadow-md flex items-center justify-center transition-colors cursor-pointer",
                basemap === "satellite"
                  ? "border-zinc-900 dark:border-white bg-zinc-950 text-white dark:bg-white dark:text-zinc-950"
                  : "border-zinc-200/90 dark:border-white/12 bg-white/95 dark:bg-zinc-950/95 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10",
              )}
            >
              <Layers className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleResetView}
              aria-label="Reset to world view"
              title="Reset to world view"
              className="w-11 h-11 rounded-xl border border-zinc-200/90 dark:border-white/12 bg-white/95 dark:bg-zinc-950/95 shadow-md flex items-center justify-center text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Globe className="w-4 h-4" />
            </button>
          </div>
        )}
      </>
    );
  },
);

MapCanvas.displayName = "MapCanvas";
