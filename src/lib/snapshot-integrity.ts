import { isSafeHttpUrl } from "./video-embeds.ts";
import type { ComputedAPWState } from "../types.ts";

export interface SnapshotIntegrityStats {
  athletes: number;
  spots: number;
  unmappedCourses: number;
  checkedUrls: number;
  orphanSetterRefs: number;
  orphanClearerRefs: number;
}

export interface SnapshotIntegrityReport {
  ok: boolean;
  errors: string[];
  warnings: string[];
  stats: SnapshotIntegrityStats;
}

/**
 * Detects integer `(-MM, -DD)` coordinate pairs (`lat ∈ [-12, -1]`, `lng ∈ [-31, -1]`)
 * produced when naive regexes parse QuickTime `com.apple.quicktime.creationdate` ISO-8601
 * `YYYY-MM-DD` strings (e.g. `2025-12-23` -> `-12, -23`) as open South Atlantic Ocean GPS coordinates.
 */
export function isIsoDateArtifactOceanCoords(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Number.isInteger(lat) &&
    Number.isInteger(lng) &&
    lat <= -1 &&
    lat >= -12 &&
    lng <= -1 &&
    lng >= -31
  );
}

function isValidSpotCoord(lat: number, lng: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  // Reject Null Island (0, 0) placeholder coordinates
  if (Math.abs(lat) < 1e-6 && Math.abs(lng) < 1e-6) return false;
  // Reject QuickTime ISO-8601 (-MM, -DD) South Atlantic Ocean false positives
  if (isIsoDateArtifactOceanCoords(lat, lng)) return false;
  return true;
}

const COORD_PLACEHOLDER_RE = /^(?:tbd|unknown|none|n\/a|\?|-+|—+)$/i;

function parseDmsComponent(
  deg: string,
  min: string,
  sec: string,
  hemi: string,
): number | null {
  const d = Number(deg);
  const m = Number(min || 0);
  const s = Number(sec || 0);
  if (!Number.isFinite(d) || !Number.isFinite(m) || !Number.isFinite(s) || m >= 60 || s >= 60) {
    return null;
  }
  const abs = Math.abs(d) + m / 60 + s / 3600;
  const dir = hemi.toUpperCase();
  const sign = dir === "S" || dir === "W" || d < 0 ? -1 : 1;
  return sign * abs;
}

/**
 * Canonical coordinate parser shared across server/worker sheet ingestion (`apw-compute.ts`)
 * and client `/submit` spot verification (`submit-geo.ts`). Accepts standard decimal,
 * parenthesized decimal, hemisphere-annotated decimal, and DMS coordinates while rejecting
 * Null Island `(0, 0)` and QuickTime ISO-8601 `(-MM, -DD)` South Atlantic Ocean artifacts.
 */
