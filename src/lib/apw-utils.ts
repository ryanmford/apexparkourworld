import type {
  Athlete,
  BeginnerCurriculum,
  CoachStats,
  ComputedAPWState,
  FoundationsCatalogItem,
  KpiStats,
  ProfileSection,
  RunLog,
  SerializedAPWSnapshot,
  SetterCourseLog,
  SetterCourseMeta,
  SetterStats,
  SpotRecord,
  ThemeMode,
  TickerEvent,
  Track,
} from "../types.ts";
import {
  PERSON_LIST_DELIMITER_REGEX,
  foldSpecialLatin,
  normalizeForSearch,
  splitPersonList,
} from "./text-normalize.ts";
import {
  canonicalizeCountryName,
  extractFlagTokens,
  formatEntityFlags,
  resolveCountryEntities,
  resolveCountryFlag,
  resolveCountryFromFlag,
  type ResolvedCountryEntity,
} from "./geo-flags.ts";
import {
  buildTimestampedVideoUrl,
  clearDriveVideoAspectCacheForTests,
  extractGoogleDriveFileId,
  extractGoogleDriveResourceKey,
  extractInstagramShortcode,
  extractInstagramSlideIndex,
  extractYouTubeId,
  formatMediaTimestamp,
  getCachedDriveVideoAspect,
  isInstagramUrl,
  isSafeHttpUrl,
  parseMediaTimestampSeconds,
  prefetchDriveVideoAspect,
  recordDriveVideoAspect,
  resolveExternalVideoHostMeta,
  resolveVideoEmbed,
  resolveVideoThumbnailUrl,
  type DriveVideoAspect,
  type ExternalVideoHostMeta,
  type VideoEmbedSpec,
} from "./video-embeds.ts";
import {
  copyTextWithFallback,
  shareOrCopyUrl,
  type ShareOrCopyResult,
} from "./clipboard-share.ts";
import { cn } from "./cn.ts";
import { CONFIG, FOUNDATIONS_REQUIRED_CLIPS } from "./config.ts";
import {
  MAX_WALKING_ROUTE_STOPS,
  buildSessionWalkingRouteUrl,
} from "./session-route.ts";

export {
  cn,
  CONFIG,
  FOUNDATIONS_REQUIRED_CLIPS,
  PERSON_LIST_DELIMITER_REGEX,
  foldSpecialLatin,
  normalizeForSearch,
  splitPersonList,
  canonicalizeCountryName,
  extractFlagTokens,
  formatEntityFlags,
  resolveCountryEntities,
  resolveCountryFlag,
  resolveCountryFromFlag,
  buildTimestampedVideoUrl,
  clearDriveVideoAspectCacheForTests,
  extractGoogleDriveFileId,
  extractGoogleDriveResourceKey,
  extractInstagramShortcode,
  extractInstagramSlideIndex,
  extractYouTubeId,
  formatMediaTimestamp,
  getCachedDriveVideoAspect,
  isInstagramUrl,
  isSafeHttpUrl,
  parseMediaTimestampSeconds,
  prefetchDriveVideoAspect,
  recordDriveVideoAspect,
  resolveExternalVideoHostMeta,
  resolveVideoEmbed,
  resolveVideoThumbnailUrl,
  copyTextWithFallback,
  shareOrCopyUrl,
  MAX_WALKING_ROUTE_STOPS,
  buildSessionWalkingRouteUrl,
};
export type {
  ResolvedCountryEntity,
  DriveVideoAspect,
  ExternalVideoHostMeta,
  VideoEmbedSpec,
  ShareOrCopyResult,
};

/**
 * UTC-safe date parser for UI components (avoids local timezone drift on ISO or slash dates).
 */
export const parseUtcDateTimestamp = (raw?: string | null): number => {
  if (!raw) return 0;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "?" || trimmed === "—" || trimmed === "-") return 0;

  const iso = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) {
    const y = Number(iso[1]);
    const m = Number(iso[2]);
    const d = Number(iso[3]);
    const ts = Date.UTC(y, m - 1, d);
    if (!Number.isFinite(ts)) return 0;
    const check = new Date(ts);
    if (
      check.getUTCFullYear() !== y ||
      check.getUTCMonth() !== m - 1 ||
      check.getUTCDate() !== d
    ) {
      return 0;
    }
    return ts;
  }

  const us = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (us) {
    const m = Number(us[1]);
    const d = Number(us[2]);
    let year = Number(us[3]);
    if (year < 100) year += 2000;
    const ts = Date.UTC(year, m - 1, d);
    if (!Number.isFinite(ts)) return 0;
    const check = new Date(ts);
    if (
      check.getUTCFullYear() !== year ||
      check.getUTCMonth() !== m - 1 ||
      check.getUTCDate() !== d
    ) {
      return 0;
    }
    return ts;
  }

  const hasTz = /([zZ]|[+-]\d{2}:?\d{2}|GMT|UTC)$/.test(trimmed);
  const parsed = Date.parse(hasTz ? trimmed : `${trimmed} UTC`);
  return Number.isFinite(parsed) ? parsed : 0;
};

export const isApplePlatform = (): boolean => {
  if (typeof navigator === "undefined") return true;
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const platform = nav.userAgentData?.platform || navigator.platform || navigator.userAgent || "";
  return /mac|iphone|ipad|ipod/i.test(platform);
};

export const getSearchShortcutLabel = (): "⌘K" | "Ctrl K" =>
  isApplePlatform() ? "⌘K" : "Ctrl K";

export const UTM_STORAGE_KEY = "apw_utm_v1";

const TRACKED_UTM_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
] as const;

