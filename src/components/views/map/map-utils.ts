import type { ExpressionSpecification, FogSpecification } from "mapbox-gl";
import { isSafeHttpUrl } from "../../../lib/apw-utils";
import {
  MAX_SESSION_QUEUE_SPOTS,
  cleanCircuitTitle,
} from "../../../store/useSessionQueueStore";
import type { SpotRecord, ThemeMode } from "../../../types";

export type TrackFilter = "all" | "speed" | "skill";
export type ClearedFilter = "all" | "cleared" | "uncleared";
export type MapDisplayMode = "map" | "list";
export type BasemapStyle = "street" | "satellite";
export type ListSortKey = "newest" | "name" | "country" | "cleared" | "nearest";

export interface GeoCoords {
  lat: number;
  lng: number;
}

export interface UserLocationState extends GeoCoords {
  accuracy: number | null;
  heading: number | null;
  headingSource: "compass" | "gps" | null;
}

export type LocationFollowMode = "off" | "passive" | "follow" | "compass";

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
export const SELECTED_FOOTPRINT_SOURCE_ID = "apw-selected-footprint";
export const USER_LOCATION_SOURCE_ID = "apw-user-location";
export const TERRAIN_DEM_SOURCE_ID = "apw-terrain-dem";
export const CLUSTER_SHADOW_LAYER_ID = "apw-clusters-shadow";
export const CLUSTER_LAYER_ID = "apw-clusters";
export const CLUSTER_RING_LAYER_ID = "apw-cluster-ring";
export const CLUSTER_COUNT_LAYER_ID = "apw-cluster-count";
export const POINT_LAYER_ID = "apw-unclustered-point";
export const TARGET_RING_LAYER_ID = "apw-unclustered-target-ring";
export const STACK_RING_LAYER_ID = "apw-unclustered-stack-ring";
export const STACK_COUNT_LAYER_ID = "apw-unclustered-stack-count";
export const SPOT_LABEL_LAYER_ID = "apw-unclustered-label";
export const SELECTED_FOOTPRINT_FILL_LAYER_ID = "apw-selected-footprint-fill";
export const SELECTED_FOOTPRINT_LINE_LAYER_ID = "apw-selected-footprint-line";
export const SELECTED_HALO_LAYER_ID = "apw-selected-halo";
export const SELECTED_DOT_LAYER_ID = "apw-selected-dot";
export const USER_ACCURACY_FILL_LAYER_ID = "apw-user-accuracy-fill";
export const USER_ACCURACY_STROKE_LAYER_ID = "apw-user-accuracy-stroke";
export const SESSION_ROUTE_SOURCE_ID = "apw-session-route";
export const SESSION_ROUTE_CASING_LAYER_ID = "apw-session-route-casing";
export const SESSION_ROUTE_LINE_LAYER_ID = "apw-session-route-line";
export const SESSION_STOP_CIRCLE_LAYER_ID = "apw-session-stop-circle";
export const SESSION_STOP_LABEL_LAYER_ID = "apw-session-stop-label";

export const CLUSTER_MAX_ZOOM = 12;
export const CLUSTER_CLICK_MAX_ZOOM = 16.5;
export const CLUSTER_UNCLUSTER_ZOOM = 15.5;
export const CLUSTER_MIN_ZOOM_JUMP = 2.25;
export const SINGLE_SPOT_FOCUS_ZOOM = 16;

export const DEFAULT_CENTER: [number, number] = [-104.9903, 39.7392]; // [lng, lat] Denver, CO
export const DEFAULT_ZOOM = 2.2;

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

export const isImperialLocale = (localeOverride?: string): boolean => {
  const raw =
    localeOverride ||
    (typeof navigator !== "undefined" ? navigator.language || "" : "");
  return /^en-(US|LR|MM)\b/i.test(raw.trim());
};