export function parseGeoCoordinates(
  raw: string | null | undefined,
): { lat: number; lng: number } | null {
  if (!raw) return null;
  const trimmed = String(raw).trim().replace(/^\(\s*|\s*\)$/g, "").trim();
  if (!trimmed || COORD_PLACEHOLDER_RE.test(trimmed)) return null;

  // 1. Standard decimal or hemisphere-annotated decimal: "39.7392, -104.9903" or "39.7392° N, 104.9903° W"
  const decMatch = trimmed.match(
    /^([+-]?\d+(?:\.\d+)?)\s*°?\s*([NS])?\s*[,;\s]\s*([+-]?\d+(?:\.\d+)?)\s*°?\s*([EW])?$/i,
  );
  if (decMatch) {
    let lat = Number(decMatch[1]);
    let lng = Number(decMatch[3]);
    if (decMatch[2]) {
      lat = decMatch[2].toUpperCase() === "S" ? -Math.abs(lat) : Math.abs(lat);
    }
    if (decMatch[4]) {
      lng = decMatch[4].toUpperCase() === "W" ? -Math.abs(lng) : Math.abs(lng);
    }
    if (isValidSpotCoord(lat, lng)) {
      return { lat, lng };
    }
  }

  // 2. Degrees-Minutes-Seconds (DMS): 39°44'21.1"N 104°59'25.1"W
  const dmsMatch = trimmed.match(
    /^(\d{1,2})\s*°\s*(\d{1,2})\s*['′]\s*(\d{1,2}(?:\.\d+)?)\s*(?:["″]|'')?\s*([NS])\s*[,;\s]+\s*(\d{1,3})\s*°\s*(\d{1,2})\s*['′]\s*(\d{1,2}(?:\.\d+)?)\s*(?:["″]|'')?\s*([EW])$/i,
  );
  if (dmsMatch) {
    const lat = parseDmsComponent(dmsMatch[1], dmsMatch[2], dmsMatch[3], dmsMatch[4]);
    const lng = parseDmsComponent(dmsMatch[5], dmsMatch[6], dmsMatch[7], dmsMatch[8]);
    if (lat !== null && lng !== null && isValidSpotCoord(lat, lng)) {
      return { lat, lng };
    }
  }

  return null;
}

export function extractFirstUrlFromText(raw: string): string {
  const match = String(raw || "").match(/https?:\/\/[^\s"'<>]+/i);
  return match ? match[0].trim() : "";
}

/**
 * Canonical Google Maps URL coordinate extractor shared across server/worker sheet ingestion
 * and client `/submit` pasting. Walks `!3dLAT!4dLNG` pin pairs backward (resolving multi-stop
 * destination pins past leading route pins and `!3d0!4d0` placeholders), inspects query params
 * (`q`, `ll`, `query`, `destination`, `center`, `sll`) stripping trailing `(Place Label)` text,
 * and falls back to `@lat,lng` viewport coordinates.
 */
export function extractGeoCoordsFromMapsUrl(
  rawUrl: string | null | undefined,
): { lat: number; lng: number } | null {
  if (!rawUrl) return null;
  const s = String(rawUrl).trim();
  if (!s) return null;

  const direct = parseGeoCoordinates(s);
  if (direct) return direct;

  let decoded: string;
  try {
    decoded = decodeURIComponent(s);
  } catch {
    decoded = s;
  }

  // 1. Prefer exact pin coordinates (!3dLAT!4dLNG) walking backward past leading route pins & !3d0!4d0
  const bangMatches = Array.from(
    decoded.matchAll(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/g),
  );
  for (let i = bangMatches.length - 1; i >= 0; i--) {
    const match = bangMatches[i];
    const parsed = parseGeoCoordinates(`${match[1]}, ${match[2]}`);
    if (parsed) return parsed;
  }

  // 2. Query parameters (?q=lat,lng, ll=, query=, destination=, center=, sll=) with optional (Place Label)
  const candidateUrl = extractFirstUrlFromText(s) || s;
  try {
    const parsedUrl = new URL(candidateUrl);
    for (const key of ["q", "ll", "query", "destination", "center", "sll"]) {
      const val = parsedUrl.searchParams.get(key);
      if (val) {
        const cleanVal = val.replace(/\([^)]*\)/g, "").trim();
        const parsed = parseGeoCoordinates(cleanVal);
        if (parsed) return parsed;
      }
    }
  } catch {
    // Fall through to @lat,lng pattern
  }

  // 3. Viewport center (@LAT,LNG) fallback
  const atMatch = decoded.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,|\/|$)/);
  if (atMatch) {
    return parseGeoCoordinates(`${atMatch[1]}, ${atMatch[2]}`);
  }

  return null;
}

function isValidNonNegativeInt(n: number): boolean {
  return Number.isFinite(n) && n >= 0;
}

/**
 * Pure build-time and test-time integrity audit over a computed APW state.
 * - `errors`: hard structural violations that would corrupt prerendered files,
 *   map coordinates, or link safety (blocks static deployment).
 * - `warnings`: non-fatal spreadsheet drift (orphan setter/clearer refs, missing
 *   city/country metadata, duplicate city+track spot names).
 */
export function auditSnapshotIntegrity(state: ComputedAPWState): SnapshotIntegrityReport {
  const errors: string[] = [];
  const warnings: string[] = [];

  let checkedUrls = 0;
  let orphanSetterRefs = 0;
  let orphanClearerRefs = 0;

  const checkUrl = (raw: string | undefined, context: string) => {
    if (!raw) return;
    const trimmed = raw.trim();
    if (!trimmed) return;
    checkedUrls += 1;
    const preview = trimmed.slice(0, 80);
    if (!isSafeHttpUrl(trimmed)) {
      errors.push(`Unsafe non-HTTP(S) URL at ${context}: ${preview}`);
    }
  };

  if (state.allAthletes.length === 0) {
    errors.push("Snapshot contains 0 athletes.");
  }
  if (state.spots.length === 0) {
    errors.push("Snapshot contains 0 mapped spots.");
  }
  if (!Number.isFinite(state.kpiStats.totalRuns) || state.kpiStats.totalRuns <= 0) {
    errors.push(`Invalid kpiStats.totalRuns: ${String(state.kpiStats.totalRuns)}`);
  }

  const athleteBySlug = new Map<string, string>();
  for (const athlete of state.allAthletes) {
    const slug = (athlete.slug || "").trim();
    if (!slug) {
      errors.push(`Athlete "${athlete.name || athlete.id}" has an empty slug.`);
      continue;
    }
    if (slug.includes("/") || slug.includes("\\") || slug.includes("..")) {
      errors.push(`Athlete "${athlete.name}" has path-unsafe slug "${slug}".`);
    }
    const prior = athleteBySlug.get(slug);
    if (prior) {
      errors.push(`Duplicate athlete slug "${slug}" shared by "${prior}" and "${athlete.name}".`);
    } else {
      athleteBySlug.set(slug, athlete.name);
    }

    if (
      !isValidNonNegativeInt(athlete.totalRuns) ||
      !isValidNonNegativeInt(athlete.speedRuns) ||
      !isValidNonNegativeInt(athlete.skillRuns) ||
      !isValidNonNegativeInt(athlete.freeRuns)
    ) {
      errors.push(`Athlete "${athlete.slug}" has invalid negative or non-finite run counts.`);
    }

    if (athlete.featuredClip?.videoUrl) {
      checkUrl(athlete.featuredClip.videoUrl, `athlete:${slug}:featuredClip`);
    }
    for (const run of athlete.runs || []) {
      checkUrl(run.videoUrl, `athlete:${slug}:run:${run.id}`);
    }
    for (const assignment of athlete.foundations?.assignments || []) {
      checkUrl(assignment.videoUrl, `athlete:${slug}:foundations:#${assignment.number}`);
    }
    for (const sc of athlete.setterCourses || []) {
      checkUrl(sc.rulesUrl, `athlete:${slug}:setterCourse:${sc.spotId}:rules`);
      checkUrl(sc.googleMapsUrl, `athlete:${slug}:setterCourse:${sc.spotId}:maps`);
    }
  }

  const seenSpotIds = new Set<string>();
  const seenSpotSlugs = new Map<string, string>();
  const seenTrackCityName = new Map<string, string>();

  for (const spot of state.spots) {
    const id = (spot.id || "").trim();
    const slug = (spot.slug || "").trim();
    if (!id) {
      errors.push(`Spot "${spot.name}" has an empty id.`);
    } else if (seenSpotIds.has(id)) {
      errors.push(`Duplicate spot id "${id}" ("${spot.name}").`);
    } else {
      seenSpotIds.add(id);
    }

    if (!slug) {
      errors.push(`Spot "${spot.name}" (${id}) has an empty slug.`);
    } else if (slug.includes("/") || slug.includes("\\") || slug.includes("..")) {
      errors.push(`Spot "${spot.name}" has path-unsafe slug "${slug}".`);
    } else {
      const priorSpot = seenSpotSlugs.get(slug);
      if (priorSpot) {
        errors.push(`Duplicate spot slug "${slug}" shared by "${priorSpot}" and "${spot.name}".`);
      } else {
        seenSpotSlugs.set(slug, spot.name);
      }
    }

    if (isIsoDateArtifactOceanCoords(spot.lat, spot.lng)) {
      errors.push(
        `Spot "${spot.name}" (${slug || id}) has QuickTime ISO-date ocean artifact coordinates (${String(spot.lat)}, ${String(spot.lng)}).`,
      );
    } else if (!isValidSpotCoord(spot.lat, spot.lng)) {
      errors.push(
        `Spot "${spot.name}" (${slug || id}) has invalid GPS coordinates (${String(spot.lat)}, ${String(spot.lng)}).`,
      );
    }

    if (!spot.city?.trim() || !spot.country?.trim()) {
      warnings.push(`Spot "${spot.name}" (${slug || id}) is missing city or country metadata.`);
    }

    const dedupeKey = `${spot.track}|${(spot.city || "").trim().toLowerCase()}|${(spot.name || "").trim().toLowerCase()}`;
    const priorSameName = seenTrackCityName.get(dedupeKey);
    if (priorSameName) {
      warnings.push(
        `Duplicate ${spot.track} spot name "${spot.name}" in ${spot.city || "unknown city"} (${priorSameName} & ${slug || id}).`,
      );
    } else {
      seenTrackCityName.set(dedupeKey, slug || id);
    }

    checkUrl(spot.rulesUrl, `spot:${slug || id}:rulesUrl`);
    checkUrl(spot.googleMapsUrl, `spot:${slug || id}:googleMapsUrl`);
    checkUrl(spot.firstClear?.videoUrl, `spot:${slug || id}:firstClear`);

    for (const setterSlug of [...(spot.leadSlugs || []), ...(spot.assistSlugs || [])]) {
      if (setterSlug && !athleteBySlug.has(setterSlug)) {
        orphanSetterRefs += 1;
        warnings.push(`Spot "${spot.name}" references unknown setter slug "${setterSlug}".`);
      }
    }

    if (spot.firstClear?.athleteSlug && !athleteBySlug.has(spot.firstClear.athleteSlug)) {
      orphanClearerRefs += 1;
      warnings.push(
        `Spot "${spot.name}" firstClear references unknown athlete slug "${spot.firstClear.athleteSlug}".`,
      );
    }

    for (const clearer of spot.clearers || []) {
      checkUrl(clearer.videoUrl, `spot:${slug || id}:clearer:${clearer.slug}`);
      if (clearer.slug && !athleteBySlug.has(clearer.slug)) {
        orphanClearerRefs += 1;
        warnings.push(`Spot "${spot.name}" references unknown clearer slug "${clearer.slug}".`);
      }
    }
  }

  for (const event of state.recentEvents || []) {
    checkUrl(event.videoUrl, `ticker:${event.id}`);
  }

  for (const item of state.foundationsCatalog || []) {
    checkUrl(item.sampleVideoUrl, `foundationsCatalog:#${item.number}`);
  }

  const unmappedCourses = state.unmappedCourses?.length ?? 0;

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: {
      athletes: state.allAthletes.length,
      spots: state.spots.length,
      unmappedCourses,
      checkedUrls,
      orphanSetterRefs,
      orphanClearerRefs,
    },
  };
}

export function formatIntegritySummary(report: SnapshotIntegrityReport): string {
  const { stats, errors, warnings } = report;
  return [
    `Snapshot integrity: ${report.ok ? "PASS" : "FAIL"}`,
    `(${stats.athletes} athletes, ${stats.spots} spots, ${stats.unmappedCourses} unmapped, ${stats.checkedUrls} URLs checked`,
    `${errors.length} errors, ${warnings.length} warnings)`,
  ].join(" ");
}
