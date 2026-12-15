import type { FogSpecification } from "mapbox-gl";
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
export const USER_LOCATION_SOURCE_ID = "apw-user-location";
export const CLUSTER_SHADOW_LAYER_ID = "apw-clusters-shadow";
export const CLUSTER_LAYER_ID = "apw-clusters";
export const CLUSTER_COUNT_LAYER_ID = "apw-cluster-count";
export const POINT_LAYER_ID = "apw-unclustered-point";
export const TARGET_RING_LAYER_ID = "apw-unclustered-target-ring";
export const STACK_RING_LAYER_ID = "apw-unclustered-stack-ring";
export const STACK_COUNT_LAYER_ID = "apw-unclustered-stack-count";
export const SPOT_LABEL_LAYER_ID = "apw-unclustered-label";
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