export const formatDistance = (km: number, localeOverride?: string): string => {
  if (!Number.isFinite(km) || km < 0) return "";
  if (isImperialLocale(localeOverride)) {
    const miles = km * 0.621371;
    if (miles < 0.15) {
      const feet = Math.max(50, Math.round((km * 3280.84) / 10) * 10);
      return `${feet} ft`;
    }
    if (miles < 10) return `${miles.toFixed(1)} mi`;
    return `${Math.round(miles).toLocaleString()} mi`;
  }
  if (km < 1) return `${Math.max(10, Math.round(km * 1000))} m`;
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km).toLocaleString()} km`;
};

export const formatCourseLength = (meters: number, localeOverride?: string): string => {
  if (!Number.isFinite(meters) || meters <= 0) return "";
  if (isImperialLocale(localeOverride)) {
    const feet = Math.round(meters * 3.28084);
    return `${meters}m (${feet} ft)`;
  }
  return `${meters}m`;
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
    spotLabel: string;
    track: "speed" | "skill";
    cleared: number;
    clearerCount: number;
    isNextTierTarget: number;
    stackCount: number;
    isStackTop: number;
  }
>;

export type UserAccuracyGeoJson = GeoJSON.FeatureCollection<
  GeoJSON.Polygon,
  Record<string, never>
>;

export type SessionRouteFeatureCollection = GeoJSON.FeatureCollection<
  GeoJSON.LineString | GeoJSON.Point,
  {
    kind: "route" | "stop";
    order?: number;
    spotId?: string;
    track?: "speed" | "skill";
  }
>;

export interface BuildSpotsGeoJsonOptions {
  clearerCountBySpotId?: Map<string, number>;
  nextTierTargetTracks?: Set<"speed" | "skill">;
}

const formatSpotCanvasLabel = (name: string, stackCount: number): string => {
  const trimmed = (name || "").trim();
  const shortName = trimmed.length > 22 ? `${trimmed.slice(0, 21).trimEnd()}…` : trimmed;
  return stackCount > 1 ? `${shortName} +${stackCount - 1}` : shortName;
};

export const buildSpotsGeoJson = (
  spots: SpotRecord[],
  clearedSet: Set<string>,
  options?: BuildSpotsGeoJsonOptions,
): SpotFeatureCollection => {
  const clearerCounts = options?.clearerCountBySpotId;
  const targetTracks = options?.nextTierTargetTracks;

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
      const isCleared = clearedSet.has(spot.id);
      const isTop = idx === group.lastIdx;
      return {
        type: "Feature",
        properties: {
          spotId: spot.id,
          spotLabel: isTop ? formatSpotCanvasLabel(spot.name, group.count) : "",
          track: spot.track,
          cleared: isCleared ? 1 : 0,
          clearerCount: clearerCounts?.get(spot.id) ?? 0,
          isNextTierTarget: !isCleared && Boolean(targetTracks?.has(spot.track)) ? 1 : 0,
          stackCount: group.count,
          isStackTop: isTop ? 1 : 0,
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
            spotLabel: formatSpotCanvasLabel(spot.name, 1),
            track: spot.track,
            cleared: clearedSet.has(spot.id) ? 1 : 0,
            clearerCount: 0,
            isNextTierTarget: 0,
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

export const normalizeHeading = (deg: number | null | undefined): number | null => {
  if (typeof deg !== "number" || !Number.isFinite(deg)) return null;
  return ((deg % 360) + 360) % 360;
};

export const shortestAngleDelta = (fromDeg: number, toDeg: number): number => {
  return ((((toDeg - fromDeg) % 360) + 540) % 360) - 180;
};

export const buildUserAccuracyGeoJson = (
  coords: GeoCoords | null,
  accuracyMeters: number | null,
  steps = 64,
): UserAccuracyGeoJson => {
  if (
    !coords ||
    !Number.isFinite(coords.lat) ||
    !Number.isFinite(coords.lng) ||
    typeof accuracyMeters !== "number" ||
    !Number.isFinite(accuracyMeters) ||
    accuracyMeters < 5 ||
    accuracyMeters > 3000
  ) {
    return { type: "FeatureCollection", features: [] };
  }

  const earthRadiusMeters = 6378137;
  const latRad = (coords.lat * Math.PI) / 180;
  const cosLat = Math.max(0.01, Math.cos(latRad));
  const dLat = (accuracyMeters / earthRadiusMeters) * (180 / Math.PI);
  const dLng = (accuracyMeters / (earthRadiusMeters * cosLat)) * (180 / Math.PI);

  const ring: Array<[number, number]> = [];
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * 2 * Math.PI;
    ring.push([coords.lng + dLng * Math.cos(theta), coords.lat + dLat * Math.sin(theta)]);
  }

  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: {},
        geometry: {
          type: "Polygon",
          coordinates: [ring],
        },
      },
    ],
  };
};

export const buildSpotShareUrl = (spot: SpotRecord, basePathOverride?: string): string => {
  const rawBase =
    basePathOverride ??
    (typeof import.meta !== "undefined" && import.meta.env?.BASE_URL
      ? import.meta.env.BASE_URL
      : "/");
  const normalizedBase = rawBase === "/" ? "" : `/${rawBase.replace(/^\/+|\/+$/g, "")}`;
  const path = `${normalizedBase}/map/${encodeURIComponent(spot.slug)}`;
  if (typeof window !== "undefined" && window.location?.origin) {
    return `${window.location.origin}${path}`;
  }
  return `https://apexparkourworld.com${path}`;
};

export const buildSessionRouteGeoJson = (
  queuedSpots: ReadonlyArray<SpotRecord>,
  userCoords?: GeoCoords | null,
): SessionRouteFeatureCollection => {
  if (queuedSpots.length === 0) {
    return { type: "FeatureCollection", features: [] };
  }

  const features: SessionRouteFeatureCollection["features"] = [];
  const lineCoords: Array<[number, number]> = [];
  if (
    userCoords &&
    Number.isFinite(userCoords.lat) &&
    Number.isFinite(userCoords.lng)
  ) {
    lineCoords.push([userCoords.lng, userCoords.lat]);
  }
  for (const spot of queuedSpots) {
    if (!Number.isFinite(spot.lat) || !Number.isFinite(spot.lng)) continue;
    lineCoords.push([spot.lng, spot.lat]);
  }

  if (lineCoords.length >= 2) {
    features.push({
      type: "Feature",
      properties: { kind: "route" },
      geometry: {
        type: "LineString",
        coordinates: lineCoords,
      },
    });
  }

  queuedSpots.forEach((spot, idx) => {
    if (!Number.isFinite(spot.lat) || !Number.isFinite(spot.lng)) return;
    features.push({
      type: "Feature",
      properties: {
        kind: "stop",
        order: idx + 1,
        spotId: spot.id,
        track: spot.track,
      },
      geometry: {
        type: "Point",
        coordinates: [spot.lng, spot.lat],
      },
    });
  });

  return {
    type: "FeatureCollection",
    features,
  };
};