export function readStoredUtmParams(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.sessionStorage.getItem(UTM_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, string> = {};
    for (const key of TRACKED_UTM_KEYS) {
      const val = parsed[key];
      if (typeof val === "string") {
        const clean = val.trim().slice(0, 120);
        if (clean) out[key] = clean;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export const UTM_FORWARD_HOSTS: ReadonlySet<string> = new Set([
  "apexmovement.co",
  "www.apexmovement.co",
  "apexspeedrun.com",
  "www.apexspeedrun.com",
  "apexskillrun.com",
  "www.apexskillrun.com",
  "apexparkourworld.com",
  "www.apexparkourworld.com",
  "apexdenver.com",
  "www.apexdenver.com",
  "shop.apexmovement.com",
  "apexmovement.substack.com",
  "ryanmford.github.io",
  "skool.com",
  "www.skool.com",
  "calendly.com",
  "www.calendly.com",
]);

export const GITHUB_PAGES_UTM_PREFIXES = [
  "/apexparkourworld",
  "/apexspeedrun",
  "/apexskillrun",
] as const;

export function isAllowedUtmForwardHost(hostname: string, pathname?: string): boolean {
  const cleanHost = (hostname || "").trim().toLowerCase();
  if (!cleanHost) return false;
  const bareHost = cleanHost.replace(/^www\./, "");
  if (bareHost === "ryanmford.github.io") {
    if (pathname === undefined) return false;
    const normPath = pathname.startsWith("/")
      ? pathname.toLowerCase()
      : `/${pathname.toLowerCase()}`;
    return GITHUB_PAGES_UTM_PREFIXES.some(
      (prefix) => normPath === prefix || normPath.startsWith(`${prefix}/`),
    );
  }
  return UTM_FORWARD_HOSTS.has(cleanHost) || UTM_FORWARD_HOSTS.has(bareHost);
}

/**
 * Captures incoming `utm_*` query parameters on landing into `sessionStorage` so
 * attribution persists across internal SPA navigation and forwards cleanly to sister Apex apps.
 * Requires `utm_source` to establish attribution, replaces stale campaign params when a new
 * `utm_source` arrives, and never clobbers an existing `utm_source` on partial `utm_*` queries.
 */
export function captureIncomingUtmParams(search?: string): Record<string, string> {
  const rawSearch =
    search !== undefined
      ? search
      : typeof window !== "undefined"
        ? window.location.search
        : "";
  const existing = readStoredUtmParams();
  if (!rawSearch) return existing;

  try {
    const params = new URLSearchParams(rawSearch.startsWith("?") ? rawSearch : `?${rawSearch}`);
    const incoming: Record<string, string> = {};
    let hasIncoming = false;
    for (const key of TRACKED_UTM_KEYS) {
      const val = params.get(key)?.trim().slice(0, 120);
      if (val) {
        incoming[key] = val;
        hasIncoming = true;
      }
    }
    if (!hasIncoming) return existing;

    let merged: Record<string, string>;
    if (incoming.utm_source) {
      merged =
        existing.utm_source === incoming.utm_source
          ? { ...existing, ...incoming }
          : { ...incoming };
    } else if (existing.utm_source) {
      merged = { ...existing, ...incoming };
    } else {
      return existing;
    }

    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(merged));
      } catch {
        // Ignore sessionStorage quota or private-mode errors
      }
    }
    return merged;
  } catch {
    return existing;
  }
}

/**
 * Appends stored session `utm_*` attribution parameters onto an allowlisted outbound Apex/partner URL
 * without overwriting any explicit query parameters already set on the target URL.
 */
export function withStoredUtmParams(rawUrl: string): string {
  if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) return rawUrl;
  const stored = readStoredUtmParams();
  if (!stored.utm_source) return rawUrl;
  const keys = Object.keys(stored);
  if (keys.length === 0) return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    if (!isAllowedUtmForwardHost(parsed.hostname, parsed.pathname)) return rawUrl;
    for (const key of keys) {
      if (!parsed.searchParams.has(key)) {
        parsed.searchParams.set(key, stored[key]);
      }
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

/**
 * Ensures allowlisted outbound Apex ecosystem links carry `utm_source=apexparkourworld`
 * (and optional `utm_medium`) when no inbound session `utm_source` attribution is active.
 */
export function withApwUtmSource(rawUrl: string, medium?: string): string {
  if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) return rawUrl;
  const forwarded = withStoredUtmParams(rawUrl);
  try {
    const parsed = new URL(forwarded);
    if (!isAllowedUtmForwardHost(parsed.hostname, parsed.pathname)) return forwarded;
    if (!parsed.searchParams.has("utm_source")) {
      parsed.searchParams.set("utm_source", "apexparkourworld");
      if (medium && !parsed.searchParams.has("utm_medium")) {
        parsed.searchParams.set("utm_medium", medium);
      }
    }
    return parsed.toString();
  } catch {
    return forwarded;
  }
}

export const buildSisterAppUrl = (
  baseUrl: string,
  options?: { path?: string; theme?: ThemeMode; forwardUtms?: boolean },
): string => {
  const hashIdx = baseUrl.indexOf("#");
  const baseWithoutHash = hashIdx >= 0 ? baseUrl.slice(0, hashIdx) : baseUrl;
  const baseHash = hashIdx >= 0 ? baseUrl.slice(hashIdx) : "";
  const trimmedBase = baseWithoutHash.replace(/\/+$/, "");

  const rawPath = options?.path ? `/${options.path.replace(/^\/+/, "")}` : "";
  const pathHashIdx = rawPath.indexOf("#");
  const cleanPath = pathHashIdx >= 0 ? rawPath.slice(0, pathHashIdx) : rawPath;
  const pathHash = pathHashIdx >= 0 ? rawPath.slice(pathHashIdx) : "";
  const finalHash = pathHash || baseHash;

  const url = `${trimmedBase}${cleanPath}`;
  const withTheme = options?.theme
    ? `${url}${url.includes("?") ? "&" : "?"}theme=${options.theme}${finalHash}`
    : `${url}${finalHash}`;
  return options?.forwardUtms === false ? withTheme : withStoredUtmParams(withTheme);
};

/**
 * Deep-links an APW spot directly to its matching course page on Apex Speed Run
 * (`/courses/:slug`) or challenge page on Apex Skill Run (`/challenges/:slug`).
 */
export const buildSisterSpotUrl = (
  spot: Pick<SpotRecord, "name" | "track">,
  theme?: ThemeMode,
  options?: { forwardUtms?: boolean },
): string => {
  const base = spot.track === "speed" ? CONFIG.LINKS.SPEED_RUN : CONFIG.LINKS.SKILL_RUN;
  const segment = spot.track === "speed" ? "courses" : "challenges";
  const courseSlug = createSlug(spot.name);
  return buildSisterAppUrl(base, {
    path: courseSlug ? `/${segment}/${encodeURIComponent(courseSlug)}` : undefined,
    theme,
    forwardUtms: options?.forwardUtms,
  });
};

/**
 * Deep-links an APW athlete or setter to their sister profile (`/players/:slug`
 * when they have runs on that track, else `/setters/:slug` when they set courses
 * on Speed or Skill, else null).
 */
export const buildSisterAthleteUrl = (
  track: Track,
  slug: string,
  opts: { hasRuns: boolean; hasSets?: boolean; theme?: ThemeMode },
): { url: string; kind: "player" | "setter" } | null => {
  const cleanSlug = (slug || "").trim();
  if (!cleanSlug || track === "free") return null;
  const base = track === "speed" ? CONFIG.LINKS.SPEED_RUN : CONFIG.LINKS.SKILL_RUN;
  if (opts.hasRuns) {
    return {
      url: buildSisterAppUrl(base, {
        path: `/players/${encodeURIComponent(cleanSlug)}`,
        theme: opts.theme,
      }),
      kind: "player",
    };
  }
  if (opts.hasSets) {
    return {
      url: buildSisterAppUrl(base, {
        path: `/setters/${encodeURIComponent(cleanSlug)}`,
        theme: opts.theme,
      }),
      kind: "setter",
    };
  }
  return null;
};

const RESERVED_IG_SEGMENTS = new Set([
  "p",
  "reel",
  "reels",
  "tv",
  "stories",
  "explore",
  "accounts",
  "direct",
  "about",
]);

export const normalizeInstagramHandle = (raw?: string | null): string | undefined => {
  if (!raw) return undefined;
  let candidate = raw.trim();
  if (!candidate) return undefined;
  const lower = candidate.toLowerCase();
  if (
    lower === "?" ||
    lower === "-" ||
    lower === "—" ||
    lower === "n/a" ||
    lower === "none" ||
    lower === "tbd"
  ) {
    return undefined;
  }

  // Extract username when a full or bare instagram.com URL is provided
  if (/instagram\.com\//i.test(candidate)) {
    const withProto = /^https?:\/\//i.test(candidate) ? candidate : `https://${candidate}`;
    try {
      const parsed = new URL(withProto);
      const firstSeg = parsed.pathname.split("/").filter(Boolean)[0] || "";
      if (!firstSeg || RESERVED_IG_SEGMENTS.has(firstSeg.toLowerCase())) {
        return undefined;
      }
      candidate = firstSeg;
    } catch {
      return undefined;
    }
  }

  candidate = candidate.replace(/^@+/, "").replace(/\/+$/, "").trim();
  if (!/^[A-Za-z0-9._]{1,30}$/.test(candidate)) return undefined;
  if (RESERVED_IG_SEGMENTS.has(candidate.toLowerCase())) return undefined;
  return candidate;
};

export const buildInstagramUrl = (handle?: string | null): string | null => {
  const clean = normalizeInstagramHandle(handle);
  return clean ? `https://www.instagram.com/${encodeURIComponent(clean)}/` : null;
};

export interface LocationCitySummary {
  city: string;
  country: string;
  flag: string;
  runCount: number;
  firstDate?: string;
  lastDate?: string;
  tracks: {
    speed: number;
    skill: number;
    free: number;
  };
  proofCount: number;
}

export interface LocationCountrySummary {
  country: string;
  flag: string;
  runCount: number;
  cityCount: number;
  firstDate?: string;
  lastDate?: string;
  sharePct: number;
  cities: LocationCitySummary[];
}

export interface AthleteLocationsSummary {
  countries: LocationCountrySummary[];
  allCities: LocationCitySummary[];
  totalCountries: number;
  totalCities: number;
  geolocatedRuns: number;
  isFallback: boolean;
}

const isValidIsoDate = (d?: string): d is string => Boolean(d && /^\d{4}-\d{2}-\d{2}$/.test(d));

export const buildAthleteLocations = (
  runs: RunLog[],
  fallbackCountries: string[] = [],
  fallbackCities: string[] = [],
): AthleteLocationsSummary => {
  const normalizedFallbackCountries = Array.from(
    new Set(
      fallbackCountries.flatMap((raw) => {
        const entities = resolveCountryEntities(raw);
        return entities.length > 0 ? entities.map((e) => e.name) : [canonicalizeCountryName(raw)].filter(Boolean);
      }),
    ),
  );

  if (!runs || runs.length === 0) {
    const countries: LocationCountrySummary[] = normalizedFallbackCountries.map((country) => ({
      country,
      flag: resolveCountryFlag(country),
      runCount: 0,
      cityCount: 0,
      sharePct: 0,
      cities: [],
    }));
    const allCities: LocationCitySummary[] = fallbackCities.map((city) => ({
      city,
      country: "",
      flag: "",
      runCount: 0,
      tracks: { speed: 0, skill: 0, free: 0 },
      proofCount: 0,
    }));
    return {
      countries,
      allCities,
      totalCountries: countries.length,
      totalCities: allCities.length,
      geolocatedRuns: 0,
      isFallback: true,
    };
  }

  const countryMap = new Map<
    string,
    {
      country: string;
      flag: string;
      runCount: number;
      firstDate?: string;
      lastDate?: string;
      cityMap: Map<string, LocationCitySummary>;
    }
  >();

  const globalCityMap = new Map<string, LocationCitySummary>();
  let geolocatedRuns = 0;

  for (const run of runs) {
    const rawCountry = (run.country || "").trim();
    const city = (run.city || "").trim();
    if (!rawCountry && !city) continue;

    geolocatedRuns += 1;
    const countryEntities = rawCountry ? resolveCountryEntities(rawCountry, run.flag) : [];
    const primaryCountry =
      countryEntities[0]?.name || canonicalizeCountryName(rawCountry);
    const primaryFlag =
      countryEntities[0]?.flag || resolveCountryFlag(primaryCountry, run.flag);
    const validDate = isValidIsoDate(run.date) ? run.date : undefined;
    const trackKey: Track =
      run.track === "speed" || run.track === "skill" ? run.track : "free";

    const countriesToCredit =
      countryEntities.length > 0
        ? countryEntities
        : primaryCountry
          ? [{ key: normalizeForSearch(primaryCountry), name: primaryCountry, flag: primaryFlag }]
          : [];

    for (const cItem of countriesToCredit) {
      const country = cItem.name;
      const flag = cItem.flag || primaryFlag;
      let cEntry = countryMap.get(country);
      if (!cEntry) {
        cEntry = {
          country,
          flag,
          runCount: 0,
          firstDate: validDate,
          lastDate: validDate,
          cityMap: new Map(),
        };
        countryMap.set(country, cEntry);
      }
      if (!cEntry.flag && flag) cEntry.flag = flag;
      cEntry.runCount += 1;
      if (validDate) {
        if (!cEntry.firstDate || validDate < cEntry.firstDate) cEntry.firstDate = validDate;
        if (!cEntry.lastDate || validDate > cEntry.lastDate) cEntry.lastDate = validDate;
      }

      if (city) {
        let cityEntry = cEntry.cityMap.get(city);
        if (!cityEntry) {
          cityEntry = {
            city,
            country,
            flag: cEntry.flag || flag,
            runCount: 0,
            firstDate: validDate,
            lastDate: validDate,
            tracks: { speed: 0, skill: 0, free: 0 },
            proofCount: 0,
          };
          cEntry.cityMap.set(city, cityEntry);
        }
        if (!cityEntry.flag && flag) cityEntry.flag = flag;
        cityEntry.runCount += 1;
        cityEntry.tracks[trackKey] += 1;
        if (run.videoUrl) cityEntry.proofCount += 1;
        if (validDate) {
          if (!cityEntry.firstDate || validDate < cityEntry.firstDate) cityEntry.firstDate = validDate;
          if (!cityEntry.lastDate || validDate > cityEntry.lastDate) cityEntry.lastDate = validDate;
        }
      }
    }

    if (city) {
      const globalKey = `${primaryCountry}::${city}`;
      let gCity = globalCityMap.get(globalKey);
      if (!gCity) {
        gCity = {
          city,
          country: primaryCountry,
          flag: primaryFlag,
          runCount: 0,
          firstDate: validDate,
          lastDate: validDate,
          tracks: { speed: 0, skill: 0, free: 0 },
          proofCount: 0,
        };
        globalCityMap.set(globalKey, gCity);
      }
      if (!gCity.flag && primaryFlag) gCity.flag = primaryFlag;
      gCity.runCount += 1;
      gCity.tracks[trackKey] += 1;
      if (run.videoUrl) gCity.proofCount += 1;
      if (validDate) {
        if (!gCity.firstDate || validDate < gCity.firstDate) gCity.firstDate = validDate;
        if (!gCity.lastDate || validDate > gCity.lastDate) gCity.lastDate = validDate;
      }
    }
  }

  const sortCities = (list: LocationCitySummary[]) =>
    list.sort(
      (a, b) =>
        b.runCount - a.runCount ||
        (b.lastDate || "").localeCompare(a.lastDate || "") ||
        a.city.localeCompare(b.city),
    );

  const totalCountryRuns = Math.max(
    1,
    Array.from(countryMap.values()).reduce((sum, c) => sum + c.runCount, 0),
  );

  const countries: LocationCountrySummary[] = Array.from(countryMap.values())
    .map((c) => {
      const cities = sortCities(Array.from(c.cityMap.values()));
      return {
        country: c.country,
        flag: c.flag || resolveCountryFlag(c.country),
        runCount: c.runCount,
        cityCount: cities.length,
        firstDate: c.firstDate,
        lastDate: c.lastDate,
        sharePct: Math.round((c.runCount / totalCountryRuns) * 100),
        cities,
      };
    })
    .sort(
      (a, b) =>
        b.runCount - a.runCount ||
        b.cityCount - a.cityCount ||
        a.country.localeCompare(b.country),
    );

  const allCities = sortCities(Array.from(globalCityMap.values()));

  return {
    countries,
    allCities,
    totalCountries: countries.length,
    totalCities: allCities.length,
    geolocatedRuns,
    isFallback: false,
  };
};

export const buildSetterLocations = (
  setterCourses: SetterCourseLog[],
  spots: SpotRecord[],
  athleteSlug: string,
  fallbackCountries: string[] = [],
  fallbackCities: string[] = [],
): AthleteLocationsSummary => {
  const pseudoRuns: RunLog[] = [];
  if (setterCourses.length > 0) {
    for (const sc of setterCourses) {
      pseudoRuns.push({
        id: sc.spotId,
        track: sc.track,
        date: sc.dateSet || "",
        timestamp: sc.timestamp,
        course: sc.name,
        location: [sc.city, sc.state, sc.country].filter(Boolean).join(", "),
        city: sc.city,
        country: sc.country,
        flag: sc.flag,
        videoUrl: sc.rulesUrl,
      });
    }
  } else if (athleteSlug && spots.length > 0) {
    for (const spot of spots) {
      if (spot.leadSlugs.includes(athleteSlug) || spot.assistSlugs.includes(athleteSlug)) {
        pseudoRuns.push({
          id: spot.id,
          track: spot.track,
          date: spot.dateSet || "",
          course: spot.name,
          location: [spot.city, spot.state, spot.country].filter(Boolean).join(", "),
          city: spot.city,
          country: spot.country,
          flag: spot.flag,
          videoUrl: spot.rulesUrl,
        });
      }
    }
  }

  return buildAthleteLocations(pseudoRuns, fallbackCountries, fallbackCities);
};

export const createSlug = (name: string): string => {
  if (!name) return "";
  return String(name)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/[\s-]+/g, "-");
};

/**
 * Special-Latin-folded slug variant (e.g., "Søren" -> "soren", "Łódź" -> "lodz")
 * used for fallback entity lookup without breaking legacy canonical createSlug() URLs.
 */
export const createFoldedSlug = (name: string): string => {
  if (!name) return "";
  return createSlug(foldSpecialLatin(name));
};

export const calculateLevel = (totalRuns: number): number => totalRuns;

