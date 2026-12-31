import Papa from "papaparse";
import type {
  Athlete,
  AthleteFeaturedClip,
  AuditMilestone,
  BeginnerCurriculum,
  ComputedAPWState,
  CurriculumAssignment,
  FoundationsCatalogItem,
  KpiStats,
  SetterCourseLog,
  SetterCourseMeta,
  SpotClearerEntry,
  SpotFirstClear,
  SpotRecord,
  TickerEvent,
  Track,
  TrendPoint,
} from "../types.ts";
import { isIsoDateArtifactOceanCoords } from "./snapshot-integrity.ts";
import {
  buildCoachSearchKey,
  buildSetterSearchKey,
  calculateLevel,
  canonicalizeCountryName,
  cleanFoundationsAssignmentTitle,
  computeActivityStreaks,
  createSlug,
  derivePlayerAndCoachLists,
  doesRunMatchSpot,
  formatEntityFlags,
  FOUNDATIONS_REQUIRED_CLIPS,
  getCollidingSpotNameKeys,
  isAthleteDetailsHydrated,
  isSafeHttpUrl,
  normalizeForSearch,
  normalizeInstagramHandle,
  normalizeSpotKey,
  resolveCountryEntities,
  resolveCountryFlag,
  resolveVideoEmbed,
} from "./apw-utils.ts";

export interface FeedIntegrityResult {
  ok: boolean;
  reason?: string;
}

/**
 * Verifies that critical upstream Google Sheets feeds produced a non-degraded dataset
 * before accepting a cold-boot server snapshot or publishing a static prerender build.
 */
export function validateMinimumFeedIntegrity(
  payload: RawAPWPayloads,
  state: ComputedAPWState,
): FeedIntegrityResult {
  const failed = new Set(payload.failedFeeds || []);
  const criticalFailed = [
    "speedCourses",
    "skillCourses",
    "speedLiveFeed",
    "skillLiveFeed",
    "freeLiveFeed",
    "styleLiveFeed",
    "coaches",
  ].filter((feed) => failed.has(feed));

  if (criticalFailed.length > 0) {
    return {
      ok: false,
      reason: `critical feeds failed (${criticalFailed.join(", ")})`,
    };
  }
  if (state.allAthletes.length === 0) {
    return { ok: false, reason: "0 athletes parsed" };
  }
  if (state.kpiStats.totalSpeedRuns === 0) {
    return { ok: false, reason: "0 speed runs parsed" };
  }
  if (state.kpiStats.totalSkillRuns === 0) {
    return { ok: false, reason: "0 skill runs parsed" };
  }
  if (state.coaches.length === 0) {
    return { ok: false, reason: "0 coaches parsed" };
  }
  const hasCourseSheetData = Boolean(
    payload.speedCoursesCsv.trim() || payload.skillCoursesCsv.trim(),
  );
  if (hasCourseSheetData) {
    if (state.kpiStats.totalSpots === 0) {
      return { ok: false, reason: "0 spots parsed from non-empty course sheets" };
    }
    const courseHeaders = [payload.speedCoursesCsv, payload.skillCoursesCsv]
      .filter((csv) => csv.trim().length > 0)
      .map((csv) =>
        findHeaderRow(parseCsvRows(csv), [["course", "challenge"], ["city", "country"]]),
      )
      .filter((header): header is NonNullable<typeof header> => Boolean(header));
    const mentionsCoords = courseHeaders.some(
      (header) => header.getCol(["coordinates", "coords", "lat, lng", "lat/lng"]) >= 0,
    );
    if (mentionsCoords && state.spots.length === 0) {
      return { ok: false, reason: "0 mappable GPS spots parsed from course sheets" };
    }
    const mentionsSetters = courseHeaders.some(
      (header) =>
        header.getCol(["leads", "lead", "lead setter", "lead setters"]) >= 0 ||
        header.getCol([
          "assistants",
          "assistant",
          "assists",
          "assistant setter",
          "assistant setters",
        ]) >= 0,
    );
    if (mentionsSetters && state.setters.length === 0) {
      return { ok: false, reason: "0 setters parsed from course sheets" };
    }
  }
  return { ok: true };
}

export interface SnapshotContinuityBaseline {
  allAthletes?: Array<{ coaching?: unknown; setterStats?: { totalSets?: number } }>;
  coaches?: unknown[];
  setters?: unknown[];
  spots?: unknown[];
  kpiStats?: Partial<KpiStats>;
}

/**
 * Compares a freshly computed APW state against a previously healthy baseline snapshot and fails
 * when any critical dimension drops by more than 50% (protecting hourly CI prerender deploys and
 * server caches against partial upstream Google Sheets outages or accidental sheet wipes).
 */
export function validateSnapshotContinuity(
  prev: SnapshotContinuityBaseline | null | undefined,
  next: ComputedAPWState,
): FeedIntegrityResult {
  if (!prev || !prev.kpiStats) return { ok: true };

  const prevAthletes = Array.isArray(prev.allAthletes)
    ? prev.allAthletes.length
    : prev.kpiStats.totalPlayers ?? 0;
  const nextAthletes = next.allAthletes.length;

  const prevRuns = prev.kpiStats.totalRuns ?? 0;
  const nextRuns = next.kpiStats.totalRuns;

  const prevSpeed = prev.kpiStats.totalSpeedRuns ?? 0;
  const nextSpeed = next.kpiStats.totalSpeedRuns;

  const prevSkill = prev.kpiStats.totalSkillRuns ?? 0;
  const nextSkill = next.kpiStats.totalSkillRuns;

  const prevFree = prev.kpiStats.totalFreeRuns ?? 0;
  const nextFree = next.kpiStats.totalFreeRuns;

  const prevCoaches = Array.isArray(prev.coaches)
    ? prev.coaches.length
    : Array.isArray(prev.allAthletes)
      ? prev.allAthletes.filter((a) => Boolean(a.coaching)).length
      : prev.kpiStats.totalCoaches ?? 0;
  const nextCoaches = next.coaches.length;

  const prevSpots = Array.isArray(prev.spots)
    ? prev.spots.length
    : prev.kpiStats.mappedSpots ?? prev.kpiStats.totalSpots ?? 0;
  const nextSpots = next.spots.length;

  const prevSetters = Array.isArray(prev.setters)
    ? prev.setters.length
    : Array.isArray(prev.allAthletes)
      ? prev.allAthletes.filter((a) => (a.setterStats?.totalSets ?? 0) > 0).length
      : prev.kpiStats.totalSetters ?? 0;
  const nextSetters = next.setters.length;

  const reasons: string[] = [];
  if (nextAthletes === 0 || (prevAthletes >= 10 && nextAthletes < Math.floor(prevAthletes * 0.5))) {
    reasons.push(`athletes dropped from ${prevAthletes} to ${nextAthletes}`);
  }
  if (prevRuns >= 20 && nextRuns < Math.floor(prevRuns * 0.5)) {
    reasons.push(`runs dropped from ${prevRuns} to ${nextRuns}`);
  }
  if (prevSpeed >= 20 && nextSpeed < Math.floor(prevSpeed * 0.5)) {
    reasons.push(`speed runs dropped from ${prevSpeed} to ${nextSpeed}`);
  }
  if (prevSkill >= 10 && nextSkill < Math.floor(prevSkill * 0.5)) {
    reasons.push(`skill runs dropped from ${prevSkill} to ${nextSkill}`);
  }
  if (prevFree >= 10 && nextFree < Math.floor(prevFree * 0.5)) {
    reasons.push(`free runs dropped from ${prevFree} to ${nextFree}`);
  }
  if (prevCoaches >= 5 && nextCoaches < Math.floor(prevCoaches * 0.5)) {
    reasons.push(`coaches dropped from ${prevCoaches} to ${nextCoaches}`);
  }
  if (prevSpots >= 20 && nextSpots < Math.floor(prevSpots * 0.5)) {
    reasons.push(`mapped spots dropped from ${prevSpots} to ${nextSpots}`);
  }
  if (prevSetters >= 10 && nextSetters < Math.floor(prevSetters * 0.5)) {
    reasons.push(`setters dropped from ${prevSetters} to ${nextSetters}`);
  }

  if (reasons.length > 0) {
    return {
      ok: false,
      reason: `>50% upstream drop detected (${reasons.join("; ")})`,
    };
  }
  return { ok: true };
}

export interface RawAPWPayloads {
  speedCoursesCsv: string;
  speedRankingsMCsv: string;
  speedRankingsFCsv: string;
  speedLiveFeedCsv: string;
  skillCoursesCsv: string;
  skillRankingsMCsv: string;
  skillRankingsFCsv: string;
  skillLiveFeedCsv: string;
  freeLiveFeedCsv?: string;
  /** @deprecated Legacy alias accepted for backward-compatible test/caller payloads. */
  styleLiveFeedCsv?: string;
  coachesCsv: string;
  memberTabs: Array<{ name: string; csv: string }>;
  failedFeeds?: string[];
  failedMemberTabs?: string[];
}

const parseCsvRows = (csvText: string): string[][] => {
  if (!csvText || !csvText.trim()) return [];
  const parsed = Papa.parse<string[]>(csvText, {
    header: false,
    skipEmptyLines: true,
  });
  return Array.isArray(parsed.data) ? parsed.data : [];
};

const normalizeHeader = (value: string | undefined) => (value || "").trim().toLowerCase();

const findHeaderRow = (rows: string[][], requiredAnySets: string[][]) => {
  const maxScan = Math.min(rows.length, 15);
  for (let i = 0; i < maxScan; i++) {
    const normalized = (rows[i] || []).map(normalizeHeader);
    const matchesAll = requiredAnySets.every((candidates) =>
      candidates.some((candidate) => normalized.includes(candidate)),
    );
    if (matchesAll) {
      return {
        headerIdx: i,
        normalizedHeaders: normalized,
        getCol: (candidates: string[]) => {
          for (const candidate of candidates) {
            const idx = normalized.indexOf(candidate);
            if (idx !== -1) return idx;
          }
          return -1;
        },
      };
    }
  }
  return null;
};

const getCell = (row: string[] | undefined, idx: number) =>
  idx >= 0 && row && row[idx] !== undefined ? String(row[idx]).trim() : "";

const parsePercentPoints = (raw: string): number => {
  const cleaned = raw.replace(/%/g, "").trim();
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.min(100, Math.round(value));
};

const isPlaceholderValue = (val: string): boolean => {
  const lower = val.trim().toLowerCase();
  return (
    !lower ||
    lower === "add link here" ||
    lower === "add date here" ||
    lower === "—" ||
    lower === "-" ||
    lower === "n/a"
  );
};

const extractSafeHttpUrl = (raw: string): string | undefined => {
  const trimmed = raw.trim();
  if (isPlaceholderValue(trimmed)) return undefined;
  const match = trimmed.match(/https?:\/\/\S+/i);
  if (!match) return undefined;
  let candidate = match[0].replace(/[,.;]+$/, "");
  while (candidate.endsWith(")")) {
    const opens = (candidate.match(/\(/g) || []).length;
    const closes = (candidate.match(/\)/g) || []).length;
    if (closes > opens) {
      candidate = candidate.slice(0, -1);
    } else {
      break;
    }
  }
  return isSafeHttpUrl(candidate) ? candidate : undefined;
};

const isValidLatLng = (lat: number, lng: number): boolean =>
  Number.isFinite(lat) &&
  Number.isFinite(lng) &&
  lat >= -90 &&
  lat <= 90 &&
  lng >= -180 &&
  lng <= 180 &&
  !(lat === 0 && lng === 0) &&
  !isIsoDateArtifactOceanCoords(lat, lng);

const parseDmsComponent = (
  deg: string,
  min: string,
  sec: string,
  hemi: string,
): number | null => {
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
};

export const parseCoordinates = (raw: string): { lat: number; lng: number } | null => {
  const trimmed = (raw || "").trim().replace(/^\(\s*|\s*\)$/g, "").trim();
  if (!trimmed || isPlaceholderValue(trimmed)) return null;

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
    if (isValidLatLng(lat, lng)) {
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
    if (lat !== null && lng !== null && isValidLatLng(lat, lng)) {
      return { lat, lng };
    }
  }

  return null;
};

export const extractCoordinatesFromMapsUrl = (
  url: string | undefined,
): { lat: number; lng: number } | null => {
  if (!url) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(url);
  } catch {
    decoded = url;
  }

  // Prefer explicit pin coordinates (!3d<lat>!4d<lng>) over viewport center (@lat,lng)
  const pinMatch = decoded.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (pinMatch) {
    const lat = Number(pinMatch[1]);
    const lng = Number(pinMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  const atMatch = decoded.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,|\/|$)/);
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  try {
    const parsed = new URL(url);
    for (const key of ["q", "query", "ll", "destination", "center"]) {
      const val = parsed.searchParams.get(key);
      if (val) {
        const coords = parseCoordinates(val);
        if (coords) return coords;
      }
    }
  } catch {
    // Ignore malformed URLs
  }

  return null;
};