/**
 * Orders session stops greedily by nearest walking proximity.
 * When `anchor` (live GPS) is provided, starts from `anchor` and orders all stops (>= 2).
 * When `anchor` is omitted/null, evaluates nearest-neighbor circuits from every candidate
 * starting stop (>= 3) and returns the shortest overall walking route.
 */
export const optimizeNearestNeighborCircuit = <T extends Pick<SpotRecord, "id" | "lat" | "lng">>(
  spots: ReadonlyArray<T>,
  anchor?: GeoCoords | null,
): T[] => {
  const hasValidAnchor = Boolean(
    anchor && Number.isFinite(anchor.lat) && Number.isFinite(anchor.lng),
  );
  if (hasValidAnchor && anchor) {
    if (spots.length < 2) return [...spots];
    const remaining = [...spots];
    const ordered: T[] = [];
    let cursor: GeoCoords = { lat: anchor.lat, lng: anchor.lng };

    while (remaining.length > 0) {
      let bestIdx = 0;
      let bestDist = haversineKm(cursor, {
        lat: remaining[0].lat,
        lng: remaining[0].lng,
      });
      for (let i = 1; i < remaining.length; i += 1) {
        const d = haversineKm(cursor, {
          lat: remaining[i].lat,
          lng: remaining[i].lng,
        });
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      const [picked] = remaining.splice(bestIdx, 1);
      ordered.push(picked);
      cursor = { lat: picked.lat, lng: picked.lng };
    }
    return ordered;
  }

  if (spots.length < 3) return [...spots];
  if (spots.some((s) => !Number.isFinite(s.lat) || !Number.isFinite(s.lng))) {
    return [...spots];
  }

  let bestRoute: T[] = [...spots];
  let bestTotalDist = computeSessionCircuitDistanceKm(spots, null);

  for (let startIdx = 0; startIdx < spots.length; startIdx += 1) {
    const start = spots[startIdx];
    const remaining = spots.filter((_, idx) => idx !== startIdx);
    const trial: T[] = [start];
    let cursor: GeoCoords = { lat: start.lat, lng: start.lng };
    let trialDist = 0;

    while (remaining.length > 0) {
      let nearestIdx = 0;
      let nearestDist = haversineKm(cursor, {
        lat: remaining[0].lat,
        lng: remaining[0].lng,
      });
      for (let i = 1; i < remaining.length; i += 1) {
        const d = haversineKm(cursor, {
          lat: remaining[i].lat,
          lng: remaining[i].lng,
        });
        if (d < nearestDist) {
          nearestDist = d;
          nearestIdx = i;
        }
      }
      const [picked] = remaining.splice(nearestIdx, 1);
      trial.push(picked);
      trialDist += nearestDist;
      cursor = { lat: picked.lat, lng: picked.lng };
    }

    if (trialDist < bestTotalDist - 1e-6) {
      bestTotalDist = trialDist;
      bestRoute = trial;
    }
  }

  return bestRoute;
};

/**
 * Computes total straight-line circuit distance (km) across ordered session stops,
 * optionally including the initial leg from `anchor` (user GPS) to stop #1.
 */
export const computeSessionCircuitDistanceKm = (
  spots: ReadonlyArray<Pick<SpotRecord, "lat" | "lng">>,
  anchor?: GeoCoords | null,
): number => {
  const valid = spots.filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lng));
  if (valid.length === 0) return 0;

  let totalKm = 0;
  if (anchor && Number.isFinite(anchor.lat) && Number.isFinite(anchor.lng)) {
    totalKm += haversineKm(anchor, { lat: valid[0].lat, lng: valid[0].lng });
  }
  for (let i = 1; i < valid.length; i += 1) {
    totalKm += haversineKm(
      { lat: valid[i - 1].lat, lng: valid[i - 1].lng },
      { lat: valid[i].lat, lng: valid[i].lng },
    );
  }
  return totalKm;
};

export interface ParsedCircuitUrlParams {
  tokens: string[];
  title: string;
  paramKey: "circuit" | "session" | null;
}

export const parseCircuitUrlParams = (
  search: string | URLSearchParams,
): ParsedCircuitUrlParams => {
  const params =
    typeof search === "string"
      ? new URLSearchParams(search.startsWith("?") ? search.slice(1) : search)
      : search;
  const rawCircuit = params.get("circuit")?.trim() || "";
  const rawSession = params.get("session")?.trim() || "";
  const rawList = rawCircuit || rawSession;
  if (!rawList) {
    return { tokens: [], title: "", paramKey: null };
  }

  const seen = new Set<string>();
  const tokens: string[] = [];
  for (const part of rawList.split(",")) {
    let decoded: string;
    try {
      decoded = decodeURIComponent(part).trim();
    } catch {
      decoded = part.trim();
    }
    if (!decoded) continue;
    const dedupKey = decoded.toLowerCase();
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    tokens.push(decoded);
    if (tokens.length >= MAX_SESSION_QUEUE_SPOTS) break;
  }

  return {
    tokens,
    title: cleanCircuitTitle(params.get("title")),
    paramKey: rawCircuit ? "circuit" : "session",
  };
};

