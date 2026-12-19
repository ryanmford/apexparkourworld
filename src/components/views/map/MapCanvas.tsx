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
import { Globe, Layers, LocateFixed, Minus, Navigation, Plus } from "lucide-react";
import { cn, resolveVideoThumbnailUrl } from "../../../lib/apw-utils";
import { useAppStore } from "../../../store/useAppStore";
import type { SpotRecord, ThemeMode } from "../../../types";
import {
  CLUSTER_CLICK_MAX_ZOOM,
  CLUSTER_COUNT_LAYER_ID,
  CLUSTER_LAYER_ID,
  CLUSTER_MAX_ZOOM,
  CLUSTER_RING_LAYER_ID,
  CLUSTER_SHADOW_LAYER_ID,
  HAS_VALID_MAPBOX_TOKEN,
  MAPBOX_TOKEN,
  POINT_LAYER_ID,
  SELECTED_DOT_LAYER_ID,
  SELECTED_FOOTPRINT_FILL_LAYER_ID,
  SELECTED_FOOTPRINT_LINE_LAYER_ID,
  SELECTED_FOOTPRINT_SOURCE_ID,
  SELECTED_HALO_LAYER_ID,
  SELECTED_SOURCE_ID,
  SESSION_ROUTE_CASING_LAYER_ID,
  SESSION_ROUTE_LINE_LAYER_ID,
  SESSION_ROUTE_SOURCE_ID,
  SESSION_STOP_CIRCLE_LAYER_ID,
  SESSION_STOP_LABEL_LAYER_ID,
  SINGLE_SPOT_FOCUS_ZOOM,
  SPOT_LABEL_LAYER_ID,
  SPOTS_SOURCE_ID,
  STACK_COUNT_LAYER_ID,
  STACK_RING_LAYER_ID,
  TARGET_RING_LAYER_ID,
  TERRAIN_DEM_SOURCE_ID,
  USER_ACCURACY_FILL_LAYER_ID,
  USER_ACCURACY_STROKE_LAYER_ID,
  USER_LOCATION_SOURCE_ID,
  buildApwClusterDonutExpression,
  computeCircuitTerrainStats,
  computeClusterExtent,
  getAtmosphereFog,
  getStyleUrl,
  haversineKm,
  renderApwClusterDonutSprite,
  resolveClusterClickCamera,
  resolveRegionalWorldView,
  resolveSpotPreviewVideo,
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

export function hasLoadedMapInSession(): boolean {
  return sessionHasLoadedMap;
}

export interface PinnedTrackTargetInfo {
  remaining: number;
  nextTierLabel: string;
  isMax: boolean;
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

const createHoverPopupNode = (
  spot: SpotRecord,
  options: {
    stackCount: number;
    clearerCount: number;
    isCleared: boolean;
    hasPinnedAthlete: boolean;
    trackTarget?: PinnedTrackTargetInfo;
  },
): HTMLDivElement => {
  const { stackCount, clearerCount, isCleared, hasPinnedAthlete, trackTarget } = options;
  const root = document.createElement("div");
  root.className = "apw-map-popup-inner";

  const previewVideo = resolveSpotPreviewVideo(spot);
  const posterUrl = previewVideo ? resolveVideoThumbnailUrl(previewVideo.url) : null;
  if (posterUrl) {
    const posterWrap = document.createElement("div");
    posterWrap.className = "apw-map-popup-poster";
    const img = document.createElement("img");
    img.src = posterUrl;
    img.alt = "";
    img.loading = "lazy";
    img.referrerPolicy = "no-referrer";
    img.onerror = () => {
      posterWrap.remove();
    };
    posterWrap.appendChild(img);
    root.appendChild(posterWrap);
  }

  const titleRow = document.createElement("div");
  titleRow.className = "apw-map-popup-title";

  const dot = document.createElement("span");
  dot.className =
    spot.track === "speed" ? "apw-map-popup-dot apw-dot-speed" : "apw-map-popup-dot apw-dot-skill";
  titleRow.appendChild(dot);

  const name = document.createElement("span");
  name.className = "apw-map-popup-name";
  name.textContent = spot.name;
  titleRow.appendChild(name);

  root.appendChild(titleRow);

  const sub = document.createElement("div");
  sub.className = "apw-map-popup-meta";
  const trackLabel = spot.track === "speed" ? "Speed" : "Skill";
  const loc = [spot.city, spot.country].filter(Boolean).join(", ");
  const metaParts = [trackLabel];
  if (loc) metaParts.push(loc);
  if (clearerCount > 0) {
    metaParts.push(`${clearerCount} ${clearerCount === 1 ? "clearer" : "clearers"}`);
  }
  sub.textContent = metaParts.join(" · ");
  root.appendChild(sub);

  if (hasPinnedAthlete) {
    const statusRow = document.createElement("div");
    if (isCleared) {
      statusRow.className = "apw-map-popup-status apw-status-cleared";
      statusRow.textContent = "Cleared";
    } else {
      statusRow.className =
        spot.track === "speed"
          ? "apw-map-popup-status apw-status-speed"
          : "apw-map-popup-status apw-status-skill";
      if (trackTarget && !trackTarget.isMax && trackTarget.remaining <= 3) {
        statusRow.textContent =
          trackTarget.remaining === 1
            ? `Uncleared · 1 ${trackLabel} to ${trackTarget.nextTierLabel}`
            : `Uncleared · ${trackTarget.remaining} ${trackLabel} to ${trackTarget.nextTierLabel}`;
      } else {
        statusRow.textContent = `Uncleared · +1 ${trackLabel} LVL`;
      }
    }
    root.appendChild(statusRow);
  }

  if (stackCount > 1) {
    const extra = stackCount - 1;
    const stackRow = document.createElement("div");
    stackRow.className = "apw-map-popup-stack";
    stackRow.textContent = `+${extra} more ${extra === 1 ? "spot" : "spots"} here · click to pick`;
    root.appendChild(stackRow);
  }

  return root;
};

const createClusterHoverPopupNode = (options: {
  totalCount: number;
  speedCount: number;
  skillCount: number;
  clearedCount: number;
  hasPinnedAthlete: boolean;
}): HTMLDivElement => {
  const { totalCount, speedCount, skillCount, clearedCount, hasPinnedAthlete } = options;
  const root = document.createElement("div");
  root.className = "apw-map-popup-inner";

  const titleRow = document.createElement("div");
  titleRow.className = "apw-map-popup-title";

  if (speedCount > 0 && skillCount === 0) {
    const dot = document.createElement("span");
    dot.className = "apw-map-popup-dot apw-dot-speed";
    titleRow.appendChild(dot);
  } else if (skillCount > 0 && speedCount === 0) {
    const dot = document.createElement("span");
    dot.className = "apw-map-popup-dot apw-dot-skill";
    titleRow.appendChild(dot);
  }

  const label = document.createElement("span");
  label.className = "apw-map-popup-name";
  label.textContent = `${totalCount} ${totalCount === 1 ? "spot" : "spots"}`;
  titleRow.appendChild(label);
  root.appendChild(titleRow);

  const hasSingleDot = (speedCount > 0 && skillCount === 0) || (skillCount > 0 && speedCount === 0);
  const metaParts: string[] = [];
  if (speedCount > 0) metaParts.push(`${speedCount} Speed`);
  if (skillCount > 0) metaParts.push(`${skillCount} Skill`);
  if (metaParts.length > 0) {
    const sub = document.createElement("div");
    sub.className = hasSingleDot ? "apw-map-popup-meta" : "apw-map-popup-meta apw-popup-flush";
    sub.textContent = metaParts.join(" · ");
    root.appendChild(sub);
  }

  if (hasPinnedAthlete && clearedCount > 0) {
    const statusRow = document.createElement("div");
    statusRow.className = hasSingleDot
      ? "apw-map-popup-status apw-status-cleared"
      : "apw-map-popup-status apw-status-cleared apw-popup-flush";
    statusRow.textContent =
      clearedCount >= totalCount ? "All cleared" : `${clearedCount}/${totalCount} cleared`;
    root.appendChild(statusRow);
  }

  return root;
};

const createUserLocationMarkerDom = (): {
  root: HTMLDivElement;
  povEl: HTMLDivElement;
} => {
  const root = document.createElement("div");
  root.className = "apw-user-marker";
  root.setAttribute("aria-hidden", "true");

  // Translucent Google Maps POV viewing direction cone
  const povEl = document.createElement("div");
  povEl.className = "apw-user-pov";

  const svgNs = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNs, "svg");
  svg.setAttribute("viewBox", "0 0 84 84");
  svg.setAttribute("width", "84");
  svg.setAttribute("height", "84");

  const defs = document.createElementNS(svgNs, "defs");
  const grad = document.createElementNS(svgNs, "radialGradient");
  grad.setAttribute("id", "apw-user-pov-gradient");
  grad.setAttribute("cx", "42");
  grad.setAttribute("cy", "42");
  grad.setAttribute("r", "40");
  grad.setAttribute("gradientUnits", "userSpaceOnUse");

  const stops: Array<[string, string]> = [
    ["0%", "0.62"],
    ["42%", "0.28"],
    ["78%", "0.09"],
    ["100%", "0"],
  ];
  for (const [offset, opacity] of stops) {
    const stop = document.createElementNS(svgNs, "stop");
    stop.setAttribute("offset", offset);
    stop.setAttribute("stop-color", "#4285F4");
    stop.setAttribute("stop-opacity", opacity);
    grad.appendChild(stop);
  }
  defs.appendChild(grad);
  svg.appendChild(defs);

  // Symmetric 72-degree FOV cone pointing straight up (North at 0 deg)
  const beam = document.createElementNS(svgNs, "path");
  beam.setAttribute("d", "M 42 42 L 17.9 8.83 A 41 41 0 0 1 66.1 8.83 Z");
  beam.setAttribute("fill", "url(#apw-user-pov-gradient)");
  svg.appendChild(beam);

  povEl.appendChild(svg);
  root.appendChild(povEl);

  const pulseA = document.createElement("div");
  pulseA.className = "apw-user-pulse";
  root.appendChild(pulseA);

  const pulseB = document.createElement("div");
  pulseB.className = "apw-user-pulse apw-user-pulse-delay";
  root.appendChild(pulseB);

  const dot = document.createElement("div");
  dot.className = "apw-user-dot-core";
  root.appendChild(dot);

  return { root, povEl };
};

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
    const contextLostCleanupRef = useRef<(() => void) | null>(null);
    const clusterClickSeqRef = useRef(0);
    const programmaticCameraRef = useRef(false);
    const [cameraPose, setCameraPose] = useState<{ bearing: number; pitch: number }>({
      bearing: 0,
      pitch: 0,
    });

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
        spotsGeoJson: data,
        selectedGeoJson: selectedData,
        selectedFootprintGeoJson: selectedFootprintData,
        userAccuracyGeoJson: userAccuracyData,
        sessionRouteGeoJson: sessionRouteData,
        queuedSpots: activeQueuedSpots,
        hasPinnedAthlete: pinnedActive,
        theme: activeTheme,
        basemap: activeBasemap,
      } = latestDataRef.current;

      const isDarkVisual = activeTheme === "dark" || activeBasemap === "satellite";
      // Tone-on-tone clusters: black on dark/satellite, white on light
      const clusterFill = isDarkVisual ? "#09090b" : "#ffffff";
      const clusterText = isDarkVisual ? "#ffffff" : "#09090b";
      const clusterShadowColor = isDarkVisual ? "#000000" : "#09090b";
      const clusterShadowOpacity = isDarkVisual ? 0.55 : 0.16;
      const pinStroke = isDarkVisual ? "#09090b" : "#ffffff";

      try {
        map.setProjection("globe");
      } catch {
        // Non-fatal if projection unsupported
      }

      try {
        map.setFog(getAtmosphereFog(activeTheme, activeBasemap));
      } catch {
        // Non-fatal if projection/style does not support fog
      }

      // Silent DEM source for zero-cost client-side circuit elevation climb/descent sampling
      try {
        if (!map.getSource(TERRAIN_DEM_SOURCE_ID)) {
          map.addSource(TERRAIN_DEM_SOURCE_ID, {
            type: "raster-dem",
            url: "mapbox://mapbox.mapbox-terrain-dem-v1",
            tileSize: 512,
            maxzoom: 14,
          });
        }
        if (activeQueuedSpots.length >= 2) {
          map.setTerrain({ source: TERRAIN_DEM_SOURCE_ID, exaggeration: 0.0001 });
        } else {
          map.setTerrain(null);
        }
      } catch {
        // Non-fatal if raster-dem unsupported
      }

      const existingSource = map.getSource(SPOTS_SOURCE_ID) as GeoJSONSource | undefined;
      if (existingSource) {
        existingSource.setData(data);
      } else {
        map.addSource(SPOTS_SOURCE_ID, {
          type: "geojson",
          data,
          cluster: true,
          clusterMaxZoom: CLUSTER_MAX_ZOOM,
          clusterRadius: 32,
          clusterProperties: {
            speedCount: ["+", ["case", ["==", ["get", "track"], "speed"], 1, 0]],
            skillCount: ["+", ["case", ["==", ["get", "track"], "skill"], 1, 0]],
            clearedCount: ["+", ["get", "cleared"]],
            speedTargetCount: [
              "+",
              [
                "case",
                ["all", ["==", ["get", "isNextTierTarget"], 1], ["==", ["get", "track"], "speed"]],
                1,
                0,
              ],
            ],
            skillTargetCount: [
              "+",
              [
                "case",
                ["all", ["==", ["get", "isNextTierTarget"], 1], ["==", ["get", "track"], "skill"]],
                1,
                0,
              ],
            ],
          },
        });
      }

      const existingSelectedSource = map.getSource(SELECTED_SOURCE_ID) as
        | GeoJSONSource
        | undefined;
      if (existingSelectedSource) {
        existingSelectedSource.setData(selectedData);
      } else {
        map.addSource(SELECTED_SOURCE_ID, {
          type: "geojson",
          data: selectedData,
        });
      }

      const existingFootprintSource = map.getSource(SELECTED_FOOTPRINT_SOURCE_ID) as
        | GeoJSONSource
        | undefined;
      if (existingFootprintSource) {
        existingFootprintSource.setData(selectedFootprintData);
      } else {
        map.addSource(SELECTED_FOOTPRINT_SOURCE_ID, {
          type: "geojson",
          data: selectedFootprintData,
        });
      }

      const existingUserSource = map.getSource(USER_LOCATION_SOURCE_ID) as
        | GeoJSONSource
        | undefined;
      if (existingUserSource) {
        existingUserSource.setData(userAccuracyData);
      } else {
        map.addSource(USER_LOCATION_SOURCE_ID, {
          type: "geojson",
          data: userAccuracyData,
        });
      }

      if (!map.getLayer(USER_ACCURACY_FILL_LAYER_ID)) {
        map.addLayer({
          id: USER_ACCURACY_FILL_LAYER_ID,
          type: "fill",
          source: USER_LOCATION_SOURCE_ID,
          paint: {
            "fill-color": "#4285F4",
            "fill-opacity": 0.13,
          },
        });
      }

      if (!map.getLayer(USER_ACCURACY_STROKE_LAYER_ID)) {
        map.addLayer({
          id: USER_ACCURACY_STROKE_LAYER_ID,
          type: "line",
          source: USER_LOCATION_SOURCE_ID,
          paint: {
            "line-color": "#4285F4",
            "line-opacity": 0.34,
            "line-width": 1.25,
          },
        });
      }

      // Street-zoom geodesic course footprint ring (for spots with measured lengthMeters)
      if (!map.getLayer(SELECTED_FOOTPRINT_FILL_LAYER_ID)) {
        map.addLayer({
          id: SELECTED_FOOTPRINT_FILL_LAYER_ID,
          type: "fill",
          source: SELECTED_FOOTPRINT_SOURCE_ID,
          minzoom: 16,
          paint: {
            "fill-color": [
              "match",
              ["get", "track"],
              "speed",
              "#f4792f",
              "skill",
              "#3b82f6",
              "#f4792f",
            ],
            "fill-opacity": 0.08,
          },
        });
      }

      if (!map.getLayer(SELECTED_FOOTPRINT_LINE_LAYER_ID)) {
        map.addLayer({
          id: SELECTED_FOOTPRINT_LINE_LAYER_ID,
          type: "line",
          source: SELECTED_FOOTPRINT_SOURCE_ID,
          minzoom: 16,
          paint: {
            "line-color": [
              "match",
              ["get", "track"],
              "speed",
              "#f4792f",
              "skill",
              "#3b82f6",
              "#f4792f",
            ],
            "line-opacity": 0.72,
            "line-width": 1.75,
            "line-dasharray": [2.2, 1.8],
          },
        });
      }

      const existingSessionSource = map.getSource(SESSION_ROUTE_SOURCE_ID) as
        | GeoJSONSource
        | undefined;
      if (existingSessionSource) {
        existingSessionSource.setData(sessionRouteData);
      } else {
        map.addSource(SESSION_ROUTE_SOURCE_ID, {
          type: "geojson",
          data: sessionRouteData,
        });
      }

      if (!map.getLayer(SESSION_ROUTE_CASING_LAYER_ID)) {
        map.addLayer({
          id: SESSION_ROUTE_CASING_LAYER_ID,
          type: "line",
          source: SESSION_ROUTE_SOURCE_ID,
          filter: ["==", ["get", "kind"], "route"],
          layout: {
            "line-cap": "round",
            "line-join": "round",
          },
          paint: {
            "line-color": isDarkVisual ? "rgba(9, 9, 11, 0.88)" : "rgba(255, 255, 255, 0.94)",
            "line-width": 6,
          },
        });
      }

      if (!map.getLayer(SESSION_ROUTE_LINE_LAYER_ID)) {
        map.addLayer({
          id: SESSION_ROUTE_LINE_LAYER_ID,
          type: "line",
          source: SESSION_ROUTE_SOURCE_ID,
          filter: ["==", ["get", "kind"], "route"],
          layout: {
            "line-cap": "round",
            "line-join": "round",
          },
          paint: {
            "line-color": "#10b981",
            "line-width": 3,
            "line-dasharray": [2, 1.75],
            "line-opacity": 0.94,
          },
        });
      }

      if (!map.getLayer(CLUSTER_SHADOW_LAYER_ID)) {
        map.addLayer({
          id: CLUSTER_SHADOW_LAYER_ID,
          type: "circle",
          source: SPOTS_SOURCE_ID,
          filter: ["has", "point_count"],
          paint: {
            "circle-color": clusterShadowColor,
            "circle-opacity": clusterShadowOpacity,
            "circle-radius": ["step", ["get", "point_count"], 16.5, 10, 19, 35, 21.5, 100, 24.5],
            "circle-blur": 0.75,
            "circle-translate": [0, 2],
          },
        });
      }

      if (!map.getLayer(CLUSTER_LAYER_ID)) {
        map.addLayer({
          id: CLUSTER_LAYER_ID,
          type: "circle",
          source: SPOTS_SOURCE_ID,
          filter: ["has", "point_count"],
          paint: {
            "circle-color": clusterFill,
            "circle-radius": ["step", ["get", "point_count"], 13, 10, 15.5, 35, 18, 100, 21],
          },
        });
      }

      // GPU @2x Cluster Donut Rings (Speed/Skill discipline split or Pinned Emerald completion progress)
      if (!map.getLayer(CLUSTER_RING_LAYER_ID)) {
        map.addLayer({
          id: CLUSTER_RING_LAYER_ID,
          type: "symbol",
          source: SPOTS_SOURCE_ID,
          filter: ["has", "point_count"],
          layout: {
            "icon-image": buildApwClusterDonutExpression(pinnedActive, isDarkVisual),
            "icon-size": 1,
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
            "icon-pitch-alignment": "viewport",
            "icon-rotation-alignment": "viewport",
          },
        });
      }

      if (!map.getLayer(CLUSTER_COUNT_LAYER_ID)) {
        map.addLayer({
          id: CLUSTER_COUNT_LAYER_ID,
          type: "symbol",
          source: SPOTS_SOURCE_ID,
          filter: ["has", "point_count"],
          layout: {
            "text-field": ["get", "point_count_abbreviated"],
            "text-font": ["DIN Offc Pro Bold", "Arial Unicode MS Bold"],
            "text-size": 11,
            "text-allow-overlap": true,
            "text-ignore-placement": true,
          },
          paint: {
            "text-color": clusterText,
          },
        });
      }

      if (!map.getLayer(STACK_RING_LAYER_ID)) {
        map.addLayer({
          id: STACK_RING_LAYER_ID,
          type: "circle",
          source: SPOTS_SOURCE_ID,
          filter: [
            "all",
            ["!", ["has", "point_count"]],
            [">", ["get", "stackCount"], 1],
            ["==", ["get", "isStackTop"], 1],
          ],
          paint: {
            "circle-color": isDarkVisual ? "#ffffff" : "#09090b",
            "circle-opacity": 0.14,
            "circle-radius": 15,
            "circle-stroke-width": 1.5,
            "circle-stroke-color": isDarkVisual ? "#ffffff" : "#09090b",
            "circle-stroke-opacity": 0.55,
          },
        });
      }

      if (!map.getLayer(TARGET_RING_LAYER_ID)) {
        map.addLayer({
          id: TARGET_RING_LAYER_ID,
          type: "circle",
          source: SPOTS_SOURCE_ID,
          filter: [
            "all",
            ["!", ["has", "point_count"]],
            ["==", ["get", "isNextTierTarget"], 1],
          ],
          paint: {
            "circle-color": [
              "match",
              ["get", "track"],
              "speed",
              "#f4792f",
              "skill",
              "#3b82f6",
              "#f4792f",
            ],
            "circle-opacity": 0.16,
            "circle-radius": [
              "interpolate",
              ["linear"],
              ["zoom"],
              2,
              9.5,
              8,
              12,
              14,
              14.5,
              17,
              16,
            ],
            "circle-stroke-width": 1.5,
            "circle-stroke-color": [
              "match",
              ["get", "track"],
              "speed",
              "#f4792f",
              "skill",
              "#3b82f6",
              "#f4792f",
            ],
            "circle-stroke-opacity": 0.72,
          },
        });
      }

      if (!map.getLayer(POINT_LAYER_ID)) {
        map.addLayer({
          id: POINT_LAYER_ID,
          type: "circle",
          source: SPOTS_SOURCE_ID,
          filter: ["!", ["has", "point_count"]],
          paint: {
            "circle-color": [
              "match",
              ["get", "track"],
              "speed",
              "#f4792f",
              "skill",
              "#3b82f6",
              "#f4792f",
            ],
            "circle-radius": [
              "interpolate",
              ["linear"],
              ["zoom"],
              2,
              ["case", [">", ["get", "stackCount"], 1], 11, 5.5],
              8,
              ["case", [">", ["get", "stackCount"], 1], 11, 7.5],
              14,
              ["case", [">", ["get", "stackCount"], 1], 11, 9.5],
              17,
              ["case", [">", ["get", "stackCount"], 1], 12, 10.5],
            ],
            "circle-stroke-width": ["case", ["==", ["get", "cleared"], 1], 3, 2],
            "circle-stroke-color": ["case", ["==", ["get", "cleared"], 1], "#10b981", pinStroke],
          },
        });
      }

      if (!map.getLayer(STACK_COUNT_LAYER_ID)) {
        map.addLayer({
          id: STACK_COUNT_LAYER_ID,
          type: "symbol",
          source: SPOTS_SOURCE_ID,
          filter: [
            "all",
            ["!", ["has", "point_count"]],
            [">", ["get", "stackCount"], 1],
            ["==", ["get", "isStackTop"], 1],
          ],
          layout: {
            "text-field": ["to-string", ["get", "stackCount"]],
            "text-font": ["DIN Offc Pro Bold", "Arial Unicode MS Bold"],
            "text-size": 11,
            "text-allow-overlap": true,
            "text-ignore-placement": true,
          },
          paint: {
            "text-color": "#ffffff",
          },
        });
      }

      if (!map.getLayer(SPOT_LABEL_LAYER_ID)) {
        map.addLayer({
          id: SPOT_LABEL_LAYER_ID,
          type: "symbol",
          source: SPOTS_SOURCE_ID,
          minzoom: 16.5,
          filter: [
            "all",
            ["!", ["has", "point_count"]],
            ["==", ["get", "isStackTop"], 1],
          ],
          layout: {
            "text-field": ["get", "spotLabel"],
            "text-font": ["DIN Offc Pro Bold", "Arial Unicode MS Bold"],
            "text-size": 10.5,
            "text-offset": [0, 1.35],
            "text-anchor": "top",
            "text-max-width": 14,
            "text-padding": 3,
            "text-allow-overlap": false,
          },
          paint: {
            "text-color": isDarkVisual ? "#ffffff" : "#18181b",
            "text-halo-color": isDarkVisual
              ? "rgba(9, 9, 11, 0.92)"
              : "rgba(255, 255, 255, 0.95)",
            "text-halo-width": 1.6,
          },
        });
      }

      if (!map.getLayer(SELECTED_HALO_LAYER_ID)) {
        map.addLayer({
          id: SELECTED_HALO_LAYER_ID,
          type: "circle",
          source: SELECTED_SOURCE_ID,
          paint: {
            "circle-radius": 16,
            "circle-color": [
              "match",
              ["get", "track"],
              "speed",
              "#f4792f",
              "skill",
              "#3b82f6",
              "#f4792f",
            ],
            "circle-opacity": 0.24,
            "circle-stroke-width": 2,
            "circle-stroke-color": isDarkVisual ? "#ffffff" : "#09090b",
          },
        });
      }

      if (!map.getLayer(SELECTED_DOT_LAYER_ID)) {
        map.addLayer({
          id: SELECTED_DOT_LAYER_ID,
          type: "circle",
          source: SELECTED_SOURCE_ID,
          paint: {
            "circle-radius": 9.5,
            "circle-color": [
              "match",
              ["get", "track"],
              "speed",
              "#f4792f",
              "skill",
              "#3b82f6",
              "#f4792f",
            ],
            "circle-stroke-width": 2.5,
            "circle-stroke-color": ["case", ["==", ["get", "cleared"], 1], "#10b981", pinStroke],
          },
        });
      }

      if (!map.getLayer(SESSION_STOP_CIRCLE_LAYER_ID)) {
        map.addLayer({
          id: SESSION_STOP_CIRCLE_LAYER_ID,
          type: "circle",
          source: SESSION_ROUTE_SOURCE_ID,
          filter: ["==", ["get", "kind"], "stop"],
          paint: {
            "circle-radius": 8.5,
            "circle-color": "#059669",
            "circle-stroke-width": 1.75,
            "circle-stroke-color": isDarkVisual ? "#09090b" : "#ffffff",
            "circle-translate": [10, -10],
            "circle-translate-anchor": "viewport",
          },
        });
      }

      if (!map.getLayer(SESSION_STOP_LABEL_LAYER_ID)) {
        map.addLayer({
          id: SESSION_STOP_LABEL_LAYER_ID,
          type: "symbol",
          source: SESSION_ROUTE_SOURCE_ID,
          filter: ["==", ["get", "kind"], "stop"],
          layout: {
            "text-field": ["to-string", ["get", "order"]],
            "text-font": ["DIN Offc Pro Bold", "Arial Unicode MS Bold"],
            "text-size": 10,
            "text-allow-overlap": true,
            "text-ignore-placement": true,
          },
          paint: {
            "text-color": "#ffffff",
            "text-translate": [10, -10],
            "text-translate-anchor": "viewport",
          },
        });
      }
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
            new mapboxgl.ScaleControl({ maxWidth: 88, unit: "metric" }),
            "bottom-left",
          );
          mapInstance.addControl(
            new mapboxgl.AttributionControl({ compact: true }),
            "bottom-left",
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

        // Handle WebGL context loss gracefully so users can recover or switch to List view
        const canvasEl = mapInstance.getCanvas();
        const handleContextLost = (event: Event) => {
          event.preventDefault();
          teardownMap();
          onMapInitError(
            "WebGL map context was interrupted. Tap Retry map or browse spots in List view.",
          );
        };
        canvasEl.addEventListener("webglcontextlost", handleContextLost, false);
        contextLostCleanupRef.current = () => {
          canvasEl.removeEventListener("webglcontextlost", handleContextLost, false);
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

        // Lightweight desktop-only hover popup (XSS-safe DOM nodes, fine pointer only)
        const supportsFinePointer =
          typeof window !== "undefined" && window.matchMedia("(pointer: fine)").matches;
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

        const emitViewportBounds = () => {
          if (!mapInstance) return;
          programmaticCameraRef.current = false;
          const c = mapInstance.getCenter();
          const z = mapInstance.getZoom();
          if (c && Number.isFinite(c.lng) && Number.isFinite(c.lat) && Number.isFinite(z)) {
            useAppStore.getState().setMapViewport({
              center: [c.lng, c.lat],
              zoom: z,
            });
          }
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

        mapInstance.on("style.load", () => {
          if (styleLoadTimeoutRef.current !== null) {
            window.clearTimeout(styleLoadTimeoutRef.current);
            styleLoadTimeoutRef.current = null;
          }
          if (mapInstance && !cancelled) {
            sessionHasLoadedMap = true;
            syncMapLayers(mapInstance);
            onMapReadyChange(true);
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
            typeof window !== "undefined" &&
            (window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 768);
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

    const handleZoomIn = useCallback(() => {
      mapRef.current?.zoomIn({ duration: 220 });
    }, []);

    const handleZoomOut = useCallback(() => {
      mapRef.current?.zoomOut({ duration: 220 });
    }, []);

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
            basemap === "satellite" && "apw-map-satellite",
            viewMode === "list" && "invisible pointer-events-none",
          )}
        />

        {/* Mapbox Controls: Compass Reset, Google Maps-style Locate, Satellite Toggle, Zoom +/-, Reset Globe */}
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

            <div className="flex flex-col rounded-xl border border-zinc-200/90 dark:border-white/12 bg-white/95 dark:bg-zinc-950/95 shadow-md overflow-hidden">
              <button
                type="button"
                onClick={handleZoomIn}
                aria-label="Zoom in"
                className="w-11 h-11 flex items-center justify-center text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer border-b border-zinc-200/80 dark:border-white/10"
              >
                <Plus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleZoomOut}
                aria-label="Zoom out"
                className="w-11 h-11 flex items-center justify-center text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
            </div>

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
