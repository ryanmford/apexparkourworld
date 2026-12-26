import {
  HAS_VALID_MAPBOX_TOKEN,
  MAPBOX_TOKEN,
  haversineKm,
  type GeoCoords,
} from "../components/views/map/map-utils";
import {
  formatEntityFlags,
  normalizeForSearch,
  rankSearchMatch,
} from "./apw-utils";
import { isIsoDateArtifactOceanCoords } from "./snapshot-integrity";
import type { Athlete, SpotRecord } from "../types";

export interface ParsedCoordinates {
  lat: number;
  lng: number;
  formatted: string;
}

export interface PlaceSearchResult {
  id: string;
  name: string;
  placeName: string;
  lat: number;
  lng: number;
  city: string;
  state: string;
  country: string;
  formattedLocation: string;
}

export interface ClosestSpotMatch {
  spot: SpotRecord;
  meters: number;
}

export interface PersonSuggestion {
  key: string;
  name: string;
  flag?: string;
  subtitle: string;
  weight: number;
  searchKey: string;
}

export interface MapboxGeocodeFeature {
  id?: string;
  text?: string;
  place_name?: string;
  center?: [number, number];
  place_type?: string[];
  context?: Array<{ id?: string; text?: string }>;
}

function createAbortTimeoutSignal(timeoutMs: number): {
  signal: AbortSignal | undefined;
  clear: () => void;
} {
  if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
    return { signal: AbortSignal.timeout(timeoutMs), clear: () => {} };
  }
  if (typeof AbortController !== "undefined") {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    return {
      signal: controller.signal,
      clear: () => clearTimeout(timer),
    };
  }
  return { signal: undefined, clear: () => {} };
}

/**
 * Validates and normalizes a `lat, lng` coordinate string to 6 decimal places (~0.11m precision).
 */
export function parseAndFormatCoordinates(
  raw: string | null | undefined,
): ParsedCoordinates | null {
  if (!raw) return null;
  const cleaned = String(raw).trim();
  const match = cleaned.match(
    /^(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/,
  );
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180 ||
    (Math.abs(lat) < 1e-6 && Math.abs(lng) < 1e-6) ||
    isIsoDateArtifactOceanCoords(lat, lng)
  ) {
    return null;
  }
  return {
    lat,
    lng,
    formatted: `${lat.toFixed(6)}, ${lng.toFixed(6)}`,
  };
}

