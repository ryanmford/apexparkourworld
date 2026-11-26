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
} from "../types";
import {
  calculateLevel,
  createSlug,
  isSafeHttpUrl,
  normalizeForSearch,
} from "./apw-utils";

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

const parseSafeDate = (raw: string): { formatted: string; ts: number } => {
  const trimmed = (raw || "").trim();
  if (!trimmed || trimmed === "?" || isPlaceholderValue(trimmed)) {
    return { formatted: "?", ts: 0 };
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime()) && parsed.getFullYear() >= 2010 && parsed.getFullYear() <= 2100) {
    return {
      formatted: parsed.toISOString().split("T")[0],
      ts: parsed.getTime(),
    };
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

  for (const row of rows) {
    if (!row || row.length < 3) continue;
    const label = (row[1] || "").trim();
    if (!label) continue;

    // Supports current sheet format ("Apply your quadrupedal movement (1/26)")
    // and legacy format ("Training Assignment 1")
    const numberedSuffixMatch = label.match(/^(.+?)\s*\((\d+)\s*\/\s*26\)\s*$/);
    const legacyMatch = !numberedSuffixMatch
      ? label.match(/^training assignment\s+(\d+)$/i)
      : null;

    if (!numberedSuffixMatch && !legacyMatch) continue;

    const number = Number(numberedSuffixMatch ? numberedSuffixMatch[2] : legacyMatch![1]);
    if (!Number.isFinite(number) || number < 1 || seenNumbers.has(number)) continue;
    seenNumbers.add(number);

    const checked = (row[2] || "").trim().toUpperCase() === "TRUE";
    const videoUrl = extractSafeHttpUrl(row[3] || "");
    const rawDate = (row[4] || "").trim();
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
  const totalCount = assignments.length;

  return {
    completedCount,
    totalCount,
    videoProofCount,
    earned: totalCount >= 26 && completedCount >= totalCount,
    assignments,
  };
};

export function computeAPWState(payload: RawAPWPayloads): ComputedAPWState {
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
  const slugCount = new Map<string, number>();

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
    const existingCanonical = athleteNameLookup.get(lookupKey);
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
        searchKey: normalizeForSearch(cleanName),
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
        sponsoredCourses: [],
        runs: [],
        audits: [],
      };
      athleteMap.set(cleanName, athlete);
      athleteNameLookup.set(lookupKey, cleanName);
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
  const countryFlags = new Map<string, string>([
    ["usa", "🇺🇸"],
    ["united states", "🇺🇸"],
    ["us", "🇺🇸"],
    ["uk", "🇬🇧"],
    ["united kingdom", "🇬🇧"],
    ["england", "🇬🇧"],
    ["canada", "🇨🇦"],
    ["australia", "🇦🇺"],
    ["france", "🇫🇷"],
    ["germany", "🇩🇪"],
    ["japan", "🇯🇵"],
    ["spain", "🇪🇸"],
    ["italy", "🇮🇹"],
    ["netherlands", "🇳🇱"],
    ["sweden", "🇸🇪"],
    ["switzerland", "🇨🇭"],
    ["brazil", "🇧🇷"],
    ["mexico", "🇲🇽"],
    ["new zealand", "🇳🇿"],
  ]);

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
      const flag = getCell(row, flagCol);
      const rawPoints = getCell(row, pointsCol);
      const parsedPoints = rawPoints ? Number(rawPoints) : NaN;

      if (country && flag) {
        const key = country.toLowerCase();
        if (!countryFlags.has(key)) {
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

      courseLocations.set(`${track}:${courseName}`, meta);
      if (!courseLocations.has(courseName)) {
        courseLocations.set(courseName, meta);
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
      const { formatted: formattedDate } = parseSafeDate(rawDate);
      const rawPoints = getCell(row, pointsCol);
      const parsedPoints = rawPoints ? Number(rawPoints) : NaN;
      const rowFlag = getCell(row, flagCol).replace(/\s+/g, " ");
      const videoUrl = extractSafeHttpUrl(getCell(row, videoCol));

      const athlete = getOrCreateAthlete(player, division);
      if (athlete) {
        if (rowFlag && !athlete.flag) {
          athlete.flag = rowFlag;
        }

        const loc =
          courseLocations.get(`${track}:${course}`) ?? courseLocations.get(course);

        athlete.runs.push({
          id: `run-${track}-${i}-${createSlug(course) || i}`,
          track,
          date: formattedDate,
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
      const { formatted: formattedDate } = parseSafeDate(rawDate);
      const event = getCell(row, eventCol);
      const city = getCell(row, cityCol);
      const state = getCell(row, stateCol);
      const country = getCell(row, countryCol);
      const rowFlag = getCell(row, flagCol).replace(/\s+/g, " ");
      const resolvedFlag = rowFlag || (country ? countryFlags.get(country.toLowerCase()) || "" : "");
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

      const athlete = getOrCreateAthlete(player, division);
      if (athlete) {
        if (resolvedFlag && !athlete.flag) {
          athlete.flag = resolvedFlag;
        }

        athlete.runs.push({
          id: `run-style-${i}-${createSlug(course) || i}`,
          track: "style",
          date: formattedDate,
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

      const athlete = getOrCreateAthlete(name, "");
      if (athlete) {
        athlete.coaching = { l1, strength, speed, l2, total };
      }
    }
  };

  parseCoaches(coachesRaw);

  // Member Foundations tabs
  for (const tab of payload.memberTabs || []) {
    const rows = parseCsvRows(tab.csv);
    const foundations = parseFoundationsTab(rows);
    if (!foundations) continue;
    const canonicalName = athleteNameLookup.get(tab.name.toLowerCase()) || tab.name;
    const athlete = athleteMap.get(canonicalName);
    if (athlete) {
      athlete.foundations = foundations;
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

      const canonicalName = athleteNameLookup.get(name.toLowerCase()) || name;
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

  // Track monthly cumulative growth for sparklines (last 8 active months)
  const runsByMonth = new Map<string, number>();
  const playersFirstMonth = new Map<string, string>();
  const countriesFirstMonth = new Map<string, string>();

  let totalSpeedRuns = 0;
  let totalSkillRuns = 0;
  let totalStyleRuns = 0;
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

    if (athlete.foundations) {
      totalVideoProofs += athlete.foundations.videoProofCount;
      if (athlete.foundations.earned) {
        totalFoundationsEarned += 1;
      }
    }

    const citySet = new Set<string>();
    const countrySet = new Set<string>();

    const sortedRuns = [...athlete.runs].sort((a, b) => {
      const tsA = parseSafeDate(a.date).ts;
      const tsB = parseSafeDate(b.date).ts;
      return tsA - tsB;
    });

    const speedHistory: { name: string; date: string; track: Track; flag?: string; videoUrl?: string }[] = [];
    const skillHistory: { name: string; date: string; track: Track; flag?: string; videoUrl?: string }[] = [];
    const styleHistory: { name: string; date: string; track: Track; flag?: string; videoUrl?: string }[] = [];
    const audits: AuditMilestone[] = [];

    let latestTs = 0;
    let latestDateStr: string | undefined;

    for (const run of sortedRuns) {
      if (run.city) {
        citySet.add(run.city);
        globalCities.add(run.city);
      }
      if (run.country) {
        countrySet.add(run.country);
        globalCountries.add(run.country);
      }
      if (run.videoUrl) {
        totalVideoProofs += 1;
      }

      const { formatted, ts } = parseSafeDate(run.date);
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
          const loc =
            courseLocations.get(`${item.track}:${item.name}`) ?? courseLocations.get(item.name);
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
            title: `Reached Level ${trackLevelAfter} ${run.track.toUpperCase()}`,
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

    athlete.cities = Array.from(citySet).sort();
    athlete.countries = Array.from(countrySet).sort();
    athlete.uniqueCities = athlete.cities.length;
    athlete.uniqueCountries = athlete.countries.length;
    athlete.latestActivityDate = latestDateStr;
    athlete.audits = audits;
    athlete.searchKey = normalizeForSearch(
      [athlete.name, ...athlete.cities, ...athlete.countries].join(" "),
    );
  });

  const allAthletes = Array.from(athleteMap.values());

  const players = allAthletes
    .filter((a) => a.totalRuns > 0)
    .sort(
      (a, b) =>
        b.speedRuns - a.speedRuns ||
        b.skillRuns - a.skillRuns ||
        b.totalRuns - a.totalRuns,
    );

  const coaches = allAthletes
    .filter((a) => Boolean(a.coaching))
    .sort((a, b) => {
      const ca = a.coaching!;
      const cb = b.coaching!;
      return (
        cb.total - ca.total ||
        cb.l1 - ca.l1 ||
        cb.strength - ca.strength ||
        cb.speed - ca.speed ||
        cb.l2 - ca.l2
      );
    });

  // Sort recent events newest-first, deduplicate per-day spam, cap to 40
  const recentEvents = tickerCandidates
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 40);

  // Build cumulative trend points across the last 8 months for sparklines
  const sortedMonths = Array.from(runsByMonth.keys()).sort();
  const buildCumulativeTrend = (
    monthlyAdditions: Map<string, number>,
    finalTotal: number,
  ): TrendPoint[] => {
    if (sortedMonths.length === 0) {
      return [{ label: "Now", value: finalTotal }];
    }
    let running = 0;
    const allPts: TrendPoint[] = sortedMonths.map((m) => {
      running += monthlyAdditions.get(m) || 0;
      return { label: m, value: running };
    });
    const tail = allPts.slice(-8);
    if (tail.length > 0 && finalTotal > tail[tail.length - 1].value) {
      tail[tail.length - 1] = { ...tail[tail.length - 1], value: finalTotal };
    }
    return tail;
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
    { label: "L1", value: coaches.filter((c) => (c.coaching?.l1 || 0) > 0).length },
    { label: "STR", value: coaches.filter((c) => (c.coaching?.strength || 0) > 0).length },
    { label: "SPD", value: coaches.filter((c) => (c.coaching?.speed || 0) > 0).length },
    { label: "L2", value: coaches.filter((c) => (c.coaching?.l2 || 0) > 0).length },
    { label: "ALL", value: coaches.length },
  ];

  const kpiStats: KpiStats = {
    totalPlayers: players.length,
    totalCoaches: coaches.length,
    totalRuns: totalSpeedRuns + totalSkillRuns + totalStyleRuns,
    totalSpeedRuns,
    totalSkillRuns,
    totalStyleRuns,
    totalCountries: globalCountries.size,
    totalCities: globalCities.size,
    totalFoundationsEarned,
    totalEtherAthletes,
    totalVideoProofs,
    runsTrend: buildCumulativeTrend(
      runsByMonth,
      totalSpeedRuns + totalSkillRuns + totalStyleRuns,
    ),
    playersTrend: buildCumulativeTrend(playersByFirstMonth, players.length),
    countriesTrend: buildCumulativeTrend(countriesByFirstMonth, globalCountries.size),
    coachesTrend,
  };

  return {
    players,
    coaches,
    allAthletes,
    recentEvents,
    kpiStats,
    generatedAt: Date.now(),
  };
}