export const getAthleteFoundationsClips = (
  athlete: Pick<Athlete, "foundations">,
): number => athlete.foundations?.completedCount || 0;

export const getAthleteTotalClips = (
  athlete: Pick<Athlete, "totalRuns" | "foundations">,
): number => athlete.totalRuns + getAthleteFoundationsClips(athlete);

export const getAllRounderFloor = (
  athlete: Pick<Athlete, "speedLevel" | "skillLevel" | "freeLevel">,
): number => {
  const sorted = [athlete.speedLevel, athlete.skillLevel, athlete.freeLevel].sort(
    (a, b) => b - a,
  );
  return sorted[1] ?? 0;
};

export const getExplorerScore = (
  athlete: Pick<Athlete, "uniqueCities" | "uniqueCountries">,
): number => athlete.uniqueCities + athlete.uniqueCountries;

export const getGlobalTotalClips = (
  kpi: Pick<KpiStats, "totalRuns" | "totalClips" | "totalFoundationsProofs">,
): number => kpi.totalClips ?? kpi.totalRuns + (kpi.totalFoundationsProofs || 0);

export const getAthleteDefaultSection = (
  athlete: Pick<Athlete, "totalRuns" | "coaching" | "setterStats">,
): ProfileSection => {
  if (athlete.totalRuns > 0) return "players";
  if (athlete.coaching) return "coaches";
  if ((athlete.setterStats?.totalSets || 0) > 0) return "setters";
  return "players";
};

export interface LevelConfig {
  label: string;
  emoji: string;
  color: string;
  textColor: string;
  accentBg: string;
  rangeLabel: string;
  minLevel: number;
}

export const PROGRESSION_LEVELS = [0, 1, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100] as const;

export const getLevelConfig = (level: number): LevelConfig => {
  if (level <= 0) {
    return {
      label: "Zero",
      emoji: "🔘",
      color: "text-zinc-500 dark:text-zinc-400 border-zinc-300 dark:border-zinc-700 bg-zinc-100/90 dark:bg-zinc-900/70",
      textColor: "text-zinc-500 dark:text-zinc-400",
      accentBg: "bg-zinc-400 dark:bg-zinc-600",
      rangeLabel: "0",
      minLevel: 0,
    };
  }

  const baseLevel = Math.floor(level / 10) * 10;

  if (baseLevel >= 100) {
    return {
      label: "Ether",
      emoji: "🔳",
      color: "text-zinc-950 dark:text-white border-sky-500/80 dark:border-sky-300/80 bg-gradient-to-br from-sky-100 via-white to-indigo-100 dark:from-sky-950/80 dark:via-zinc-950 dark:to-indigo-950/70 shadow-[0_0_10px_rgba(56,189,248,0.2)]",
      textColor: "text-sky-700 dark:text-sky-300",
      accentBg: "bg-sky-500 dark:bg-sky-400",
      rangeLabel: "100+",
      minLevel: 100,
    };
  }

  switch (baseLevel) {
    case 90:
      return {
        label: "Onyx",
        emoji: "⬛",
        color: "text-zinc-950 dark:text-white border-slate-700 dark:border-slate-400/80 bg-slate-900/12 dark:bg-slate-900 ring-1 ring-inset ring-slate-500/25",
        textColor: "text-slate-800 dark:text-slate-200",
        accentBg: "bg-slate-700 dark:bg-slate-300",
        rangeLabel: "90–99",
        minLevel: 90,
      };
    case 80:
      return {
        label: "Black",
        emoji: "⚫",
        color: "text-zinc-950 dark:text-white border-zinc-800 dark:border-zinc-500 bg-zinc-900/12 dark:bg-zinc-950",
        textColor: "text-zinc-900 dark:text-zinc-200",
        accentBg: "bg-zinc-900 dark:bg-zinc-300",
        rangeLabel: "80–89",
        minLevel: 80,
      };
    case 70:
      return {
        label: "Brown",
        emoji: "🟤",
        color: "text-zinc-950 dark:text-white border-[#7c4d30]/75 dark:border-[#946648]/85 bg-[#7c4d30]/16 dark:bg-[#422819]/80",
        textColor: "text-[#6b4226] dark:text-[#b58768]",
        accentBg: "bg-[#7c4d30] dark:bg-[#8b5a3c]",
        rangeLabel: "70–79",
        minLevel: 70,
      };
    case 60:
      return {
        label: "Purple",
        emoji: "🟣",
        color: "text-zinc-950 dark:text-white border-purple-500/60 dark:border-purple-400/70 bg-purple-500/12 dark:bg-purple-500/20",
        textColor: "text-purple-700 dark:text-purple-400",
        accentBg: "bg-purple-500",
        rangeLabel: "60–69",
        minLevel: 60,
      };
    case 50:
      return {
        label: "Blue",
        emoji: "🔵",
        color: "text-zinc-950 dark:text-white border-blue-500/60 dark:border-blue-400/70 bg-blue-500/12 dark:bg-blue-500/20",
        textColor: "text-blue-700 dark:text-blue-400",
        accentBg: "bg-blue-500",
        rangeLabel: "50–59",
        minLevel: 50,
      };
    case 40:
      return {
        label: "Green",
        emoji: "🟢",
        color: "text-zinc-950 dark:text-white border-green-500/60 dark:border-green-400/70 bg-green-500/12 dark:bg-green-500/20",
        textColor: "text-green-700 dark:text-green-400",
        accentBg: "bg-green-500",
        rangeLabel: "40–49",
        minLevel: 40,
      };
    case 30:
      return {
        label: "Red",
        emoji: "🔴",
        color: "text-zinc-950 dark:text-white border-red-500/60 dark:border-red-400/70 bg-red-500/12 dark:bg-red-500/20",
        textColor: "text-red-700 dark:text-red-400",
        accentBg: "bg-red-500",
        rangeLabel: "30–39",
        minLevel: 30,
      };
    case 20:
      return {
        label: "Orange",
        emoji: "🟠",
        color: "text-zinc-950 dark:text-white border-orange-500/75 dark:border-orange-500/85 bg-orange-500/14 dark:bg-orange-500/26",
        textColor: "text-orange-600 dark:text-orange-400",
        accentBg: "bg-orange-500",
        rangeLabel: "20–29",
        minLevel: 20,
      };
    case 10:
      return {
        label: "Yellow",
        emoji: "🟡",
        color: "text-zinc-950 dark:text-white border-yellow-500/75 dark:border-yellow-400/75 bg-yellow-400/16 dark:bg-yellow-400/20",
        textColor: "text-yellow-700 dark:text-yellow-400",
        accentBg: "bg-yellow-400",
        rangeLabel: "10–19",
        minLevel: 10,
      };
    default:
      return {
        label: "White",
        emoji: "⚪",
        color: "text-zinc-950 dark:text-white border-zinc-300 dark:border-white/50 bg-white dark:bg-white/10",
        textColor: "text-zinc-800 dark:text-zinc-100",
        accentBg: "bg-zinc-400 dark:bg-white",
        rangeLabel: "1–9",
        minLevel: 1,
      };
  }
};

export interface LevelUpBadge {
  level: number;
  trackLabel: string;
  config: LevelConfig;
}

export const getEarnedPlayerLevels = (
  athlete: Pick<Athlete, "speedLevel" | "skillLevel" | "freeLevel">,
): LevelUpBadge[] => {
  const tracks = [
    { level: athlete.speedLevel, trackLabel: "Speed" },
    { level: athlete.skillLevel, trackLabel: "Skill" },
    { level: athlete.freeLevel, trackLabel: "Free" },
  ];
  return tracks
    .filter((t) => t.level > 0)
    .map((t) => ({
      level: t.level,
      trackLabel: t.trackLabel,
      config: getLevelConfig(t.level),
    }));
};

export const getTrackLevelBadge = (
  athlete: Pick<Athlete, "speedLevel" | "skillLevel" | "freeLevel">,
  track?: Track,
): LevelUpBadge | null => {
  if (!track) return null;
  const level =
    track === "speed"
      ? athlete.speedLevel
      : track === "skill"
        ? athlete.skillLevel
        : athlete.freeLevel;
  if (level <= 0) return null;
  const trackLabel = track === "speed" ? "Speed" : track === "skill" ? "Skill" : "Free";
  return {
    level,
    trackLabel,
    config: getLevelConfig(level),
  };
};

export type CoachCertId = "l1" | "strength" | "speed" | "l2";

export interface CoachCertTrack {
  id: CoachCertId;
  label: string;
  shortLabel: string;
  compactLabel: string;
  description: string;
  value: number;
  earned: boolean;
  inProgress: boolean;
}

export interface CoachCertSummary {
  tracks: CoachCertTrack[];
  earned: CoachCertTrack[];
  inProgress: CoachCertTrack[];
  notStarted: CoachCertTrack[];
  earnedCount: number;
}

const COACH_CERT_META: ReadonlyArray<{
  id: CoachCertId;
  label: string;
  shortLabel: string;
  compactLabel: string;
  description: string;
}> = [
  {
    id: "l1",
    label: "LVL 1",
    shortLabel: "LVL 1",
    compactLabel: "LVL 1",
    description: "Core parkour coaching fundamentals & safety.",
  },
  {
    id: "strength",
    label: "Strength",
    shortLabel: "Strength",
    compactLabel: "Strength",
    description: "Applied parkour strength & physical preparation.",
  },
  {
    id: "speed",
    label: "Speed",
    shortLabel: "Speed",
    compactLabel: "Speed",
    description: "Speed course programming & locomotion mechanics.",
  },
  {
    id: "l2",
    label: "LVL 2",
    shortLabel: "LVL 2",
    compactLabel: "LVL 2",
    description: "Advanced coaching methodology & leadership.",
  },
];

export const getCoachCertSummary = (coaching?: CoachStats): CoachCertSummary | null => {
  if (!coaching) return null;
  const tracks: CoachCertTrack[] = COACH_CERT_META.map((meta) => {
    const value = coaching[meta.id] || 0;
    return {
      ...meta,
      value,
      earned: value >= 100,
      inProgress: value > 0 && value < 100,
    };
  });
  const earned = tracks.filter((t) => t.earned);
  const inProgress = tracks.filter((t) => t.inProgress);
  const notStarted = tracks.filter((t) => !t.earned && !t.inProgress);
  return {
    tracks,
    earned,
    inProgress,
    notStarted,
    earnedCount: earned.length,
  };
};

export interface CoachCertPalette {
  label: string;
  card: string;
  badgeColor: string;
  text: string;
  textColor: string;
  bar: string;
  accentBg: string;
}

/**
 * Dedicated Sky / Emerald Coaching certification palette (`0–100%` per course) so Coaching
 * progress never conflates with the 12-tier Player Level-Up System colors (`getLevelConfig`).
 */
export const getCoachCertPalette = (pct: number): CoachCertPalette => {
  if (pct >= 100) {
    const card =
      "text-zinc-950 dark:text-white border-emerald-500/65 dark:border-emerald-400/70 bg-emerald-500/12 dark:bg-emerald-500/20";
    const text = "text-emerald-700 dark:text-emerald-400";
    const bar = "bg-emerald-500 dark:bg-emerald-400";
    return {
      label: "Certified",
      card,
      badgeColor: card,
      text,
      textColor: text,
      bar,
      accentBg: bar,
    };
  }
  if (pct > 0) {
    const card =
      "text-zinc-950 dark:text-white border-sky-500/60 dark:border-sky-400/65 bg-sky-500/10 dark:bg-sky-500/18";
    const text = "text-sky-700 dark:text-sky-400";
    const bar = "bg-sky-500 dark:bg-sky-400";
    return {
      label: "In Progress",
      card,
      badgeColor: card,
      text,
      textColor: text,
      bar,
      accentBg: bar,
    };
  }
  const card =
    "text-zinc-500 dark:text-zinc-400 border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.03]";
  const text = "text-zinc-500 dark:text-zinc-400";
  const bar = "bg-zinc-300 dark:bg-zinc-700";
  return {
    label: "Not Started",
    card,
    badgeColor: card,
    text,
    textColor: text,
    bar,
    accentBg: bar,
  };
};