export const buildSessionShareUrl = (
  queuedSpots: ReadonlyArray<SpotRecord>,
  basePathOverride?: string,
  options?: { title?: string | null },
): string => {
  const rawBase =
    basePathOverride ??
    (typeof import.meta !== "undefined" && import.meta.env?.BASE_URL
      ? import.meta.env.BASE_URL
      : "/");
  const normalizedBase = rawBase === "/" ? "" : `/${rawBase.replace(/^\/+|\/+$/g, "")}`;
  const slugs = queuedSpots.map((s) => encodeURIComponent(s.slug)).join(",");
  const cleanedTitle = cleanCircuitTitle(options?.title);
  const query = slugs
    ? `circuit=${slugs}${cleanedTitle ? `&title=${encodeURIComponent(cleanedTitle)}` : ""}`
    : "";
  const path = query ? `${normalizedBase}/map?${query}` : `${normalizedBase}/map`;
  if (typeof window !== "undefined" && window.location?.origin) {
    return `${window.location.origin}${path}`;
  }
  return `https://apexparkourworld.com${path}`;
};

export type ClusterExtent =
  | { type: "point"; center: [number, number] }
  | { type: "bounds"; sw: [number, number]; ne: [number, number] }
  | { type: "wide" };

export const computeClusterExtent = (
  coords: ReadonlyArray<readonly [number, number]>,
): ClusterExtent | null => {
  let minLng = Number.POSITIVE_INFINITY;
  let maxLng = Number.NEGATIVE_INFINITY;
  let minLat = Number.POSITIVE_INFINITY;
  let maxLat = Number.NEGATIVE_INFINITY;
  let count = 0;

  for (const [lng, lat] of coords) {
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    count += 1;
  }

  if (count === 0) return null;

  if (maxLng - minLng < 1e-5 && maxLat - minLat < 1e-5) {
    return {
      type: "point",
      center: [(minLng + maxLng) / 2, (minLat + maxLat) / 2],
    };
  }

  if (maxLng - minLng <= 180) {
    return {
      type: "bounds",
      sw: [minLng, minLat],
      ne: [maxLng, maxLat],
    };
  }

  // Handle clusters straddling the antimeridian by shifting negative longitudes into [0, 360)
  let shiftedMinLng = Number.POSITIVE_INFINITY;
  let shiftedMaxLng = Number.NEGATIVE_INFINITY;
  for (const [lng, lat] of coords) {
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
    const sLng = lng < 0 ? lng + 360 : lng;
    if (sLng < shiftedMinLng) shiftedMinLng = sLng;
    if (sLng > shiftedMaxLng) shiftedMaxLng = sLng;
  }

  if (shiftedMaxLng - shiftedMinLng <= 180) {
    return {
      type: "bounds",
      sw: [shiftedMinLng, minLat],
      ne: [shiftedMaxLng, maxLat],
    };
  }

  return { type: "wide" };
};

export interface ClusterClickCameraTarget {
  center: [number, number];
  zoom: number;
}

export const resolveClusterClickCamera = (params: {
  currentZoom: number;
  clusterCenter: [number, number];
  extent: ClusterExtent | null;
  boundsCamera: { center: [number, number]; zoom: number } | null;
  expansionZoom: number | null;
}): ClusterClickCameraTarget => {
  const { currentZoom, clusterCenter, extent, boundsCamera, expansionZoom } = params;
  const safeExpansion =
    expansionZoom !== null && Number.isFinite(expansionZoom) ? expansionZoom : null;

  if (extent?.type === "point") {
    return {
      center: extent.center,
      zoom: Math.min(CLUSTER_CLICK_MAX_ZOOM, Math.max(currentZoom + 2, CLUSTER_UNCLUSTER_ZOOM)),
    };
  }

  if (
    extent?.type === "bounds" &&
    boundsCamera &&
    Number.isFinite(boundsCamera.zoom) &&
    Number.isFinite(boundsCamera.center[0]) &&
    Number.isFinite(boundsCamera.center[1])
  ) {
    const fittedZoom = Math.min(CLUSTER_CLICK_MAX_ZOOM, boundsCamera.zoom);
    if (fittedZoom >= currentZoom + 1.5) {
      const targetZoom = Math.min(
        CLUSTER_CLICK_MAX_ZOOM,
        Math.max(fittedZoom, safeExpansion !== null ? safeExpansion + 0.35 : 0),
      );
      return {
        center: targetZoom > fittedZoom + 0.5 ? clusterCenter : boundsCamera.center,
        zoom: targetZoom,
      };
    }

    return {
      center: clusterCenter,
      zoom: Math.min(
        CLUSTER_CLICK_MAX_ZOOM,
        Math.max(
          fittedZoom,
          safeExpansion !== null ? safeExpansion + 0.75 : 0,
          currentZoom + CLUSTER_MIN_ZOOM_JUMP,
        ),
      ),
    };
  }

  return {
    center: clusterCenter,
    zoom: Math.min(
      CLUSTER_CLICK_MAX_ZOOM,
      Math.max(
        safeExpansion !== null ? safeExpansion + 0.75 : 0,
        currentZoom + CLUSTER_MIN_ZOOM_JUMP,
      ),
    ),
  };
};

