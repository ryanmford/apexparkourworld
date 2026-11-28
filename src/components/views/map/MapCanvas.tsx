import React, { useCallback, useEffect, useImperativeHandle, useRef } from "react";
import type {
  GeoJSONSource,
  Map as MapboxMap,
  MapLayerMouseEvent,
  PaddingOptions,
  PointLike,
  Popup as MapboxPopup,
} from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { Layers, List, LocateFixed, Map as MapIcon, Minus, Plus, RotateCcw, WifiOff } from "lucide-react";
import { cn } from "../../../lib/apw-utils";
import type { SpotRecord, ThemeMode } from "../../../types";
import {
  CLUSTER_COUNT_LAYER_ID,
  CLUSTER_LAYER_ID,
  DEFAULT_CENTER,
  DEFAULT_ZOOM,
  HAS_VALID_MAPBOX_TOKEN,
  MAPBOX_TOKEN,
  POINT_LAYER_ID,
  SELECTED_DOT_LAYER_ID,
  SELECTED_HALO_LAYER_ID,
  SELECTED_SOURCE_ID,
  SPOTS_SOURCE_ID,
  USER_DOT_LAYER_ID,
  USER_HALO_LAYER_ID,
  USER_LOCATION_SOURCE_ID,
  getAtmosphereFog,
  getStyleUrl,
  type BasemapStyle,
  type GeoCoords,
  type MapDisplayMode,
  type SpotFeatureCollection,
  type UserLocationGeoJson,
} from "./map-utils";

export interface MapCanvasHandle {
  flyToCoords: (coords: GeoCoords, zoom?: number) => void;
  scheduleFlyToSpot: (spotId: string) => void;
  clearFitTracking: () => void;
  teardownMap: () => void;
}

interface MapCanvasProps {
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
  userLocationGeoJson: UserLocationGeoJson;
  filteredSpots: SpotRecord[];
  filteredSpotById: Map<string, SpotRecord>;
  spotById: Map<string, SpotRecord>;
  selectedSpot: SpotRecord | null;
  activeFitKey: string;
  hasFilterBounds: boolean;
  isAnyDrawerOpen: boolean;
  userCoords: GeoCoords | null;
  isLocating: boolean;
  onNearMe: () => void;
  onSelectSpot: (spot: SpotRecord | null) => void;
  onOpenStackedPicker: (spots: SpotRecord[]) => void;
  showMapUnavailableOverlay: boolean;
  mapUnavailableReason: string | null;
  onSwitchToList: () => void;
}

const createHoverPopupNode = (spot: SpotRecord): HTMLDivElement => {
  const root = document.createElement("div");
  root.className = "apw-map-popup-inner";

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
  sub.textContent = loc ? `${trackLabel} · ${loc}` : trackLabel;
  root.appendChild(sub);

  return root;
};