export const getEarnedCoachCertCount = (coaching?: CoachStats): number => {
  if (!coaching) return 0;
  return (
    (coaching.l1 >= 100 ? 1 : 0) +
    (coaching.strength >= 100 ? 1 : 0) +
    (coaching.speed >= 100 ? 1 : 0) +
    (coaching.l2 >= 100 ? 1 : 0)
  );
};

const ISO_DATE_TIEBREAKER_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Deterministic chronological tiebreaker for equal records:
 * 1. Valid ISO `YYYY-MM-DD` date always ranks ahead of missing or `"?"` undated records.
 * 2. Between two valid ISO dates, the earlier date wins (rewarding who achieved the record first).
 */
export const compareIsoDatesEarliestFirst = (
  dateA?: string | null,
  dateB?: string | null,
): number => {
  const a = (dateA || "").trim();
  const b = (dateB || "").trim();
  const aValid = ISO_DATE_TIEBREAKER_RE.test(a);
  const bValid = ISO_DATE_TIEBREAKER_RE.test(b);
  if (aValid && !bValid) return -1;
  if (!aValid && bValid) return 1;
  if (!aValid && !bValid) return 0;
  return a.localeCompare(b);
};

export const compareAthletesChronologicalTiebreak = (
  a: Pick<Athlete, "name" | "latestActivityDate">,
  b: Pick<Athlete, "name" | "latestActivityDate">,
): number => {
  return (
    compareIsoDatesEarliestFirst(a.latestActivityDate, b.latestActivityDate) ||
    a.name.localeCompare(b.name)
  );
};

export const comparePlayersByRecord = (a: Athlete, b: Athlete): number => {
  return (
    b.totalRuns - a.totalRuns ||
    b.speedRuns - a.speedRuns ||
    b.skillRuns - a.skillRuns ||
    b.freeRuns - a.freeRuns ||
    compareAthletesChronologicalTiebreak(a, b)
  );
};

export const compareCoachesByCredentials = (a: CoachStats, b: CoachStats): number => {
  return (
    getEarnedCoachCertCount(b) - getEarnedCoachCertCount(a) ||
    b.total - a.total ||
    b.l1 - a.l1 ||
    b.strength - a.strength ||
    b.speed - a.speed ||
    b.l2 - a.l2
  );
};

export const compareCoachesByRecord = (a: Athlete, b: Athlete): number => {
  if (a.coaching && b.coaching) {
    const credDiff = compareCoachesByCredentials(a.coaching, b.coaching);
    if (credDiff !== 0) return credDiff;
  } else if (b.coaching && !a.coaching) {
    return 1;
  } else if (a.coaching && !b.coaching) {
    return -1;
  }
  return compareAthletesChronologicalTiebreak(a, b);
};

export const formatCoachCredentials = (
  coaching?: CoachStats,
  options?: { compact?: boolean; includeInProgress?: boolean },
): string => {
  const summary = getCoachCertSummary(coaching);
  if (!summary) return "";
  const compact = Boolean(options?.compact);
  const includeInProgress = Boolean(options?.includeInProgress);
  const nameOf = (t: CoachCertTrack) => (compact ? t.compactLabel : t.shortLabel);

  if (summary.earned.length > 0) {
    const earnedText = `Certified: ${summary.earned.map(nameOf).join(", ")}`;
    if (includeInProgress && summary.inProgress.length > 0) {
      const progressText = summary.inProgress
        .map((t) => `${nameOf(t)} ${t.value}%`)
        .join(", ");
      return `${earnedText} · ${progressText}`;
    }
    return earnedText;
  }

  if (summary.inProgress.length > 0) {
    return `Coaching: ${summary.inProgress.map((t) => `${nameOf(t)} ${t.value}%`).join(", ")}`;
  }

  return "Coach on record";
};

export const buildCoachSearchKey = (
  name: string,
  coaching?: CoachStats,
  cities: string[] = [],
  countries: string[] = [],
  extraTerms: string[] = [],
): string => {
  if (!coaching) return "";
  const summary = getCoachCertSummary(coaching);
  const trackTerms: string[] = [];
  if (summary) {
    for (const t of summary.tracks) {
      if (t.earned) {
        trackTerms.push(t.label, t.compactLabel, `${t.label} certified`, "certified");
        if (t.id === "l1") trackTerms.push("l1", "level 1");
        if (t.id === "l2") trackTerms.push("l2", "level 2");
      } else if (t.inProgress) {
        trackTerms.push(t.label, t.compactLabel, "in progress");
        if (t.id === "l1") trackTerms.push("l1", "level 1");
        if (t.id === "l2") trackTerms.push("l2", "level 2");
      }
    }
  }
  return normalizeForSearch(
    [
      "coach",
      name,
      formatCoachCredentials(coaching, { includeInProgress: true }),
      ...trackTerms,
      ...cities,
      ...countries,
      ...extraTerms,
    ]
      .filter(Boolean)
      .join(" "),
  );
};

export const compareSettersByRecord = (a: Athlete, b: Athlete): number => {
  const sa = a.setterStats;
  const sb = b.setterStats;
  const totalDiff = (sb?.totalSets || 0) - (sa?.totalSets || 0);
  if (totalDiff !== 0) return totalDiff;
  const leadDiff = (sb?.leadSets || 0) - (sa?.leadSets || 0);
  if (leadDiff !== 0) return leadDiff;
  const cityDiff = (sb?.uniqueCities || 0) - (sa?.uniqueCities || 0);
  if (cityDiff !== 0) return cityDiff;
  const dateDiff = compareIsoDatesEarliestFirst(
    sa?.latestSetDate || a.latestActivityDate,
    sb?.latestSetDate || b.latestActivityDate,
  );
  if (dateDiff !== 0) return dateDiff;
  return a.name.localeCompare(b.name);
};

export const formatSetterSummary = (
  stats?: SetterStats,
  options?: { compact?: boolean },
): string => {
  if (!stats || stats.totalSets <= 0) return "";
  const compact = Boolean(options?.compact);
  const noun = stats.totalSets === 1 ? "set" : "sets";
  if (compact) {
    return `${stats.totalSets} ${noun} (${stats.leadSets}L · ${stats.assistSets}A)`;
  }
  const parts: string[] = [];
  if (stats.leadSets > 0) parts.push(`${stats.leadSets} lead`);
  if (stats.assistSets > 0) parts.push(`${stats.assistSets} assist`);
  return `${stats.totalSets} ${noun}${parts.length > 0 ? ` · ${parts.join(", ")}` : ""}`;
};

