import type { SpotRecord } from "../types.ts";

export const MAX_WALKING_ROUTE_STOPS = 10;

/**
 * Builds a multi-stop Google Maps walking route URL for up to 10 queued spots.
 */
export function buildSessionWalkingRouteUrl(
  spots: Array<Pick<SpotRecord, "lat" | "lng">>,
  origin?: { lat: number; lng: number } | null,
): string | null {
  const valid = spots
    .filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lng))
    .slice(0, MAX_WALKING_ROUTE_STOPS);
  if (valid.length === 0) return null;

  const fmt = (pt: { lat: number; lng: number }) =>
    `${Number(pt.lat.toFixed(6))},${Number(pt.lng.toFixed(6))}`;
  const hasOrigin = Boolean(
    origin && Number.isFinite(origin.lat) && Number.isFinite(origin.lng),
  );

  const params = new URLSearchParams({ api: "1", travelmode: "walking" });

  if (valid.length === 1) {
    if (hasOrigin && origin) {
      params.set("origin", fmt(origin));
    }
    params.set("destination", fmt(valid[0]));
    return `https://www.google.com/maps/dir/?${params.toString()}`;
  }

  if (hasOrigin && origin) {
    params.set("origin", fmt(origin));
    params.set("destination", fmt(valid[valid.length - 1]));
    const waypoints = valid.slice(0, -1).map(fmt);
    if (waypoints.length > 0) {
      params.set("waypoints", waypoints.join("|"));
    }
    return `https://www.google.com/maps/dir/?${params.toString()}`;
  }

  params.set("origin", fmt(valid[0]));
  params.set("destination", fmt(valid[valid.length - 1]));
  const middle = valid.slice(1, -1).map(fmt);
  if (middle.length > 0) {
    params.set("waypoints", middle.join("|"));
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}
