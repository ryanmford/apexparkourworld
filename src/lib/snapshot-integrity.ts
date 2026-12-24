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
