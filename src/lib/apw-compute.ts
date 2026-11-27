import Papa from "papaparse";
import type {
  Athlete,
  AuditMilestone,
  BeginnerCurriculum,
  ComputedAPWState,
  CurriculumAssignment,
  KpiStats,
  TickerEvent,
  Track,
  TrendPoint,
} from "../types.ts";
import {
  calculateLevel,
  createSlug,
  derivePlayerAndCoachLists,
  hydrateSnapshot,
  isSafeHttpUrl,
  normalizeForSearch,
  resolveCountryFlag,
  resolveCountryFromFlag,
  serializeDirectorySnapshot,
  serializeSnapshot,
} from "./apw-utils.ts";

export {
  derivePlayerAndCoachLists,
  hydrateSnapshot,
  serializeDirectorySnapshot,
  serializeSnapshot,
};

export interface RawAPWPayloads {
  speedCoursesCsv: string;
  speedRankingsMCsv: string;
  speedRankingsFCsv: string;
  speedLiveFeedCsv: string;
  skillCoursesCsv: string;
  skillRankingsMCsv: string;
  skillRankingsFCsv: string;
  skillLiveFeedCsv: string;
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
    ["done", "completed", "complete", "status", "check", "checked", "✅", "✅ / ❌"],
  ]);
  const labelCol = header
    ? header.getCol(["assignment", "training assignment", "task", "skill", "drill", "lesson", "challenge"])
    : 1;
  const checkedCol = header
    ? header.getCol(["done", "completed", "complete", "status", "check", "checked", "✅", "✅ / ❌"])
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

    // Supports current sheet format ("Apply your quadrupedal movement (1/26)")
    // and legacy format ("Training Assignment 1")
    const numberedSuffixMatch = label.match(/^(.+?)\s*\((\d+)\s*\/\s*(\d+)\)\s*$/);
    const legacyMatch = !numberedSuffixMatch
      ? label.match(/^training assignment\s+(\d+)$/i)
      : null;

    if (!numberedSuffixMatch && !legacyMatch) continue;

    const number = Number(numberedSuffixMatch ? numberedSuffixMatch[2] : legacyMatch![1]);
    if (numberedSuffixMatch) {
      const denom = Number(numberedSuffixMatch[3]);
      if (Number.isFinite(denom) && denom >= 26) {
        declaredTotal = Math.max(declaredTotal, denom);
      }
    }
    if (!Number.isFinite(number) || number < 1 || seenNumbers.has(number)) continue;
    seenNumbers.add(number);

    const rawChecked = getCell(row, effCheckedCol).toUpperCase();
    const checked = rawChecked === "TRUE" || rawChecked === "YES" || rawChecked === "✅";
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
    earned: totalCount >= 26 && completedCount >= totalCount,
    assignments,
  };
};

const EVENT_PRIORITY: Record<TickerEvent["type"], number> = {
  foundations: 3,
  milestone: 2,
  run: 1,
};