export function extractFirstUrlFromText(raw: string): string {
  const match = String(raw || "").match(/https?:\/\/[^\s"'<>]+/i);
  return match ? match[0].trim() : "";
}

/**
 * Extracts coordinates from an expanded Google Maps URL (`!3dLAT!4dLNG`, `?q=lat,lng`,
 * `ll=lat,lng`, or `@lat,lng`) or a direct `lat, lng` paste.
 */
export function extractCoordsFromMapsUrl(
  rawUrl: string | null | undefined,
): ParsedCoordinates | null {
  if (!rawUrl) return null;
  const s = String(rawUrl).trim();
  if (!s) return null;

  const direct = parseAndFormatCoordinates(s);
  if (direct) return direct;

  // Prefer exact pin coordinates (!3dLAT!4dLNG) over viewport center (@LAT,LNG)
  const bangMatches = Array.from(
    s.matchAll(/!3d(-?\d{1,2}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/g),
  );
  for (let i = bangMatches.length - 1; i >= 0; i--) {
    const match = bangMatches[i];
    const parsed = parseAndFormatCoordinates(`${match[1]}, ${match[2]}`);
    if (parsed) return parsed;
  }

  const candidateUrl = extractFirstUrlFromText(s) || s;
  try {
    const parsedUrl = new URL(candidateUrl);
    for (const key of ["q", "ll", "query", "destination", "center", "sll"]) {
      const val = parsedUrl.searchParams.get(key);
      if (val) {
        // Strip optional trailing place label e.g. `39.7392,-104.9903 (Civic Center)`
        const cleanVal = val.replace(/\([^)]*\)/g, "").trim();
        const parsed = parseAndFormatCoordinates(cleanVal);
        if (parsed) return parsed;
      }
    }
  } catch {
    // Fall through to @lat,lng pattern
  }

  const atMatch = s.match(/@(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/);
  if (atMatch) {
    return parseAndFormatCoordinates(`${atMatch[1]}, ${atMatch[2]}`);
  }

  return null;
}

export function formatSpotCityCountry(fields: {
  city?: string;
  state?: string;
  country?: string;
}): string {
  const city = (fields.city || "").trim();
  const state = (fields.state || "").trim();
  const country = (fields.country || "").trim();
  const isNorthAmericaWithState =
    Boolean(state) &&
    /^(united states|usa|us|canada)$/i.test(country);
  if (city && isNorthAmericaWithState && country) {
    return `${city}, ${state}, ${country}`;
  }
  return [city || state, country].filter(Boolean).join(", ");
}

/**
 * Extracts normalized `{ city, state, country, formatted }` from Mapbox Geocoding v5 features.
 * Prioritizes `place` over `locality` while preserving unincorporated town fallbacks.
 */
export function parseMapboxReverseFeatures(
  features: MapboxGeocodeFeature[],
): { city: string; state: string; country: string; formatted: string } | null {
  let placeCity = "";
  let localityCity = "";
  let districtCity = "";
  let neighborhoodCity = "";
  let state = "";
  let country = "";

  for (const f of features) {
    const types = f.place_type || [];
    if (!placeCity && types.includes("place") && f.text) placeCity = f.text;
    if (!localityCity && types.includes("locality") && f.text) localityCity = f.text;
    if (!districtCity && types.includes("district") && f.text) districtCity = f.text;
    if (!neighborhoodCity && types.includes("neighborhood") && f.text) neighborhoodCity = f.text;
    if (!state && types.includes("region") && f.text) state = f.text;
    if (!country && types.includes("country") && f.text) country = f.text;

    for (const ctx of f.context || []) {
      const cid = ctx.id || "";
      if (!placeCity && cid.startsWith("place.") && ctx.text) placeCity = ctx.text;
      if (!localityCity && cid.startsWith("locality.") && ctx.text) localityCity = ctx.text;
      if (!districtCity && cid.startsWith("district.") && ctx.text) districtCity = ctx.text;
      if (!neighborhoodCity && cid.startsWith("neighborhood.") && ctx.text) {
        neighborhoodCity = ctx.text;
      }
      if (!state && cid.startsWith("region.") && ctx.text) state = ctx.text;
      if (!country && cid.startsWith("country.") && ctx.text) country = ctx.text;
    }
  }

  const city = placeCity || localityCity || districtCity || neighborhoodCity;
  if (!city && !country) return null;
  const formatted = formatSpotCityCountry({ city, state, country });
  return { city, state, country, formatted };
}

export async function reverseGeocodeMapbox(
  lat: number,
  lng: number,
  externalSignal?: AbortSignal,
): Promise<{
  city: string;
  state: string;
  country: string;
  formatted: string;
} | null> {
  if (
    !HAS_VALID_MAPBOX_TOKEN ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }
  const timeout = createAbortTimeoutSignal(6000);
  try {
    // Mapbox Geocoding v5 returns HTTP 422 if `limit` is combined with multiple `types`.
    const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${lng.toFixed(6)},${lat.toFixed(6)}.json?types=place,locality,region,country&language=en&access_token=${encodeURIComponent(MAPBOX_TOKEN)}`;
    const resp = await fetch(url, { signal: externalSignal ?? timeout.signal });
    if (!resp.ok) return null;
    const json = (await resp.json()) as { features?: MapboxGeocodeFeature[] };
    return parseMapboxReverseFeatures(json.features || []);
  } catch {
    return null;
  } finally {
    timeout.clear();
  }
}

export async function forwardGeocodeMapbox(
  query: string,
  proximity?: GeoCoords | null,
  externalSignal?: AbortSignal,
): Promise<PlaceSearchResult[]> {
  const clean = query.trim();
  if (clean.length < 2 || !HAS_VALID_MAPBOX_TOKEN) return [];
  const timeout = createAbortTimeoutSignal(6000);
  try {
    const proxParam =
      proximity && Number.isFinite(proximity.lat) && Number.isFinite(proximity.lng)
        ? `&proximity=${proximity.lng.toFixed(4)},${proximity.lat.toFixed(4)}`
        : "";
    const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(clean)}.json?limit=5&types=poi,address,neighborhood,locality,place&language=en${proxParam}&access_token=${encodeURIComponent(MAPBOX_TOKEN)}`;
    const resp = await fetch(url, {
      signal: externalSignal ?? timeout.signal,
    });
    if (!resp.ok) return [];
    const json = (await resp.json()) as { features?: MapboxGeocodeFeature[] };
    const out: PlaceSearchResult[] = [];
    for (const f of json.features || []) {
      if (!f.center || f.center.length < 2) continue;
      const [lng, lat] = f.center;
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const parsed = parseMapboxReverseFeatures([f]);
      out.push({
        id: f.id || `${lat},${lng}`,
        name: f.text || f.place_name || clean,
        placeName: f.place_name || f.text || clean,
        lat,
        lng,
        city: parsed?.city || "",
        state: parsed?.state || "",
        country: parsed?.country || "",
        formattedLocation: parsed?.formatted || "",
      });
    }
    return out;
  } catch {
    return [];
  } finally {
    timeout.clear();
  }
}

/**
 * Detects whether a candidate spot pin falls within `thresholdMeters` (default 25m)
 * of any already-verified Speed Course or Skill Challenge on the APW map.
 */
export function findClosestSpotWithinMeters(
  lat: number,
  lng: number,
  spots: ReadonlyArray<SpotRecord>,
  thresholdMeters = 25,
): ClosestSpotMatch | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || spots.length === 0) {
    return null;
  }
  const candidate: GeoCoords = { lat, lng };
  let best: ClosestSpotMatch | null = null;
  for (const spot of spots) {
    if (!Number.isFinite(spot.lat) || !Number.isFinite(spot.lng)) continue;
    const meters = Math.round(haversineKm(candidate, { lat: spot.lat, lng: spot.lng }) * 1000);
    if (meters <= thresholdMeters && (!best || meters < best.meters)) {
      best = { spot, meters };
    }
  }
  return best;
}

export function buildAthletePersonSuggestions(
  athletes: ReadonlyArray<Athlete>,
): PersonSuggestion[] {
  const suggestions: PersonSuggestion[] = [];
  const seen = new Set<string>();
  for (const athlete of athletes) {
    const name = athlete.name?.trim();
    if (!name) continue;
    const key = normalizeForSearch(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);

    const sets = athlete.setterStats?.totalSets ?? 0;
    const runs = athlete.totalRuns ?? 0;
    const flags = athlete.flag ? formatEntityFlags(athlete.flag) : "";
    const subtitle =
      sets > 0
        ? `${sets} ${sets === 1 ? "set" : "sets"}`
        : runs > 0
          ? `${runs} ${runs === 1 ? "run" : "runs"}`
          : athlete.coaching
            ? "Coach"
            : "Player";

    suggestions.push({
      key,
      name,
      flag: flags && flags !== "🏳️" ? flags : undefined,
      subtitle,
      weight: sets * 5 + runs,
      searchKey: normalizeForSearch(
        `${name} ${athlete.hometown || ""} ${athlete.homeCountry || ""}`,
      ),
    });
  }
  return suggestions;
}

export function filterPersonSuggestions(
  people: ReadonlyArray<PersonSuggestion>,
  activeToken: string,
  excludeNames: ReadonlyArray<string> = [],
  limit = 5,
): PersonSuggestion[] {
  const q = normalizeForSearch(activeToken);
  if (q.length < 2) return [];

  const excludedKeys = new Set(
    excludeNames.map((n) => normalizeForSearch(n)).filter(Boolean),
  );

  return people
    .filter((p) => !excludedKeys.has(p.key) && p.searchKey.includes(q))
    .sort((a, b) => {
      const rel = rankSearchMatch(a.name, q) - rankSearchMatch(b.name, q);
      if (rel !== 0) return rel;
      return b.weight - a.weight || a.name.localeCompare(b.name);
    })
    .slice(0, limit);
}