export interface ViewportBounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

const normalizeLng = (lng: number): number => {
  const wrapped = ((((lng + 180) % 360) + 360) % 360) - 180;
  return wrapped === -180 && lng > 0 ? 180 : wrapped;
};

export const isSpotInViewportBounds = (
  spot: Pick<SpotRecord, "lat" | "lng">,
  bounds: ViewportBounds | null,
): boolean => {
  if (!bounds) return true;
  if (!Number.isFinite(spot.lat) || !Number.isFinite(spot.lng)) return false;
  if (spot.lat < bounds.south || spot.lat > bounds.north) return false;
  if (bounds.east - bounds.west >= 360) return true;

  const west = normalizeLng(bounds.west);
  const east = normalizeLng(bounds.east);
  const lng = normalizeLng(spot.lng);

  if (west <= east) {
    return lng >= west && lng <= east;
  }
  // Antimeridian crossing (e.g., west = 160, east = -150)
  return lng >= west || lng <= east;
};

export const countSpotsInViewport = (
  spots: ReadonlyArray<Pick<SpotRecord, "lat" | "lng">>,
  bounds: ViewportBounds | null,
): number => {
  if (!bounds) return spots.length;
  let count = 0;
  for (let i = 0; i < spots.length; i++) {
    if (isSpotInViewportBounds(spots[i], bounds)) count += 1;
  }
  return count;
};

/**
 * Builds a deep link that opens Google Street View directly at a spot's coordinates.
 */
export const buildStreetViewPanoUrl = (lat: number, lng: number): string => {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return "";
  return `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${encodeURIComponent(
    `${lat},${lng}`,
  )}`;
};

/**
 * Resolves the highest-priority verified video URL on a SpotRecord for instant poster previews.
 */
export const resolveSpotPreviewVideo = (
  spot: SpotRecord,
): { url: string; label: string } | null => {
  if (spot.rulesUrl && isSafeHttpUrl(spot.rulesUrl)) {
    return { url: spot.rulesUrl, label: "Walkthrough" };
  }
  if (spot.firstClear?.videoUrl && isSafeHttpUrl(spot.firstClear.videoUrl)) {
    return { url: spot.firstClear.videoUrl, label: "First clear" };
  }
  if (Array.isArray(spot.clearers)) {
    for (const entry of spot.clearers) {
      if (entry.videoUrl && isSafeHttpUrl(entry.videoUrl)) {
        return { url: entry.videoUrl, label: "Verified clear" };
      }
    }
  }
  return null;
};

export interface SpotFootprintGeoJson {
  type: "FeatureCollection";
  features: Array<{
    type: "Feature";
    properties: {
      track: "speed" | "skill";
      lengthMeters: number;
    };
    geometry: {
      type: "Polygon";
      coordinates: Array<Array<[number, number]>>;
    };
  }>;
}

/**
 * Generates a geodesic circular footprint polygon sized from a spot's measured `lengthMeters`
 * for high-zoom (`>= 16`) street-level scouting without extra Mapbox requests.
 */
export const buildSpotFootprintGeoJson = (
  spot: Pick<SpotRecord, "lat" | "lng" | "track" | "lengthMeters"> | null,
  steps = 48,
): SpotFootprintGeoJson => {
  if (
    !spot ||
    !Number.isFinite(spot.lat) ||
    !Number.isFinite(spot.lng) ||
    typeof spot.lengthMeters !== "number" ||
    !Number.isFinite(spot.lengthMeters) ||
    spot.lengthMeters < 4
  ) {
    return { type: "FeatureCollection", features: [] };
  }

  const radiusMeters = Math.max(4, Math.min(120, spot.lengthMeters / 2));
  const earthRadiusMeters = 6378137;
  const latRad = (spot.lat * Math.PI) / 180;
  const cosLat = Math.max(0.01, Math.cos(latRad));
  const dLat = (radiusMeters / earthRadiusMeters) * (180 / Math.PI);
  const dLng = (radiusMeters / (earthRadiusMeters * cosLat)) * (180 / Math.PI);

  const ring: Array<[number, number]> = [];
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * 2 * Math.PI;
    ring.push([spot.lng + dLng * Math.cos(theta), spot.lat + dLat * Math.sin(theta)]);
  }

  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: {
          track: spot.track,
          lengthMeters: spot.lengthMeters,
        },
        geometry: {
          type: "Polygon",
          coordinates: [ring],
        },
      },
    ],
  };
};

// ---------------------------------------------------------------------------
// Zero-Cost GPU @2x Cluster Donut Rings (Speed/Skill Split & Pinned Progress)
// ---------------------------------------------------------------------------

const CLUSTER_RING_PREFIX_DISCIPLINE = "apw-cl-d:";
const CLUSTER_RING_PREFIX_PINNED = "apw-cl-p:";