export const normalizeSpotKey = (raw: string): string =>
  normalizeForSearch(raw)
    .replace(/[.,;:!?]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

export const buildSetterSearchKey = (
  name: string,
  stats?: SetterStats,
  courseNames: string[] = [],
  cities: string[] = [],
  countries: string[] = [],
  extraTerms: string[] = [],
): string => {
  if (!stats || stats.totalSets <= 0) return "";
  const roleTerms: string[] = ["setter", "course setter"];
  if (stats.leadSets > 0) roleTerms.push("lead", "lead setter");
  if (stats.assistSets > 0) roleTerms.push("assist", "assistant");
  if (stats.speedSets > 0) roleTerms.push("speed");
  if (stats.skillSets > 0) roleTerms.push("skill");
  return normalizeForSearch(
    [name, ...roleTerms, ...courseNames, ...cities, ...countries, ...extraTerms]
      .filter(Boolean)
      .join(" "),
  );
};

export const getEventMilestoneLevel = (ev: Pick<TickerEvent, "type" | "milestoneLevel" | "title">): number | null => {
  if (ev.type !== "milestone") return null;
  if (typeof ev.milestoneLevel === "number" && ev.milestoneLevel > 0) return ev.milestoneLevel;
  const match = ev.title.match(/(?:level|lvl)\s+(\d+)/i);
  if (!match) return null;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

export const getTrackTextColor = (
  track?: Track | "foundations" | "SPE" | "SKI" | "FRE" | "FND",
): string => {
  if (track === "speed" || track === "SPE") return "text-orange-600 dark:text-orange-400";
  if (track === "skill" || track === "SKI") return "text-blue-600 dark:text-blue-400";
  if (track === "free" || track === "FRE") return "text-purple-600 dark:text-purple-400";
  if (track === "foundations" || track === "FND") return "text-emerald-600 dark:text-emerald-400";
  return "text-zinc-500 dark:text-zinc-400";
};

export const getNextLevelTarget = (currentLevel: number) => {
  if (currentLevel >= 100) {
    return {
      isMax: true,
      currentTier: getLevelConfig(currentLevel),
      nextTier: getLevelConfig(100),
      nextThreshold: 100,
      remaining: 0,
      progressPct: 100,
    };
  }
  const nextThreshold = currentLevel === 0 ? 1 : Math.floor(currentLevel / 10) * 10 + 10;
  const prevThreshold = currentLevel < 10 ? 0 : Math.floor(currentLevel / 10) * 10;
  const span = Math.max(1, nextThreshold - prevThreshold);
  const progressPct =
    currentLevel === 0 ? 0 : Math.min(100, Math.round(((currentLevel - prevThreshold) / span) * 100));

  return {
    isMax: false,
    currentTier: getLevelConfig(currentLevel),
    nextTier: getLevelConfig(nextThreshold),
    nextThreshold,
    remaining: Math.max(0, nextThreshold - currentLevel),
    progressPct,
  };
};

export const getDenverDateSeed = (): number => {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Denver",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    let hash = 2166136261;
    for (let i = 0; i < parts.length; i++) {
      hash ^= parts.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return Math.abs(hash);
  } catch {
    return new Date().getDate();
  }
};

export const pickDeterministic = <T,>(items: T[], salt: number): T | null => {
  if (!items || items.length === 0) return null;
  const seed = getDenverDateSeed();
  return items[(seed + salt * 31) % items.length] ?? null;
};

export function derivePlayerAndCoachLists(allAthletes: Athlete[]): {
  players: Athlete[];
  setters: Athlete[];
  coaches: Athlete[];
} {
  const players = allAthletes
    .filter((a) => a.totalRuns > 0)
    .sort(comparePlayersByRecord);

  const setters = allAthletes
    .filter((a) => (a.setterStats?.totalSets || 0) > 0)
    .sort(compareSettersByRecord);

  const coaches = allAthletes
    .filter((a) => Boolean(a.coaching))
    .sort(compareCoachesByRecord);

  return { players, setters, coaches };
}

export function cleanFoundationsAssignmentTitle(rawTitle: string, number?: number): string {
  const cleaned = (rawTitle || "")
    .replace(/\s*\(\d+\s*\/\s*\d+\)\s*$/, "")
    .replace(/^#?\d+(?:\s*[.)—–:-]\s*|\s+)/, "")
    .trim();
  if (cleaned) return cleaned;
  return typeof number === "number" && number > 0
    ? `Training Assignment ${number}`
    : "Training Assignment";
}

export function serializeSnapshot(state: ComputedAPWState): SerializedAPWSnapshot {
  return {
    version: 3,
    isDirectory: false,
    courseIndex: state.courseIndex,
    courseLabels: state.courseLabels,
    spots: state.spots,
    unmappedCourses: state.unmappedCourses,
    foundationsCatalog: state.foundationsCatalog,
    allAthletes: state.allAthletes,
    recentEvents: state.recentEvents,
    kpiStats: state.kpiStats,
    generatedAt: state.generatedAt,
  };
}

/**
 * Lean wire format for server `/api/snapshot`: strips per-run logs, milestone audits,
 * setter course detail arrays, and individual Foundations assignment rows while preserving
 * every leaderboard, map spot, KPI, HOF, and global-search scalar. Deduplicates course strings
 * into shared `courseIndex` / `courseLabels` dictionaries referenced by integer `courseIds`.
 */
export function serializeDirectorySnapshot(state: ComputedAPWState): SerializedAPWSnapshot {
  const courseDict = new Map<string, number>();
  const courseIndex: string[] = [];
  const courseLabels: string[] = [];

  const getCourseId = (
    dictKey: string,
    normalizedCourse: string,
    displayLabel: string,
  ): number => {
    const existing = courseDict.get(dictKey);
    if (existing !== undefined) return existing;
    const id = courseIndex.length;
    courseIndex.push(normalizedCourse);
    courseLabels.push(displayLabel || normalizedCourse);
    courseDict.set(dictKey, id);
    return id;
  };

  // Preserve canonical courseIndex IDs 1:1 whenever already computed so /api/snapshot
  // and /api/athletes/:slug share an identical courseId dictionary without drift.
  const preserveExistingIndex =
    Array.isArray(state.courseIndex) && state.courseIndex.length > 0;
  if (preserveExistingIndex && state.courseIndex) {
    for (let i = 0; i < state.courseIndex.length; i++) {
      const norm = state.courseIndex[i] || "";
      const label = state.courseLabels?.[i] || norm;
      getCourseId(`__id:${i}`, norm, label);
    }
  }

  const leanAthletes: Athlete[] = state.allAthletes.map((a) => {
    const courseIdSet = new Set<number>();
    const setterCourseIdSet = new Set<number>();

    if (preserveExistingIndex && Array.isArray(a.courseIds) && a.courseIds.length > 0) {
      for (const oldId of a.courseIds) {
        if (oldId >= 0 && oldId < courseIndex.length) {
          courseIdSet.add(oldId);
        }
      }
    } else if (Array.isArray(a.runs) && a.runs.length > 0) {
      for (const run of a.runs) {
        const display = (run.course || "").trim();
        const norm = normalizeSpotKey(display);
        if (norm) {
          courseIdSet.add(getCourseId(`${run.track}:${norm}`, norm, display));
        }
      }
    } else if (a.courseSearchKey) {
      const norm = normalizeSpotKey(a.courseSearchKey);
      if (norm) courseIdSet.add(getCourseId(`raw:${norm}`, norm, a.courseSearchKey.trim()));
    }

    if (
      preserveExistingIndex &&
      Array.isArray(a.setterCourseIds) &&
      a.setterCourseIds.length > 0
    ) {
      for (const oldId of a.setterCourseIds) {
        if (oldId >= 0 && oldId < courseIndex.length) {
          setterCourseIdSet.add(oldId);
        }
      }
    } else if (Array.isArray(a.setterCourses) && a.setterCourses.length > 0) {
      for (const sc of a.setterCourses) {
        const display = (sc.name || "").trim();
        const norm = normalizeSpotKey(display);
        if (norm) {
          setterCourseIdSet.add(getCourseId(`${sc.track}:${norm}`, norm, display));
        }
      }
    }

    const {
      courseSearchKey: _omitted,
      setterSearchKey: _omittedSetterSearchKey,
      setterCourses: _omittedSetterCourses,
      ...rest
    } = a;
    return {
      ...rest,
      courseIds: courseIdSet.size > 0 ? Array.from(courseIdSet) : undefined,
      setterCourseIds: setterCourseIdSet.size > 0 ? Array.from(setterCourseIdSet) : undefined,
      detailsLoaded: false,
      runs: [],
      audits: [],
      setterCourses: [],
      foundations: a.foundations
        ? {
            completedCount: a.foundations.completedCount,
            totalCount: a.foundations.totalCount,
            videoProofCount: a.foundations.videoProofCount,
            earned: a.foundations.earned,
            assignments: [],
          }
        : undefined,
    };
  });

  const remappedSpots: SpotRecord[] = (state.spots || []).map((spot) => {
    if (
      preserveExistingIndex &&
      typeof spot.courseId === "number" &&
      spot.courseId >= 0 &&
      spot.courseId < courseIndex.length
    ) {
      return spot;
    }
    const norm = normalizeSpotKey(spot.name);
    const mappedId = norm
      ? getCourseId(`${spot.track}:${norm}`, norm, spot.name.trim())
      : spot.courseId;
    return {
      ...spot,
      courseId: mappedId,
    };
  });

  return {
    version: 4,
    isDirectory: true,
    courseIndex,
    courseLabels,
    spots: remappedSpots,
    unmappedCourses: state.unmappedCourses,
    foundationsCatalog: state.foundationsCatalog,
    allAthletes: leanAthletes,
    recentEvents: state.recentEvents,
    kpiStats: state.kpiStats,
    generatedAt: state.generatedAt,
  };
}

/**
 * Returns the set of `${track}:${normalizeSpotKey(name)}` keys that appear more than once
 * in `spots` (same course name in different cities/countries) so run-to-spot matching can
 * disambiguate by location instead of cross-crediting both spots.
 */
export function getCollidingSpotNameKeys(spots: SpotRecord[]): Set<string> {
  const counts = new Map<string, number>();
  for (const spot of spots) {
    const key = `${spot.track}:${normalizeSpotKey(spot.name)}`;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const collisions = new Set<string>();
  for (const [key, count] of counts.entries()) {
    if (count > 1) collisions.add(key);
  }
  return collisions;
}

/**
 * Canonical run-to-spot match helper used across MapView and SpotInspectorDrawer.
 * Uses `normalizeSpotKey` (matching `apw-compute.ts` courseId construction 1:1) and
 * disambiguates same-name courses across cities/countries whenever location metadata exists.
 */
export function doesRunMatchSpot(
  run: { track: Track; course: string; city?: string; country?: string },
  spot: SpotRecord,
  collidingKeys?: Set<string>,
): boolean {
  if (run.track !== spot.track) return false;
  const runNorm = normalizeSpotKey(run.course);
  const spotNorm = normalizeSpotKey(spot.name);
  if (!runNorm || runNorm !== spotNorm) return false;
  if (collidingKeys?.has(`${spot.track}:${spotNorm}`)) {
    const runCity = normalizeForSearch(run.city);
    const spotCity = normalizeForSearch(spot.city);
    if (spotCity && (!runCity || runCity !== spotCity)) return false;
    const runCountry = normalizeForSearch(run.country);
    const spotCountry = normalizeForSearch(spot.country);
    if (spotCountry && (!runCountry || runCountry !== spotCountry)) return false;
  }
  return true;
}

/**
 * Unified athlete-cleared-spot check across HomePinnedCard, MapView, and SpotInspectorDrawer.
 * Evaluates full run logs when hydrated and falls back cleanly to `courseIds` on lean directory records.
 */
export function hasAthleteClearedSpot(
  athlete: Pick<Athlete, "runs" | "courseIds">,
  spot: SpotRecord,
  collidingKeys?: Set<string>,
): boolean {
  if (Array.isArray(athlete.runs) && athlete.runs.length > 0) {
    return athlete.runs.some((run) => doesRunMatchSpot(run, spot, collidingKeys));
  }
  return (
    typeof spot.courseId === "number" &&
    Array.isArray(athlete.courseIds) &&
    athlete.courseIds.includes(spot.courseId)
  );
}

export function normalizeLegacyAthlete(rawAthlete: Athlete): Athlete {
  const legacy = rawAthlete as Athlete & { styleRuns?: number; styleLevel?: number };
  const freeRuns =
    typeof rawAthlete.freeRuns === "number" ? rawAthlete.freeRuns : legacy.styleRuns || 0;
  const freeLevel =
    typeof rawAthlete.freeLevel === "number"
      ? rawAthlete.freeLevel
      : legacy.styleLevel ?? calculateLevel(freeRuns);
  const runs = Array.isArray(rawAthlete.runs)
    ? rawAthlete.runs.map((r) =>
        (r.track as string) === "style" ? { ...r, track: "free" as const } : r,
      )
    : [];
  const audits = Array.isArray(rawAthlete.audits)
    ? rawAthlete.audits.map((aud) => {
        const rawCode = aud.track as string;
        const mapped =
          rawCode === "SPD"
            ? "SPE"
            : rawCode === "SKL"
              ? "SKI"
              : rawCode === "STL"
                ? "FRE"
                : aud.track;
        return mapped !== aud.track ? { ...aud, track: mapped } : aud;
      })
    : [];
  const canonicalCountries = Array.isArray(rawAthlete.countries)
    ? Array.from(
        new Set(
          rawAthlete.countries.flatMap((c) => {
            const ents = resolveCountryEntities(c);
            return ents.length > 0
              ? ents.map((e) => e.name)
              : [canonicalizeCountryName(c)].filter(Boolean);
          }),
        ),
      )
    : [];
  const normalizedHomeCountry = rawAthlete.homeCountry
    ? resolveCountryEntities(rawAthlete.homeCountry, rawAthlete.flag)[0]?.name ||
      canonicalizeCountryName(rawAthlete.homeCountry) ||
      rawAthlete.homeCountry
    : undefined;
  const formattedFlag = rawAthlete.flag ? formatEntityFlags(rawAthlete.flag) : rawAthlete.flag;
  return {
    ...rawAthlete,
    ...(formattedFlag ? { flag: formattedFlag } : {}),
    ...(normalizedHomeCountry ? { homeCountry: normalizedHomeCountry } : {}),
    countries: canonicalCountries,
    freeRuns,
    freeLevel,
    runs,
    audits,
  };
}

/**
 * Verifies that an athlete record has its full lazy-loaded detail arrays hydrated
 * (both run history when `totalRuns > 0` and individual Foundations assignment rows
 * whenever `foundations` summary counts indicate curriculum rows exist).
 */
export function isAthleteDetailsHydrated(
  athlete?: Pick<Athlete, "detailsLoaded" | "totalRuns" | "runs" | "foundations"> | null,
): boolean {
  if (!athlete || !athlete.detailsLoaded) return false;
  if (athlete.totalRuns > 0 && (!Array.isArray(athlete.runs) || athlete.runs.length === 0)) {
    return false;
  }
  const fnd = athlete.foundations;
  if (
    fnd &&
    (fnd.totalCount > 0 || fnd.completedCount > 0 || (fnd.videoProofCount || 0) > 0) &&
    (!Array.isArray(fnd.assignments) || fnd.assignments.length === 0)
  ) {
    return false;
  }
  return true;
}

export function hydrateSnapshot(
  raw: ComputedAPWState | SerializedAPWSnapshot,
): ComputedAPWState {
  const isDirectory = "isDirectory" in raw && Boolean(raw.isDirectory);
  const courseIndex =
    "courseIndex" in raw && Array.isArray(raw.courseIndex) ? raw.courseIndex : undefined;
  const courseLabels =
    "courseLabels" in raw && Array.isArray(raw.courseLabels) ? raw.courseLabels : undefined;
  const spots: SpotRecord[] =
    "spots" in raw && Array.isArray(raw.spots) ? raw.spots : [];
  const unmappedCourses: SetterCourseMeta[] | undefined =
    "unmappedCourses" in raw && Array.isArray(raw.unmappedCourses)
      ? raw.unmappedCourses
      : undefined;

  // Build fallback setter geography & course names from spots + unmappedCourses so older cached snapshots
  // without setterStats.countries / setterCourseIds still filter & search accurately on /setters.
  const spotCountriesBySetter = new Map<string, Set<string>>();
  const spotCitiesBySetter = new Map<string, Set<string>>();
  const spotNamesBySetter = new Map<string, Set<string>>();
  const setterCourseSources: Array<{
    name: string;
    city: string;
    country: string;
    leadSlugs: string[];
    assistSlugs: string[];
  }> = [...spots, ...(unmappedCourses || [])];
  for (const spot of setterCourseSources) {
    const slugs = [...(spot.leadSlugs || []), ...(spot.assistSlugs || [])];
    for (const slug of slugs) {
      if (spot.name) {
        let nSet = spotNamesBySetter.get(slug);
        if (!nSet) {
          nSet = new Set<string>();
          spotNamesBySetter.set(slug, nSet);
        }
        nSet.add(spot.name);
      }
      if (spot.country) {
        let cSet = spotCountriesBySetter.get(slug);
        if (!cSet) {
          cSet = new Set<string>();
          spotCountriesBySetter.set(slug, cSet);
        }
        cSet.add(spot.country);
      }
      if (spot.city) {
        let citySet = spotCitiesBySetter.get(slug);
        if (!citySet) {
          citySet = new Set<string>();
          spotCitiesBySetter.set(slug, citySet);
        }
        citySet.add(spot.city);
      }
    }
  }

  const rawAthletes = Array.isArray(raw.allAthletes) ? raw.allAthletes : [];
  const allAthletes: Athlete[] = rawAthletes.map((rawItem) => {
    const a = normalizeLegacyAthlete(rawItem);
    const runs = a.runs;
    const audits = a.audits;
    const setterCourses = Array.isArray(a.setterCourses) ? a.setterCourses : [];
    const rawDetailsLoaded =
      typeof a.detailsLoaded === "boolean" ? a.detailsLoaded : !isDirectory;
    const detailsLoaded =
      rawDetailsLoaded &&
      isAthleteDetailsHydrated({
        detailsLoaded: true,
        totalRuns: a.totalRuns,
        runs,
        foundations: a.foundations,
      });
    const videoProofCount =
      typeof a.videoProofCount === "number"
        ? a.videoProofCount
        : runs.filter((r) => Boolean(r.videoUrl)).length +
          (a.foundations?.videoProofCount || 0);
    let courseSearchKey = a.courseSearchKey;
    if (!courseSearchKey && courseIndex && Array.isArray(a.courseIds) && a.courseIds.length > 0) {
      courseSearchKey = a.courseIds
        .map((id) => courseIndex[id] || "")
        .filter(Boolean)
        .join(" ");
    }
    const hydratedSetterStats = a.setterStats
      ? {
          ...a.setterStats,
          countries:
            Array.isArray(a.setterStats.countries) && a.setterStats.countries.length > 0
              ? a.setterStats.countries
              : Array.from(spotCountriesBySetter.get(a.slug) || []).sort(),
          cities:
            Array.isArray(a.setterStats.cities) && a.setterStats.cities.length > 0
              ? a.setterStats.cities
              : Array.from(spotCitiesBySetter.get(a.slug) || []).sort(),
        }
      : undefined;
    const extraIdentityTerms = [
      a.instagram ? `@${a.instagram}` : "",
      a.hometown || "",
    ].filter(Boolean);
    const coachSearchKey =
      a.coachSearchKey ||
      (a.coaching
        ? buildCoachSearchKey(a.name, a.coaching, a.cities, a.countries, extraIdentityTerms)
        : "");

    let setterSearchKey = a.setterSearchKey;
    if (!setterSearchKey && hydratedSetterStats) {
      const setterCourseNames =
        setterCourses.length > 0
          ? setterCourses.map((c) => c.name)
          : courseIndex && Array.isArray(a.setterCourseIds) && a.setterCourseIds.length > 0
            ? a.setterCourseIds.map((id) => courseIndex[id] || "").filter(Boolean)
            : Array.from(spotNamesBySetter.get(a.slug) || []);
      setterSearchKey = buildSetterSearchKey(
        a.name,
        hydratedSetterStats,
        setterCourseNames,
        hydratedSetterStats.cities?.length ? hydratedSetterStats.cities : a.cities,
        hydratedSetterStats.countries?.length ? hydratedSetterStats.countries : a.countries,
        extraIdentityTerms,
      );
    }

    return {
      ...a,
      setterStats: hydratedSetterStats,
      courseSearchKey: courseSearchKey || "",
      coachSearchKey,
      setterSearchKey: setterSearchKey || "",
      runs,
      audits,
      setterCourses,
      detailsLoaded,
      videoProofCount,
    };
  });
  const { players, setters, coaches } = derivePlayerAndCoachLists(allAthletes);
  const normalizedEvents: TickerEvent[] = Array.isArray(raw.recentEvents)
    ? raw.recentEvents.map((ev) =>
        (ev.track as string) === "style" ? { ...ev, track: "free" as const } : ev,
      )
    : [];
  const legacyKpi = raw.kpiStats as KpiStats & { totalStyleRuns?: number };
  const normalizedKpi: KpiStats = raw.kpiStats
    ? {
        ...raw.kpiStats,
        totalFreeRuns:
          typeof raw.kpiStats.totalFreeRuns === "number"
            ? raw.kpiStats.totalFreeRuns
            : legacyKpi.totalStyleRuns || 0,
      }
    : raw.kpiStats;
  const foundationsCatalog: FoundationsCatalogItem[] | undefined =
    "foundationsCatalog" in raw && Array.isArray(raw.foundationsCatalog)
      ? raw.foundationsCatalog
      : undefined;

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
    recentEvents: normalizedEvents,
    kpiStats: normalizedKpi,
    generatedAt: raw.generatedAt || Date.now(),
  };
}

export interface LevelUpGoalPlan {
  currentLevel: number;
  targetLevel: number;
  runsNeeded: number;
  currentTier: LevelConfig;
  targetTier: LevelConfig;
  milestoneLevels: number[];
}

export function buildLevelUpGoalPlan(currentLevel: number, targetLevel: number): LevelUpGoalPlan {
  const safeCurrent = Math.max(0, Math.floor(currentLevel));
  const safeTarget = Math.max(safeCurrent, Math.floor(targetLevel));
  const runsNeeded = Math.max(0, safeTarget - safeCurrent);
  const milestoneLevels: number[] = [];

  if (safeCurrent < 1 && safeTarget >= 1) {
    milestoneLevels.push(1);
  }
  const firstDecade = Math.max(10, Math.ceil((safeCurrent + 1) / 10) * 10);
  for (let m = firstDecade; m <= safeTarget; m += 10) {
    milestoneLevels.push(m);
  }

  return {
    currentLevel: safeCurrent,
    targetLevel: safeTarget,
    runsNeeded,
    currentTier: getLevelConfig(safeCurrent),
    targetTier: getLevelConfig(safeTarget),
    milestoneLevels,
  };
}

export interface HeadToHeadCourseItem {
  key: string;
  track: Track;
  course: string;
  location: string;
  aCount: number;
  bCount: number;
  aLatestDate: string;
  bLatestDate: string;
}

export interface HeadToHeadCourseMatrix {
  shared: HeadToHeadCourseItem[];
  onlyA: HeadToHeadCourseItem[];
  onlyB: HeadToHeadCourseItem[];
}

const TRACK_SORT_ORDER: Record<Track, number> = { speed: 0, skill: 1, free: 2 };

export function buildHeadToHeadCourseMatrix(
  athleteA: Athlete,
  athleteB: Athlete,
): HeadToHeadCourseMatrix {
  const indexRuns = (runs: RunLog[]) => {
    const map = new Map<
      string,
      { track: Track; course: string; location: string; count: number; latestDate: string }
    >();
    for (const run of runs) {
      const courseName = (run.course || "").trim();
      if (!courseName) continue;
      const normCourse = normalizeSpotKey(courseName) || normalizeForSearch(courseName);
      if (!normCourse) continue;
      const key = `${run.track}::${normCourse}`;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          track: run.track,
          course: courseName,
          location: run.location || [run.city, run.country].filter(Boolean).join(", "),
          count: 1,
          latestDate: run.date || "",
        });
      } else {
        existing.count += 1;
        if (run.date && (!existing.latestDate || run.date > existing.latestDate)) {
          existing.latestDate = run.date;
        }
        if (!existing.location && (run.location || run.city || run.country)) {
          existing.location = run.location || [run.city, run.country].filter(Boolean).join(", ");
        }
      }
    }
    return map;
  };

  const mapA = indexRuns(athleteA.runs || []);
  const mapB = indexRuns(athleteB.runs || []);

  const shared: HeadToHeadCourseItem[] = [];
  const onlyA: HeadToHeadCourseItem[] = [];
  const onlyB: HeadToHeadCourseItem[] = [];

  for (const [key, itemA] of mapA.entries()) {
    const itemB = mapB.get(key);
    if (itemB) {
      shared.push({
        key,
        track: itemA.track,
        course: itemA.course,
        location: itemA.location || itemB.location,
        aCount: itemA.count,
        bCount: itemB.count,
        aLatestDate: itemA.latestDate,
        bLatestDate: itemB.latestDate,
      });
    } else {
      onlyA.push({
        key,
        track: itemA.track,
        course: itemA.course,
        location: itemA.location,
        aCount: itemA.count,
        bCount: 0,
        aLatestDate: itemA.latestDate,
        bLatestDate: "",
      });
    }
  }

  for (const [key, itemB] of mapB.entries()) {
    if (mapA.has(key)) continue;
    onlyB.push({
      key,
      track: itemB.track,
      course: itemB.course,
      location: itemB.location,
      aCount: 0,
      bCount: itemB.count,
      aLatestDate: "",
      bLatestDate: itemB.latestDate,
    });
  }

  const sortItems = (list: HeadToHeadCourseItem[]) =>
    list.sort(
      (a, b) =>
        TRACK_SORT_ORDER[a.track] - TRACK_SORT_ORDER[b.track] ||
        a.course.localeCompare(b.course),
    );

  return {
    shared: sortItems(shared),
    onlyA: sortItems(onlyA),
    onlyB: sortItems(onlyB),
  };
}

