import type { FogSpecification } from "mapbox-gl";
import type { SpotRecord, ThemeMode } from "../../../types";

export type TrackFilter = "all" | "speed" | "skill";
export type ClearedFilter = "all" | "cleared" | "uncleared";
export type MapDisplayMode = "map" | "list";
export type BasemapStyle = "street" | "satellite";
export type ListSortKey = "newest" | "name" | "country" | "points" | "nearest";

export interface GeoCoords {
  lat: number;
  lng: number;
}

export const MAPBOX_TOKEN = (
  import.meta.env.VITE_MAPBOX_ACCESS_TOKEN ||
  import.meta.env.VITE_MAPBOX_TOKEN ||
  ""
).trim();
export const HAS_VALID_MAPBOX_TOKEN = MAPBOX_TOKEN.startsWith("pk.");

export const BASEMAP_STORAGE_KEY = "apw_map_basemap";

export const MAPBOX_STYLES = {
  dark: "mapbox://styles/mapbox/dark-v11",
  light: "mapbox://styles/mapbox/light-v11",
  satellite: "mapbox://styles/mapbox/satellite-streets-v12",
} as const;

export const SPOTS_SOURCE_ID = "apw-spots";
export const SELECTED_SOURCE_ID = "apw-selected-spot";
export const USER_LOCATION_SOURCE_ID = "apw-user-location";
export const CLUSTER_LAYER_ID = "apw-clusters";
export const CLUSTER_COUNT_LAYER_ID = "apw-cluster-count";
export const POINT_LAYER_ID = "apw-unclustered-point";
export const STACK_RING_LAYER_ID = "apw-unclustered-stack-ring";
export const STACK_COUNT_LAYER_ID = "apw-unclustered-stack-count";
export const SELECTED_HALO_LAYER_ID = "apw-selected-halo";
export const SELECTED_DOT_LAYER_ID = "apw-selected-dot";
export const USER_HALO_LAYER_ID = "apw-user-halo";
export const USER_DOT_LAYER_ID = "apw-user-dot";

export const DEFAULT_CENTER: [number, number] = [0, 24]; // [lng, lat]
export const DEFAULT_ZOOM = 1.65;

export const getStyleUrl = (theme: ThemeMode, basemap: BasemapStyle): string =>
  basemap === "satellite" ? MAPBOX_STYLES.satellite : MAPBOX_STYLES[theme];

export const getAtmosphereFog = (
  theme: ThemeMode,
  basemap: BasemapStyle,
): FogSpecification => {
  if (basemap === "satellite") {
    return {
      color: "rgb(20, 28, 42)",
      "high-color": "rgb(9, 14, 26)",
      "horizon-blend": 0.08,
      "space-color": "rgb(3, 3, 3)",
      "star-intensity": 0.35,
    };
  }
  if (theme === "dark") {
    return {
      color: "rgb(14, 14, 18)",
      "high-color": "rgb(24, 24, 30)",
      "horizon-blend": 0.06,
      "space-color": "rgb(3, 3, 3)",
      "star-intensity": 0.2,
    };
  }
  return {
    color: "rgb(248, 250, 252)",
    "high-color": "rgb(226, 232, 240)",
    "horizon-blend": 0.08,
    "space-color": "rgb(226, 232, 240)",
    "star-intensity": 0,
  };
};

export const haversineKm = (a: GeoCoords, b: GeoCoords): number => {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
};

export const formatDistance = (km: number): string => {
  if (!Number.isFinite(km) || km < 0) return "";
  if (km < 1) return `${Math.max(10, Math.round(km * 1000))} m`;
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km).toLocaleString()} km`;
};

export const readStoredBasemap = (): BasemapStyle => {
  try {
    const val = window.localStorage.getItem(BASEMAP_STORAGE_KEY);
    return val === "satellite" ? "satellite" : "street";
  } catch {
    return "street";
  }
};

export type SpotFeatureCollection = GeoJSON.FeatureCollection<
  GeoJSON.Point,
  {
    spotId: string;
    track: "speed" | "skill";
    cleared: number;
    stackCount: number;
    isStackTop: number;
  }
>;

export type UserLocationGeoJson = GeoJSON.FeatureCollection<
  GeoJSON.Point,
  Record<string, never>
>;

export const buildSpotsGeoJson = (
  spots: SpotRecord[],
  clearedSet: Set<string>,
): SpotFeatureCollection => {
  const coordGroups = new Map<string, { count: number; lastIdx: number }>();
  const coordKeys: string[] = new Array(spots.length);
  for (let i = 0; i < spots.length; i++) {
    const key = `${spots[i].lat.toFixed(5)},${spots[i].lng.toFixed(5)}`;
    coordKeys[i] = key;
    const existing = coordGroups.get(key);
    if (existing) {
      existing.count += 1;
      existing.lastIdx = i;
    } else {
      coordGroups.set(key, { count: 1, lastIdx: i });
    }
  }

  return {
    type: "FeatureCollection",
    features: spots.map((spot, idx) => {
      const group = coordGroups.get(coordKeys[idx])!;
      return {
        type: "Feature",
        properties: {
          spotId: spot.id,
          track: spot.track,
          cleared: clearedSet.has(spot.id) ? 1 : 0,
          stackCount: group.count,
          isStackTop: idx === group.lastIdx ? 1 : 0,
        },
        geometry: {
          type: "Point",
          coordinates: [spot.lng, spot.lat],
        },
      };
    }),
  };
};

export const buildSelectedGeoJson = (
  spot: SpotRecord | null,
  clearedSet: Set<string>,
): SpotFeatureCollection => ({
  type: "FeatureCollection",
  features: spot
    ? [
        {
          type: "Feature",
          properties: {
            spotId: spot.id,
            track: spot.track,
            cleared: clearedSet.has(spot.id) ? 1 : 0,
            stackCount: 1,
            isStackTop: 1,
          },
          geometry: {
            type: "Point",
            coordinates: [spot.lng, spot.lat],
          },
        },
      ]
    : [],
});

export const buildUserLocationGeoJson = (
  coords: GeoCoords | null,
): UserLocationGeoJson => ({
  type: "FeatureCollection",
  features: coords
    ? [
        {
          type: "Feature",
          properties: {},
          geometry: {
            type: "Point",
            coordinates: [coords.lng, coords.lat],
          },
        },
      ]
    : [],
});

export const buildSpotShareUrl = (spot: SpotRecord): string => {
  const path = `/map/${encodeURIComponent(spot.slug)}`;
  if (typeof window !== "undefined" && window.location?.origin) {
    return `${window.location.origin}${path}`;
  }
  return `https://apexparkourworld.com${path}`;
};