export const MapCanvas = React.forwardRef<MapCanvasHandle, MapCanvasProps>(
  (
    {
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
      userLocationGeoJson,
      filteredSpots,
      filteredSpotById,
      spotById,
      selectedSpot,
      activeFitKey,
      hasFilterBounds,
      isAnyDrawerOpen,
      userCoords,
      isLocating,
      onNearMe,
      onSelectSpot,
      onOpenStackedPicker,
      showMapUnavailableOverlay,
      mapUnavailableReason,
      onSwitchToList,
    },
    ref,
  ) => {
    const mapContainerRef = useRef<HTMLDivElement>(null);
    const mapRef = useRef<MapboxMap | null>(null);
    const popupRef = useRef<MapboxPopup | null>(null);
    const mapboxModuleRef = useRef<typeof import("mapbox-gl").default | null>(null);
    const currentStyleUrlRef = useRef<string>("");
    const lastFocusedSpotRef = useRef<string>("");
    const pendingFlySpotIdRef = useRef<string | null>(null);
    const lastFittedKeyRef = useRef<string>("");

    const getFlyToPadding = useCallback(
      (withInspector: boolean): PaddingOptions => {
        const top = Math.max(96, topBarHeight + 16);
        if (typeof window === "undefined") {
          return { top, bottom: 80, left: 48, right: 48 };
        }
        const isDesktop = window.innerWidth >= 768;
        if (withInspector) {
          return isDesktop
            ? { top, bottom: 48, left: 428, right: 72 }
            : {
                top,
                bottom: Math.min(420, Math.round(window.innerHeight * 0.44)),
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
      if (popupRef.current) {
        popupRef.current.remove();
        popupRef.current = null;
      }
      if (mapRef.current) {
        try {
          mapRef.current.remove();
        } catch {
          // Ignore teardown errors on broken WebGL contexts
        }
        mapRef.current = null;
      }
      currentStyleUrlRef.current = "";
      onMapReadyChange(false);
    }, [onMapReadyChange]);

    useImperativeHandle(
      ref,
      () => ({
        flyToCoords: (coords, zoom = 9.5) => {
          mapRef.current?.flyTo({
            center: [coords.lng, coords.lat],
            zoom,
            padding: getFlyToPadding(Boolean(selectedSpot)),
            duration: 750,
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
        teardownMap,
      }),
      [getFlyToPadding, selectedSpot, teardownMap],
    );

    // Refs kept fresh so style.load and map click/hover callbacks always read latest data
    const latestDataRef = useRef({
      spotsGeoJson,
      selectedGeoJson,
      userLocationGeoJson,
      theme,
      basemap,
      filteredSpotById,
      spotById,
      onSelectSpot,
      onOpenStackedPicker,
    });
    latestDataRef.current = {
      spotsGeoJson,
      selectedGeoJson,
      userLocationGeoJson,
      theme,
      basemap,
      filteredSpotById,
      spotById,
      onSelectSpot,
      onOpenStackedPicker,
    };

    const syncMapLayers = useCallback((map: MapboxMap) => {
      const {
        spotsGeoJson: data,
        selectedGeoJson: selectedData,
        userLocationGeoJson: userData,
        theme: activeTheme,
        basemap: activeBasemap,
      } = latestDataRef.current;

      const isDarkVisual = activeTheme === "dark" || activeBasemap === "satellite";
      const clusterFill = isDarkVisual ? "#ffffff" : "#09090b";
      const clusterText = isDarkVisual ? "#09090b" : "#ffffff";
      const clusterMixedStroke = isDarkVisual ? "#27272a" : "#e4e4e7";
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

      const existingSource = map.getSource(SPOTS_SOURCE_ID) as GeoJSONSource | undefined;
      if (existingSource) {
        existingSource.setData(data);
      } else {
        map.addSource(SPOTS_SOURCE_ID, {
          type: "geojson",
          data,
          cluster: true,
          clusterMaxZoom: 14,
          clusterRadius: 48,
          clusterProperties: {
            speedCount: ["+", ["case", ["==", ["get", "track"], "speed"], 1, 0]],
            skillCount: ["+", ["case", ["==", ["get", "track"], "skill"], 1, 0]],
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

      const existingUserSource = map.getSource(USER_LOCATION_SOURCE_ID) as
        | GeoJSONSource
        | undefined;
      if (existingUserSource) {
        existingUserSource.setData(userData);
      } else {
        map.addSource(USER_LOCATION_SOURCE_ID, {
          type: "geojson",
          data: userData,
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
            "circle-radius": ["step", ["get", "point_count"], 17, 10, 21, 50, 25],
            "circle-stroke-width": 2.5,
            "circle-stroke-color": [
              "case",
              ["all", [">", ["get", "speedCount"], 0], ["==", ["get", "skillCount"], 0]],
              "#3b82f6",
              ["all", [">", ["get", "skillCount"], 0], ["==", ["get", "speedCount"], 0]],
              "#a855f7",
              clusterMixedStroke,
            ],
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
            "text-size": 12,
            "text-allow-overlap": true,
          },
          paint: {
            "text-color": clusterText,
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
              "#3b82f6",
              "skill",
              "#a855f7",
              "#3b82f6",
            ],
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 5.5, 8, 7.5, 14, 9.5],
            "circle-stroke-width": ["case", ["==", ["get", "cleared"], 1], 3, 2],
            "circle-stroke-color": ["case", ["==", ["get", "cleared"], 1], "#10b981", pinStroke],
          },
        });
      }

      if (!map.getLayer(USER_HALO_LAYER_ID)) {
        map.addLayer({
          id: USER_HALO_LAYER_ID,
          type: "circle",
          source: USER_LOCATION_SOURCE_ID,
          paint: {
            "circle-radius": 15,
            "circle-color": "#0ea5e9",
            "circle-opacity": 0.22,
            "circle-stroke-width": 1.5,
            "circle-stroke-color": "#38bdf8",
          },
        });
      }

      if (!map.getLayer(USER_DOT_LAYER_ID)) {
        map.addLayer({
          id: USER_DOT_LAYER_ID,
          type: "circle",
          source: USER_LOCATION_SOURCE_ID,
          paint: {
            "circle-radius": 6,
            "circle-color": "#0ea5e9",
            "circle-stroke-width": 2.5,
            "circle-stroke-color": "#ffffff",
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
              "#3b82f6",
              "skill",
              "#a855f7",
              "#3b82f6",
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
              "#3b82f6",
              "skill",
              "#a855f7",
              "#3b82f6",
            ],
            "circle-stroke-width": 2.5,
            "circle-stroke-color": ["case", ["==", ["get", "cleared"], 1], "#10b981", pinStroke],
          },
        });
      }
    }, []);

    // Dynamically import & initialize Mapbox GL JS only when Map view is active, online, and token is valid
    useEffect(() => {
      if (viewMode !== "map" || !HAS_VALID_MAPBOX_TOKEN || !isOnline || mapInitError) return;
      const container = mapContainerRef.current;
      if (!container || mapRef.current) return;

      let cancelled = false;
      let mapInstance: MapboxMap | null = null;

      const initMap = async () => {
        let mapboxgl: typeof import("mapbox-gl").default;
        try {
          const mod = await import("mapbox-gl");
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
          mapInstance = new mapboxgl.Map({
            container: mapContainerRef.current,
            style: initialStyle,
            projection: "globe",
            center: DEFAULT_CENTER,
            zoom: DEFAULT_ZOOM,
            minZoom: 1,
            maxZoom: 19,
            attributionControl: false,
          });
        } catch {
          onMapInitError("Unable to initialize Mapbox WebGL canvas. Browse spots in List view.");
          return;
        }

        mapInstance.addControl(new mapboxgl.AttributionControl({ compact: true }), "bottom-right");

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

        mapInstance.on("style.load", () => {
          if (mapInstance) syncMapLayers(mapInstance);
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

        // Cluster click -> smooth expansion zoom
        mapInstance.on("click", CLUSTER_LAYER_ID, (e) => {
          hideHoverPopup();
          if (!mapInstance) return;
          const features = mapInstance.queryRenderedFeatures(e.point, {
            layers: [CLUSTER_LAYER_ID],
          });
          const top = features[0];
          const clusterId = top?.properties?.cluster_id;
          if (typeof clusterId !== "number" || top.geometry.type !== "Point") return;
          const center = top.geometry.coordinates as [number, number];
          const source = mapInstance.getSource(SPOTS_SOURCE_ID) as GeoJSONSource | undefined;
          source?.getClusterExpansionZoom(clusterId, (err, zoom) => {
            if (err || zoom == null || !mapInstance) return;
            mapInstance.easeTo({
              center,
              zoom: Math.min(zoom, 16.5),
              duration: 450,
            });
          });
        });

        // Unified canvas click with touch-friendly hit box & co-located spot picker
        mapInstance.on("click", (e) => {
          hideHoverPopup();
          if (!mapInstance) return;
          const pointLayers = [SELECTED_DOT_LAYER_ID, POINT_LAYER_ID].filter((id) =>
            Boolean(mapInstance!.getLayer(id)),
          );
          const clusterLayers = mapInstance.getLayer(CLUSTER_LAYER_ID) ? [CLUSTER_LAYER_ID] : [];

          if (clusterLayers.length > 0) {
            const clusterHit = mapInstance.queryRenderedFeatures(e.point, {
              layers: clusterLayers,
            });
            if (clusterHit.length > 0) return;
          }

          if (pointLayers.length > 0) {
            const isCoarse =
              typeof window !== "undefined" &&
              (window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 768);
            const r = isCoarse ? 18 : 12;
            const bbox: [PointLike, PointLike] = [
              [e.point.x - r, e.point.y - r],
              [e.point.x + r, e.point.y + r],
            ];

            const hits = mapInstance.queryRenderedFeatures(bbox, { layers: pointLayers });
            if (hits.length > 0) {
              const seen = new Set<string>();
              const matched: SpotRecord[] = [];
              for (const f of hits) {
                const sid = f.properties?.spotId;
                if (typeof sid !== "string" || seen.has(sid)) continue;
                const spot =
                  latestDataRef.current.filteredSpotById.get(sid) ||
                  latestDataRef.current.spotById.get(sid);
                if (spot) {
                  seen.add(sid);
                  matched.push(spot);
                }
              }

              if (matched.length > 1) {
                matched.sort((a, b) => a.name.localeCompare(b.name));
                latestDataRef.current.onOpenStackedPicker(matched);
                return;
              }
              if (matched.length === 1) {
                latestDataRef.current.onSelectSpot(matched[0]);
                return;
              }
            }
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
          const sid = e.features?.[0]?.properties?.spotId;
          if (typeof sid !== "string") return;
          const spot =
            latestDataRef.current.filteredSpotById.get(sid) ||
            latestDataRef.current.spotById.get(sid);
          if (!spot) return;
          hoverPopup
            .setLngLat([spot.lng, spot.lat])
            .setDOMContent(createHoverPopupNode(spot))
            .addTo(mapInstance);
        };

        const handlePinLeave = () => {
          clearPointer();
          hideHoverPopup();
        };

        mapInstance.on("mouseenter", CLUSTER_LAYER_ID, setPointer);
        mapInstance.on("mouseleave", CLUSTER_LAYER_ID, clearPointer);
        mapInstance.on("mouseenter", POINT_LAYER_ID, handlePinHover);
        mapInstance.on("mousemove", POINT_LAYER_ID, handlePinHover);
        mapInstance.on("mouseleave", POINT_LAYER_ID, handlePinLeave);
        mapInstance.on("mouseenter", SELECTED_DOT_LAYER_ID, handlePinHover);
        mapInstance.on("mouseleave", SELECTED_DOT_LAYER_ID, handlePinLeave);
        mapInstance.on("dragstart", hideHoverPopup);
        mapInstance.on("zoomstart", hideHoverPopup);

        mapRef.current = mapInstance;
        onMapReadyChange(true);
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
      teardownMap,
      viewMode,
    ]);

    // Clean up Mapbox WebGL instance only when MapCanvas unmounts
    useEffect(() => {
      return () => {
        teardownMap();
      };
    }, [teardownMap]);

    // Swap Mapbox style seamlessly when APW theme or Street/Satellite toggle changes
    useEffect(() => {
      const map = mapRef.current;
      if (!map) return;
      const nextStyleUrl = getStyleUrl(theme, basemap);
      if (currentStyleUrlRef.current === nextStyleUrl) return;
      currentStyleUrlRef.current = nextStyleUrl;
      popupRef.current?.remove();
      map.setStyle(nextStyleUrl);
    }, [basemap, theme]);

    // Push updated GeoJSON directly to Mapbox GPU sources without gating on isStyleLoaded()
    // (isStyleLoaded() returns false while vector tiles stream, which previously dropped updates).
    useEffect(() => {
      const map = mapRef.current;
      if (!map) return;
      const source = map.getSource(SPOTS_SOURCE_ID) as GeoJSONSource | undefined;
      if (source) {
        source.setData(spotsGeoJson);
      } else if (map.isStyleLoaded()) {
        syncMapLayers(map);
      }
    }, [spotsGeoJson, syncMapLayers]);

    useEffect(() => {
      const map = mapRef.current;
      if (!map) return;
      const source = map.getSource(SELECTED_SOURCE_ID) as GeoJSONSource | undefined;
      if (source) {
        source.setData(selectedGeoJson);
      }
    }, [selectedGeoJson]);

    useEffect(() => {
      const map = mapRef.current;
      if (!map) return;
      const source = map.getSource(USER_LOCATION_SOURCE_ID) as GeoJSONSource | undefined;
      if (source) {
        source.setData(userLocationGeoJson);
      }
    }, [userLocationGeoJson]);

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
              zoom: Math.max(map.getZoom(), 12),
              padding: getFlyToPadding(true),
              duration: 650,
              essential: true,
            });
          }
        }
      }, 50);
      return () => window.clearTimeout(timer);
    }, [filteredSpotById, getFlyToPadding, mapReady, spotById, viewMode]);

    // Smooth flyTo when selectedSpot changes while Map view is visible
    useEffect(() => {
      const map = mapRef.current;
      if (!selectedSpot) {
        lastFocusedSpotRef.current = "";
        return;
      }
      if (!map || !mapReady || viewMode !== "map") return;
      if (pendingFlySpotIdRef.current === selectedSpot.id) return;
      if (lastFocusedSpotRef.current === selectedSpot.id) return;
      lastFocusedSpotRef.current = selectedSpot.id;

      map.flyTo({
        center: [selectedSpot.lng, selectedSpot.lat],
        zoom: Math.max(map.getZoom(), 12),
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
      if (viewMode !== "map" || selectedSpot || filteredSpots.length === 0) return;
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
      const mapboxgl = mapboxModuleRef.current;
      if (!map) return;
      if (mapboxgl && filteredSpots.length > 0 && hasFilterBounds) {
        const bounds = new mapboxgl.LngLatBounds();
        for (const spot of filteredSpots) {
          bounds.extend([spot.lng, spot.lat]);
        }
        if (!bounds.isEmpty()) {
          map.fitBounds(bounds, {
            padding: getFlyToPadding(Boolean(selectedSpot)),
            maxZoom: 11.5,
            duration: 650,
          });
          return;
        }
      }
      map.flyTo({
        center: DEFAULT_CENTER,
        zoom: DEFAULT_ZOOM,
        pitch: 0,
        bearing: 0,
        padding: { top: 0, bottom: 0, left: 0, right: 0 },
        duration: 650,
      });
    }, [filteredSpots, getFlyToPadding, hasFilterBounds, selectedSpot]);

    const handleZoomIn = useCallback(() => {
      mapRef.current?.zoomIn({ duration: 220 });
    }, []);

    const handleZoomOut = useCallback(() => {
      mapRef.current?.zoomOut({ duration: 220 });
    }, []);

    return (
      <>
        {/* Mapbox GL JS Interactive 3D Globe Canvas */}
        <div
          ref={mapContainerRef}
          aria-label="Global verified parkour spots map"
          className={cn(
            "apw-mapbox-map absolute inset-0 w-full h-full z-0",
            (viewMode === "list" || showMapUnavailableOverlay) && "invisible pointer-events-none",
          )}
        />

        {/* Mapbox Token / Offline / WebGL Unavailable Fallback */}
        {showMapUnavailableOverlay && (
          <div
            className="absolute inset-0 z-[425] flex items-center justify-center p-4 bg-[#f8fafc] dark:bg-[#030303]"
            style={{ paddingTop: topBarHeight + 16 }}
          >
            <div className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950 p-6 text-center space-y-4 shadow-lg">
              <div className="w-11 h-11 rounded-2xl bg-zinc-100 dark:bg-white/[0.06] flex items-center justify-center mx-auto text-zinc-800 dark:text-zinc-200">
                {!isOnline ? (
                  <WifiOff className="w-5 h-5" aria-hidden="true" />
                ) : (
                  <MapIcon className="w-5 h-5" aria-hidden="true" />
                )}
              </div>
              <div className="space-y-1.5">
                <h2 className="font-display text-base font-bold text-zinc-950 dark:text-white">
                  {!isOnline
                    ? "Interactive map requires a connection"
                    : mapInitError
                      ? "Mapbox canvas unavailable"
                      : "Mapbox access token required"}
                </h2>
                <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  {mapUnavailableReason ||
                    "All verified parkour spots remain browsable in List view."}
                </p>
              </div>
              <button
                type="button"
                onClick={onSwitchToList}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 font-display text-xs font-bold uppercase tracking-wider hover:opacity-90 transition-opacity cursor-pointer"
              >
                <List className="w-4 h-4" aria-hidden="true" />
                <span>Browse {filteredSpots.length} spots in List view</span>
              </button>
            </div>
          </div>
        )}

        {/* Mapbox Controls: Near Me, Satellite Layer Toggle, Zoom +/-, Reset Globe */}
        {viewMode === "map" && !showMapUnavailableOverlay && (
          <div
            className={cn(
              "absolute right-3 sm:right-4 z-[440] flex flex-col gap-1.5 transition-opacity",
              "bottom-[calc(6.75rem+var(--safe-bottom))] md:bottom-10",
              isAnyDrawerOpen && "hidden md:flex",
            )}
          >
            <button
              type="button"
              onClick={onNearMe}
              disabled={isLocating}
              aria-label="Center map near my location"
              title="Near me"
              className={cn(
                "w-11 h-11 rounded-xl border backdrop-blur-md shadow-md flex items-center justify-center transition-colors cursor-pointer",
                userCoords
                  ? "border-sky-500 bg-sky-500 text-white"
                  : "border-zinc-200/90 dark:border-white/12 bg-white/95 dark:bg-zinc-950/92 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10",
              )}
            >
              <LocateFixed className={cn("w-4 h-4", isLocating && "animate-pulse")} />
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
                "w-11 h-11 rounded-xl border backdrop-blur-md shadow-md flex items-center justify-center transition-colors cursor-pointer",
                basemap === "satellite"
                  ? "border-zinc-900 dark:border-white bg-zinc-950 text-white dark:bg-white dark:text-zinc-950"
                  : "border-zinc-200/90 dark:border-white/12 bg-white/95 dark:bg-zinc-950/92 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10",
              )}
            >
              <Layers className="w-4 h-4" />
            </button>

            <div className="flex flex-col rounded-xl border border-zinc-200/90 dark:border-white/12 bg-white/95 dark:bg-zinc-950/92 backdrop-blur-md shadow-md overflow-hidden">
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
              aria-label="Reset map view"
              title="Reset map view"
              className="w-11 h-11 rounded-xl border border-zinc-200/90 dark:border-white/12 bg-white/95 dark:bg-zinc-950/92 backdrop-blur-md shadow-md flex items-center justify-center text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        )}
      </>
    );
  },
);

MapCanvas.displayName = "MapCanvas";