const SPEED_RING_RGB: readonly [number, number, number] = [244, 121, 47]; // #f4792f
const SKILL_RING_RGB: readonly [number, number, number] = [59, 130, 246]; // #3b82f6
const EMERALD_RING_RGB: readonly [number, number, number] = [16, 185, 129]; // #10b981

const CLUSTER_BUCKET_GEOMETRY = [
  { logicalSize: 38, ringRadius: 13.75, ringThickness: 2.6 }, // point_count < 10 (circle r=13)
  { logicalSize: 44, ringRadius: 16.25, ringThickness: 2.8 }, // 10..34 (circle r=15.5)
  { logicalSize: 50, ringRadius: 18.75, ringThickness: 3.0 }, // 35..99 (circle r=18)
  { logicalSize: 56, ringRadius: 21.75, ringThickness: 3.1 }, // 100+ (circle r=21)
] as const;

export type ParsedClusterDonutId =
  | {
      mode: "discipline";
      isDarkSurface: boolean;
      sizeBucket: 0 | 1 | 2 | 3;
      speedStep: number; // 0..20
    }
  | {
      mode: "pinned";
      isDarkSurface: boolean;
      sizeBucket: 0 | 1 | 2 | 3;
      clearedStep: number; // 0..20
      targetFlag: 0 | 1 | 2; // 0: none, 1: speed target, 2: skill target
    };

export const buildApwClusterDonutExpression = (
  hasPinnedAthlete: boolean,
  isDarkSurface: boolean,
): ExpressionSpecification => {
  const surface = isDarkSurface ? "d" : "l";
  const bucketExpr: ExpressionSpecification = [
    "step",
    ["get", "point_count"],
    "0",
    10,
    "1",
    35,
    "2",
    100,
    "3",
  ];

  if (hasPinnedAthlete) {
    const clearedStepExpr: ExpressionSpecification = [
      "to-string",
      [
        "min",
        20,
        [
          "max",
          0,
          [
            "round",
            [
              "*",
              20,
              [
                "/",
                ["coalesce", ["get", "clearedCount"], 0],
                ["max", 1, ["coalesce", ["get", "point_count"], 1]],
              ],
            ],
          ],
        ],
      ],
    ];
    const targetFlagExpr: ExpressionSpecification = [
      "case",
      [">", ["coalesce", ["get", "speedTargetCount"], 0], 0],
      "1",
      [">", ["coalesce", ["get", "skillTargetCount"], 0], 0],
      "2",
      "0",
    ];
    return [
      "concat",
      `${CLUSTER_RING_PREFIX_PINNED}${surface}:`,
      bucketExpr,
      ":",
      clearedStepExpr,
      ":",
      targetFlagExpr,
    ];
  }

  const speedStepExpr: ExpressionSpecification = [
    "to-string",
    [
      "min",
      20,
      [
        "max",
        0,
        [
          "round",
          [
            "*",
            20,
            [
              "/",
              ["coalesce", ["get", "speedCount"], 0],
              [
                "max",
                1,
                [
                  "+",
                  ["coalesce", ["get", "speedCount"], 0],
                  ["coalesce", ["get", "skillCount"], 0],
                ],
              ],
            ],
          ],
        ],
      ],
    ],
  ];

  return [
    "concat",
    `${CLUSTER_RING_PREFIX_DISCIPLINE}${surface}:`,
    bucketExpr,
    ":",
    speedStepExpr,
  ];
};

export const parseApwClusterDonutId = (id: string): ParsedClusterDonutId | null => {
  if (id.startsWith(CLUSTER_RING_PREFIX_DISCIPLINE)) {
    const parts = id.slice(CLUSTER_RING_PREFIX_DISCIPLINE.length).split(":");
    if (parts.length !== 3) return null;
    const isDarkSurface = parts[0] === "d" ? true : parts[0] === "l" ? false : null;
    const bucket = Number(parts[1]);
    const speedStep = Number(parts[2]);
    if (
      isDarkSurface === null ||
      !Number.isInteger(bucket) ||
      bucket < 0 ||
      bucket > 3 ||
      !Number.isInteger(speedStep) ||
      speedStep < 0 ||
      speedStep > 20
    ) {
      return null;
    }
    return {
      mode: "discipline",
      isDarkSurface,
      sizeBucket: bucket as 0 | 1 | 2 | 3,
      speedStep,
    };
  }

  if (id.startsWith(CLUSTER_RING_PREFIX_PINNED)) {
    const parts = id.slice(CLUSTER_RING_PREFIX_PINNED.length).split(":");
    if (parts.length !== 4) return null;
    const isDarkSurface = parts[0] === "d" ? true : parts[0] === "l" ? false : null;
    const bucket = Number(parts[1]);
    const clearedStep = Number(parts[2]);
    const targetFlag = Number(parts[3]);
    if (
      isDarkSurface === null ||
      !Number.isInteger(bucket) ||
      bucket < 0 ||
      bucket > 3 ||
      !Number.isInteger(clearedStep) ||
      clearedStep < 0 ||
      clearedStep > 20 ||
      (targetFlag !== 0 && targetFlag !== 1 && targetFlag !== 2)
    ) {
      return null;
    }
    return {
      mode: "pinned",
      isDarkSurface,
      sizeBucket: bucket as 0 | 1 | 2 | 3,
      clearedStep,
      targetFlag: targetFlag as 0 | 1 | 2,
    };
  }

  return null;
};