function deduplicateRecentEvents(candidates: TickerEvent[], limit = 40): TickerEvent[] {
  const grouped = new Map<string, TickerEvent[]>();

  for (const ev of candidates) {
    const dayKey = `${ev.athleteSlug}|${ev.date}`;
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
      return b.timestamp - a.timestamp;
    });

    const top = group[0];
    const runCount = group.filter((e) => e.type === "run").length;
    if (top.type === "run" && runCount > 1) {
      deduped.push({
        ...top,
        subtitle: `${top.subtitle} (+${runCount - 1} more)`,
      });
    } else {
      deduped.push(top);
    }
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
  const styleLiveFeedRaw = parseCsvRows(payload.styleLiveFeedCsv || "");
  const coachesRaw = parseCsvRows(payload.coachesCsv);

  const athleteMap = new Map<string, Athlete>();
  const athleteNameLookup = new Map<string, string>();
  const athleteNormalizedLookup = new Map<string, string>();
  const slugCount = new Map<string, number>();

  const normalizeNameKey = (rawName: string): string =>
    rawName.trim().replace(/\s+/g, " ").toLowerCase();

  const findCanonicalAthleteName = (rawName: string): string | undefined => {
    const exactKey = normalizeNameKey(rawName);
    if (!exactKey) return undefined;
    return (
      athleteNameLookup.get(exactKey) ||
      athleteNormalizedLookup.get(normalizeForSearch(exactKey))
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

  const getOrCreateAthlete = (name: string, division: string): Athlete | null => {
    const rawTrimmed = name.trim().replace(/\s+/g, " ");
    if (!rawTrimmed || rawTrimmed.toUpperCase() === "INTERIM TOP TIME") return null;

    const lookupKey = rawTrimmed.toLowerCase();
    const normKey = normalizeForSearch(rawTrimmed);
    const existingCanonical =
      athleteNameLookup.get(lookupKey) || athleteNormalizedLookup.get(normKey);
    const cleanName = existingCanonical || formatNewAthleteName(rawTrimmed);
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
        type: "standard",
        gender: resolvedGender,
        totalRuns: 0,
        level: 0,
        speedRuns: 0,
        speedLevel: 0,
        skillRuns: 0,
        skillLevel: 0,
        styleRuns: 0,
        styleLevel: 0,
        uniqueCities: 0,
        uniqueCountries: 0,
        cities: [],
        countries: [],
        videoProofCount: 0,
        courseSearchKey: "",
        detailsLoaded: true,
        runs: [],
        audits: [],
      };
      athleteMap.set(cleanName, athlete);
      athleteNameLookup.set(lookupKey, cleanName);
      if (normKey && !athleteNormalizedLookup.has(normKey)) {
        athleteNormalizedLookup.set(normKey, cleanName);
      }
    } else if (athlete.gender === "open" && resolvedGender !== "open") {
      athlete.gender = resolvedGender;
    }
    return athlete;
  };

  type CourseMeta = {
    full: string;
    city: string;
    country: string;
    flag: string;
    points?: number;
  };

  const courseLocations = new Map<string, CourseMeta>();
  const uniqueSpots = new Set<string>();
  const countryFlags = new Map<string, string>();

  const normalizeSpotKey = (raw: string): string =>
    normalizeForSearch(raw)
      .replace(/[.,;:!?]+$/g, "")
      .replace(/\s+/g, " ")
      .trim();

  const parseCourses = (rows: string[][], track: Track) => {
    const header = findHeaderRow(rows, [["course", "challenge"], ["city", "country"]]);
    if (!header) return;

    const courseCol = header.getCol(["course", "challenge"]);
    const cityCol = header.getCol(["city"]);
    const stateCol = header.getCol(["state/province", "state", "province"]);
    const countryCol = header.getCol(["country"]);
    const flagCol = header.getCol(["flag", "🏴"]);
    const pointsCol = header.getCol(["points"]);

    for (let i = header.headerIdx + 1; i < rows.length; i++) {
      const row = rows[i];
      const courseName = getCell(row, courseCol);
      if (!courseName) continue;

      const city = getCell(row, cityCol);
      const state = getCell(row, stateCol);
      const country = getCell(row, countryCol);
      const rawFlag = getCell(row, flagCol);
      const flag = resolveCountryFlag(country, rawFlag);
      const rawPoints = getCell(row, pointsCol);
      const parsedPoints = rawPoints ? Number(rawPoints) : NaN;

      const normSpot = normalizeSpotKey(courseName);
      if (normSpot) uniqueSpots.add(`${track}:${normSpot}`);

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
        points: Number.isFinite(parsedPoints) ? parsedPoints : undefined,
      };

      const courseKey = courseName.trim().toLowerCase();
      courseLocations.set(`${track}:${courseKey}`, meta);
      if (!courseLocations.has(courseKey)) {
        courseLocations.set(courseKey, meta);
      }
    }
  };

  parseCourses(speedCoursesRaw, "speed");
  parseCourses(skillCoursesRaw, "skill");

  const processFeed = (feed: string[][], track: "speed" | "skill") => {
    const header = findHeaderRow(feed, [["player"], ["course", "challenge"]]);
    if (!header) return;

    const courseCol = header.getCol(["course", "challenge"]);
    const playerCol = header.getCol(["player"]);
    const statusOrTimeCol =
      track === "skill"
        ? header.getCol(["✅ / ❌", "status", "completed", "time"])
        : header.getCol(["time", "status"]);
    const divisionCol = header.getCol(["division"]);
    const dateCol = header.getCol(["date"]);
    const pointsCol = header.getCol(["points"]);
    const flagCol = header.getCol(["🏴", "flag"]);
    const videoCol = header.getCol(["video proof", "video", "video url", "proof", "clip", "link", "url"]);

    const seenExactRows = new Set<string>();

    for (let i = header.headerIdx + 1; i < feed.length; i++) {
      const row = feed[i];
      if (!row) continue;

      const course = getCell(row, courseCol);
      const player = getCell(row, playerCol);
      if (!course || !player) continue;

      const statusOrTime = getCell(row, statusOrTimeCol);
      if (track === "skill") {
        if (!statusOrTime || statusOrTime === "?" || statusOrTime.includes("❌")) {
          continue;
        }
      } else {
        if (!statusOrTime || statusOrTime === "?") {
          continue;
        }
      }

      const division = getCell(row, divisionCol).toUpperCase();
      const rawDate = getCell(row, dateCol) || "?";
      const { formatted: formattedDate, ts } = parseSafeDate(rawDate);
      const rawPoints = getCell(row, pointsCol);
      const parsedPoints = rawPoints ? Number(rawPoints) : NaN;
      const rowFlag = getCell(row, flagCol).replace(/\s+/g, " ");
      const videoUrl = extractSafeHttpUrl(getCell(row, videoCol));

      const courseKey = course.trim().toLowerCase();
      const normSpot = normalizeSpotKey(course);
      if (normSpot) uniqueSpots.add(`${track}:${normSpot}`);

      const athlete = getOrCreateAthlete(player, division);
      if (athlete) {
        // Deduplicate exact identical sheet rows (same athlete, track, course, date, video, and result)
        if (formattedDate !== "?" || videoUrl) {
          const exactKey = `${athlete.slug}|${track}|${courseKey}|${formattedDate}|${videoUrl || ""}|${statusOrTime.toLowerCase()}`;
          if (seenExactRows.has(exactKey)) {
            continue;
          }
          seenExactRows.add(exactKey);
        }

        if (rowFlag && !athlete.flag) {
          athlete.flag = rowFlag;
        }

        const loc =
          courseLocations.get(`${track}:${courseKey}`) ?? courseLocations.get(courseKey);

        athlete.runs.push({
          id: `run-${track}-${i}-${createSlug(course) || i}`,
          track,
          date: formattedDate,
          timestamp: ts,
          course,
          location: loc?.full || "Unknown Location",
          city: loc?.city || "",
          country: loc?.country || "",
          flag: loc?.flag || "",
          points: Number.isFinite(parsedPoints) ? parsedPoints : loc?.points,
          videoUrl,
        });
      }
    }
  };

  const processStyleFeed = (feed: string[][]) => {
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

    const seenExactStyleRows = new Set<string>();

    for (let i = header.headerIdx + 1; i < feed.length; i++) {
      const row = feed[i];
      if (!row) continue;

      const player = getCell(row, playerCol);
      if (!player) continue;

      const status = getCell(row, statusCol);
      if (!status || status === "?" || status.includes("❌")) {
        continue;
      }

      const division = getCell(row, divisionCol).toUpperCase();
      const rawDate = getCell(row, dateCol) || "?";
      const { formatted: formattedDate, ts } = parseSafeDate(rawDate);
      const event = getCell(row, eventCol);
      const city = getCell(row, cityCol);
      const state = getCell(row, stateCol);
      const country = getCell(row, countryCol);
      const rowFlag = getCell(row, flagCol).replace(/\s+/g, " ");
      const resolvedFlag =
        rowFlag ||
        (country ? countryFlags.get(normalizeForSearch(country)) || resolveCountryFlag(country) : "");
      const videoUrl = extractSafeHttpUrl(getCell(row, videoCol));

      const location = [city, state, country].filter(Boolean).join(", ") || "Unknown Location";
      const course = event
        ? city
          ? `${event} (${city})`
          : event
        : city
          ? `Style Line — ${city}`
          : country
            ? `Style Line — ${country}`
            : "Style Line";

      // Only count explicit Style events/spots toward the global Spots KPI (avoid inflating with generic city fallback labels)
      if (event) {
        const normSpot = normalizeSpotKey(course);
        if (normSpot) uniqueSpots.add(`style:${normSpot}`);
      }

      const athlete = getOrCreateAthlete(player, division);
      if (athlete) {
        // Deduplicate exact identical Style feed rows per AGENTS.md rules
        if (formattedDate !== "?" || videoUrl) {
          const exactKey = `${athlete.slug}|style|${course.trim().toLowerCase()}|${formattedDate}|${videoUrl || ""}|${status.toLowerCase()}`;
          if (seenExactStyleRows.has(exactKey)) {
            continue;
          }
          seenExactStyleRows.add(exactKey);
        }

        if (resolvedFlag && !athlete.flag) {
          athlete.flag = resolvedFlag;
        }

        athlete.runs.push({
          id: `run-style-${i}-${createSlug(course) || i}`,
          track: "style",
          date: formattedDate,
          timestamp: ts,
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
  processStyleFeed(styleLiveFeedRaw);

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
      const rawFlag = getCell(row, flagCol).replace(/\s+/g, " ");
      const rawCountry = getCell(row, countryCol);

      const athlete = getOrCreateAthlete(name, "");
      if (athlete) {
        athlete.coaching = { l1, strength, speed, l2, total };
        if (rawFlag && !athlete.flag) {
          athlete.flag = rawFlag;
        } else if (rawCountry && !athlete.flag) {
          const inferredFlag = resolveCountryFlag(rawCountry);
          if (inferredFlag) athlete.flag = inferredFlag;
        }
        if (rawCountry && !athlete.countries.includes(rawCountry)) {
          athlete.countries.push(rawCountry);
        }
      }
    }
  };

  parseCoaches(coachesRaw);

  // Member Foundations tabs
  const failedTabsSet = new Set(
    (payload.failedMemberTabs || []).map((name) => normalizeNameKey(name)),
  );
  for (const tab of payload.memberTabs || []) {
    const canonicalName = findCanonicalAthleteName(tab.name) || tab.name.trim().replace(/\s+/g, " ");
    const athlete = athleteMap.get(canonicalName);
    if (!athlete) continue;

    const rows = parseCsvRows(tab.csv);
    const foundations = parseFoundationsTab(rows);
    if (foundations) {
      athlete.foundations = foundations;
    } else if (failedTabsSet.has(normalizeNameKey(tab.name)) && previousBySlug) {
      const prev = previousBySlug.get(athlete.slug);
      if (prev?.foundations) {
        athlete.foundations = prev.foundations;
      }
    }
  }

  // Also restore prior Foundations when a failed member tab was omitted from memberTabs entirely
  if (previousBySlug && (payload.failedMemberTabs?.length || 0) > 0) {
    for (const failedName of payload.failedMemberTabs || []) {
      const canonicalName =
        findCanonicalAthleteName(failedName) || failedName.trim().replace(/\s+/g, " ");
      const athlete = athleteMap.get(canonicalName);
      if (!athlete || athlete.foundations) continue;
      const prev = previousBySlug.get(athlete.slug);
      if (prev?.foundations) {
        athlete.foundations = prev.foundations;
      }
    }
  }

  // Rankings (flags + divisions)
  const processRankings = (rankings: string[][], division: string) => {
    const header = findHeaderRow(rankings, [["name"], ["flag"]]);
    if (!header) return;

    const nameCol = header.getCol(["name"]);
    const flagCol = header.getCol(["flag"]);

    for (let i = header.headerIdx + 1; i < rankings.length; i++) {
      const row = rankings[i];
      const name = getCell(row, nameCol);
      if (!name) continue;

      const canonicalName = findCanonicalAthleteName(name) || name;
      const athlete = athleteMap.get(canonicalName);
      if (!athlete) continue;

      if (athlete.gender === "open") {
        athlete.gender = division === "F" ? "women" : "men";
      }

      const flag = getCell(row, flagCol).replace(/\s+/g, " ");
      if (flag && !athlete.flag) {
        athlete.flag = flag;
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
  const getCourseId = (normalizedCourse: string, displayLabel: string): number => {
    const existing = courseDict.get(normalizedCourse);
    if (existing !== undefined) return existing;
    const id = courseIndex.length;
    courseIndex.push(normalizedCourse);
    courseLabels.push(displayLabel || normalizedCourse);
    courseDict.set(normalizedCourse, id);
    return id;
  };

  // Track monthly cumulative growth for sparklines (last 8 active months)
  const runsByMonth = new Map<string, number>();
  const playersFirstMonth = new Map<string, string>();
  const countriesFirstMonth = new Map<string, string>();

  let totalSpeedRuns = 0;
  let totalSkillRuns = 0;
  let totalStyleRuns = 0;
  let totalFoundationsProofs = 0;
  let totalFoundationsEarned = 0;
  let totalEtherAthletes = 0;
  let totalVideoProofs = 0;

  Array.from(athleteMap.values()).forEach((athlete) => {
    athlete.speedRuns = athlete.runs.filter((r) => r.track === "speed").length;
    athlete.speedLevel = calculateLevel(athlete.speedRuns);

    athlete.skillRuns = athlete.runs.filter((r) => r.track === "skill").length;
    athlete.skillLevel = calculateLevel(athlete.skillRuns);

    athlete.styleRuns = athlete.runs.filter((r) => r.track === "style").length;
    athlete.styleLevel = calculateLevel(athlete.styleRuns);

    athlete.totalRuns = athlete.speedRuns + athlete.skillRuns + athlete.styleRuns;
    athlete.level = calculateLevel(athlete.totalRuns);

    totalSpeedRuns += athlete.speedRuns;
    totalSkillRuns += athlete.skillRuns;
    totalStyleRuns += athlete.styleRuns;

    if (
      athlete.speedLevel >= 100 ||
      athlete.skillLevel >= 100 ||
      athlete.styleLevel >= 100
    ) {
      athlete.type = "premium";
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
    const courseSearchSet = new Set<string>();
    const courseIdSet = new Set<number>();

    // Chronological order: dated runs first (oldest -> newest), undated runs (ts === 0) after
    // so newly logged undated runs never hijack Run #1 in Milestone Audits.
    const sortedRuns = athlete.runs
      .map((run, originalIdx) => ({
        run,
        originalIdx,
        ts: run.timestamp ?? parseSafeDate(run.date).ts,
      }))
      .sort((a, b) => {
        if (a.ts > 0 && b.ts > 0) return a.ts - b.ts || a.originalIdx - b.originalIdx;
        if (a.ts > 0) return -1;
        if (b.ts > 0) return 1;
        return a.originalIdx - b.originalIdx;
      });

    const speedHistory: { name: string; date: string; track: Track; flag?: string; videoUrl?: string }[] = [];
    const skillHistory: { name: string; date: string; track: Track; flag?: string; videoUrl?: string }[] = [];
    const styleHistory: { name: string; date: string; track: Track; flag?: string; videoUrl?: string }[] = [];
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

    for (const { run, ts } of sortedRuns) {
      const formatted = run.date;
      if (run.course) {
        const normCourse = normalizeForSearch(run.course);
        if (normCourse) {
          courseSearchSet.add(normCourse);
          courseIdSet.add(getCourseId(normCourse, run.course.trim()));
        }
        if (run.track === "speed" || run.track === "skill") {
          const repeatKey = `${run.track}:${run.course.trim().toLowerCase()}`;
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
        countrySet.add(run.country);
        globalCountries.add(run.country);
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
        if (ts > latestTs) {
          latestTs = ts;
          latestDateStr = formatted;
        }
      }

      let trackLevelBefore = 0;
      let trackLevelAfter = 0;
      let trackAbbr: "SPD" | "SKL" | "STL" = "SPD";
      let currentHistory = speedHistory;

      if (run.track === "speed") {
        trackLevelBefore = speedHistory.length;
        speedHistory.push({ name: run.course, date: formatted, track: "speed", flag: run.flag, videoUrl: run.videoUrl });
        trackLevelAfter = speedHistory.length;
        trackAbbr = "SPD";
        currentHistory = speedHistory;
      } else if (run.track === "skill") {
        trackLevelBefore = skillHistory.length;
        skillHistory.push({ name: run.course, date: formatted, track: "skill", flag: run.flag, videoUrl: run.videoUrl });
        trackLevelAfter = skillHistory.length;
        trackAbbr = "SKL";
        currentHistory = skillHistory;
      } else {
        trackLevelBefore = styleHistory.length;
        styleHistory.push({ name: run.course, date: formatted, track: "style", flag: run.flag, videoUrl: run.videoUrl });
        trackLevelAfter = styleHistory.length;
        trackAbbr = "STL";
        currentHistory = styleHistory;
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
        const verifiedCount = coursesForAudit.filter(
          (c) => Boolean(c.videoUrl) || (c.date && c.date !== "?"),
        ).length;

        audits.push({
          level: trackLevelAfter,
          date: formatted,
          timestamp: ts,
          track: trackAbbr,
          courses: coursesForAudit,
          verifiedCount,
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
      tickerCandidates.push({
        id: `fnd-${athlete.slug}`,
        type: "foundations",
        athleteSlug: athlete.slug,
        athleteName: athlete.name,
        athleteFlag: athlete.flag || "",
        title: "Earned Foundations Badge (26/26)",
        subtitle: "Verified Beginner Curriculum",
        date: latestProof?.parsed.formatted || "Verified",
        timestamp: fTs || 1,
        videoUrl: latestProof?.a.videoUrl,
      });
    }

    // Derive fallback country from nationality flag for coach-only profiles with 0 runs
    if (countrySet.size === 0 && athlete.flag) {
      const inferredCountry = resolveCountryFromFlag(athlete.flag);
      if (inferredCountry) {
        countrySet.add(inferredCountry);
      }
    }

    athlete.cities = Array.from(citySet).sort();
    athlete.countries = Array.from(countrySet).sort();
    athlete.uniqueCities = athlete.cities.length;
    athlete.uniqueCountries = athlete.countries.length;
    athlete.latestActivityDate = latestDateStr;
    athlete.audits = audits;
    athlete.videoProofCount = athleteVideoProofs;
    athlete.courseSearchKey = Array.from(courseSearchSet).join(" ");
    athlete.courseIds = courseIdSet.size > 0 ? Array.from(courseIdSet) : undefined;
    athlete.detailsLoaded = true;
    athlete.searchKey = normalizeForSearch(
      [athlete.name, ...athlete.cities, ...athlete.countries].join(" "),
    );
  });

  const allAthletes = Array.from(athleteMap.values());
  const { players, coaches } = derivePlayerAndCoachLists(allAthletes);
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

  const coachesTrend: TrendPoint[] = [
    { label: "LVL 1", value: coaches.filter((c) => (c.coaching?.l1 || 0) >= 100).length },
    { label: "STR", value: coaches.filter((c) => (c.coaching?.strength || 0) >= 100).length },
    { label: "SPD", value: coaches.filter((c) => (c.coaching?.speed || 0) >= 100).length },
    { label: "LVL 2", value: coaches.filter((c) => (c.coaching?.l2 || 0) >= 100).length },
  ];

  const totalRuns = totalSpeedRuns + totalSkillRuns + totalStyleRuns;
  const totalClips = totalRuns + totalFoundationsProofs;

  const kpiStats: KpiStats = {
    totalPlayers: players.length,
    totalCoaches: coaches.length,
    totalRuns,
    totalClips,
    totalSpeedRuns,
    totalSkillRuns,
    totalStyleRuns,
    totalFoundationsProofs,
    totalCountries: globalCountries.size,
    totalCities: globalCities.size,
    totalSpots: uniqueSpots.size,
    totalFoundationsEarned,
    totalEtherAthletes,
    totalVideoProofs,
    runsTrend: buildCumulativeTrend(runsByMonth, totalClips),
    playersTrend: buildCumulativeTrend(playersByFirstMonth, players.length),
    countriesTrend: buildCumulativeTrend(countriesByFirstMonth, globalCountries.size),
    coachesTrend,
  };

  return {
    players,
    coaches,
    allAthletes,
    courseIndex,
    courseLabels,
    recentEvents,
    kpiStats,
    generatedAt: Date.now(),
  };
}
