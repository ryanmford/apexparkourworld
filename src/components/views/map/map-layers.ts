import type { GeoJSONSource, Map as MapboxMap } from "mapbox-gl";
import type { SpotRecord, ThemeMode } from "../../../types";
import {
  CLUSTER_COUNT_LAYER_ID,
  CLUSTER_LAYER_ID,
  CLUSTER_MAX_ZOOM,
  CLUSTER_RING_LAYER_ID,
  CLUSTER_SHADOW_LAYER_ID,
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
  getAtmosphereFog,
  type BasemapStyle,
  type SessionRouteFeatureCollection,
  type SpotFeatureCollection,
  type SpotFootprintGeoJson,
  type UserAccuracyGeoJson,
} from "./map-utils";

export interface SyncMapLayersInput {
  spotsGeoJson: SpotFeatureCollection;
  selectedGeoJson: SpotFeatureCollection;
  selectedFootprintGeoJson: SpotFootprintGeoJson;
  userAccuracyGeoJson: UserAccuracyGeoJson;
  sessionRouteGeoJson: SessionRouteFeatureCollection;
  queuedSpots: SpotRecord[];
  hasPinnedAthlete: boolean;
  theme: ThemeMode;
  basemap: BasemapStyle;
}

/**
 * Idempotently syncs all APW Mapbox GL sources, globe/fog atmosphere, silent DEM terrain,
 * cluster donut rings, discipline pins, footprints, and session circuit layers onto `map`.
 */
export function syncMapLayersOnInstance(map: MapboxMap, input: SyncMapLayersInput): void {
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
  } = input;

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

  const existingSelectedSource = map.getSource(SELECTED_SOURCE_ID) as GeoJSONSource | undefined;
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

  const existingUserSource = map.getSource(USER_LOCATION_SOURCE_ID) as GeoJSONSource | undefined;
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
}