const SETTER_PLACEHOLDER_RE = /^(?:tbd|unknown|none|n\/a|\?|-+|—+)$/i;

export const splitSetterNames = (raw: string): string[] => {
  const trimmed = (raw || "").trim();
  if (!trimmed || isPlaceholderValue(trimmed)) return [];
  const sanitized = trimmed.replace(/\bn\s*\/\s*a\b/gi, "");
  const parts = sanitized.split(/[,&/;+|]+|\s+\band\b\s+/i);
  const results: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const clean = part
      .replace(/\s*\([^)]*\)/g, "")
      .replace(/^[@*\s]+|[*,.:;]+$/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (
      !clean ||
      isPlaceholderValue(clean) ||
      SETTER_PLACEHOLDER_RE.test(clean) ||
      clean.toUpperCase() === "INTERIM TOP TIME"
    ) {
      continue;
    }
    const key = normalizeForSearch(clean);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    results.push(clean);
  }
  return results;
};

const buildUtcDateResult = (
  year: number,
  month: number,
  day: number,
): { formatted: string; ts: number } | null => {
  if (year < 2010 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const ts = Date.UTC(year, month - 1, day);
  const check = new Date(ts);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return { formatted: `${year}-${mm}-${dd}`, ts };
};

/**
 * Pure UTC date parser that avoids local-timezone ±1-day drift on slash-formatted dates.
 */
export const parseSafeDate = (raw: string): { formatted: string; ts: number } => {
  const trimmed = (raw || "").trim();
  if (!trimmed || trimmed === "?" || isPlaceholderValue(trimmed)) {
    return { formatted: "?", ts: 0 };
  }

  // 1. ISO date (YYYY-MM-DD or YYYY/MM/DD, optionally followed by time)
  const isoMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/);
  if (isoMatch) {
    const res = buildUtcDateResult(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
    return res ?? { formatted: trimmed, ts: 0 };
  }

  // 2. US slash date (M/D/YYYY or M/D/YY)
  const usMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (usMatch) {
    let year = Number(usMatch[3]);
    if (year < 100) year += 2000;
    const res = buildUtcDateResult(year, Number(usMatch[1]), Number(usMatch[2]));
    return res ?? { formatted: trimmed, ts: 0 };
  }

  // 3. Fallback for named months ("Nov 20, 2026" etc.) normalized into UTC date
  const hasExplicitTz = /([zZ]|[+-]\d{2}:?\d{2}|GMT|UTC)$/.test(trimmed);
  const parsed = new Date(hasExplicitTz ? trimmed : `${trimmed} UTC`);
  if (!Number.isNaN(parsed.getTime())) {
    const res = buildUtcDateResult(
      parsed.getUTCFullYear(),
      parsed.getUTCMonth() + 1,
      parsed.getUTCDate(),
    );
    if (res) return res;
  }

  return { formatted: trimmed, ts: 0 };
};

export const extractCoachNamesFromCsv = (coachesCsv: string): string[] => {
  const rows = parseCsvRows(coachesCsv);
  const header = findHeaderRow(rows, [["name"], ["l1"]]);
  if (!header) return [];
  const nameCol = header.getCol(["name"]);
  const names: string[] = [];
  const seen = new Set<string>();
  for (let i = header.headerIdx + 1; i < rows.length; i++) {
    const name = getCell(rows[i], nameCol);
    if (!name || name.toUpperCase() === "INTERIM TOP TIME") continue;
    const key = name.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      names.push(name);
    }
  }
  return names;
};

const parseFoundationsTab = (rows: string[][]): BeginnerCurriculum | null => {
  const assignments: CurriculumAssignment[] = [];
  const seenNumbers = new Set<number>();
  let declaredTotal = 0;

  // Detect columns dynamically when headers exist, falling back to legacy positional layout (1..4)
  const header = findHeaderRow(rows, [
    ["assignment", "training assignment", "task", "skill", "drill", "lesson", "challenge"],
    ["done", "completed", "complete", "status", "check", "checked", "✅", "☑️", "✅ / ❌"],
  ]);
  const labelCol = header
    ? header.getCol(["assignment", "training assignment", "task", "skill", "drill", "lesson", "challenge"])
    : 1;
  const checkedCol = header
    ? header.getCol(["done", "completed", "complete", "status", "check", "checked", "✅", "☑️", "✅ / ❌"])
    : 2;
  const videoCol = header
    ? header.getCol(["video proof", "video", "video url", "proof", "clip", "link", "url"])
    : 3;
  const dateCol = header ? header.getCol(["date", "completed date", "verified date"]) : 4;
  const startRow = header ? header.headerIdx + 1 : 0;

  const effLabelCol = labelCol >= 0 ? labelCol : 1;
  const effCheckedCol = checkedCol >= 0 ? checkedCol : 2;
  const effVideoCol = videoCol >= 0 ? videoCol : 3;
  const effDateCol = dateCol >= 0 ? dateCol : 4;

  for (let i = startRow; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.length < 3) continue;
    const label = getCell(row, effLabelCol);
    if (!label) continue;

    // Supports current sheet format ("1. Apply quadrupedal movement"),
    // previous suffixed format ("Apply your quadrupedal movement (1/24)" / "(1/26)"),
    // and legacy format ("Training Assignment 1")
    const numberedSuffixMatch = label.match(/^(.+?)\s*\((\d+)\s*\/\s*(\d+)\)\s*$/);
    const numberedPrefixMatch = !numberedSuffixMatch
      ? label.match(/^(\d+)\.\s+(.+)$/)
      : null;
    const legacyMatch = !numberedSuffixMatch && !numberedPrefixMatch
      ? label.match(/^training assignment\s+(\d+)$/i)
      : null;

    if (!numberedSuffixMatch && !numberedPrefixMatch && !legacyMatch) continue;

    const number = Number(
      numberedSuffixMatch
        ? numberedSuffixMatch[2]
        : numberedPrefixMatch
          ? numberedPrefixMatch[1]
          : legacyMatch![1],
    );
    if (numberedSuffixMatch) {
      const denom = Number(numberedSuffixMatch[3]);
      if (Number.isFinite(denom) && denom >= FOUNDATIONS_REQUIRED_CLIPS) {
        declaredTotal = Math.max(declaredTotal, denom);
      }
    }
    if (!Number.isFinite(number) || number < 1 || seenNumbers.has(number)) continue;
    seenNumbers.add(number);

    const rawChecked = getCell(row, effCheckedCol).toUpperCase();
    const checked =
      rawChecked === "TRUE" ||
      rawChecked === "YES" ||
      rawChecked === "✅" ||
      rawChecked === "☑️";
    const videoUrl = extractSafeHttpUrl(getCell(row, effVideoCol));
    const rawDate = getCell(row, effDateCol);
    const date = isPlaceholderValue(rawDate) ? undefined : parseSafeDate(rawDate).formatted;
    const completed = checked && Boolean(videoUrl);

    assignments.push({
      number,
      title: label,
      completed,
      checkedWithoutProof: checked && !videoUrl,
      videoUrl,
      date: date === "?" ? undefined : date,
    });
  }

  if (assignments.length === 0) return null;

  assignments.sort((a, b) => a.number - b.number);
  const completedCount = assignments.filter((a) => a.completed).length;
  const videoProofCount = assignments.filter((a) => Boolean(a.videoUrl)).length;
  const totalCount = Math.max(assignments.length, declaredTotal || 0);

  return {
    completedCount,
    totalCount,
    videoProofCount,
    earned: totalCount >= FOUNDATIONS_REQUIRED_CLIPS && completedCount >= totalCount,
    assignments,
  };
};

const EVENT_PRIORITY: Record<TickerEvent["type"], number> = {
  foundations: 3,
  milestone: 2,
  spot: 1.5,
  run: 1,
};

function deduplicateRecentEvents(candidates: TickerEvent[], limit = 40): TickerEvent[] {
  const maxValidEventTs = Date.now() + 24 * 60 * 60 * 1000;
  const grouped = new Map<string, TickerEvent[]>();

  for (const ev of candidates) {
    // Reject future-dated spreadsheet typos (e.g. 2029) from permanently hijacking the top of recentEvents
    if (ev.timestamp > maxValidEventTs) continue;
    // Keep newly set spots in their own daily lane so setting courses on the same day as logging a run/milestone never swallows spot releases
    const lane = ev.type === "spot" ? "spot" : "activity";
    const dayKey = `${ev.athleteSlug}|${ev.date}|${lane}`;
    const list = grouped.get(dayKey);
    if (list) {
      list.push(ev);
    } else {
      grouped.set(dayKey, [ev]);
    }
  }

  const deduped: TickerEvent[] = [];
  for (const group of grouped.values()) {
    group.sort((a, b) => {
      const pDiff = EVENT_PRIORITY[b.type] - EVENT_PRIORITY[a.type];
      if (pDiff !== 0) return pDiff;
      const mDiff = (b.milestoneLevel || 0) - (a.milestoneLevel || 0);
      if (mDiff !== 0) return mDiff;
      // Prefer mapped spots (with spotId) when summarizing multi-spot days
      const mappedDiff = Number(Boolean(b.spotId)) - Number(Boolean(a.spotId));
      if (mappedDiff !== 0) return mappedDiff;
      return b.timestamp - a.timestamp;
    });

    const top = group[0];
    if (top.type === "run") {
      const runCount = group.filter((e) => e.type === "run").length;
      if (runCount > 1) {
        deduped.push({
          ...top,
          subtitle: `${top.subtitle} (+${runCount - 1} more)`,
        });
        continue;
      }
    } else if (top.type === "spot") {
      const spotCount = group.filter((e) => e.type === "spot").length;
      if (spotCount > 1) {
        const extra = spotCount - 1;
        deduped.push({
          ...top,
          subtitle: `${top.subtitle} (+${extra} more ${extra === 1 ? "spot" : "spots"})`,
        });
        continue;
      }
    }
    deduped.push(top);
  }

  return deduped.sort((a, b) => b.timestamp - a.timestamp).slice(0, limit);
}