export interface RenderedClusterSprite {
  width: number;
  height: number;
  data: Uint8Array;
}

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);

const blendPixelOver = (
  buf: Uint8Array,
  idx: number,
  r: number,
  g: number,
  b: number,
  alpha: number,
): void => {
  if (alpha <= 0.002) return;
  const srcA = clamp01(alpha);
  const dstA = buf[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;
  const dstR = buf[idx];
  const dstG = buf[idx + 1];
  const dstB = buf[idx + 2];
  buf[idx] = Math.round((r * srcA + dstR * dstA * (1 - srcA)) / outA);
  buf[idx + 1] = Math.round((g * srcA + dstG * dstA * (1 - srcA)) / outA);
  buf[idx + 2] = Math.round((b * srcA + dstB * dstA * (1 - srcA)) / outA);
  buf[idx + 3] = Math.round(outA * 255);
};

/**
 * Synthesizes an antialiased @2x Retina RGBA sprite for Mapbox `map.addImage(..., { pixelRatio: 2 })`
 * using analytical signed-distance-field (SDF) rasterization (no Canvas 2D arc seams; works in headless Node/Vitest).
 */
export const renderApwClusterDonutSprite = (id: string): RenderedClusterSprite | null => {
  const parsed = parseApwClusterDonutId(id);
  if (!parsed) return null;

  const geom = CLUSTER_BUCKET_GEOMETRY[parsed.sizeBucket];
  const scale = 2;
  const width = geom.logicalSize * scale;
  const height = geom.logicalSize * scale;
  const data = new Uint8Array(width * height * 4);

  const cx = width / 2;
  const cy = height / 2;
  const rMid = geom.ringRadius * scale;
  const halfThick = (geom.ringThickness * scale) / 2;
  const casingPad = 1.4;
  const casingRgb: readonly [number, number, number] = parsed.isDarkSurface
    ? [9, 9, 11]
    : [255, 255, 255];
  const trackRgb: readonly [number, number, number] = parsed.isDarkSurface
    ? [63, 63, 70]
    : [212, 212, 216];

  const TWO_PI = Math.PI * 2;
  const segments: Array<{
    start: number;
    end: number;
    rgb: readonly [number, number, number];
  }> = [];

  if (parsed.mode === "discipline") {
    if (parsed.speedStep >= 20) {
      segments.push({ start: 0, end: TWO_PI, rgb: SPEED_RING_RGB });
    } else if (parsed.speedStep <= 0) {
      segments.push({ start: 0, end: TWO_PI, rgb: SKILL_RING_RGB });
    } else {
      const gapHalfRad = Math.min(0.065, 0.9 / rMid);
      const speedSpan = (parsed.speedStep / 20) * TWO_PI;
      const s1 = gapHalfRad;
      const e1 = speedSpan - gapHalfRad;
      if (e1 > s1) segments.push({ start: s1, end: e1, rgb: SPEED_RING_RGB });
      const s2 = speedSpan + gapHalfRad;
      const e2 = TWO_PI - gapHalfRad;
      if (e2 > s2) segments.push({ start: s2, end: e2, rgb: SKILL_RING_RGB });
    }
  } else if (parsed.clearedStep >= 20) {
    segments.push({ start: 0, end: TWO_PI, rgb: EMERALD_RING_RGB });
  } else if (parsed.clearedStep > 0) {
    segments.push({
      start: 0,
      end: (parsed.clearedStep / 20) * TWO_PI,
      rgb: EMERALD_RING_RGB,
    });
  }

  const maxBound = rMid + halfThick + casingPad + 2;
  const minBound = Math.max(0, rMid - halfThick - casingPad - 2);
  const minPx = Math.max(0, Math.floor(cx - maxBound));
  const maxPx = Math.min(width - 1, Math.ceil(cx + maxBound));
  const minPy = Math.max(0, Math.floor(cy - maxBound));
  const maxPy = Math.min(height - 1, Math.ceil(cy + maxBound));

  for (let py = minPy; py <= maxPy; py++) {
    const dy = py + 0.5 - cy;
    for (let px = minPx; px <= maxPx; px++) {
      const dx = px + 0.5 - cx;
      const dist = Math.hypot(dx, dy);
      if (dist < minBound || dist > maxBound) continue;

      const ringSdf = Math.abs(dist - rMid) - halfThick;
      const casingSdf = ringSdf - casingPad;
      if (casingSdf >= 0.5) continue;

      const idx = (py * width + px) * 4;
      const casingAlpha = clamp01(0.5 - casingSdf) * (parsed.isDarkSurface ? 0.9 : 0.96);
      blendPixelOver(data, idx, casingRgb[0], casingRgb[1], casingRgb[2], casingAlpha);

      const ringAlpha = clamp01(0.5 - ringSdf);
      if (ringAlpha <= 0.002) continue;

      let angle = Math.atan2(dx, -dy);
      if (angle < 0) angle += TWO_PI;

      if (parsed.mode === "pinned") {
        blendPixelOver(data, idx, trackRgb[0], trackRgb[1], trackRgb[2], ringAlpha * 0.88);
      }

      for (const seg of segments) {
        if (angle >= seg.start && angle <= seg.end) {
          blendPixelOver(data, idx, seg.rgb[0], seg.rgb[1], seg.rgb[2], ringAlpha);
          break;
        }
      }
    }
  }

  // Pinned next-tier target beacon pip at ~1:30 (top-right edge of ring)
  if (parsed.mode === "pinned" && parsed.targetFlag !== 0) {
    const pipAngle = Math.PI / 4; // 45 deg clockwise from 12 o'clock
    const pipDist = rMid + halfThick * 0.35;
    const pipCx = cx + Math.sin(pipAngle) * pipDist;
    const pipCy = cy - Math.cos(pipAngle) * pipDist;
    const pipRadius = 3.2 * (scale / 2) * 1.25;
    const pipOuterRadius = pipRadius + 1.8;
    const pipRgb = parsed.targetFlag === 1 ? SPEED_RING_RGB : SKILL_RING_RGB;

    const pMinX = Math.max(0, Math.floor(pipCx - pipOuterRadius - 2));
    const pMaxX = Math.min(width - 1, Math.ceil(pipCx + pipOuterRadius + 2));
    const pMinY = Math.max(0, Math.floor(pipCy - pipOuterRadius - 2));
    const pMaxY = Math.min(height - 1, Math.ceil(pipCy + pipOuterRadius + 2));

    for (let py = pMinY; py <= pMaxY; py++) {
      for (let px = pMinX; px <= pMaxX; px++) {
        const d = Math.hypot(px + 0.5 - pipCx, py + 0.5 - pipCy);
        if (d > pipOuterRadius + 1) continue;
        const idx = (py * width + px) * 4;
        const haloAlpha = clamp01(0.5 - (d - pipOuterRadius));
        if (haloAlpha > 0.002) {
          blendPixelOver(data, idx, casingRgb[0], casingRgb[1], casingRgb[2], haloAlpha);
        }
        const dotAlpha = clamp01(0.5 - (d - pipRadius));
        if (dotAlpha > 0.002) {
          blendPixelOver(data, idx, pipRgb[0], pipRgb[1], pipRgb[2], dotAlpha);
        }
      }
    }
  }

  return { width, height, data };
};

export interface CircuitElevationStats {
  gainMeters: number;
  lossMeters: number;
  minMeters: number;
  maxMeters: number;
  sampledStops: number;
}

/**
 * Samples client-side Mapbox DEM terrain elevation across an ordered Session Circuit (`[lat, lng]` stops),
 * interpolating along each leg with a 1.5m noise deadband to filter flat-ground DEM jitter.
 */
export const computeCircuitTerrainStats = (
  coordsList: ReadonlyArray<readonly [number, number] | null | undefined>,
  queryElevation: (lngLat: [number, number]) => number | null | undefined,
  samplesPerLeg = 8,
): CircuitElevationStats | null => {
  const validStops: Array<[number, number]> = [];
  for (const c of coordsList) {
    if (
      Array.isArray(c) &&
      c.length === 2 &&
      Number.isFinite(c[0]) &&
      Number.isFinite(c[1])
    ) {
      validStops.push([c[0], c[1]]);
    }
  }
  if (validStops.length < 2) return null;

  const legSteps = Math.max(1, Math.min(20, Math.round(samplesPerLeg)));
  const elevations: number[] = [];
  let sampledStops = 0;

  for (let i = 0; i < validStops.length; i++) {
    const [latA, lngA] = validStops[i];
    const stopElev = queryElevation([lngA, latA]);
    if (typeof stopElev === "number" && Number.isFinite(stopElev)) {
      sampledStops += 1;
      elevations.push(stopElev);
    }
    if (i < validStops.length - 1) {
      const [latB, lngB] = validStops[i + 1];
      for (let s = 1; s < legSteps; s++) {
        const t = s / legSteps;
        const midLat = latA + (latB - latA) * t;
        const midLng = lngA + (lngB - lngA) * t;
        const midElev = queryElevation([midLng, midLat]);
        if (typeof midElev === "number" && Number.isFinite(midElev)) {
          elevations.push(midElev);
        }
      }
    }
  }

  if (sampledStops < 2 || elevations.length < 2) return null;

  const NOISE_DEADBAND_METERS = 1.5;
  let gain = 0;
  let loss = 0;
  let anchor = elevations[0];
  let minElev = elevations[0];
  let maxElev = elevations[0];

  for (let i = 1; i < elevations.length; i++) {
    const cur = elevations[i];
    if (cur < minElev) minElev = cur;
    if (cur > maxElev) maxElev = cur;
    const diff = cur - anchor;
    if (diff >= NOISE_DEADBAND_METERS) {
      gain += diff;
      anchor = cur;
    } else if (diff <= -NOISE_DEADBAND_METERS) {
      loss += -diff;
      anchor = cur;
    }
  }

  return {
    gainMeters: Math.max(0, Math.round(gain)),
    lossMeters: Math.max(0, Math.round(loss)),
    minMeters: Math.round(minElev) || 0,
    maxMeters: Math.round(maxElev) || 0,
    sampledStops,
  };
};