export interface HeadToHeadSetterItem {
  key: string;
  track: "speed" | "skill";
  name: string;
  location: string;
  aRole?: "lead" | "assist";
  bRole?: "lead" | "assist";
}

export interface HeadToHeadSetterMatrix {
  shared: HeadToHeadSetterItem[];
  onlyA: HeadToHeadSetterItem[];
  onlyB: HeadToHeadSetterItem[];
}

export function buildHeadToHeadSetterMatrix(
  athleteA: Athlete,
  athleteB: Athlete,
): HeadToHeadSetterMatrix {
  const indexSets = (courses: SetterCourseLog[]) => {
    const map = new Map<
      string,
      { track: "speed" | "skill"; name: string; location: string; role: "lead" | "assist" }
    >();
    for (const c of courses) {
      const name = (c.name || "").trim();
      if (!name) continue;
      const norm = normalizeSpotKey(name) || normalizeForSearch(name);
      if (!norm) continue;
      const key = `${c.track}::${norm}`;
      const existing = map.get(key);
      if (!existing || (existing.role === "assist" && c.role === "lead")) {
        map.set(key, {
          track: c.track,
          name,
          location: [c.city, c.country].filter(Boolean).join(", "),
          role: c.role,
        });
      }
    }
    return map;
  };

  const mapA = indexSets(athleteA.setterCourses || []);
  const mapB = indexSets(athleteB.setterCourses || []);

  const shared: HeadToHeadSetterItem[] = [];
  const onlyA: HeadToHeadSetterItem[] = [];
  const onlyB: HeadToHeadSetterItem[] = [];

  for (const [key, itemA] of mapA.entries()) {
    const itemB = mapB.get(key);
    if (itemB) {
      shared.push({
        key,
        track: itemA.track,
        name: itemA.name,
        location: itemA.location || itemB.location,
        aRole: itemA.role,
        bRole: itemB.role,
      });
    } else {
      onlyA.push({
        key,
        track: itemA.track,
        name: itemA.name,
        location: itemA.location,
        aRole: itemA.role,
      });
    }
  }

  for (const [key, itemB] of mapB.entries()) {
    if (mapA.has(key)) continue;
    onlyB.push({
      key,
      track: itemB.track,
      name: itemB.name,
      location: itemB.location,
      bRole: itemB.role,
    });
  }

  const sortItems = (list: HeadToHeadSetterItem[]) =>
    list.sort(
      (a, b) =>
        TRACK_SORT_ORDER[a.track] - TRACK_SORT_ORDER[b.track] || a.name.localeCompare(b.name),
    );

  return {
    shared: sortItems(shared),
    onlyA: sortItems(onlyA),
    onlyB: sortItems(onlyB),
  };
}

export interface PassTargetMetric {
  id: string;
  label: string;
  unit: string;
  aVal: number;
  bVal: number;
  delta: number;
  toTie: number;
  toPass: number;
  status: "ahead" | "tied" | "behind";
  summary: string;
}