export function computeAPWState(
  payload: RawAPWPayloads,
  previousBySlug?: Map<string, Athlete>,
): ComputedAPWState {
  const speedCoursesRaw = parseCsvRows(payload.speedCoursesCsv);
  const speedRankingsMRaw = parseCsvRows(payload.speedRankingsMCsv);
  const speedRankingsFRaw = parseCsvRows(payload.speedRankingsFCsv);
  const speedLiveFeedRaw = parseCsvRows(payload.speedLiveFeedCsv);
  const skillCoursesRaw = parseCsvRows(payload.skillCoursesCsv);
  const skillRankingsMRaw = parseCsvRows(payload.skillRankingsMCsv);
  const skillRankingsFRaw = parseCsvRows(payload.skillRankingsFCsv);
  const skillLiveFeedRaw = parseCsvRows(payload.skillLiveFeedCsv);
  const freeLiveFeedRaw = parseCsvRows(payload.freeLiveFeedCsv ?? payload.styleLiveFeedCsv ?? "");
  const coachesRaw = parseCsvRows(payload.coachesCsv);

  const athleteMap = new Map<string, Athlete>();
  const athleteNameLookup = new Map<string, string>();
  const athleteNormalizedLookup = new Map<string, string>();
  const athleteCompactLookup = new Map<string, string>();
  const slugCount = new Map<string, number>();

  const normalizeNameKey = (rawName: string): string =>
    rawName.trim().replace(/\s+/g, " ").toLowerCase();

  const findCanonicalAthleteName = (rawName: string): string | undefined => {
    const exactKey = normalizeNameKey(rawName);
    if (!exactKey) return undefined;
    const norm = normalizeForSearch(exactKey);
    const compact = norm.replace(/\s+/g, "");
    return (
      athleteNameLookup.get(exactKey) ||
      athleteNormalizedLookup.get(norm) ||
      (compact ? athleteCompactLookup.get(compact) : undefined)
    );
  };

  const formatNewAthleteName = (rawName: string): string => {
    const trimmed = rawName.trim().replace(/\s+/g, " ");
    if (trimmed.length > 2 && /[A-Z]/.test(trimmed) && !/[a-z]/.test(trimmed)) {
      return trimmed
        .toLowerCase()
        .replace(/(^|[\s\-'])\p{L}/gu, (match) => match.toUpperCase());
    }
    return trimmed;
  };

  const spots: SpotRecord[] = [];
  const unmappedCourses: SetterCourseMeta[] = [];

  const maybePromoteSpacedAthleteName = (athlete: Athlete, rawIncomingName: string): void => {
    const rawTrimmed = rawIncomingName.trim().replace(/\s+/g, " ");
    if (!rawTrimmed || athlete.name.includes(" ")) return;
    const formattedIncoming = formatNewAthleteName(rawTrimmed);
    if (!formattedIncoming.includes(" ") || athleteMap.has(formattedIncoming)) return;

    const lookupKey = rawTrimmed.toLowerCase();
    const normKey = normalizeForSearch(rawTrimmed);
    const compactKey = normKey.replace(/\s+/g, "");
    if (
      !compactKey ||
      normalizeForSearch(formattedIncoming).replace(/\s+/g, "") !== compactKey
    ) {
      return;
    }

    const oldName = athlete.name;
    const oldSlug = athlete.slug;
    athleteMap.delete(oldName);
    athlete.name = formattedIncoming;
    if (normKey) {
      athlete.searchKey = normKey;
    }

    const nextBaseSlug = createSlug(formattedIncoming);
    if (nextBaseSlug && nextBaseSlug !== oldSlug && !slugCount.has(nextBaseSlug)) {
      slugCount.set(nextBaseSlug, 1);
      athlete.slug = nextBaseSlug;
      athlete.id = `ath-${nextBaseSlug}`;
      for (const sp of spots) {
        sp.leadSlugs = sp.leadSlugs.map((s) => (s === oldSlug ? nextBaseSlug : s));
        sp.assistSlugs = sp.assistSlugs.map((s) => (s === oldSlug ? nextBaseSlug : s));
        sp.leadNames = sp.leadNames.map((n) => (n === oldName ? formattedIncoming : n));
        sp.assistNames = sp.assistNames.map((n) => (n === oldName ? formattedIncoming : n));
      }
      for (const um of unmappedCourses) {
        um.leadSlugs = um.leadSlugs.map((s) => (s === oldSlug ? nextBaseSlug : s));
        um.assistSlugs = um.assistSlugs.map((s) => (s === oldSlug ? nextBaseSlug : s));
      }
    } else {
      for (const sp of spots) {
        sp.leadNames = sp.leadNames.map((n) => (n === oldName ? formattedIncoming : n));
        sp.assistNames = sp.assistNames.map((n) => (n === oldName ? formattedIncoming : n));
      }
    }

    athleteMap.set(formattedIncoming, athlete);
    athleteNameLookup.set(lookupKey, formattedIncoming);
    for (const [k, v] of athleteNameLookup.entries()) {
      if (v === oldName) athleteNameLookup.set(k, formattedIncoming);
    }
    if (normKey) {
      athleteNormalizedLookup.set(normKey, formattedIncoming);
    }
    for (const [k, v] of athleteNormalizedLookup.entries()) {
      if (v === oldName) athleteNormalizedLookup.set(k, formattedIncoming);
    }
    athleteCompactLookup.set(compactKey, formattedIncoming);
    for (const [k, v] of athleteCompactLookup.entries()) {
      if (v === oldName) athleteCompactLookup.set(k, formattedIncoming);
    }
  };

  const getOrCreateAthlete = (name: string, division: string): Athlete | null => {
    const rawTrimmed = name.trim().replace(/\s+/g, " ");
    if (!rawTrimmed || rawTrimmed.toUpperCase() === "INTERIM TOP TIME") return null;

    const lookupKey = rawTrimmed.toLowerCase();
    const normKey = normalizeForSearch(rawTrimmed);
    const compactKey = normKey.replace(/\s+/g, "");
    const formattedIncoming = formatNewAthleteName(rawTrimmed);
    const existingCanonical =
      athleteNameLookup.get(lookupKey) ||
      athleteNormalizedLookup.get(normKey) ||
      (compactKey ? athleteCompactLookup.get(compactKey) : undefined);
    const cleanName = existingCanonical || formattedIncoming;
    let athlete = athleteMap.get(cleanName);
    const resolvedGender =
      division === "F" ? "women" : division === "M" ? "men" : "open";

    if (!athlete) {
      const baseSlug = createSlug(cleanName) || `athlete-${athleteMap.size + 1}`;
      const existingCount = slugCount.get(baseSlug) || 0;
      const slug = existingCount === 0 ? baseSlug : `${baseSlug}-${existingCount + 1}`;
      slugCount.set(baseSlug, existingCount + 1);

      athlete = {
        id: `ath-${slug}`,
        slug,
        name: cleanName,
        searchKey: normKey,
        gender: resolvedGender,
        totalRuns: 0,
        level: 0,
        speedRuns: 0,
        speedLevel: 0,
        skillRuns: 0,
        skillLevel: 0,
        freeRuns: 0,
        freeLevel: 0,
        uniqueCities: 0,
        uniqueCountries: 0,
        cities: [],
        countries: [],
        videoProofCount: 0,
        courseSearchKey: "",
        detailsLoaded: true,
        runs: [],
        audits: [],
        setterCourses: [],
      };
      athleteMap.set(cleanName, athlete);
      athleteNameLookup.set(lookupKey, cleanName);
      if (normKey && !athleteNormalizedLookup.has(normKey)) {
        athleteNormalizedLookup.set(normKey, cleanName);
      }
      if (compactKey && !athleteCompactLookup.has(compactKey)) {
        athleteCompactLookup.set(compactKey, cleanName);
      }
    } else {
      if (athlete.gender === "open" && resolvedGender !== "open") {
        athlete.gender = resolvedGender;
      }
      // Upgrade spaceless first-seen display name (e.g. "RyanFord") when a spaced canonical spelling ("Ryan Ford") arrives later
      maybePromoteSpacedAthleteName(athlete, rawTrimmed);
    }
    return athlete;
  };

  type CourseMeta = {
    full: string;
    city: string;
    country: string;
    flag: string;
  };

  interface ParsedCourseRecord {
    track: "speed" | "skill";
    name: string;
    city: string;
    state: string;
    country: string;
    flag: string;
    coords: { lat: number; lng: number } | null;
    dateSet: string;
    dateSetTs: number;
    rawLeads: string[];
    rawAssists: string[];
    rulesUrl?: string;
    googleMapsUrl?: string;
    lengthMeters?: number;
    courseType?: string;
    points?: number;
    description?: string;
  }

  const PENDING_COURSE_SUFFIX_RE = /\(PENDING\)\s*$/i;
  const hasPendingOrRejectedMarker = (rawValue: string): boolean => {
    const trimmed = rawValue.trim();
    if (!trimmed) return false;
    if (trimmed.includes("⏳") || trimmed.includes("❌")) return true;
    const upper = trimmed.toUpperCase();
    return (
      upper === "PENDING" ||
      upper === "REJECTED" ||
      upper === "NO" ||
      /\b(?:PENDING|REJECTED)\b/.test(upper)
    );
  };
  const isLifecycleAffirmative = (rawValue: string, headerLabel: string): boolean => {
    const upper = rawValue.trim().toUpperCase();
    if (!upper) return false;
    if (upper === "YES" || upper === "TRUE") return true;
    const yearMatch = /^(20\d{2})\?$/.exec(headerLabel);
    if (yearMatch) return upper.includes(yearMatch[1]);
    if (headerLabel.includes("all-time") || headerLabel.includes("all time")) {
      return upper.includes("ALL");
    }
    if (headerLabel.includes("season")) {
      return upper.includes("SEASON");
    }
    return false;
  };

  const courseLocations = new Map<string, CourseMeta>();
  const parsedCourseRecords: ParsedCourseRecord[] = [];
  const approvedCourseKeys = {
    speed: new Set<string>(),
    skill: new Set<string>(),
  };
  const quarantinedCourseKeys = {
    speed: new Set<string>(),
    skill: new Set<string>(),
  };
  const uniqueSpots = new Set<string>();
  const seenCourseRows = new Set<string>();
  const countryFlags = new Map<string, string>();

  const parseCourses = (rows: string[][], track: "speed" | "skill") => {
    const header = findHeaderRow(rows, [["course", "challenge"], ["city", "country"]]);
    if (!header) return;

    const courseCol = header.getCol(["course", "challenge"]);
    const cityCol = header.getCol(["city"]);
    const stateCol = header.getCol(["state/province", "state", "province"]);
    const countryCol = header.getCol(["country"]);
    const flagCol = header.getCol(["flag", "🏴"]);
    const coordsCol = header.getCol(["coordinates", "coords", "lat, lng", "lat/lng"]);
    const googleMapsCol = header.getCol(["google maps", "maps", "map link", "google maps link"]);
    const lengthCol = header.getCol(["length (m)", "length", "distance (m)"]);
    const typeCol = header.getCol(["type", "course type", "spot type"]);
    const dateSetCol = header.getCol(["date set", "set date"]);
    const leadsCol = header.getCol(["leads", "lead", "lead setter", "lead setters"]);
    const assistsCol = header.getCol(["assistants", "assistant", "assists", "assistant setter", "assistant setters"]);
    const rulesCol = header.getCol(["course rules", "rules", "rules video"]);
    const pointsCol = header.getCol(["points", "pts"]);
    const descCol = header.getCol(["description", "desc"]);
    const statusCol = header.getCol(["status", "audit", "✅ / ❌", "verified"]);

    // Detect Speed Run (`All-Time?`, `2026?`) and Skill Run (`All-Time?`, `2026?`, `2027?`, `Season?`)
    // lifecycle gate columns written by sister direct-submission workflows.
    const lifecycleCols: Array<{ idx: number; label: string }> = [];
    header.normalizedHeaders.forEach((colName, idx) => {
      if (
        colName === "all-time?" ||
        colName === "all time?" ||
        colName === "season?" ||
        colName === "active season?" ||
        /^20\d{2}\?$/.test(colName)
      ) {
        lifecycleCols.push({ idx, label: colName });
      }
    });

    for (let i = header.headerIdx + 1; i < rows.length; i++) {
      const row = rows[i];
      const rawCourseName = getCell(row, courseCol);
      if (!rawCourseName) continue;

      const isPendingName = PENDING_COURSE_SUFFIX_RE.test(rawCourseName);
      const courseName = rawCourseName.replace(PENDING_COURSE_SUFFIX_RE, "").trim();
      const rawStatus = statusCol >= 0 ? getCell(row, statusCol) : "";

      let hasExplicitPendingLifecycle = false;
      let hasAnyLifecycleValue = false;
      let hasApprovedLifecycle = false;
      for (const col of lifecycleCols) {
        const val = getCell(row, col.idx);
        if (!val) continue;
        hasAnyLifecycleValue = true;
        if (val.includes("⏳") || val.trim().toUpperCase() === "PENDING") {
          hasExplicitPendingLifecycle = true;
        }
        if (isLifecycleAffirmative(val, col.label)) {
          hasApprovedLifecycle = true;
        }
      }

      const isQuarantinedCourse =
        !courseName ||
        isPendingName ||
        hasPendingOrRejectedMarker(rawStatus) ||
        hasExplicitPendingLifecycle ||
        (track === "skill"
          ? lifecycleCols.length > 0 && !hasApprovedLifecycle
          : hasAnyLifecycleValue && !hasApprovedLifecycle);

      if (isQuarantinedCourse) {
        const cleanNorm = normalizeSpotKey(courseName || rawCourseName);
        if (cleanNorm) quarantinedCourseKeys[track].add(cleanNorm);
        continue;
      }

      const city = getCell(row, cityCol);
      const state = getCell(row, stateCol);
      const rawCountryCell = getCell(row, countryCol);
      const rawFlag = formatEntityFlags(getCell(row, flagCol));
      const courseCountryEntities = resolveCountryEntities(rawCountryCell, rawFlag);
      const country =
        courseCountryEntities[0]?.name || canonicalizeCountryName(rawCountryCell);
      const normSpot = normalizeSpotKey(courseName);
      const normCity = normalizeForSearch(city);
      const normCountry = normalizeForSearch(country);
      const locSuffix = normCity || normCountry ? `:${normCity}:${normCountry}` : "";
      const dedupeKey = normSpot ? `${track}:${normSpot}${locSuffix}` : "";
      if (dedupeKey && seenCourseRows.has(dedupeKey)) {
        continue;
      }
      if (dedupeKey) {
        seenCourseRows.add(dedupeKey);
        uniqueSpots.add(dedupeKey);
      }
      if (normSpot) {
        approvedCourseKeys[track].add(normSpot);
      }
      approvedCourseKeys[track].add(courseName.trim().toLowerCase());

      const flag =
        courseCountryEntities[0]?.flag || resolveCountryFlag(country, rawFlag);
      const googleMapsUrl = extractSafeHttpUrl(getCell(row, googleMapsCol));
      const coords =
        parseCoordinates(getCell(row, coordsCol)) ||
        extractCoordinatesFromMapsUrl(googleMapsUrl);
      const { formatted: dateSet, ts: dateSetTs } = parseSafeDate(getCell(row, dateSetCol));
      const rawLeads = splitSetterNames(getCell(row, leadsCol));
      const rawAssists = splitSetterNames(getCell(row, assistsCol));
      const rulesUrl = extractSafeHttpUrl(getCell(row, rulesCol));
      const rawLength = Number(getCell(row, lengthCol).replace(/[^0-9.]/g, ""));
      const lengthMeters =
        Number.isFinite(rawLength) && rawLength > 0 ? Math.round(rawLength) : undefined;
      const rawType = getCell(row, typeCol);
      const courseType = rawType && !isPlaceholderValue(rawType) ? rawType : undefined;
      const rawPoints = Number(getCell(row, pointsCol));
      const points = Number.isFinite(rawPoints) && rawPoints > 0 ? Math.round(rawPoints) : undefined;
      const rawDesc = getCell(row, descCol);
      const description = rawDesc && !isPlaceholderValue(rawDesc) ? rawDesc : undefined;

      if (country && flag) {
        const key = normalizeForSearch(country);
        if (key && !countryFlags.has(key)) {
          countryFlags.set(key, flag);
        }
      }

      const meta: CourseMeta = {
        full: [city, state, country].filter(Boolean).join(", "),
        city,
        country,
        flag,
      };

      const courseKey = courseName.trim().toLowerCase();
      if (normSpot && locSuffix) {
        courseLocations.set(`${track}:norm:${normSpot}${locSuffix}`, meta);
      }
      if (normSpot && normCity && !courseLocations.has(`${track}:norm:${normSpot}:city:${normCity}`)) {
        courseLocations.set(`${track}:norm:${normSpot}:city:${normCity}`, meta);
      }
      if (!courseLocations.has(`${track}:${courseKey}`)) {
        courseLocations.set(`${track}:${courseKey}`, meta);
      }
      if (normSpot && !courseLocations.has(`${track}:norm:${normSpot}`)) {
        courseLocations.set(`${track}:norm:${normSpot}`, meta);
      }
      if (!courseLocations.has(courseKey)) {
        courseLocations.set(courseKey, meta);
      }

      parsedCourseRecords.push({
        track,
        name: courseName,
        city,
        state,
        country,
        flag,
        coords,
        dateSet,
        dateSetTs,
        rawLeads,
        rawAssists,
        rulesUrl,
        googleMapsUrl,
        lengthMeters,
        courseType,
        points,
        description,
      });
    }
  };

  parseCourses(speedCoursesRaw, "speed");
  parseCourses(skillCoursesRaw, "skill");

  const courseNameCounts = new Map<string, number>();
  for (const record of parsedCourseRecords) {
    const baseKey = `${record.track}:${normalizeSpotKey(record.name)}`;
    courseNameCounts.set(baseKey, (courseNameCounts.get(baseKey) || 0) + 1);
  }
  const collidingCourseKeys = new Set<string>();
  for (const [key, count] of courseNameCounts.entries()) {
    if (count > 1) collidingCourseKeys.add(key);
  }

  const hasCanonicalSpeedCourses = approvedCourseKeys.speed.size > 0;
  const hasCanonicalSkillCourses = approvedCourseKeys.skill.size > 0;

  const processFeed = (feed: string[][], track: "speed" | "skill") => {
    const header = findHeaderRow(feed, [["player"], ["course", "challenge"]]);
    if (!header) return;

    const courseCol = header.getCol(["course", "challenge"]);
    const playerCol = header.getCol(["player"]);
    const statusOrTimeCol =
      track === "skill"
        ? header.getCol(["✅ / ❌", "status", "completed", "time"])
        : header.getCol(["time", "status"]);
    const explicitStatusCol = header.getCol(["status", "audit", "✅ / ❌", "verified"]);
    const runIdCol = header.getCol(["run id", "send id", "submission id"]);
    const divisionCol = header.getCol(["division"]);
    const dateCol = header.getCol(["date"]);
    const flagCol = header.getCol(["🏴", "flag"]);
    const videoCol = header.getCol(["video proof", "video", "video url", "proof", "clip", "link", "url"]);
    const cityCol = header.getCol(["city"]);
    const countryCol = header.getCol(["country"]);

    const seenExactRows = new Set<string>();

    for (let i = header.headerIdx + 1; i < feed.length; i++) {
      const row = feed[i];
      if (!row) continue;

      const course = getCell(row, courseCol);
      const player = getCell(row, playerCol);
      if (!course || !player) continue;

      // Quarantine provisional `(PENDING)` course/challenge names written by direct-upload workflows
      if (PENDING_COURSE_SUFFIX_RE.test(course)) {
        continue;
      }

      const statusOrTime = getCell(row, statusOrTimeCol);
      const explicitStatus =
        explicitStatusCol >= 0 && explicitStatusCol !== statusOrTimeCol
          ? getCell(row, explicitStatusCol)
          : "";
      if (
        !statusOrTime ||
        statusOrTime === "?" ||
        hasPendingOrRejectedMarker(statusOrTime) ||
        hasPendingOrRejectedMarker(explicitStatus)
      ) {
        continue;
      }

      const division = getCell(row, divisionCol).toUpperCase();
      const rawDate = getCell(row, dateCol) || "?";
      const { formatted: formattedDate, ts } = parseSafeDate(rawDate);
      const rowFlag = formatEntityFlags(getCell(row, flagCol));
      const videoUrl = extractSafeHttpUrl(getCell(row, videoCol));
      const rowCity = getCell(row, cityCol);
      const rawRowCountry = getCell(row, countryCol);
      const rowCountryEntities = resolveCountryEntities(rawRowCountry, rowFlag);
      const rowCountry =
        rowCountryEntities[0]?.name || canonicalizeCountryName(rawRowCountry);

      const courseKey = course.trim().toLowerCase();
      const normSpot = normalizeSpotKey(course);
      const hasCanonicalList =
        track === "speed" ? hasCanonicalSpeedCourses : hasCanonicalSkillCourses;
      const inApprovedCatalog =
        approvedCourseKeys[track].has(courseKey) ||
        (Boolean(normSpot) && approvedCourseKeys[track].has(normSpot));
      const isQuarantinedSpot =
        Boolean(normSpot) &&
        quarantinedCourseKeys[track].has(normSpot) &&
        !inApprovedCatalog;
      const rawRunId = runIdCol >= 0 ? getCell(row, runIdCol).toUpperCase() : "";

      // Quarantine runs targeting explicitly pending/rejected courses, unapproved CRS-* drafts,
      // or Skill Run LIVE FEED rows absent from the canonical SETS catalog (SKILL-066).
      if (isQuarantinedSpot) {
        continue;
      }
      if (track === "skill" && hasCanonicalList && !inApprovedCatalog) {
        continue;
      }
      if (
        track === "speed" &&
        rawRunId.startsWith("CRS-") &&
        hasCanonicalList &&
        !inApprovedCatalog
      ) {
        continue;
      }

      const normRowCity = normalizeForSearch(rowCity);
      const normRowCountry = normalizeForSearch(rowCountry);
      const rowLocSuffix =
        normRowCity || normRowCountry ? `:${normRowCity}:${normRowCountry}` : "";
      const isCollidingCourse = Boolean(
        normSpot && collidingCourseKeys.has(`${track}:${normSpot}`),
      );
      const loc =
        (normSpot && rowLocSuffix
          ? courseLocations.get(`${track}:norm:${normSpot}${rowLocSuffix}`)
          : undefined) ??
        (normSpot && normRowCity
          ? courseLocations.get(`${track}:norm:${normSpot}:city:${normRowCity}`)
          : undefined) ??
        (isCollidingCourse
          ? undefined
          : courseLocations.get(`${track}:${courseKey}`) ??
            (normSpot ? courseLocations.get(`${track}:norm:${normSpot}`) : undefined) ??
            courseLocations.get(courseKey));
      // Only add spots from live feeds when the canonical course directory isn't loaded
      if (normSpot && !hasCanonicalList) {
        uniqueSpots.add(`${track}:${normSpot}`);
      }

      const athlete = getOrCreateAthlete(player, division);
      if (athlete) {
        // Deduplicate exact identical sheet rows (same athlete, track, course, date, video, and result)
        if (formattedDate !== "?" || videoUrl) {
          const exactKey = `${(athlete.searchKey || athlete.slug).replace(/\s+/g, "")}|${track}|${courseKey}|${formattedDate}|${videoUrl || ""}|${statusOrTime.toLowerCase()}`;
          if (seenExactRows.has(exactKey)) {
            continue;
          }
          seenExactRows.add(exactKey);
        }

        if (rowFlag && (!athlete.flag || rowFlag.length > athlete.flag.length)) {
          athlete.flag = rowFlag;
        }
        if (rowCountryEntities.length > 1) {
          for (const ent of rowCountryEntities) {
            if (ent.name && !athlete.countries.includes(ent.name)) {
              athlete.countries.push(ent.name);
            }
          }
        }

        const resolvedCity = loc?.city || rowCity || "";
        const resolvedCountry = loc?.country || rowCountry || "";
        const resolvedFlag =
          loc?.flag ||
          rowCountryEntities[0]?.flag ||
          (resolvedCountry ? resolveCountryFlag(resolvedCountry, "") : "");
        const resolvedLocation =
          loc?.full || [resolvedCity, resolvedCountry].filter(Boolean).join(", ") || "Unknown Location";

        athlete.runs.push({
          id: `run-${track}-${i}-${createSlug(course) || i}`,
          track,
          date: formattedDate,
          timestamp: ts,
          feedOrder: i,
          course,
          location: resolvedLocation,
          city: resolvedCity,
          country: resolvedCountry,
          flag: resolvedFlag,
          videoUrl,
        });
      }
    }
  };

  const processFreeFeed = (feed: string[][]) => {
    const header = findHeaderRow(feed, [["player"], ["✅ / ❌", "status", "completed"]]);
    if (!header) return;

    const dateCol = header.getCol(["date"]);
    const playerCol = header.getCol(["player"]);
    const statusCol = header.getCol(["✅ / ❌", "status", "completed"]);
    const divisionCol = header.getCol(["division"]);
    const eventCol = header.getCol(["event", "line", "challenge", "course"]);
    const videoCol = header.getCol(["video proof", "video", "video url", "proof", "clip", "link", "url"]);
    const cityCol = header.getCol(["city"]);
    const stateCol = header.getCol(["state/province", "state", "province"]);
    const countryCol = header.getCol(["country"]);
    const flagCol = header.getCol(["🏴", "flag"]);

    const seenExactFreeRows = new Set<string>();

    for (let i = header.headerIdx + 1; i < feed.length; i++) {
      const row = feed[i];
      if (!row) continue;

      const player = getCell(row, playerCol);
      if (!player) continue;

      const status = getCell(row, statusCol);
      if (!status || status === "?" || hasPendingOrRejectedMarker(status)) {
        continue;
      }

      const division = getCell(row, divisionCol).toUpperCase();
      const rawDate = getCell(row, dateCol) || "?";
      const { formatted: formattedDate, ts } = parseSafeDate(rawDate);
      const event = getCell(row, eventCol);
      if (event && PENDING_COURSE_SUFFIX_RE.test(event)) {
        continue;
      }
      const city = getCell(row, cityCol);
      const state = getCell(row, stateCol);
      const rawFreeCountry = getCell(row, countryCol);
      const rowFlag = formatEntityFlags(getCell(row, flagCol));
      const freeCountryEntities = resolveCountryEntities(rawFreeCountry, rowFlag);
      const country =
        freeCountryEntities[0]?.name || canonicalizeCountryName(rawFreeCountry);
      const resolvedFlag =
        rowFlag ||
        freeCountryEntities[0]?.flag ||
        (country ? countryFlags.get(normalizeForSearch(country)) || resolveCountryFlag(country) : "");
      const videoUrl = extractSafeHttpUrl(getCell(row, videoCol));

      const location = [city, state, country].filter(Boolean).join(", ") || "Unknown Location";
      const course = event
        ? city
          ? `${event} (${city})`
          : event
        : city
          ? `Free Run — ${city}`
          : country
            ? `Free Run — ${country}`
            : "Free Run";

      // Only count explicit Free Run events/spots toward the global Spots KPI (avoid inflating with generic city fallback labels)
      if (event) {
        const normSpot = normalizeSpotKey(course);
        if (normSpot) uniqueSpots.add(`free:${normSpot}`);
      }

      const athlete = getOrCreateAthlete(player, division);
      if (athlete) {
        // Deduplicate exact identical Free Run feed rows per AGENTS.md rules
        if (formattedDate !== "?" || videoUrl) {
          const exactKey = `${(athlete.searchKey || athlete.slug).replace(/\s+/g, "")}|free|${course.trim().toLowerCase()}|${formattedDate}|${videoUrl || ""}|${status.toLowerCase()}`;
          if (seenExactFreeRows.has(exactKey)) {
            continue;
          }
          seenExactFreeRows.add(exactKey);
        }

        if (resolvedFlag && (!athlete.flag || resolvedFlag.length > athlete.flag.length)) {
          athlete.flag = resolvedFlag;
        }
        if (freeCountryEntities.length > 1) {
          for (const ent of freeCountryEntities) {
            if (ent.name && !athlete.countries.includes(ent.name)) {
              athlete.countries.push(ent.name);
            }
          }
        }

        athlete.runs.push({
          id: `run-free-${i}-${createSlug(course) || i}`,
          track: "free",
          date: formattedDate,
          timestamp: ts,
          feedOrder: i,
          course,
          location,
          city,
          country,
          flag: resolvedFlag,
          videoUrl,
        });
      }
    }
  };

  processFeed(speedLiveFeedRaw, "speed");
  processFeed(skillLiveFeedRaw, "skill");
  processFreeFeed(freeLiveFeedRaw);

  // Coaches leaderboard
  const parseCoaches = (rows: string[][]) => {
    const header = findHeaderRow(rows, [["name"], ["l1"]]);
    if (!header) return;

    const nameCol = header.getCol(["name"]);
    const flagCol = header.getCol(["flag", "🏴"]);
    const countryCol = header.getCol(["country"]);
    const l1Col = header.getCol(["l1"]);
    const strengthCol = header.getCol(["strength"]);
    const speedCol = header.getCol(["speed"]);
    const l2Col = header.getCol(["l2"]);

    for (let i = header.headerIdx + 1; i < rows.length; i++) {
      const row = rows[i];
      const name = getCell(row, nameCol);
      if (!name) continue;

      const l1 = parsePercentPoints(getCell(row, l1Col));
      const strength = parsePercentPoints(getCell(row, strengthCol));
      const speed = parsePercentPoints(getCell(row, speedCol));
      const l2 = parsePercentPoints(getCell(row, l2Col));
      const total = l1 + strength + speed + l2;
      const rawFlag = formatEntityFlags(getCell(row, flagCol));
      const rawCountry = getCell(row, countryCol);
      const coachCountries = resolveCountryEntities(rawCountry, rawFlag);
      const combinedCoachFlag =
        rawFlag ||
        formatEntityFlags(coachCountries.map((c) => c.flag).filter(Boolean).join(" "));

      const athlete = getOrCreateAthlete(name, "");
      if (athlete) {
        athlete.coaching = { l1, strength, speed, l2, total };
        if (
          combinedCoachFlag &&
          (!athlete.flag || combinedCoachFlag.length > athlete.flag.length)
        ) {
          athlete.flag = combinedCoachFlag;
        }
        if (coachCountries.length > 0) {
          if (!athlete.homeCountry) {
            athlete.homeCountry = coachCountries[0].name;
          }
          for (const ent of coachCountries) {
            if (ent.name && !athlete.countries.includes(ent.name)) {
              athlete.countries.push(ent.name);
            }
          }
        } else if (athlete.flag && !athlete.homeCountry) {
          const inferred = resolveCountryEntities("", athlete.flag);
          if (inferred.length > 0) {
            athlete.homeCountry = inferred[0].name;
            for (const ent of inferred) {
              if (ent.name && !athlete.countries.includes(ent.name)) {
                athlete.countries.push(ent.name);
              }
            }
          }
        }
      }
    }
  };

  parseCoaches(coachesRaw);

  // Member Foundations tabs (coaches, players, and standalone Foundations tabs)
  const failedTabsSet = new Set(
    (payload.failedMemberTabs || []).map((name) => normalizeNameKey(name)),
  );
  for (const tab of payload.memberTabs || []) {
    const canonicalName = findCanonicalAthleteName(tab.name) || tab.name.trim().replace(/\s+/g, " ");
    const rows = parseCsvRows(tab.csv);
    const foundations = parseFoundationsTab(rows);
    let athlete = athleteMap.get(canonicalName);

    if (!athlete && foundations && (foundations.completedCount > 0 || foundations.videoProofCount > 0)) {
      athlete = getOrCreateAthlete(canonicalName, "") ?? undefined;
    }
    if (!athlete) continue;

    if (foundations) {
      athlete.foundations = foundations;
    } else if (failedTabsSet.has(normalizeNameKey(tab.name)) && previousBySlug) {
      const prev = previousBySlug.get(athlete.slug);
      if (prev?.foundations) {
        athlete.foundations = prev.foundations;
      }
    }
  }

  // Also restore prior Foundations when a failed member tab was omitted from memberTabs entirely,
  // or when browser fallback skipped member tab discovery (`skipMemberTabs: true`).
  if (previousBySlug) {
    const divisionFromGender = (gender?: Athlete["gender"]): string =>
      gender === "women" ? "F" : gender === "men" ? "M" : "";

    const hydratePriorIdentity = (target: Athlete, prev: Athlete) => {
      if (!target.flag && prev.flag) target.flag = prev.flag;
      if (!target.homeCountry && prev.homeCountry) target.homeCountry = prev.homeCountry;
      if (!target.hometown && prev.hometown) target.hometown = prev.hometown;
      if (!target.instagram && prev.instagram) target.instagram = prev.instagram;
      for (const c of prev.countries || []) {
        if (!target.countries.includes(c)) target.countries.push(c);
      }
    };

    if (!payload.memberTabs || payload.memberTabs.length === 0) {
      for (const prev of previousBySlug.values()) {
        if (!prev.foundations) continue;
        const canonicalName =
          findCanonicalAthleteName(prev.name) || prev.name.trim().replace(/\s+/g, " ");
        let athlete = athleteMap.get(canonicalName);
        if (!athlete) {
          athlete = getOrCreateAthlete(canonicalName, divisionFromGender(prev.gender)) ?? undefined;
        }
        if (athlete) {
          hydratePriorIdentity(athlete, prev);
          if (!athlete.foundations) {
            athlete.foundations = prev.foundations;
          }
        }
      }
    } else if ((payload.failedMemberTabs?.length || 0) > 0) {
      for (const failedName of payload.failedMemberTabs || []) {
        const canonicalName =
          findCanonicalAthleteName(failedName) || failedName.trim().replace(/\s+/g, " ");
        let athlete = athleteMap.get(canonicalName);
        const prev = previousBySlug.get(createSlug(canonicalName));
        if (!athlete && prev?.foundations) {
          athlete = getOrCreateAthlete(canonicalName, divisionFromGender(prev.gender)) ?? undefined;
        }
        if (!athlete || !prev?.foundations) continue;
        hydratePriorIdentity(athlete, prev);
        if (!athlete.foundations) {
          athlete.foundations = prev.foundations;
        }
      }
    }
  }

  // Rankings (flags, countries, divisions, Instagram handles, and explicit hometowns)
  const processRankings = (rankings: string[][], division: string) => {
    const header = findHeaderRow(rankings, [["name", "player"], ["flag", "🏴", "country"]]);
    if (!header) return;

    const nameCol = header.getCol(["name", "player"]);
    const flagCol = header.getCol(["flag", "🏴"]);
    const countryCol = header.getCol(["country", "nation", "nationality", "representing"]);
    const igCol = header.getCol(["ig", "instagram", "instagram handle", "ig handle"]);
    const hometownCol = header.getCol(["home town", "hometown", "home city"]);

    for (let i = header.headerIdx + 1; i < rankings.length; i++) {
      const row = rankings[i];
      const name = getCell(row, nameCol);
      if (!name) continue;

      const canonicalName = findCanonicalAthleteName(name) || name;
      const athlete = athleteMap.get(canonicalName);
      if (!athlete) continue;
      maybePromoteSpacedAthleteName(athlete, name);

      if (athlete.gender === "open") {
        athlete.gender = division === "F" ? "women" : "men";
      }

      const rawFlag = formatEntityFlags(getCell(row, flagCol));
      const rawCountry = getCell(row, countryCol);
      const rankCountries = resolveCountryEntities(rawCountry, rawFlag);
      const combinedFlag =
        rawFlag ||
        formatEntityFlags(rankCountries.map((c) => c.flag).filter(Boolean).join(" "));
      if (combinedFlag && (!athlete.flag || combinedFlag.length > athlete.flag.length)) {
        athlete.flag = combinedFlag;
      }
      if (rankCountries.length > 0) {
        if (!athlete.homeCountry) {
          athlete.homeCountry = rankCountries[0].name;
        }
        for (const ent of rankCountries) {
          if (ent.name && !athlete.countries.includes(ent.name)) {
            athlete.countries.push(ent.name);
          }
        }
      }

      if (igCol >= 0 && !athlete.instagram) {
        const ig = normalizeInstagramHandle(getCell(row, igCol));
        if (ig) athlete.instagram = ig;
      }

      if (hometownCol >= 0 && !athlete.hometown) {
        const rawHometown = getCell(row, hometownCol).replace(/\s+/g, " ").trim();
        if (rawHometown && rawHometown !== "?" && !isPlaceholderValue(rawHometown)) {
          athlete.hometown = rawHometown;
        }
      }
    }
  };

  processRankings(speedRankingsMRaw, "M");
  processRankings(speedRankingsFRaw, "F");
  processRankings(skillRankingsMRaw, "M");
  processRankings(skillRankingsFRaw, "F");

  const globalCities = new Set<string>();
  const globalCountries = new Set<string>();
  const tickerCandidates: TickerEvent[] = [];
  const courseDict = new Map<string, number>();
  const courseIndex: string[] = [];
  const courseLabels: string[] = [];
  const getCourseId = (
    track: Track,
    normalizedCourse: string,
    displayLabel: string,
    locSuffix = "",
  ): number => {
    const dictKey = `${track}:${normalizedCourse}${locSuffix}`;
    const existing = courseDict.get(dictKey);
    if (existing !== undefined) return existing;
    const id = courseIndex.length;
    courseIndex.push(normalizedCourse);
    courseLabels.push(displayLabel || normalizedCourse);
    courseDict.set(dictKey, id);
    return id;
  };

  // Track monthly cumulative growth for sparklines (last 8 active months)
  const runsByMonth = new Map<string, number>();
  const playersFirstMonth = new Map<string, string>();
  const countriesFirstMonth = new Map<string, string>();
  const spotsFirstMonth = new Map<string, string>();
  const spotKeyByName = new Map<string, string>();

  // Pass 2: Link Setters & build mappable Spots AFTER Players/Coaches/Rankings so canonical casing
  // and flags from live feeds always win over course-sheet spelling differences.
  const spotSlugCount = new Map<string, number>();

  for (const record of parsedCourseRecords) {
    if (record.city) globalCities.add(record.city);
    if (record.country) {
      for (const ent of resolveCountryEntities(record.country, record.flag)) {
        if (ent.name) globalCountries.add(ent.name);
      }
    }
    const normCourse = normalizeSpotKey(record.name);
    const normCity = normalizeForSearch(record.city);
    const normCountry = normalizeForSearch(record.country);
    const locSuffix = normCity || normCountry ? `:${normCity}:${normCountry}` : "";
    const uniqueSpotKey = normCourse ? `${record.track}:${normCourse}${locSuffix}` : "";
    if (normCourse && uniqueSpotKey && !spotKeyByName.has(`${record.track}:${normCourse}`)) {
      spotKeyByName.set(`${record.track}:${normCourse}`, uniqueSpotKey);
    }

    if (uniqueSpotKey && record.dateSetTs > 0 && /^\d{4}-\d{2}-\d{2}$/.test(record.dateSet)) {
      const setMonth = record.dateSet.slice(0, 7);
      if (!spotsFirstMonth.has(uniqueSpotKey) || setMonth < spotsFirstMonth.get(uniqueSpotKey)!) {
        spotsFirstMonth.set(uniqueSpotKey, setMonth);
      }
    }

    const hasNameCollision = (courseNameCounts.get(`${record.track}:${normCourse}`) || 0) > 1;
    const baseSpotSlug =
      createSlug(
        hasNameCollision && record.city
          ? `${record.track}-${record.name}-${record.city}`
          : `${record.track}-${record.name}`,
      ) || `${record.track}-spot-${spots.length + 1}`;
    const existingSpotCount = spotSlugCount.get(baseSpotSlug) || 0;
    const spotSlug =
      existingSpotCount === 0 ? baseSpotSlug : `${baseSpotSlug}-${existingSpotCount + 1}`;
    spotSlugCount.set(baseSpotSlug, existingSpotCount + 1);
    const spotId = `spot-${spotSlug}`;

    const courseLabel =
      hasNameCollision && record.city
        ? `${record.name.trim()} (${record.city})`
        : record.name.trim();
    const courseId = normCourse
      ? getCourseId(record.track, normCourse, courseLabel, hasNameCollision ? locSuffix : "")
      : undefined;

    const creditedOnCourse = new Set<string>();
    const leadSlugs: string[] = [];
    const leadNames: string[] = [];
    const assistSlugs: string[] = [];
    const assistNames: string[] = [];
    let primarySetter: Athlete | null = null;

    const creditSetter = (rawName: string, role: "lead" | "assist") => {
      const athlete = getOrCreateAthlete(rawName, "");
      if (!athlete || creditedOnCourse.has(athlete.slug)) return;
      creditedOnCourse.add(athlete.slug);
      if (!primarySetter) primarySetter = athlete;
      if (role === "lead") {
        leadSlugs.push(athlete.slug);
        leadNames.push(athlete.name);
      } else {
        assistSlugs.push(athlete.slug);
        assistNames.push(athlete.name);
      }
      if (!athlete.setterCourses) athlete.setterCourses = [];
      const logEntry: SetterCourseLog = {
        spotId,
        track: record.track,
        name: record.name,
        role,
        dateSet: record.dateSet,
        timestamp: record.dateSetTs || undefined,
        city: record.city,
        state: record.state || undefined,
        country: record.country,
        flag: record.flag,
        lat: record.coords?.lat,
        lng: record.coords?.lng,
        rulesUrl: record.rulesUrl,
        googleMapsUrl: record.googleMapsUrl,
        lengthMeters: record.lengthMeters,
        courseType: record.courseType,
      };
      athlete.setterCourses.push(logEntry);
    };

    for (const leadName of record.rawLeads) {
      creditSetter(leadName, "lead");
    }
    for (const assistName of record.rawAssists) {
      creditSetter(assistName, "assist");
    }

    if (record.coords) {
      spots.push({
        id: spotId,
        slug: spotSlug,
        track: record.track,
        name: record.name,
        city: record.city,
        state: record.state || undefined,
        country: record.country,
        flag: record.flag,
        lat: record.coords.lat,
        lng: record.coords.lng,
        dateSet: record.dateSet !== "?" ? record.dateSet : undefined,
        leadSlugs,
        assistSlugs,
        leadNames,
        assistNames,
        rulesUrl: record.rulesUrl,
        googleMapsUrl: record.googleMapsUrl,
        lengthMeters: record.lengthMeters,
        courseType: record.courseType,
        points: record.points,
        description: record.description,
        courseId,
      });
    } else if (leadSlugs.length > 0 || assistSlugs.length > 0) {
      unmappedCourses.push({
        id: spotId,
        track: record.track,
        name: record.name,
        city: record.city,
        country: record.country,
        leadSlugs,
        assistSlugs,
      });
    }

    // Surface newly set courses in the live ticker & recent activity feed
    if (record.dateSetTs > 0 && primarySetter) {
      const setterAthlete: Athlete = primarySetter;
      const locLabel = record.city || record.country || "Spot";
      const coLeadExtra = leadNames.length > 1 ? ` · +${leadNames.length - 1} co-lead` : "";
      tickerCandidates.push({
        id: `spot-set-${spotId}`,
        type: "spot",
        athleteSlug: setterAthlete.slug,
        athleteName: setterAthlete.name,
        athleteFlag: setterAthlete.flag || record.flag || "",
        track: record.track,
        spotId: record.coords ? spotId : undefined,
        title: `Set ${record.name}`,
        subtitle: `${record.track.toUpperCase()} · ${locLabel}${coLeadExtra}`,
        date: record.dateSet,
        timestamp: record.dateSetTs + 500,
        videoUrl: record.rulesUrl,
      });
    }
  }

  const collidingSpotKeys = getCollidingSpotNameKeys(spots);
  const spotsByTrackAndKey = new Map<string, SpotRecord[]>();
  for (const spot of spots) {
    const key = `${spot.track}:${normalizeSpotKey(spot.name)}`;
    const bucket = spotsByTrackAndKey.get(key);
    if (bucket) bucket.push(spot);
    else spotsByTrackAndKey.set(key, [spot]);
  }
  const spotClearerMap = new Map<
    string,
    Map<string, { date?: string; videoUrl?: string; ts: number }>
  >();
  const spotClipCounts = new Map<string, number>();
  const spotFirstClears = new Map<
    string,
    { ts: number; feedOrder: number; entry: SpotFirstClear }
  >();

  let totalSpeedRuns = 0;
  let totalSkillRuns = 0;
  let totalFreeRuns = 0;
  let totalFoundationsProofs = 0;
  let totalFoundationsEarned = 0;
  let totalEtherAthletes = 0;
  let totalVideoProofs = 0;

  Array.from(athleteMap.values()).forEach((athlete) => {
    let speCount = 0;
    let skiCount = 0;
    let freCount = 0;
    for (let i = 0; i < athlete.runs.length; i++) {
      const t = athlete.runs[i].track;
      if (t === "speed") speCount += 1;
      else if (t === "skill") skiCount += 1;
      else freCount += 1;
    }
    athlete.speedRuns = speCount;
    athlete.speedLevel = calculateLevel(speCount);

    athlete.skillRuns = skiCount;
    athlete.skillLevel = calculateLevel(skiCount);

    athlete.freeRuns = freCount;
    athlete.freeLevel = calculateLevel(freCount);

    athlete.totalRuns = speCount + skiCount + freCount;
    athlete.level = calculateLevel(athlete.totalRuns);

    totalSpeedRuns += athlete.speedRuns;
    totalSkillRuns += athlete.skillRuns;
    totalFreeRuns += athlete.freeRuns;

    if (athlete.totalRuns + (athlete.foundations?.completedCount || 0) >= 100) {
      totalEtherAthletes += 1;
    }

    let athleteVideoProofs = 0;
    if (athlete.foundations) {
      athleteVideoProofs += athlete.foundations.videoProofCount;
      totalVideoProofs += athlete.foundations.videoProofCount;
      totalFoundationsProofs += athlete.foundations.completedCount;
      for (const assignment of athlete.foundations.assignments) {
        if (assignment.completed && assignment.date && /^\d{4}-\d{2}-\d{2}$/.test(assignment.date)) {
          const monthKey = assignment.date.slice(0, 7);
          runsByMonth.set(monthKey, (runsByMonth.get(monthKey) || 0) + 1);
        }
      }
      if (athlete.foundations.earned) {
        totalFoundationsEarned += 1;
      }
    }

    const citySet = new Set<string>();
    const countrySet = new Set<string>();
    for (const rawC of athlete.countries) {
      for (const ent of resolveCountryEntities(rawC, "")) {
        if (ent.name) countrySet.add(ent.name);
      }
    }
    const courseSearchSet = new Set<string>();
    const courseIdSet = new Set<number>();

    // Chronological order: dated runs first (oldest -> newest), undated runs (ts === 0) after
    // so newly logged undated runs never hijack Run #1 in Milestone Audits.
    // Because Google Sheets LIVE FEED tabs insert newest rows at the top, larger `feedOrder`
    // indicates an earlier same-day send (`b.feedOrder - a.feedOrder`).
    const sortedRuns = athlete.runs
      .map((run, originalIdx) => ({
        run,
        originalIdx,
        feedOrder: run.feedOrder,
        ts: run.timestamp ?? parseSafeDate(run.date).ts,
      }))
      .sort((a, b) => {
        const tieBreak =
          typeof a.feedOrder === "number" &&
          typeof b.feedOrder === "number" &&
          a.feedOrder !== b.feedOrder
            ? b.feedOrder - a.feedOrder
            : a.originalIdx - b.originalIdx;
        if (a.ts > 0 && b.ts > 0) return a.ts - b.ts || tieBreak;
        if (a.ts > 0) return -1;
        if (b.ts > 0) return 1;
        return tieBreak;
      });

    const speedHistory: { name: string; date: string; track: Track; flag?: string; videoUrl?: string }[] = [];
    const skillHistory: { name: string; date: string; track: Track; flag?: string; videoUrl?: string }[] = [];
    const freeHistory: { name: string; date: string; track: Track; flag?: string; videoUrl?: string }[] = [];
    const courseRepeatCounts = new Map<string, number>();
    const audits: AuditMilestone[] = [];

    let latestTs = 0;
    let latestDateStr: string | undefined;

    // Derive fallback athlete flag from verified run countries if rankings omitted one
    if (!athlete.flag) {
      for (const { run } of sortedRuns) {
        const inferred = run.flag || (run.country ? resolveCountryFlag(run.country) : "");
        if (inferred) {
          athlete.flag = inferred;
          break;
        }
      }
    }

    // Map dates where the athlete unambiguously trained in a single recorded city so city-less runs
    // on colliding course names (e.g. "The Alley") resolve to the right city's spot.
    const unambiguousCityByDate = new Map<string, { city: string; country: string } | null>();
    for (const { run } of sortedRuns) {
      if (!run.city || !run.date || run.date === "?") continue;
      const prev = unambiguousCityByDate.get(run.date);
      if (prev === undefined) {
        unambiguousCityByDate.set(run.date, { city: run.city, country: run.country || "" });
      } else if (prev !== null && normalizeForSearch(prev.city) !== normalizeForSearch(run.city)) {
        unambiguousCityByDate.set(run.date, null);
      }
    }

    for (const { run, ts } of sortedRuns) {
      const formatted = run.date;
      if (run.course) {
        const normCourse = normalizeSpotKey(run.course);
        if (normCourse) {
          courseSearchSet.add(normCourse);
          const hasCollision = (courseNameCounts.get(`${run.track}:${normCourse}`) || 0) > 1;
          if (hasCollision && !run.city && formatted && formatted !== "?") {
            const inferredSameDay = unambiguousCityByDate.get(formatted);
            if (inferredSameDay) {
              const matchedMeta = courseLocations.get(
                `${run.track}:norm:${normCourse}:city:${normalizeForSearch(inferredSameDay.city)}`,
              );
              if (matchedMeta) {
                run.city = matchedMeta.city;
                run.country = matchedMeta.country || inferredSameDay.country;
                run.location = matchedMeta.full || [run.city, run.country].filter(Boolean).join(", ");
                if (matchedMeta.flag && !run.flag) run.flag = matchedMeta.flag;
              }
            }
          }
          const runCityNorm = normalizeForSearch(run.city);
          const runCountryNorm = normalizeForSearch(run.country);
          const runLocSuffix =
            hasCollision && (runCityNorm || runCountryNorm)
              ? `:${runCityNorm}:${runCountryNorm}`
              : "";
          const runCourseLabel =
            hasCollision && run.city
              ? `${run.course.trim()} (${run.city})`
              : run.course.trim();
          courseIdSet.add(getCourseId(run.track, normCourse, runCourseLabel, runLocSuffix));

          if (run.track === "speed" || run.track === "skill") {
            const candidateSpots = spotsByTrackAndKey.get(`${run.track}:${normCourse}`);
            if (candidateSpots) {
              for (const spot of candidateSpots) {
                if (!doesRunMatchSpot(run, spot, collidingSpotKeys)) continue;
                if (typeof spot.courseId === "number") {
                  courseIdSet.add(spot.courseId);
                }
                let clearers = spotClearerMap.get(spot.id);
                if (!clearers) {
                  clearers = new Map<string, { date?: string; videoUrl?: string; ts: number }>();
                  spotClearerMap.set(spot.id, clearers);
                }
                const runDate = formatted && formatted !== "?" ? formatted : undefined;
                const prevClear = clearers.get(athlete.slug);
                if (!prevClear) {
                  clearers.set(athlete.slug, {
                    date: runDate,
                    videoUrl: run.videoUrl,
                    ts,
                  });
                } else {
                  const preferIncomingProof =
                    Boolean(run.videoUrl) && (!prevClear.videoUrl || ts >= prevClear.ts);
                  const preferIncomingDate =
                    !prevClear.videoUrl && !run.videoUrl && ts > prevClear.ts;
                  if (preferIncomingProof || preferIncomingDate) {
                    clearers.set(athlete.slug, {
                      date: runDate ?? prevClear.date,
                      videoUrl: run.videoUrl ?? prevClear.videoUrl,
                      ts: Math.max(ts, prevClear.ts),
                    });
                  } else if (!prevClear.date && runDate) {
                    clearers.set(athlete.slug, {
                      ...prevClear,
                      date: runDate,
                    });
                  }
                }
                spotClipCounts.set(spot.id, (spotClipCounts.get(spot.id) || 0) + 1);

                const existingFirst = spotFirstClears.get(spot.id);
                const runFeedOrder =
                  typeof run.feedOrder === "number" ? run.feedOrder : -1;
                const isSameDayEarlierRow =
                  existingFirst !== undefined &&
                  ts === existingFirst.ts &&
                  (runFeedOrder >= 0 &&
                  existingFirst.feedOrder >= 0 &&
                  runFeedOrder !== existingFirst.feedOrder
                    ? runFeedOrder > existingFirst.feedOrder
                    : athlete.slug < existingFirst.entry.athleteSlug);
                const isEarlierDated =
                  ts > 0 &&
                  (!existingFirst ||
                    existingFirst.ts <= 0 ||
                    ts < existingFirst.ts ||
                    isSameDayEarlierRow);
                if (!existingFirst || isEarlierDated) {
                  spotFirstClears.set(spot.id, {
                    ts,
                    feedOrder: runFeedOrder,
                    entry: {
                      athleteSlug: athlete.slug,
                      athleteName: athlete.name,
                      athleteFlag: athlete.flag || undefined,
                      date: formatted && formatted !== "?" ? formatted : "Recorded",
                      videoUrl: run.videoUrl,
                    },
                  });
                }
              }
            }
          }
        }
        if (run.track === "speed" || run.track === "skill") {
          const repeatCityPart = normalizeForSearch(run.city);
          const repeatKey = repeatCityPart
            ? `${run.track}:${run.course.trim().toLowerCase()}:${repeatCityPart}`
            : `${run.track}:${run.course.trim().toLowerCase()}`;
          const nextCount = (courseRepeatCounts.get(repeatKey) || 0) + 1;
          courseRepeatCounts.set(repeatKey, nextCount);
          if (nextCount > 1) {
            run.repeatIndex = nextCount;
          }
        }
      }
      if (run.city) {
        citySet.add(run.city);
        globalCities.add(run.city);
      }
      if (run.country) {
        for (const ent of resolveCountryEntities(run.country, run.flag)) {
          if (ent.name) {
            countrySet.add(ent.name);
            globalCountries.add(ent.name);
          }
        }
      }
      if (run.videoUrl) {
        athleteVideoProofs += 1;
        totalVideoProofs += 1;
      }

      if (ts > 0) {
        const monthKey = formatted.slice(0, 7);
        runsByMonth.set(monthKey, (runsByMonth.get(monthKey) || 0) + 1);
        if (!playersFirstMonth.has(athlete.slug) || monthKey < playersFirstMonth.get(athlete.slug)!) {
          playersFirstMonth.set(athlete.slug, monthKey);
        }
        if (run.country) {
          if (!countriesFirstMonth.has(run.country) || monthKey < countriesFirstMonth.get(run.country)!) {
            countriesFirstMonth.set(run.country, monthKey);
          }
        }
        if (run.course) {
          const normSpot = normalizeSpotKey(run.course);
          const rawSpotKey = normSpot ? `${run.track}:${normSpot}` : "";
          const resolvedSpotKey = rawSpotKey
            ? uniqueSpots.has(rawSpotKey)
              ? rawSpotKey
              : spotKeyByName.get(rawSpotKey) || ""
            : "";
          if (resolvedSpotKey && uniqueSpots.has(resolvedSpotKey)) {
            if (!spotsFirstMonth.has(resolvedSpotKey) || monthKey < spotsFirstMonth.get(resolvedSpotKey)!) {
              spotsFirstMonth.set(resolvedSpotKey, monthKey);
            }
          }
        }
        if (ts > latestTs) {
          latestTs = ts;
          latestDateStr = formatted;
        }
      }

      let trackLevelBefore: number;
      let trackLevelAfter: number;
      let trackAbbr: "SPE" | "SKI" | "FRE";
      let currentHistory: typeof speedHistory;

      if (run.track === "speed") {
        trackLevelBefore = speedHistory.length;
        speedHistory.push({ name: run.course, date: formatted, track: "speed", flag: run.flag, videoUrl: run.videoUrl });
        trackLevelAfter = speedHistory.length;
        trackAbbr = "SPE";
        currentHistory = speedHistory;
      } else if (run.track === "skill") {
        trackLevelBefore = skillHistory.length;
        skillHistory.push({ name: run.course, date: formatted, track: "skill", flag: run.flag, videoUrl: run.videoUrl });
        trackLevelAfter = skillHistory.length;
        trackAbbr = "SKI";
        currentHistory = skillHistory;
      } else {
        trackLevelBefore = freeHistory.length;
        freeHistory.push({ name: run.course, date: formatted, track: "free", flag: run.flag, videoUrl: run.videoUrl });
        trackLevelAfter = freeHistory.length;
        trackAbbr = "FRE";
        currentHistory = freeHistory;
      }

      if (trackLevelAfter > trackLevelBefore && (trackLevelAfter === 1 || trackLevelAfter % 10 === 0)) {
        const slice = currentHistory.slice(trackLevelAfter === 1 ? -1 : -10);
        const coursesForAudit = slice.map((item) => {
          const itemKey = item.name.trim().toLowerCase();
          const loc =
            courseLocations.get(`${item.track}:${itemKey}`) ?? courseLocations.get(itemKey);
          return {
            name: item.name,
            date: item.date,
            flag: item.flag || loc?.flag || "",
            videoUrl: item.videoUrl,
          };
        });
        audits.push({
          level: trackLevelAfter,
          date: formatted,
          timestamp: ts,
          track: trackAbbr,
          courses: coursesForAudit,
        });

        if (ts > 0 && trackLevelAfter >= 10) {
          tickerCandidates.push({
            id: `ms-${athlete.slug}-${trackAbbr}-${trackLevelAfter}`,
            type: "milestone",
            athleteSlug: athlete.slug,
            athleteName: athlete.name,
            athleteFlag: athlete.flag || "",
            track: run.track,
            milestoneLevel: trackLevelAfter,
            title: `Reached LVL ${trackLevelAfter} ${run.track.toUpperCase()}`,
            subtitle: run.course,
            date: formatted,
            timestamp: ts + 1000,
            videoUrl: run.videoUrl,
          });
        }
      }

      if (ts > 0) {
        tickerCandidates.push({
          id: `ev-${athlete.slug}-${run.id}`,
          type: "run",
          athleteSlug: athlete.slug,
          athleteName: athlete.name,
          athleteFlag: athlete.flag || "",
          track: run.track,
          title: run.course,
          subtitle: `${run.track.toUpperCase()}${run.city ? ` · ${run.city}` : ""}`,
          date: formatted,
          timestamp: ts,
          videoUrl: run.videoUrl,
        });
      }
    }

    if (athlete.foundations?.earned) {
      const latestProof = athlete.foundations.assignments
        .map((a) => ({ a, parsed: parseSafeDate(a.date || "") }))
        .sort((x, y) => y.parsed.ts - x.parsed.ts)[0];
      const fTs = latestProof?.parsed.ts || 0;
      if (fTs > latestTs) {
        latestTs = fTs;
        latestDateStr = latestProof.parsed.formatted;
      }
      const totalFnd = athlete.foundations.totalCount || FOUNDATIONS_REQUIRED_CLIPS;
      const completedFnd = athlete.foundations.completedCount || totalFnd;
      tickerCandidates.push({
        id: `fnd-${athlete.slug}`,
        type: "foundations",
        athleteSlug: athlete.slug,
        athleteName: athlete.name,
        athleteFlag: athlete.flag || "",
        title: `Earned Foundations (${completedFnd}/${totalFnd})`,
        subtitle: "Verified Beginner Curriculum",
        date: latestProof?.parsed.formatted || "Verified",
        timestamp: fTs || 1,
        videoUrl: latestProof?.a.videoUrl,
      });
    } else if (athlete.foundations && athlete.foundations.completedCount >= 5) {
      const datedCompleted = athlete.foundations.assignments
        .filter((a) => a.completed)
        .map((a) => ({ a, parsed: parseSafeDate(a.date || "") }))
        .filter((x) => x.parsed.ts > 0)
        .sort((x, y) => x.parsed.ts - y.parsed.ts);
      const totalFnd = athlete.foundations.totalCount || FOUNDATIONS_REQUIRED_CLIPS;
      const completedCount = athlete.foundations.completedCount;
      const halfwayCheckpoint = Math.ceil(totalFnd / 2);
      const finalStretchCheckpoint = Math.max(halfwayCheckpoint + 1, Math.round(totalFnd * 0.75));
      const reachedCheckpoint =
        completedCount >= finalStretchCheckpoint
          ? finalStretchCheckpoint
          : completedCount >= halfwayCheckpoint
            ? halfwayCheckpoint
            : 5;
      const checkpointProof =
        datedCompleted[Math.min(datedCompleted.length - 1, reachedCheckpoint - 1)] ??
        datedCompleted[datedCompleted.length - 1];
      if (checkpointProof) {
        const fTs = checkpointProof.parsed.ts;
        if (fTs > latestTs) {
          latestTs = fTs;
          latestDateStr = checkpointProof.parsed.formatted;
        }
        tickerCandidates.push({
          id: `fnd-ms-${athlete.slug}-${reachedCheckpoint}`,
          type: "foundations",
          athleteSlug: athlete.slug,
          athleteName: athlete.name,
          athleteFlag: athlete.flag || "",
          title: `Foundations ${completedCount}/${totalFnd}`,
          subtitle:
            reachedCheckpoint === finalStretchCheckpoint
              ? `Final stretch to ${totalFnd}/${totalFnd}`
              : reachedCheckpoint === halfwayCheckpoint
                ? "Halfway through Foundations"
                : "Foundations momentum",
          date: checkpointProof.parsed.formatted,
          timestamp: fTs,
          videoUrl: checkpointProof.a.videoUrl,
        });
      }
    }

    // Finalize Setter stats & chronological setter course log (newest first)
    const setterCourses = athlete.setterCourses || [];
    if (setterCourses.length > 0) {
      setterCourses.sort((a, b) => {
        const tsDiff = (b.timestamp || 0) - (a.timestamp || 0);
        if (tsDiff !== 0) return tsDiff;
        return a.name.localeCompare(b.name);
      });
      const setterCitySet = new Set<string>();
      const setterCountrySet = new Set<string>();
      let leadSets = 0;
      let assistSets = 0;
      let speedSets = 0;
      let skillSets = 0;
      let speedLeadSets = 0;
      let skillLeadSets = 0;
      let latestSetTs = 0;
      let latestSetDate: string | undefined;

      for (const sc of setterCourses) {
        if (sc.role === "lead") {
          leadSets += 1;
          if (sc.track === "speed") speedLeadSets += 1;
          else skillLeadSets += 1;
        } else {
          assistSets += 1;
        }
        if (sc.track === "speed") speedSets += 1;
        else skillSets += 1;
        if (sc.city) setterCitySet.add(sc.city);
        if (sc.country) setterCountrySet.add(sc.country);
        if (sc.timestamp && sc.timestamp > latestSetTs) {
          latestSetTs = sc.timestamp;
          latestSetDate = sc.dateSet;
        }
      }

      const sortedSetterCities = Array.from(setterCitySet).sort();
      const sortedSetterCountries = Array.from(setterCountrySet).sort();

      athlete.setterStats = {
        totalSets: leadSets + assistSets,
        leadSets,
        assistSets,
        speedSets,
        skillSets,
        speedLeadSets,
        skillLeadSets,
        uniqueCities: sortedSetterCities.length,
        uniqueCountries: sortedSetterCountries.length,
        cities: sortedSetterCities,
        countries: sortedSetterCountries,
        latestSetDate,
      };
      athlete.setterCourses = setterCourses;

      // Seed geography for setter-only profiles so country filters and passport headers work cleanly
      if (athlete.totalRuns === 0) {
        setterCitySet.forEach((c) => citySet.add(c));
        setterCountrySet.forEach((c) => countrySet.add(c));
        if (latestSetTs > latestTs && latestSetDate) {
          latestDateStr = latestSetDate;
        }
      }
    } else {
      athlete.setterCourses = undefined;
    }

    // Derive homeCountry and dual-flag countries from nationality flag(s) when absent
    if (athlete.flag) {
      const flagEntities = resolveCountryEntities("", athlete.flag);
      if (!athlete.homeCountry && flagEntities.length > 0) {
        athlete.homeCountry = flagEntities[0].name;
      }
      for (const ent of flagEntities) {
        if (ent.name) countrySet.add(ent.name);
      }
    }
    if (athlete.homeCountry) {
      const canonicalHome = canonicalizeCountryName(athlete.homeCountry);
      athlete.homeCountry = canonicalHome;
      if (athlete.coaching || countrySet.size === 0) {
        countrySet.add(canonicalHome);
      }
    }

    // Precompute best playable clip for Spotlight cards & quick preview without hydrating full run logs
    let bestEmbedClip: { clip: AthleteFeaturedClip; ts: number; idx: number } | null = null;
    let bestAnyClip: { clip: AthleteFeaturedClip; ts: number; idx: number } | null = null;
    for (let sIdx = 0; sIdx < sortedRuns.length; sIdx++) {
      const { run: sRun, ts: sTs } = sortedRuns[sIdx];
      if (!sRun.videoUrl) continue;
      const candidate: AthleteFeaturedClip = {
        videoUrl: sRun.videoUrl,
        course: sRun.course,
        track: sRun.track,
        date: sRun.date,
        city: sRun.city || undefined,
        flag: sRun.flag || undefined,
      };
      const embed = resolveVideoEmbed(sRun.videoUrl);
      const isInlinePlayable =
        embed?.provider === "youtube" ||
        embed?.provider === "direct" ||
        embed?.provider === "vimeo";
      if (isInlinePlayable) {
        if (
          !bestEmbedClip ||
          sTs > bestEmbedClip.ts ||
          (sTs === bestEmbedClip.ts && sIdx >= bestEmbedClip.idx)
        ) {
          bestEmbedClip = { clip: candidate, ts: sTs, idx: sIdx };
        }
      }
      if (
        !bestAnyClip ||
        sTs > bestAnyClip.ts ||
        (sTs === bestAnyClip.ts && sIdx >= bestAnyClip.idx)
      ) {
        bestAnyClip = { clip: candidate, ts: sTs, idx: sIdx };
      }
    }
    athlete.featuredClip = bestEmbedClip?.clip ?? bestAnyClip?.clip;

    const setterCourseIdSet = new Set<number>();
    if (athlete.setterCourses && athlete.setterCourses.length > 0) {
      for (const sc of athlete.setterCourses) {
        const normSc = normalizeSpotKey(sc.name);
        if (normSc) {
          const hasCollision = (courseNameCounts.get(`${sc.track}:${normSc}`) || 0) > 1;
          const scCityNorm = normalizeForSearch(sc.city);
          const scCountryNorm = normalizeForSearch(sc.country);
          const scLocSuffix =
            hasCollision && (scCityNorm || scCountryNorm)
              ? `:${scCityNorm}:${scCountryNorm}`
              : "";
          const scLabel =
            hasCollision && sc.city ? `${sc.name.trim()} (${sc.city})` : sc.name.trim();
          setterCourseIdSet.add(getCourseId(sc.track, normSc, scLabel, scLocSuffix));
        }
      }
    }

    const activityStreaks = computeActivityStreaks(athlete.runs, athlete.foundations);

    athlete.cities = Array.from(citySet).sort();
    athlete.countries = Array.from(countrySet).sort();
    athlete.uniqueCities = athlete.cities.length;
    athlete.uniqueCountries = athlete.countries.length;
    athlete.latestActivityDate = latestDateStr;
    athlete.audits = audits;
    athlete.videoProofCount = athleteVideoProofs;
    athlete.clips30d = activityStreaks.clips30d;
    athlete.clipsYear = activityStreaks.clipsYear;
    athlete.activeMonths = activityStreaks.activeMonths;
    athlete.currentMonthStreak = activityStreaks.currentMonthStreak;
    athlete.bestMonthStreak = activityStreaks.bestMonthStreak;
    athlete.courseSearchKey = Array.from(courseSearchSet).join(" ");
    const extraIdentityTerms = [
      athlete.instagram ? `@${athlete.instagram}` : "",
      athlete.hometown || "",
    ].filter(Boolean);
    athlete.coachSearchKey = athlete.coaching
      ? buildCoachSearchKey(
          athlete.name,
          athlete.coaching,
          athlete.cities,
          athlete.countries,
          extraIdentityTerms,
        )
      : "";
    athlete.setterSearchKey = athlete.setterStats
      ? buildSetterSearchKey(
          athlete.name,
          athlete.setterStats,
          (athlete.setterCourses || []).map((c) => c.name),
          athlete.setterStats.cities || athlete.cities,
          athlete.setterStats.countries || athlete.countries,
          extraIdentityTerms,
        )
      : "";
    athlete.courseIds = courseIdSet.size > 0 ? Array.from(courseIdSet) : undefined;
    athlete.setterCourseIds =
      setterCourseIdSet.size > 0 ? Array.from(setterCourseIdSet) : undefined;
    athlete.detailsLoaded = isAthleteDetailsHydrated({
      detailsLoaded: true,
      totalRuns: athlete.totalRuns,
      runs: athlete.runs,
      foundations: athlete.foundations,
    });
    athlete.searchKey = normalizeForSearch(
      [athlete.name, ...extraIdentityTerms, ...athlete.cities, ...athlete.countries]
        .filter(Boolean)
        .join(" "),
    );
  });

  const allAthletes = Array.from(athleteMap.values());
  const athleteBySlug = new Map<string, Athlete>();
  for (const a of allAthletes) {
    athleteBySlug.set(a.slug, a);
  }

  for (const spot of spots) {
    const clearersForSpot = spotClearerMap.get(spot.id);
    spot.clearerCount = clearersForSpot?.size ?? 0;
    spot.clearClipCount = spotClipCounts.get(spot.id) ?? 0;
    if (clearersForSpot && clearersForSpot.size > 0) {
      const sortedEntries: SpotClearerEntry[] = Array.from(clearersForSpot.entries())
        .sort(([slugA], [slugB]) => {
          const a = athleteBySlug.get(slugA);
          const b = athleteBySlug.get(slugB);
          const aDisc = spot.track === "speed" ? a?.speedRuns || 0 : a?.skillRuns || 0;
          const bDisc = spot.track === "speed" ? b?.speedRuns || 0 : b?.skillRuns || 0;
          if (bDisc !== aDisc) return bDisc - aDisc;
          const totalDiff = (b?.totalRuns || 0) - (a?.totalRuns || 0);
          if (totalDiff !== 0) return totalDiff;
          return (a?.name || slugA).localeCompare(b?.name || slugB);
        })
        .map(([slug, meta]) => {
          const entry: SpotClearerEntry = { slug };
          if (meta.date) entry.date = meta.date;
          if (meta.videoUrl) entry.videoUrl = meta.videoUrl;
          return entry;
        });
      spot.clearers = sortedEntries;
    }
    const pioneer = spotFirstClears.get(spot.id);
    if (pioneer) {
      spot.firstClear = pioneer.entry;
    }
  }

  // Aggregate canonical 24-assignment Foundations curriculum catalog across parsed member sheets
  const foundationsAgg = new Map<
    number,
    {
      title: string;
      isGenericTitle: boolean;
      completedCount: number;
      proofCount: number;
      sampleScore: number;
      sampleVideoUrl?: string;
      sampleAthleteSlug?: string;
      sampleAthleteName?: string;
      sampleAthleteFlag?: string;
    }
  >();
  let maxFoundationsNum = 0;
  for (const athlete of allAthletes) {
    const fnd = athlete.foundations;
    if (!fnd || !Array.isArray(fnd.assignments) || fnd.assignments.length === 0) continue;
    for (const assignment of fnd.assignments) {
      if (!Number.isFinite(assignment.number) || assignment.number < 1) continue;
      if (assignment.number > maxFoundationsNum) maxFoundationsNum = assignment.number;
      const cleanTitle = cleanFoundationsAssignmentTitle(assignment.title, assignment.number);
      const isGeneric = /^training assignment\s+\d+$/i.test(cleanTitle);
      let slot = foundationsAgg.get(assignment.number);
      if (!slot) {
        slot = {
          title: cleanTitle,
          isGenericTitle: isGeneric,
          completedCount: 0,
          proofCount: 0,
          sampleScore: -1,
        };
        foundationsAgg.set(assignment.number, slot);
      } else if (slot.isGenericTitle && !isGeneric) {
        slot.title = cleanTitle;
        slot.isGenericTitle = false;
      }
      if (assignment.completed) slot.completedCount += 1;
      if (assignment.videoUrl) {
        slot.proofCount += 1;
        if (assignment.completed) {
          const dateTs = assignment.date ? parseSafeDate(assignment.date).ts : 0;
          const embed = resolveVideoEmbed(assignment.videoUrl);
          const providerBonus =
            embed?.provider === "youtube" ||
            embed?.provider === "direct" ||
            embed?.provider === "vimeo"
              ? 5_000_000
              : embed?.provider === "tiktok" || embed?.provider === "gdrive-file"
                ? 2_000_000
                : 0;
          const score =
            (fnd.earned ? 10_000_000 : 0) +
            providerBonus +
            Math.min(athlete.totalRuns, 500) * 1_000 +
            (dateTs > 0 ? Math.floor(dateTs / 86_400_000) : 0);
          if (score > slot.sampleScore) {
            slot.sampleScore = score;
            slot.sampleVideoUrl = assignment.videoUrl;
            slot.sampleAthleteSlug = athlete.slug;
            slot.sampleAthleteName = athlete.name;
            slot.sampleAthleteFlag = athlete.flag || undefined;
          }
        }
      }
    }
  }

  let foundationsCatalog: FoundationsCatalogItem[] | undefined;
  if (foundationsAgg.size > 0) {
    const targetMax = Math.max(FOUNDATIONS_REQUIRED_CLIPS, maxFoundationsNum);
    foundationsCatalog = [];
    for (let num = 1; num <= targetMax; num++) {
      const slot = foundationsAgg.get(num);
      foundationsCatalog.push({
        number: num,
        title: slot?.title || `Training Assignment ${num}`,
        completedCount: slot?.completedCount || 0,
        proofCount: slot?.proofCount || 0,
        ...(slot?.sampleVideoUrl
          ? {
              sampleVideoUrl: slot.sampleVideoUrl,
              sampleAthleteSlug: slot.sampleAthleteSlug,
              sampleAthleteName: slot.sampleAthleteName,
              sampleAthleteFlag: slot.sampleAthleteFlag,
            }
          : {}),
      });
    }
  }

  const { players, setters, coaches } = derivePlayerAndCoachLists(allAthletes);
  const recentEvents = deduplicateRecentEvents(tickerCandidates, 40);

  // Build cumulative trend points across the last 8 active months for sparklines.
  // Undated historical records are seeded into the pre-series baseline rather than
  // added onto the final month so sparklines reflect true monthly growth.
  const sortedMonths = Array.from(runsByMonth.keys()).sort();
  const buildCumulativeTrend = (
    monthlyAdditions: Map<string, number>,
    finalTotal: number,
  ): TrendPoint[] => {
    if (sortedMonths.length === 0) {
      return [{ label: "Now", value: finalTotal }];
    }
    let totalDated = 0;
    monthlyAdditions.forEach((n) => {
      totalDated += n;
    });
    let running = Math.max(0, finalTotal - totalDated);
    const allPts: TrendPoint[] = sortedMonths.map((m) => {
      running += monthlyAdditions.get(m) || 0;
      return { label: m, value: running };
    });
    return allPts.slice(-8);
  };

  const playersByFirstMonth = new Map<string, number>();
  playersFirstMonth.forEach((m) => {
    playersByFirstMonth.set(m, (playersByFirstMonth.get(m) || 0) + 1);
  });

  const countriesByFirstMonth = new Map<string, number>();
  countriesFirstMonth.forEach((m) => {
    countriesByFirstMonth.set(m, (countriesByFirstMonth.get(m) || 0) + 1);
  });

  const spotsByFirstMonth = new Map<string, number>();
  spotsFirstMonth.forEach((m) => {
    spotsByFirstMonth.set(m, (spotsByFirstMonth.get(m) || 0) + 1);
  });

  const coachesTrend: TrendPoint[] = [
    { label: "LVL 1", value: coaches.filter((c) => (c.coaching?.l1 || 0) >= 100).length },
    { label: "Strength", value: coaches.filter((c) => (c.coaching?.strength || 0) >= 100).length },
    { label: "Speed", value: coaches.filter((c) => (c.coaching?.speed || 0) >= 100).length },
    { label: "LVL 2", value: coaches.filter((c) => (c.coaching?.l2 || 0) >= 100).length },
  ];

  const totalRuns = totalSpeedRuns + totalSkillRuns + totalFreeRuns;
  const totalClips = totalRuns + totalFoundationsProofs;

  const kpiStats: KpiStats = {
    totalPlayers: players.length,
    totalCoaches: coaches.length,
    totalSetters: setters.length,
    totalRuns,
    totalClips,
    totalSpeedRuns,
    totalSkillRuns,
    totalFreeRuns,
    totalFoundationsProofs,
    totalCountries: globalCountries.size,
    totalCities: globalCities.size,
    totalSpots: uniqueSpots.size,
    mappedSpots: spots.length,
    totalFoundationsEarned,
    totalEtherAthletes,
    totalVideoProofs,
    runsTrend: buildCumulativeTrend(runsByMonth, totalClips),
    playersTrend: buildCumulativeTrend(playersByFirstMonth, players.length),
    countriesTrend: buildCumulativeTrend(countriesByFirstMonth, globalCountries.size),
    spotsTrend: buildCumulativeTrend(spotsByFirstMonth, uniqueSpots.size),
    coachesTrend,
  };

  return {
    players,
    setters,
    coaches,
    allAthletes,
    spots,
    unmappedCourses,
    courseIndex,
    courseLabels,
    foundationsCatalog,
    recentEvents,
    kpiStats,
    generatedAt: Date.now(),
  };
}