export function buildPassTargetSummary(
  athleteA: Athlete,
  athleteB: Athlete,
  options?: { isSetterContext?: boolean },
): PassTargetMetric[] {
  const makeMetric = (
    id: string,
    label: string,
    unit: string,
    aVal: number,
    bVal: number,
  ): PassTargetMetric => {
    const delta = aVal - bVal;
    const plural = (n: number) => `${n} ${n === 1 ? unit : `${unit}s`}`;
    if (delta > 0) {
      return {
        id,
        label,
        unit,
        aVal,
        bVal,
        delta,
        toTie: 0,
        toPass: 0,
        status: "ahead",
        summary: `+${plural(delta)}`,
      };
    }
    if (delta === 0) {
      return {
        id,
        label,
        unit,
        aVal,
        bVal,
        delta: 0,
        toTie: 0,
        toPass: 1,
        status: "tied",
        summary: `Even · +1 ${unit} to move ahead`,
      };
    }
    const deficit = Math.abs(delta);
    return {
      id,
      label,
      unit,
      aVal,
      bVal,
      delta,
      toTie: deficit,
      toPass: deficit + 1,
      status: "behind",
      summary: `${deficit} to match · ${deficit + 1} ahead`,
    };
  };

  const metrics: PassTargetMetric[] = [];
  if (options?.isSetterContext) {
    metrics.push(
      makeMetric(
        "sets",
        "Total Sets",
        "set",
        athleteA.setterStats?.totalSets || 0,
        athleteB.setterStats?.totalSets || 0,
      ),
    );
    metrics.push(
      makeMetric(
        "leadSets",
        "Lead Sets",
        "set",
        athleteA.setterStats?.leadSets || 0,
        athleteB.setterStats?.leadSets || 0,
      ),
    );
    return metrics;
  }

  if (athleteA.totalRuns > 0 || athleteB.totalRuns > 0) {
    metrics.push(makeMetric("total", "Total Runs", "run", athleteA.totalRuns, athleteB.totalRuns));
    if (athleteA.speedLevel > 0 || athleteB.speedLevel > 0) {
      metrics.push(makeMetric("speed", "Speed", "run", athleteA.speedLevel, athleteB.speedLevel));
    }
    if (athleteA.skillLevel > 0 || athleteB.skillLevel > 0) {
      metrics.push(makeMetric("skill", "Skill", "run", athleteA.skillLevel, athleteB.skillLevel));
    }
    if (athleteA.freeLevel > 0 || athleteB.freeLevel > 0) {
      metrics.push(makeMetric("free", "Free", "run", athleteA.freeLevel, athleteB.freeLevel));
    }
  } else if (athleteA.coaching || athleteB.coaching) {
    metrics.push(
      makeMetric(
        "coaching",
        "Coach Pts",
        "pt",
        athleteA.coaching?.total || 0,
        athleteB.coaching?.total || 0,
      ),
    );
  }
  return metrics;
}

export function scrollToTopSmooth(): void {
  if (typeof window === "undefined") return;
  const prefersReduced =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: 0, left: 0, behavior: prefersReduced ? "auto" : "smooth" });
}

export function scrollIntoViewSmooth(
  element: Element | null | undefined,
  options: Omit<ScrollIntoViewOptions, "behavior"> = { block: "start" },
): void {
  if (!element || typeof element.scrollIntoView !== "function") return;
  const prefersReduced =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  element.scrollIntoView({
    ...options,
    behavior: prefersReduced ? "auto" : "smooth",
  });
}

export type AuditSubmissionCategory =
  | "speed"
  | "skill"
  | "free"
  | "foundations"
  | "coaching";

export type SubmitModalMode = "verify" | "set-spot";

export interface AuditPostTemplateInput {
  mode?: SubmitModalMode;
  category: AuditSubmissionCategory;
  athleteName?: string;
  targetName?: string;
  location?: string;
}

/**
 * Matches 1-character athlete search queries strictly against word prefixes of the
 * athlete's name, slug tokens, or @instagram handle (preventing single letters inside
 * country/city names from matching unrelated profiles).
 */
export function matchesSingleCharAthletePrefix(
  athlete: Pick<Athlete, "name" | "slug" | "instagram">,
  singleCharToken: string,
): boolean {
  const token = normalizeForSearch(singleCharToken);
  if (!token) return false;
  const nameTokens = normalizeForSearch(athlete.name).split(/\s+/).filter(Boolean);
  if (nameTokens.some((word) => word.startsWith(token))) return true;
  if (athlete.slug) {
    const slugTokens = normalizeForSearch(athlete.slug).split(/[\s-]+/).filter(Boolean);
    if (slugTokens.some((word) => word.startsWith(token))) return true;
  }
  if (athlete.instagram) {
    const ig = normalizeForSearch(athlete.instagram.replace(/^@+/, ""));
    if (ig.startsWith(token)) return true;
  }
  return false;
}

/**
 * Generates a ready-to-paste Apex Parkour Skool audit post template.
 */
export function buildAuditPostTemplate(input: AuditPostTemplateInput): string {
  const name = input.athleteName?.trim() || "[Your Name]";
  const loc = input.location?.trim() || "[City, Country]";
  const target = input.targetName?.trim();

  if (input.category === "foundations") {
    return [
      `APW Audit — Foundations (${FOUNDATIONS_REQUIRED_CLIPS} Assignments)`,
      `Athlete: ${name}`,
      `Assignment: ${target || `[Assignment # & Title, or Full ${FOUNDATIONS_REQUIRED_CLIPS}/${FOUNDATIONS_REQUIRED_CLIPS} Sheet]`}`,
      "Video / Sheet Link: [Paste public YouTube, Instagram, or Google Drive URL]",
    ].join("\n");
  }

  if (input.category === "coaching") {
    return [
      "APW Audit — Coaching Certification",
      `Coach: ${name}`,
      `Track: ${target || "[LVL 1 / Strength / Speed / LVL 2]"}`,
      "Curriculum / Proof Link: [Paste public sheet or video proof URL]",
    ].join("\n");
  }

  const label =
    input.category === "speed"
      ? "Speed Run"
      : input.category === "skill"
        ? "Skill Run"
        : "Free Run";
  const courseField =
    input.category === "speed"
      ? `Course: ${target || "[Course Name]"}`
      : input.category === "skill"
        ? `Challenge: ${target || "[Challenge Name]"}`
        : `Line / Spot: ${target || "[Spot or Line Name]"}`;

  return [
    `APW Audit — ${label}`,
    `Athlete: ${name}`,
    courseField,
    `Location: ${loc}`,
    "Video Proof: [Paste public YouTube, Instagram, or Google Drive URL]",
  ].join("\n");
}

export interface SpotSetAuditTemplateInput {
  track: "speed" | "skill";
  spotName?: string;
  location?: string;
  coordinates?: string;
  rulesVideoUrl?: string;
  leadSetter?: string;
  assistSetters?: string;
}

/**
 * Generates a ready-to-paste Apex Parkour Skool course/challenge setter validation template.
 */
export function buildSpotSetAuditTemplate(input: SpotSetAuditTemplateInput): string {
  const isSpeed = input.track === "speed";
  const formatLabel = isSpeed ? "Speed Course" : "Skill Challenge";
  const spotLabel = isSpeed ? "Course Name" : "Challenge Name";
  const spotName = input.spotName?.trim() || (isSpeed ? "[Course Name]" : "[Challenge Name]");
  const loc = input.location?.trim() || "[City, Country]";
  const coords = input.coordinates?.trim() || "[Latitude, Longitude — e.g. 39.7392, -104.9903]";
  const lead = input.leadSetter?.trim() || "[Lead Setter Name]";
  const assists = input.assistSetters?.trim();
  const rulesUrl =
    input.rulesVideoUrl?.trim() ||
    "[Paste public YouTube, Instagram, or Google Drive rules/walkthrough video URL]";

  return [
    `APW Spot Set — ${formatLabel}`,
    `${spotLabel}: ${spotName}`,
    `Location: ${loc}`,
    `GPS Coordinates: ${coords}`,
    `Lead Setter: ${lead}`,
    ...(assists ? [`Assist Setters: ${assists}`] : []),
    `Rules / Walkthrough Video: ${rulesUrl}`,
  ].join("\n");
}

export interface ActivityStreaks {
  clips30d: number;
  clipsYear: number;
  activeMonths: number;
  currentMonthStreak: number;
  bestMonthStreak: number;
}

const DAY_MS = 86_400_000;

/**
 * Computes rolling 30-day clips, current-year clips, total active months,
 * current monthly consistency streak (allowing the current month as a grace window
 * if the previous month was logged), and longest all-time monthly streak across
 * discipline runs and verified Foundations assignments.
 */
export function computeActivityStreaks(
  runs: ReadonlyArray<Pick<RunLog, "date" | "timestamp">>,
  foundations?: Pick<BeginnerCurriculum, "assignments">,
  nowMs: number = Date.now(),
): ActivityStreaks {
  const nowDate = new Date(nowMs);
  const currentYear = nowDate.getUTCFullYear();
  const currentMonthIdx = currentYear * 12 + nowDate.getUTCMonth();
  const cutoff30d = nowMs - 30 * DAY_MS;
  const futureAllowance = nowMs + DAY_MS;

  let clips30d = 0;
  let clipsYear = 0;
  const monthIndices = new Set<number>();

  const recordTimestamp = (ts: number) => {
    if (!Number.isFinite(ts) || ts <= 0 || ts > futureAllowance) return;
    if (ts >= cutoff30d) clips30d += 1;
    const d = new Date(ts);
    const y = d.getUTCFullYear();
    if (y === currentYear) clipsYear += 1;
    monthIndices.add(y * 12 + d.getUTCMonth());
  };

  for (const run of runs) {
    const ts = run.timestamp || parseUtcDateTimestamp(run.date);
    recordTimestamp(ts);
  }

  if (foundations?.assignments?.length) {
    for (const assignment of foundations.assignments) {
      if (!assignment.completed || !assignment.date) continue;
      recordTimestamp(parseUtcDateTimestamp(assignment.date));
    }
  }

  const activeMonths = monthIndices.size;
  if (activeMonths === 0) {
    return {
      clips30d,
      clipsYear,
      activeMonths: 0,
      currentMonthStreak: 0,
      bestMonthStreak: 0,
    };
  }

  const sorted = Array.from(monthIndices).sort((a, b) => a - b);
  let bestMonthStreak = 1;
  let runLen = 1;
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === sorted[i - 1] + 1) {
      runLen += 1;
      if (runLen > bestMonthStreak) bestMonthStreak = runLen;
    } else {
      runLen = 1;
    }
  }

  // Current streak stays alive if the athlete logged in the current UTC month OR the previous UTC month
  let currentMonthStreak = 0;
  let cursor = monthIndices.has(currentMonthIdx)
    ? currentMonthIdx
    : monthIndices.has(currentMonthIdx - 1)
      ? currentMonthIdx - 1
      : -1;
  while (cursor >= 0 && monthIndices.has(cursor)) {
    currentMonthStreak += 1;
    cursor -= 1;
  }

  return {
    clips30d,
    clipsYear,
    activeMonths,
    currentMonthStreak,
    bestMonthStreak,
  };
}

/**
 * 4-tier diacritic-insensitive search match ranker:
 * 0 = exact match, 1 = prefix match, 2 = word-boundary match, 3 = substring match, 4 = no match.
 */
export function rankSearchMatch(text: string, query: string): number {
  const normQuery = normalizeForSearch(query);
  if (!normQuery) return 4;
  const normText = normalizeForSearch(text);
  if (!normText) return 4;
  if (normText === normQuery) return 0;
  if (normText.startsWith(normQuery)) return 1;
  const idx = normText.indexOf(normQuery);
  if (idx === -1) return 4;
  const prevChar = normText[idx - 1];
  if (prevChar === " " || prevChar === "-" || prevChar === "/" || prevChar === "(") {
    return 2;
  }
  // Check any later word-boundary occurrence
  const words = normText.split(/[\s\-/(),]+/);
  for (let i = 1; i < words.length; i++) {
    if (words[i].startsWith(normQuery)) return 2;
  }
  return 3;
}

export interface SessionQueueProjection {
  totalSpots: number;
  unclearedCount: number;
  alreadyClearedCount: number;
  speedQueuedCount: number;
  skillQueuedCount: number;
  speedGain: number;
  skillGain: number;
  baseSpeedLevel: number;
  baseSkillLevel: number;
  baseTotalRuns: number;
  projectedSpeedLevel: number;
  projectedSkillLevel: number;
  projectedTotalRuns: number;
  speedTierBefore: ReturnType<typeof getLevelConfig>;
  speedTierAfter: ReturnType<typeof getLevelConfig>;
  speedTierUp: boolean;
  skillTierBefore: ReturnType<typeof getLevelConfig>;
  skillTierAfter: ReturnType<typeof getLevelConfig>;
  skillTierUp: boolean;
}

/**
 * Computes Level-Up System progression gains for a planned Map Session Queue (`1 new spot = +1 LVL`).
 * Already-cleared spots for the pinned athlete are separated as PR repeat stops so level projections stay exact.
 */
export function computeSessionQueueProjection(
  queuedSpots: SpotRecord[],
  athlete: Athlete | null,
  collidingSpotKeys?: Set<string>,
): SessionQueueProjection {
  const seenIds = new Set<string>();
  let speedQueuedCount = 0;
  let skillQueuedCount = 0;
  let speedGain = 0;
  let skillGain = 0;
  let alreadyClearedCount = 0;

  for (const spot of queuedSpots) {
    if (!spot || seenIds.has(spot.id)) continue;
    seenIds.add(spot.id);
    if (spot.track === "speed") speedQueuedCount += 1;
    else skillQueuedCount += 1;

    const cleared = athlete
      ? hasAthleteClearedSpot(athlete, spot, collidingSpotKeys)
      : false;
    if (cleared) {
      alreadyClearedCount += 1;
    } else if (spot.track === "speed") {
      speedGain += 1;
    } else {
      skillGain += 1;
    }
  }

  const totalSpots = seenIds.size;
  const unclearedCount = speedGain + skillGain;
  const baseSpeedLevel = athlete ? athlete.speedLevel : 0;
  const baseSkillLevel = athlete ? athlete.skillLevel : 0;
  const baseTotalRuns = athlete ? athlete.totalRuns : 0;

  const projectedSpeedLevel = baseSpeedLevel + speedGain;
  const projectedSkillLevel = baseSkillLevel + skillGain;
  const projectedTotalRuns = baseTotalRuns + unclearedCount;

  const speedTierBefore = getLevelConfig(baseSpeedLevel);
  const speedTierAfter = getLevelConfig(projectedSpeedLevel);
  const skillTierBefore = getLevelConfig(baseSkillLevel);
  const skillTierAfter = getLevelConfig(projectedSkillLevel);

  return {
    totalSpots,
    unclearedCount,
    alreadyClearedCount,
    speedQueuedCount,
    skillQueuedCount,
    speedGain,
    skillGain,
    baseSpeedLevel,
    baseSkillLevel,
    baseTotalRuns,
    projectedSpeedLevel,
    projectedSkillLevel,
    projectedTotalRuns,
    speedTierBefore,
    speedTierAfter,
    speedTierUp: speedGain > 0 && speedTierAfter.label !== speedTierBefore.label,
    skillTierBefore,
    skillTierAfter,
    skillTierUp: skillGain > 0 && skillTierAfter.label !== skillTierBefore.label,
  };
}

export interface InferredHomeTurf {
  city: string | null;
  country: string | null;
}

/**
 * Infers an athlete's primary home city and country from their verified runs,
 * cleared/set course IDs matched against spots, and recorded profile location fields.
 */
export function inferAthleteHomeTurf(
  athlete: Athlete,
  spots: ReadonlyArray<SpotRecord> = [],
): InferredHomeTurf {
  const cityCounts = new Map<string, { label: string; count: number; countryKey?: string }>();
  const countryCounts = new Map<string, { label: string; count: number }>();

  const bumpCountry = (rawCountry?: string | null, weight = 1): string | undefined => {
    const trimmed = (rawCountry || "").trim();
    if (!trimmed) return undefined;
    const entities = resolveCountryEntities(trimmed);
    const label = entities[0]?.name || canonicalizeCountryName(trimmed);
    const key = normalizeForSearch(label);
    if (!key) return undefined;
    const existing = countryCounts.get(key);
    if (existing) {
      existing.count += weight;
    } else {
      countryCounts.set(key, { label, count: weight });
    }
    return key;
  };

  const bumpCity = (rawCity?: string | null, rawCountry?: string | null, weight = 1) => {
    const countryKey = bumpCountry(rawCountry, weight);
    const rawTrimmed = (rawCity || "").trim();
    if (!rawTrimmed) return;
    // Strip state/country suffix when hometown is "Denver, CO"
    const cityOnly = rawTrimmed.split(",")[0]?.trim() || "";
    const key = normalizeForSearch(cityOnly);
    if (!key) return;
    const existing = cityCounts.get(key);
    if (existing) {
      existing.count += weight;
      if (!existing.countryKey && countryKey) {
        existing.countryKey = countryKey;
      }
    } else {
      cityCounts.set(key, { label: cityOnly, count: weight, countryKey });
    }
  };

  for (const run of athlete.runs || []) {
    bumpCity(run.city, run.country, 2);
  }

  if (spots.length > 0 && ((athlete.courseIds?.length ?? 0) > 0 || (athlete.setterCourseIds?.length ?? 0) > 0)) {
    const spotByCourseId = new Map<number, SpotRecord>();
    for (const s of spots) {
      if (typeof s.courseId === "number") {
        spotByCourseId.set(s.courseId, s);
      }
    }
    for (const cid of athlete.courseIds || []) {
      const s = spotByCourseId.get(cid);
      if (s) bumpCity(s.city, s.country, 2);
    }
    for (const cid of athlete.setterCourseIds || []) {
      const s = spotByCourseId.get(cid);
      if (s) bumpCity(s.city, s.country, 2);
    }
  }

  for (const sc of athlete.setterCourses || []) {
    bumpCity(sc.city, sc.country, 2);
  }

  if (athlete.hometown) {
    bumpCity(athlete.hometown, athlete.homeCountry, 3);
  }
  if (athlete.homeCountry) {
    bumpCountry(athlete.homeCountry, 2);
  }
  if (athlete.cities?.[0]) {
    bumpCity(athlete.cities[0], athlete.countries?.[0], 1);
  } else if (athlete.countries?.[0]) {
    bumpCountry(athlete.countries[0], 1);
  }

  let topCity: { label: string; count: number; countryKey?: string } | null = null;
  for (const entry of cityCounts.values()) {
    if (!topCity || entry.count > topCity.count) {
      topCity = entry;
    }
  }

  let topCountry: { label: string; count: number } | null = null;
  if (topCity?.countryKey && countryCounts.has(topCity.countryKey)) {
    topCountry = countryCounts.get(topCity.countryKey)!;
  }
  for (const entry of countryCounts.values()) {
    if (!topCountry || entry.count > topCountry.count) {
      topCountry = entry;
    }
  }

  return {
    city: topCity?.label ?? null,
    country: topCountry?.label ?? null,
  };
}

export interface UnclearedSpotRecommendation {
  spot: SpotRecord;
  distanceKm: number | null;
  isApproximate: boolean;
  matchKind: "nearby" | "city" | "country" | "popular";
}

function greatCircleDistanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinHalfLat = Math.sin(dLat / 2);
  const sinHalfLng = Math.sin(dLng / 2);
  const h =
    sinHalfLat * sinHalfLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinHalfLng * sinHalfLng;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * Recommends the best next uncleared spot for a pinned athlete:
 * 1. Live GPS proximity (or coarse anchor within 250 km)
 * 2. Inferred home-turf city spots
 * 3. Inferred home-turf country spots
 * 4. Coarse anchor fallback (> 250 km) or highest-cleared popular spot (for active runners)
 */
export function selectRecommendedUnclearedSpot(params: {
  athlete: Athlete;
  spots: ReadonlyArray<SpotRecord>;
  preferredTrack?: "speed" | "skill" | null;
  anchorCoords?: { lat: number; lng: number } | null;
  isApproximateAnchor?: boolean;
  maxCoarseDistanceKm?: number;
}): UnclearedSpotRecommendation | null {
  const {
    athlete,
    spots,
    preferredTrack = null,
    anchorCoords = null,
    isApproximateAnchor = false,
    maxCoarseDistanceKm = 250,
  } = params;

  if (spots.length === 0) return null;
  const collidingKeys = getCollidingSpotNameKeys(spots as SpotRecord[]);
  const uncleared = spots.filter((spot) => !hasAthleteClearedSpot(athlete, spot, collidingKeys));
  if (uncleared.length === 0) return null;

  const pickBestByDistance = (
    pool: ReadonlyArray<SpotRecord>,
    origin: { lat: number; lng: number },
  ): { spot: SpotRecord; distanceKm: number } | null => {
    let bestPref: { spot: SpotRecord; distanceKm: number } | null = null;
    let bestAny: { spot: SpotRecord; distanceKm: number } | null = null;
    for (const spot of pool) {
      const dist = greatCircleDistanceKm(origin, { lat: spot.lat, lng: spot.lng });
      if (!bestAny || dist < bestAny.distanceKm) {
        bestAny = { spot, distanceKm: dist };
      }
      if (preferredTrack && spot.track === preferredTrack) {
        if (!bestPref || dist < bestPref.distanceKm) {
          bestPref = { spot, distanceKm: dist };
        }
      }
    }
    return bestPref || bestAny;
  };

  const pickBestByPopularity = (pool: ReadonlyArray<SpotRecord>): SpotRecord | null => {
    if (pool.length === 0) return null;
    const compare = (a: SpotRecord, b: SpotRecord): number => {
      const aPref = preferredTrack && a.track === preferredTrack ? 1 : 0;
      const bPref = preferredTrack && b.track === preferredTrack ? 1 : 0;
      if (bPref !== aPref) return bPref - aPref;
      const clearDiff = (b.clearerCount ?? 0) - (a.clearerCount ?? 0);
      if (clearDiff !== 0) return clearDiff;
      return a.name.localeCompare(b.name);
    };
    let best = pool[0];
    for (let i = 1; i < pool.length; i++) {
      if (compare(pool[i], best) < 0) {
        best = pool[i];
      }
    }
    return best;
  };

  const anchorChoice = anchorCoords ? pickBestByDistance(uncleared, anchorCoords) : null;
  if (
    anchorChoice &&
    (!isApproximateAnchor || anchorChoice.distanceKm <= maxCoarseDistanceKm)
  ) {
    return {
      spot: anchorChoice.spot,
      distanceKm: anchorChoice.distanceKm,
      isApproximate: isApproximateAnchor,
      matchKind: "nearby",
    };
  }

  const homeTurf = inferAthleteHomeTurf(athlete, spots);
  if (homeTurf.city) {
    const cityKey = normalizeForSearch(homeTurf.city);
    const cityMatches = uncleared.filter((s) => normalizeForSearch(s.city) === cityKey);
    const picked = pickBestByPopularity(cityMatches);
    if (picked) {
      return {
        spot: picked,
        distanceKm: anchorCoords
          ? greatCircleDistanceKm(anchorCoords, { lat: picked.lat, lng: picked.lng })
          : null,
        isApproximate: true,
        matchKind: "city",
      };
    }
  }

  if (homeTurf.country) {
    const countryKey = normalizeForSearch(canonicalizeCountryName(homeTurf.country));
    const countryMatches = uncleared.filter((s) => {
      const spotEntities = resolveCountryEntities(s.country, s.flag);
      const spotCountry = spotEntities[0]?.name || canonicalizeCountryName(s.country);
      return normalizeForSearch(spotCountry) === countryKey;
    });
    const picked = pickBestByPopularity(countryMatches);
    if (picked) {
      return {
        spot: picked,
        distanceKm: anchorCoords
          ? greatCircleDistanceKm(anchorCoords, { lat: picked.lat, lng: picked.lng })
          : null,
        isApproximate: true,
        matchKind: "country",
      };
    }
  }

  if (anchorChoice) {
    return {
      spot: anchorChoice.spot,
      distanceKm: anchorChoice.distanceKm,
      isApproximate: isApproximateAnchor,
      matchKind: "nearby",
    };
  }

  // Only fall back to global popularity when the athlete already has verified runs
  // (keeps Foundations 0/24 primary for brand-new 0-run beginners without GPS or home turf).
  if (athlete.totalRuns > 0) {
    const popular = pickBestByPopularity(uncleared);
    if (popular) {
      return {
        spot: popular,
        distanceKm: null,
        isApproximate: true,
        matchKind: "popular",
      };
    }
  }

  return null;
}



