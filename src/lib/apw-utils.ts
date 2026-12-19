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

export const CONFIG = {
  SNAPSHOT_KEY: "apw_snapshot_vault_v6",
  ETAG_KEY: "apw_snapshot_etag_v6",
  LEGACY_CACHE_KEYS: [
    "apw_snapshot_vault_v2",
    "apw_snapshot_etag_v2",
    "apw_snapshot_vault_v3",
    "apw_snapshot_etag_v3",
    "apw_snapshot_vault_v4",
    "apw_snapshot_etag_v4",
    "apw_snapshot_vault_v5",
    "apw_snapshot_etag_v5",
    "apw_athlete_detail_lru_v1",
    "apw_athlete_detail_lru_v2",
  ],
  THEME_KEY: "apw_theme_v1",
  REFRESH_INTERVAL_MS: 2 * 60 * 1000,
  SPEED_SHEET_ID: "1DcLZyAO2QZij_176vsC7_rWWTVbxwt8X9Jw7YWM_7j4",
  SKILL_SHEET_ID: "19qI0mQJc4iW_tz-OycA1atgAM4qMzrS_diChMAbrobo",
  COACHES_SHEET_ID: "1m7E-gBABELz5qRr6YvhkQXqLAK6QEunLYQ5LVRjZjFY",
  GIDS: {
    COURSE_STATS: "1961325686",
    RANKINGS_M: "595214914",
    RANKINGS_F: "566627843",
    LIVE_FEED: "623600169",
    FREE_LIVE_FEED: "31311793",
    COACHES_OVERALL: "655032807",
  },
  LINKS: {
    HQ: "https://apexmovement.co",
    COACH_MENTORSHIP: "https://apexmovement.co/coach",
    SCALING_SKOOL: "https://apexmovement.co/coach",
    DENVER: "https://apexdenver.com",
    SHOP: "https://shop.apexmovement.com/",
    SPEED_RUN: "https://apexspeedrun.com",
    SKILL_RUN: "https://apexskillrun.com",
    SKOOL: "https://www.skool.com/apexmovement",
    SKOOL_VERIFY: "https://www.skool.com/apexmovement",
    GOOGLE_DRIVE: "https://drive.google.com/drive/folders/1EPR8ZK09w8PtZ9XrC7N7lW7P8nPJ-anN?usp=sharing",
    INSTAGRAM: "https://www.instagram.com/apexmovement/",
    YOUTUBE: "https://www.youtube.com/apexmovement",
  },
  MISSION: {
    COUNTRIES_GOAL: 100,
    PLAYERS_GOAL: 1000,
    SPOTS_GOAL: 1000,
    CLIPS_GOAL: 10000,
  },
} as const;

export const FOUNDATIONS_REQUIRED_CLIPS = 24;

export const cn = (...classes: (string | undefined | null | false)[]) =>
  classes.filter(Boolean).join(" ");

/**
 * Folds special Latin characters that Unicode NFD decomposition does not split into ASCII
 * (e.g. ø -> o, ł -> l, ß -> ss, æ -> ae, œ -> oe, đ/ð -> d, þ -> th).
 */
export const foldSpecialLatin = (str: string): string => {
  if (!str) return "";
  return str
    .replace(/ø/g, "o")
    .replace(/Ø/g, "O")
    .replace(/ł/g, "l")
    .replace(/Ł/g, "L")
    .replace(/ß/g, "ss")
    .replace(/ẞ/g, "Ss")
    .replace(/æ/g, "ae")
    .replace(/Æ/g, "Ae")
    .replace(/œ/g, "oe")
    .replace(/Œ/g, "Oe")
    .replace(/[đð]/g, "d")
    .replace(/[ĐÐ]/g, "D")
    .replace(/þ/g, "th")
    .replace(/Þ/g, "Th")
    .replace(/ı/g, "i")
    .replace(/İ/g, "I")
    .replace(/ħ/g, "h")
    .replace(/Ħ/g, "H")
    .replace(/ŧ/g, "t")
    .replace(/Ŧ/g, "T")
    .replace(/ŀ/g, "l")
    .replace(/Ŀ/g, "L");
};

export const normalizeForSearch = (str: string | null | undefined): string => {
  if (!str) return "";
  return foldSpecialLatin(str)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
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

const copyTextViaExecCommandSync = (text: string): boolean => {
  if (typeof document === "undefined" || !text) return false;
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const copied = document.execCommand("copy");
    document.body.removeChild(ta);
    return copied;
  } catch {
    return false;
  }
};

/**
 * Shared clipboard copy helper with off-screen textarea fallback for restricted/iOS contexts.
 * Pass `{ syncFirst: true }` when copying right before opening an external tab (`<a target="_blank">`)
 * so iOS Safari/WebViews execute the synchronous copy while the page still holds user-gesture focus.
 */
export const copyTextWithFallback = async (
  text: string,
  options?: { syncFirst?: boolean },
): Promise<boolean> => {
  if (!text) return false;
  if (options?.syncFirst) {
    const syncOk = copyTextViaExecCommandSync(text);
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Synchronous copy already executed while tab held user-gesture focus
    }
    return syncOk;
  }
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy execCommand copy
  }
  return copyTextViaExecCommandSync(text);
};

const COUNTRY_FLAG_MAP: Record<string, string> = {
  usa: "🇺🇸",
  "united states": "🇺🇸",
  "united states of america": "🇺🇸",
  us: "🇺🇸",
  "puerto rico": "🇵🇷",
  canada: "🇨🇦",
  mexico: "🇲🇽",
  "el salvador": "🇸🇻",
  guatemala: "🇬🇹",
  "costa rica": "🇨🇷",
  panama: "🇵🇦",
  belize: "🇧🇿",
  honduras: "🇭🇳",
  nicaragua: "🇳🇮",
  "dominican republic": "🇩🇴",
  "republica dominicana": "🇩🇴",
  jamaica: "🇯🇲",
  cuba: "🇨🇺",
  colombia: "🇨🇴",
  brazil: "🇧🇷",
  brasil: "🇧🇷",
  argentina: "🇦🇷",
  chile: "🇨🇱",
  peru: "🇵🇪",
  ecuador: "🇪🇨",
  uruguay: "🇺🇾",
  bolivia: "🇧🇴",
  venezuela: "🇻🇪",
  paraguay: "🇵🇾",
  uk: "🇬🇧",
  "united kingdom": "🇬🇧",
  "great britain": "🇬🇧",
  england: "🏴󠁧󠁢󠁥󠁮󠁧󠁿",
  scotland: "🏴󠁧󠁢󠁳󠁣󠁴󠁿",
  wales: "🏴󠁧󠁢󠁷󠁬󠁳󠁿",
  "northern ireland": "🇬🇧",
  ireland: "🇮🇪",
  france: "🇫🇷",
  spain: "🇪🇸",
  espana: "🇪🇸",
  portugal: "🇵🇹",
  italy: "🇮🇹",
  italia: "🇮🇹",
  germany: "🇩🇪",
  deutschland: "🇩🇪",
  netherlands: "🇳🇱",
  holland: "🇳🇱",
  belgium: "🇧🇪",
  switzerland: "🇨🇭",
  austria: "🇦🇹",
  luxembourg: "🇱🇺",
  norway: "🇳🇴",
  sweden: "🇸🇪",
  denmark: "🇩🇰",
  finland: "🇫🇮",
  iceland: "🇮🇸",
  poland: "🇵🇱",
  "czech republic": "🇨🇿",
  czechia: "🇨🇿",
  slovakia: "🇸🇰",
  hungary: "🇭🇺",
  romania: "🇷🇴",
  bulgaria: "🇧🇬",
  croatia: "🇭🇷",
  slovenia: "🇸🇮",
  serbia: "🇷🇸",
  greece: "🇬🇷",
  cyprus: "🇨🇾",
  malta: "🇲🇹",
  estonia: "🇪🇪",
  latvia: "🇱🇻",
  lithuania: "🇱🇹",
  ukraine: "🇺🇦",
  russia: "🇷🇺",
  turkey: "🇹🇷",
  turkiye: "🇹🇷",
  israel: "🇮🇱",
  "united arab emirates": "🇦🇪",
  uae: "🇦🇪",
  "saudi arabia": "🇸🇦",
  qatar: "🇶🇦",
  jordan: "🇯🇴",
  morocco: "🇲🇦",
  egypt: "🇪🇬",
  "south africa": "🇿🇦",
  kenya: "🇰🇪",
  nigeria: "🇳🇬",
  japan: "🇯🇵",
  "south korea": "🇰🇷",
  korea: "🇰🇷",
  china: "🇨🇳",
  taiwan: "🇹🇼",
  "hong kong": "🇭🇰",
  singapore: "🇸🇬",
  thailand: "🇹🇭",
  vietnam: "🇻🇳",
  indonesia: "🇮🇩",
  philippines: "🇵🇭",
  malaysia: "🇲🇾",
  india: "🇮🇳",
  nepal: "🇳🇵",
  australia: "🇦🇺",
  "new zealand": "🇳🇿",
  tunisia: "🇹🇳",
  algeria: "🇩🇿",
  senegal: "🇸🇳",
  ghana: "🇬🇭",
  lebanon: "🇱🇧",
  iran: "🇮🇷",
  pakistan: "🇵🇰",
  "sri lanka": "🇱🇰",
  bangladesh: "🇧🇩",
  kazakhstan: "🇰🇿",
  uzbekistan: "🇺🇿",
  georgia: "🇬🇪",
  armenia: "🇦🇲",
  azerbaijan: "🇦🇿",
  "trinidad and tobago": "🇹🇹",
  bahamas: "🇧🇸",
  barbados: "🇧🇧",
  macau: "🇲🇴",
  "bosnia and herzegovina": "🇧🇦",
  "north macedonia": "🇲🇰",
  albania: "🇦🇱",
  montenegro: "🇲🇪",
  moldova: "🇲🇩",
  belarus: "🇧🇾",
};

const FLAG_COUNTRY_CANONICAL: Record<string, string> = {
  "🇺🇸": "USA",
  "🇵🇷": "Puerto Rico",
  "🇨🇦": "Canada",
  "🇲🇽": "Mexico",
  "🇸🇻": "El Salvador",
  "🇬🇹": "Guatemala",
  "🇨🇷": "Costa Rica",
  "🇵🇦": "Panama",
  "🇧🇿": "Belize",
  "🇭🇳": "Honduras",
  "🇳🇮": "Nicaragua",
  "🇩🇴": "Dominican Republic",
  "🇯🇲": "Jamaica",
  "🇨🇺": "Cuba",
  "🇨🇴": "Colombia",
  "🇧🇷": "Brazil",
  "🇦🇷": "Argentina",
  "🇨🇱": "Chile",
  "🇵🇪": "Peru",
  "🇪🇨": "Ecuador",
  "🇺🇾": "Uruguay",
  "🇧🇴": "Bolivia",
  "🇻🇪": "Venezuela",
  "🇵🇾": "Paraguay",
  "🇬🇧": "United Kingdom",
  "🏴󠁧󠁢󠁥󠁮󠁧󠁿": "England",
  "🏴󠁧󠁢󠁳󠁣󠁴󠁿": "Scotland",
  "🏴󠁧󠁢󠁷󠁬󠁳󠁿": "Wales",
  "🇮🇪": "Ireland",
  "🇫🇷": "France",
  "🇪🇸": "Spain",
  "🇵🇹": "Portugal",
  "🇮🇹": "Italy",
  "🇩🇪": "Germany",
  "🇳🇱": "Netherlands",
  "🇧🇪": "Belgium",
  "🇨🇭": "Switzerland",
  "🇦🇹": "Austria",
  "🇱🇺": "Luxembourg",
  "🇳🇴": "Norway",
  "🇸🇪": "Sweden",
  "🇩🇰": "Denmark",
  "🇫🇮": "Finland",
  "🇮🇸": "Iceland",
  "🇵🇱": "Poland",
  "🇨🇿": "Czech Republic",
  "🇸🇰": "Slovakia",
  "🇭🇺": "Hungary",
  "🇷🇴": "Romania",
  "🇧🇬": "Bulgaria",
  "🇭🇷": "Croatia",
  "🇸🇮": "Slovenia",
  "🇷🇸": "Serbia",
  "🇬🇷": "Greece",
  "🇨🇾": "Cyprus",
  "🇲🇹": "Malta",
  "🇪🇪": "Estonia",
  "🇱🇻": "Latvia",
  "🇱🇹": "Lithuania",
  "🇺🇦": "Ukraine",
  "🇷🇺": "Russia",
  "🇹🇷": "Turkey",
  "🇮🇱": "Israel",
  "🇦🇪": "United Arab Emirates",
  "🇸🇦": "Saudi Arabia",
  "🇶🇦": "Qatar",
  "🇯🇴": "Jordan",
  "🇲🇦": "Morocco",
  "🇪🇬": "Egypt",
  "🇿🇦": "South Africa",
  "🇰🇪": "Kenya",
  "🇳🇬": "Nigeria",
  "🇯🇵": "Japan",
  "🇰🇷": "South Korea",
  "🇨🇳": "China",
  "🇹🇼": "Taiwan",
  "🇭🇰": "Hong Kong",
  "🇸🇬": "Singapore",
  "🇹🇭": "Thailand",
  "🇻🇳": "Vietnam",
  "🇮🇩": "Indonesia",
  "🇵🇭": "Philippines",
  "🇲🇾": "Malaysia",
  "🇮🇳": "India",
  "🇳🇵": "Nepal",
  "🇦🇺": "Australia",
  "🇳🇿": "New Zealand",
  "🇹🇳": "Tunisia",
  "🇩🇿": "Algeria",
  "🇸🇳": "Senegal",
  "🇬🇭": "Ghana",
  "🇱🇧": "Lebanon",
  "🇮🇷": "Iran",
  "🇵🇰": "Pakistan",
  "🇱🇰": "Sri Lanka",
  "🇧🇩": "Bangladesh",
  "🇰🇿": "Kazakhstan",
  "🇺🇿": "Uzbekistan",
  "🇬🇪": "Georgia",
  "🇦🇲": "Armenia",
  "🇦🇿": "Azerbaijan",
  "🇹🇹": "Trinidad and Tobago",
  "🇧🇸": "Bahamas",
  "🇧🇧": "Barbados",
  "🇲🇴": "Macau",
  "🇧🇦": "Bosnia and Herzegovina",
  "🇲🇰": "North Macedonia",
  "🇦🇱": "Albania",
  "🇲🇪": "Montenegro",
  "🇲🇩": "Moldova",
  "🇧🇾": "Belarus",
};

const COUNTRY_ALIAS_MAP: Record<string, string> = {
  usa: "USA",
  us: "USA",
  "u s": "USA",
  "u s a": "USA",
  "united states": "USA",
  "united states of america": "USA",
  uk: "United Kingdom",
  "u k": "United Kingdom",
  "great britain": "United Kingdom",
  britain: "United Kingdom",
  "united kingdom": "United Kingdom",
  england: "England",
  scotland: "Scotland",
  wales: "Wales",
  "northern ireland": "Northern Ireland",
  uae: "United Arab Emirates",
  "u a e": "United Arab Emirates",
  "united arab emirates": "United Arab Emirates",
  "republica dominicana": "Dominican Republic",
  "dominican republic": "Dominican Republic",
  brasil: "Brazil",
  brazil: "Brazil",
  espana: "Spain",
  spain: "Spain",
  italia: "Italy",
  italy: "Italy",
  deutschland: "Germany",
  germany: "Germany",
  holland: "Netherlands",
  "the netherlands": "Netherlands",
  netherlands: "Netherlands",
  czechia: "Czech Republic",
  "czech republic": "Czech Republic",
  turkiye: "Turkey",
  turkey: "Turkey",
  korea: "South Korea",
  "south korea": "South Korea",
  "republic of korea": "South Korea",
  rok: "South Korea",
  prc: "China",
  hk: "Hong Kong",
  "hong kong": "Hong Kong",
  pr: "Puerto Rico",
  "puerto rico": "Puerto Rico",
  nz: "New Zealand",
  "new zealand": "New Zealand",
  rsa: "South Africa",
  "south africa": "South Africa",
};

const FLAG_EMOJI_TOKEN_RE =
  /\u{1F3F4}[\u{E0020}-\u{E007E}]+\u{E007F}|[\u{1F1E6}-\u{1F1FF}]{2}/gu;

/**
 * Extracts all deduplicated Unicode flag emojis (both ISO regional-indicator pairs and
 * subdivision tag flags like England/Scotland/Wales) in appearance order.
 */
export const extractFlagTokens = (rawFlag?: string | null): string[] => {
  if (!rawFlag) return [];
  const matches = rawFlag.match(FLAG_EMOJI_TOKEN_RE);
  if (!matches || matches.length === 0) return [];
  const out: string[] = [];
  for (const token of matches) {
    if (!out.includes(token)) out.push(token);
  }
  return out;
};

/**
 * Formats an entity's flag string preserving multi-country dual/triple flags (e.g. "🇹🇳 🇫🇷")
 * instead of truncating after the first space.
 */
export const formatEntityFlags = (rawFlag?: string | null, maxFlags = 3): string => {
  if (!rawFlag) return "";
  const tokens = extractFlagTokens(rawFlag);
  if (tokens.length > 0) {
    return tokens.slice(0, maxFlags).join(" ");
  }
  return rawFlag.trim().split(/\s+/)[0] || "";
};

export const canonicalizeCountryName = (raw?: string | null): string => {
  if (!raw) return "";
  const stripped = raw
    .replace(FLAG_EMOJI_TOKEN_RE, " ")
    .replace(/[()[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!stripped || stripped === "?" || stripped === "-" || stripped === "—" || /^n\/a$/i.test(stripped)) {
    return "";
  }
  const norm = normalizeForSearch(stripped)
    .replace(/\./g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!norm) return "";
  const compactDots = normalizeForSearch(stripped).replace(/\./g, "").trim();
  const alias = COUNTRY_ALIAS_MAP[norm] || COUNTRY_ALIAS_MAP[compactDots];
  if (alias) return alias;

  const flag = COUNTRY_FLAG_MAP[norm] || COUNTRY_FLAG_MAP[compactDots];
  if (flag && stripped.length <= 3 && FLAG_COUNTRY_CANONICAL[flag]) {
    return FLAG_COUNTRY_CANONICAL[flag];
  }

  if (stripped.length > 3 && /[A-Z]/.test(stripped) && !/[a-z]/.test(stripped)) {
    return stripped
      .toLowerCase()
      .replace(/(^|[\s\-'])\p{L}/gu, (m) => m.toUpperCase());
  }
  return stripped;
};

export interface ResolvedCountryEntity {
  key: string;
  name: string;
  flag: string;
}

/**
 * Splits multi-country cells (e.g. "Tunisia, France", "Hong Kong / USA") and multi-flag strings
 * ("🇹🇳 🇫🇷") into deduplicated canonical `{ key, name, flag }` records.
 */
export const resolveCountryEntities = (
  rawCountry?: string | null,
  rawFlag?: string | null,
): ResolvedCountryEntity[] => {
  const results: ResolvedCountryEntity[] = [];
  const seenKeys = new Set<string>();
  const flagTokens = [
    ...extractFlagTokens(rawFlag),
    ...extractFlagTokens(rawCountry),
  ].filter((f, idx, arr) => arr.indexOf(f) === idx);
  const usedFlags = new Set<string>();

  const rawParts = (rawCountry || "")
    .split(/[,/&|;+]+/)
    .map((part) => part.trim())
    .filter(Boolean);

  for (let i = 0; i < rawParts.length; i++) {
    const inlineFlags = extractFlagTokens(rawParts[i]);
    const name = canonicalizeCountryName(rawParts[i]);
    if (!name) continue;
    const key = normalizeForSearch(name);
    if (!key || seenKeys.has(key)) continue;
    seenKeys.add(key);

    const mappedFlag = COUNTRY_FLAG_MAP[key] || inlineFlags[0] || flagTokens[i] || "";
    if (mappedFlag) usedFlags.add(mappedFlag);
    results.push({ key, name, flag: mappedFlag });
  }

  for (const flag of flagTokens) {
    if (usedFlags.has(flag)) continue;
    const canonicalFromFlag = FLAG_COUNTRY_CANONICAL[flag];
    if (!canonicalFromFlag) continue;
    const key = normalizeForSearch(canonicalFromFlag);
    if (!key || seenKeys.has(key)) continue;
    seenKeys.add(key);
    usedFlags.add(flag);
    results.push({ key, name: canonicalFromFlag, flag });
  }

  return results;
};

export const resolveCountryFlag = (country?: string | null, explicitFlag?: string | null): string => {
  const entities = resolveCountryEntities(country, explicitFlag);
  if (entities.length > 0) {
    const joined = entities
      .map((e) => e.flag)
      .filter(Boolean)
      .filter((f, idx, arr) => arr.indexOf(f) === idx)
      .join(" ");
    if (joined) return joined;
  }
  const cleanExplicit = formatEntityFlags(explicitFlag);
  if (cleanExplicit) return cleanExplicit;
  const key = normalizeForSearch(canonicalizeCountryName(country) || country);
  if (!key) return "";
  return COUNTRY_FLAG_MAP[key] || "";
};

export const resolveCountryFromFlag = (flag?: string | null): string => {
  const tokens = extractFlagTokens(flag);
  const first = tokens[0] || (flag || "").trim().split(/\s+/)[0];
  if (!first) return "";
  return FLAG_COUNTRY_CANONICAL[first] || "";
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
    ].join(" "),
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
  const dateDiff = (sb?.latestSetDate || "").localeCompare(sa?.latestSetDate || "");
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
): string => {
  if (!stats || stats.totalSets <= 0) return "";
  const roleTerms: string[] = ["setter", "course setter"];
  if (stats.leadSets > 0) roleTerms.push("lead", "lead setter");
  if (stats.assistSets > 0) roleTerms.push("assist", "assistant");
  if (stats.speedSets > 0) roleTerms.push("speed");
  if (stats.skillSets > 0) roleTerms.push("skill");
  return normalizeForSearch(
    [name, ...roleTerms, ...courseNames, ...cities, ...countries].join(" "),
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

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);
const YOUTU_BE_HOSTS = new Set(["youtu.be", "www.youtu.be"]);
const YT_THUMB_HOSTS = new Set([
  "i.ytimg.com",
  "i1.ytimg.com",
  "i2.ytimg.com",
  "i3.ytimg.com",
  "i4.ytimg.com",
  "i9.ytimg.com",
  "s.ytimg.com",
  "img.youtube.com",
]);
const INSTAGRAM_HOSTS = new Set(["instagram.com", "www.instagram.com", "m.instagram.com"]);
const VIMEO_HOSTS = new Set(["vimeo.com", "www.vimeo.com", "player.vimeo.com"]);
const TIKTOK_HOSTS = new Set(["tiktok.com", "www.tiktok.com", "m.tiktok.com"]);
const TIKTOK_SHORT_HOSTS = new Set(["vm.tiktok.com", "vt.tiktok.com"]);
const LOOM_HOSTS = new Set(["loom.com", "www.loom.com"]);
const STREAMABLE_HOSTS = new Set(["streamable.com", "www.streamable.com"]);
const SKOOL_HOSTS = new Set(["skool.com", "www.skool.com"]);
const ICLOUD_HOSTS = new Set(["icloud.com", "www.icloud.com", "share.icloud.com"]);
const DROPBOX_HOSTS = new Set(["dropbox.com", "www.dropbox.com"]);
const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const GDRIVE_RESOURCE_KEY_RE = /^[A-Za-z0-9_-]{4,64}$/;
const LOOM_ID_RE = /^[A-Za-z0-9]{16,40}$/;
const STREAMABLE_ID_RE = /^[A-Za-z0-9]{4,16}$/;
const VIMEO_HASH_RE = /^[A-Za-z0-9]{6,32}$/;

const parseSafeHttpUrl = (raw: string | undefined | null): URL | null => {
  if (!raw) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    return parsed;
  } catch {
    return null;
  }
};

export const isSafeHttpUrl = (raw: string | undefined | null): raw is string =>
  parseSafeHttpUrl(raw) !== null;

export const extractYouTubeId = (url: string | null | undefined): string | null => {
  const parsed = parseSafeHttpUrl(url);
  if (!parsed) return null;
  const host = parsed.hostname.toLowerCase();

  if (YOUTU_BE_HOSTS.has(host)) {
    const candidate = parsed.pathname.split("/").filter(Boolean)[0] || "";
    return YT_ID_RE.test(candidate) ? candidate : null;
  }

  if (YT_THUMB_HOSTS.has(host)) {
    const segments = parsed.pathname.split("/").filter(Boolean);
    if (segments.length >= 2 && (segments[0] === "vi" || segments[0] === "vi_webp")) {
      return YT_ID_RE.test(segments[1]) ? segments[1] : null;
    }
  }

  if (YOUTUBE_HOSTS.has(host)) {
    const vParam = parsed.searchParams.get("v");
    if (vParam && YT_ID_RE.test(vParam)) return vParam;

    const segments = parsed.pathname.split("/").filter(Boolean);
    if (
      segments.length >= 2 &&
      (segments[0] === "shorts" || segments[0] === "embed" || segments[0] === "v" || segments[0] === "live")
    ) {
      return YT_ID_RE.test(segments[1]) ? segments[1] : null;
    }
  }

  return null;
};

const GDRIVE_HOSTS = new Set(["drive.google.com", "www.drive.google.com", "docs.google.com"]);
const GDRIVE_ID_RE = /^[A-Za-z0-9_-]{10,}$/;
const IG_SHORTCODE_RE = /^[A-Za-z0-9_-]{5,64}$/;

export const extractGoogleDriveFileId = (url: string | null | undefined): string | null => {
  const parsed = parseSafeHttpUrl(url);
  if (!parsed) return null;
  const host = parsed.hostname.toLowerCase();
  if (!GDRIVE_HOSTS.has(host)) return null;

  const pathname = parsed.pathname;
  if (
    /\/(?:drive\/(?:u\/\d+\/)?)?folders\//i.test(pathname) ||
    /^\/embeddedfolderview(?:\/|$)/i.test(pathname)
  ) {
    return null;
  }

  const fileMatch =
    pathname.match(/^\/file\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]+)(?:\/|$)/i) ||
    pathname.match(/^\/d\/([A-Za-z0-9_-]+)(?:\/|$)/i);
  if (fileMatch && fileMatch[1] && GDRIVE_ID_RE.test(fileMatch[1])) {
    return fileMatch[1];
  }

  if (/^\/(?:open|uc|thumbnail)\/?$/i.test(pathname)) {
    const idParam = parsed.searchParams.get("id")?.trim() || "";
    if (GDRIVE_ID_RE.test(idParam)) {
      return idParam;
    }
  }

  return null;
};

export const extractGoogleDriveResourceKey = (url: string | null | undefined): string | null => {
  const parsed = parseSafeHttpUrl(url);
  if (!parsed) return null;
  const host = parsed.hostname.toLowerCase();
  if (!GDRIVE_HOSTS.has(host)) return null;
  const raw =
    parsed.searchParams.get("resourcekey") ||
    parsed.searchParams.get("resourceKey") ||
    "";
  const trimmed = raw.trim();
  return GDRIVE_RESOURCE_KEY_RE.test(trimmed) ? trimmed : null;
};

export const isInstagramUrl = (url: string | null | undefined): boolean => {
  const parsed = parseSafeHttpUrl(url);
  return Boolean(parsed && INSTAGRAM_HOSTS.has(parsed.hostname.toLowerCase()));
};

export const extractInstagramShortcode = (url: string | null | undefined): string | null => {
  const parsed = parseSafeHttpUrl(url);
  if (!parsed) return null;
  const host = parsed.hostname.toLowerCase();
  if (!INSTAGRAM_HOSTS.has(host)) return null;
  // Opaque `/share/p/<token>` and `/share/reel/<token>` URLs are redirect tokens, not direct media shortcodes.
  if (/^\/share\//i.test(parsed.pathname)) return null;
  const match = parsed.pathname.match(
    /^\/(?:[A-Za-z0-9._]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)(?:\/|$)/i,
  );
  if (match && match[1] && IG_SHORTCODE_RE.test(match[1])) {
    return match[1];
  }
  return null;
};

export const extractInstagramSlideIndex = (url: string | null | undefined): number | null => {
  const parsed = parseSafeHttpUrl(url);
  if (!parsed) return null;
  if (!INSTAGRAM_HOSTS.has(parsed.hostname.toLowerCase())) return null;
  const raw = parsed.searchParams.get("img_index")?.trim();
  if (!raw || !/^\d+$/.test(raw)) return null;
  const idx = Number(raw);
  return Number.isInteger(idx) && idx >= 1 && idx <= 99 ? idx : null;
};

export const resolveVideoThumbnailUrl = (
  url: string | null | undefined,
  size: "sm" | "lg" = "lg",
): string | null => {
  const ytId = extractYouTubeId(url);
  if (ytId) {
    return `https://i.ytimg.com/vi/${ytId}/${size === "sm" ? "mqdefault" : "hqdefault"}.jpg`;
  }

  const gdId = extractGoogleDriveFileId(url);
  if (gdId) {
    const resourceKey = extractGoogleDriveResourceKey(url);
    const width = size === "sm" ? "w400" : "w800";
    if (resourceKey) {
      return `https://drive.google.com/thumbnail?id=${gdId}&sz=${width}&resourcekey=${encodeURIComponent(resourceKey)}`;
    }
    return `https://lh3.googleusercontent.com/d/${gdId}=${width}`;
  }

  const igCode = extractInstagramShortcode(url);
  if (igCode) {
    return `https://www.instagram.com/p/${igCode}/media/?size=${size === "sm" ? "m" : "l"}`;
  }

  return null;
};

const MAX_MEDIA_TIMESTAMP_SECONDS = 7 * 24 * 60 * 60;

export const parseMediaTimestampSeconds = (
  raw: string | null | undefined,
): number | null => {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;

  // 1. Plain seconds or "121s" (supports decimal seconds floored to whole seconds)
  const plainMatch = trimmed.match(/^(\d+(?:\.\d+)?)s?$/);
  if (plainMatch) {
    const secs = Math.floor(Number(plainMatch[1]));
    return Number.isFinite(secs) && secs > 0 && secs <= MAX_MEDIA_TIMESTAMP_SECONDS
      ? secs
      : null;
  }

  // 2. HMS notation: "1h2m3s", "2m1s", "2m1", "1h30s", "2m"
  const hmsMatch = trimmed.match(
    /^(?=.*[hms])(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s?)?$/,
  );
  if (hmsMatch) {
    const hours = hmsMatch[1] ? Number(hmsMatch[1]) : 0;
    const minutes = hmsMatch[2] ? Number(hmsMatch[2]) : 0;
    const seconds = hmsMatch[3] ? Number(hmsMatch[3]) : 0;
    const total = Math.floor(hours * 3600 + minutes * 60 + seconds);
    return Number.isFinite(total) && total > 0 && total <= MAX_MEDIA_TIMESTAMP_SECONDS
      ? total
      : null;
  }

  // 3. Colon clock notation: "2:01" or "1:02:03"
  const colonMatch = trimmed.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (colonMatch) {
    const total =
      colonMatch[3] !== undefined
        ? Number(colonMatch[1]) * 3600 + Number(colonMatch[2]) * 60 + Number(colonMatch[3])
        : Number(colonMatch[1]) * 60 + Number(colonMatch[2]);
    return Number.isFinite(total) && total > 0 && total <= MAX_MEDIA_TIMESTAMP_SECONDS
      ? total
      : null;
  }

  return null;
};

export const formatMediaTimestamp = (seconds: number): string => {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const whole = Math.floor(seconds);
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = whole % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
};

const extractMediaTimeRange = (
  parsed: URL,
): { startSeconds?: number; endSeconds?: number } => {
  const hashParams = parsed.hash ? new URLSearchParams(parsed.hash.replace(/^#/, "")) : null;

  const startCandidates = [
    parsed.searchParams.get("start"),
    parsed.searchParams.get("t"),
    parsed.searchParams.get("time_continue"),
    hashParams?.get("start"),
    hashParams?.get("t"),
  ];

  let startSeconds: number | undefined;
  for (const candidate of startCandidates) {
    const parsedSecs = parseMediaTimestampSeconds(candidate);
    if (parsedSecs !== null) {
      startSeconds = parsedSecs;
      break;
    }
  }

  const endCandidates = [parsed.searchParams.get("end"), hashParams?.get("end")];
  let endSeconds: number | undefined;
  for (const candidate of endCandidates) {
    const parsedSecs = parseMediaTimestampSeconds(candidate);
    if (parsedSecs !== null && (startSeconds === undefined || parsedSecs > startSeconds)) {
      endSeconds = parsedSecs;
      break;
    }
  }

  return { startSeconds, endSeconds };
};

export interface ExternalVideoHostMeta {
  provider:
    | "youtube"
    | "instagram"
    | "gdrive-file"
    | "gdrive-folder"
    | "gdocs"
    | "vimeo"
    | "tiktok"
    | "loom"
    | "streamable"
    | "skool"
    | "icloud"
    | "dropbox"
    | "direct"
    | "external";
  providerLabel: string;
  kind: "video" | "post" | "document" | "folder";
  slideIndex?: number;
}

export const resolveExternalVideoHostMeta = (
  url: string | null | undefined,
): ExternalVideoHostMeta => {
  const parsed = parseSafeHttpUrl(url);
  if (!parsed) {
    return { provider: "external", providerLabel: "External Link", kind: "video" };
  }
  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname;

  if (extractYouTubeId(parsed.href) || YOUTUBE_HOSTS.has(host) || YOUTU_BE_HOSTS.has(host)) {
    const isShort = YOUTUBE_HOSTS.has(host) && /^\/shorts\//i.test(pathname);
    return {
      provider: "youtube",
      providerLabel: isShort ? "YouTube Shorts" : "YouTube",
      kind: "video",
    };
  }

  if (INSTAGRAM_HOSTS.has(host)) {
    const slideIndex = extractInstagramSlideIndex(parsed.href);
    return {
      provider: "instagram",
      providerLabel: "Instagram",
      kind: "post",
      ...(slideIndex !== null ? { slideIndex } : {}),
    };
  }

  if (extractGoogleDriveFileId(parsed.href)) {
    return { provider: "gdrive-file", providerLabel: "Google Drive", kind: "video" };
  }

  if (
    (host === "drive.google.com" || host === "www.drive.google.com") &&
    (/\/(?:drive\/(?:u\/\d+\/)?)?folders\//i.test(pathname) ||
      /^\/embeddedfolderview(?:\/|$)/i.test(pathname))
  ) {
    return { provider: "gdrive-folder", providerLabel: "Google Drive Folder", kind: "folder" };
  }

  if (host === "docs.google.com") {
    if (/^\/spreadsheets\//i.test(pathname)) {
      return { provider: "gdocs", providerLabel: "Google Sheets", kind: "document" };
    }
    if (/^\/presentation\//i.test(pathname)) {
      return { provider: "gdocs", providerLabel: "Google Slides", kind: "document" };
    }
    return { provider: "gdocs", providerLabel: "Google Docs", kind: "document" };
  }

  if (host === "drive.google.com" || host === "www.drive.google.com") {
    return { provider: "gdrive-file", providerLabel: "Google Drive", kind: "video" };
  }

  if (VIMEO_HOSTS.has(host)) {
    return { provider: "vimeo", providerLabel: "Vimeo", kind: "video" };
  }

  if (TIKTOK_HOSTS.has(host) || TIKTOK_SHORT_HOSTS.has(host)) {
    return { provider: "tiktok", providerLabel: "TikTok", kind: "video" };
  }

  if (LOOM_HOSTS.has(host)) {
    return { provider: "loom", providerLabel: "Loom", kind: "video" };
  }

  if (STREAMABLE_HOSTS.has(host)) {
    return { provider: "streamable", providerLabel: "Streamable", kind: "video" };
  }

  if (SKOOL_HOSTS.has(host)) {
    return { provider: "skool", providerLabel: "Skool", kind: "post" };
  }

  if (ICLOUD_HOSTS.has(host)) {
    return { provider: "icloud", providerLabel: "iCloud Drive", kind: "video" };
  }

  if (DROPBOX_HOSTS.has(host)) {
    return { provider: "dropbox", providerLabel: "Dropbox", kind: "video" };
  }

  if (parsed.protocol === "https:" && /\.(mp4|webm|mov|m4v)$/i.test(pathname)) {
    return { provider: "direct", providerLabel: "Direct Video", kind: "video" };
  }

  const cleanHost = host.replace(/^www\./i, "");
  return {
    provider: "external",
    providerLabel: cleanHost || "External Link",
    kind: "video",
  };
};

export interface VideoEmbedSpec {
  kind: "iframe" | "video";
  src: string;
  provider:
    | "youtube"
    | "instagram"
    | "gdrive-file"
    | "gdrive-folder"
    | "vimeo"
    | "tiktok"
    | "loom"
    | "streamable"
    | "direct";
  layout: "landscape" | "portrait" | "card";
  startSeconds?: number;
  endSeconds?: number;
}

export const resolveVideoEmbed = (url: string | null | undefined): VideoEmbedSpec | null => {
  const parsed = parseSafeHttpUrl(url);
  if (!parsed) return null;

  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname;

  // 1. YouTube (watch, youtu.be, shorts, embed, live — preserves start/end timestamps)
  const ytId = extractYouTubeId(parsed.href);
  if (ytId) {
    const isShort = YOUTUBE_HOSTS.has(host) && /^\/shorts\//i.test(pathname);
    const { startSeconds, endSeconds } = extractMediaTimeRange(parsed);
    const params = new URLSearchParams({
      autoplay: "1",
      rel: "0",
      playsinline: "1",
    });
    if (startSeconds !== undefined) {
      params.set("start", String(startSeconds));
    }
    if (endSeconds !== undefined) {
      params.set("end", String(endSeconds));
    }
    return {
      kind: "iframe",
      src: `https://www.youtube-nocookie.com/embed/${ytId}?${params.toString()}`,
      provider: "youtube",
      layout: isShort ? "portrait" : "landscape",
      ...(startSeconds !== undefined ? { startSeconds } : {}),
      ...(endSeconds !== undefined ? { endSeconds } : {}),
    };
  }

  // 2. Instagram (/p/, /reel/, /reels/, /tv/, with or without username prefix; excludes /share/ tokens)
  if (INSTAGRAM_HOSTS.has(host) && !/^\/share\//i.test(pathname)) {
    const igMatch = pathname.match(/^\/(?:[^/]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]+)(?:\/|$)/i);
    if (igMatch && igMatch[2]) {
      const rawType = igMatch[1].toLowerCase();
      const normType = rawType === "reels" ? "reel" : rawType;
      return {
        kind: "iframe",
        src: `https://www.instagram.com/${normType}/${igMatch[2]}/embed/`,
        provider: "instagram",
        layout: "card",
      };
    }
  }

  // 3. Google Drive file preview (preserves ?resourcekey= & optional start timestamp) & folder grid
  const gdFileId = extractGoogleDriveFileId(parsed.href);
  if (gdFileId) {
    const resourceKey = extractGoogleDriveResourceKey(parsed.href);
    const { startSeconds } = extractMediaTimeRange(parsed);
    const query = resourceKey ? `?resourcekey=${encodeURIComponent(resourceKey)}` : "";
    return {
      kind: "iframe",
      src: `https://drive.google.com/file/d/${gdFileId}/preview${query}`,
      provider: "gdrive-file",
      layout: "landscape",
      ...(startSeconds !== undefined ? { startSeconds } : {}),
    };
  }
  if (host === "drive.google.com" || host === "www.drive.google.com") {
    const gdFolderMatch = pathname.match(/^\/drive\/(?:u\/\d+\/)?folders\/([A-Za-z0-9_-]+)(?:\/|$)/i);
    if (gdFolderMatch && gdFolderMatch[1]) {
      const resourceKey = extractGoogleDriveResourceKey(parsed.href);
      const rkQuery = resourceKey ? `&resourcekey=${encodeURIComponent(resourceKey)}` : "";
      return {
        kind: "iframe",
        src: `https://drive.google.com/embeddedfolderview?id=${gdFolderMatch[1]}${rkQuery}#grid`,
        provider: "gdrive-folder",
        layout: "card",
      };
    }
  }

  // 4. Vimeo (preserves optional unlisted privacy hash & #t / ?t start timestamp)
  if (VIMEO_HOSTS.has(host)) {
    const vimeoMatch = pathname.match(/^\/(?:video\/)?(\d+)(?:\/([A-Za-z0-9]+))?(?:\/|$)/i);
    if (vimeoMatch && vimeoMatch[1]) {
      const { startSeconds } = extractMediaTimeRange(parsed);
      const rawHash = vimeoMatch[2] || parsed.searchParams.get("h") || "";
      const privacyHash = VIMEO_HASH_RE.test(rawHash) ? rawHash : null;
      const params = new URLSearchParams();
      if (privacyHash) {
        params.set("h", privacyHash);
      }
      params.set("autoplay", "1");
      const hashSuffix = startSeconds !== undefined ? `#t=${startSeconds}s` : "";
      return {
        kind: "iframe",
        src: `https://player.vimeo.com/video/${vimeoMatch[1]}?${params.toString()}${hashSuffix}`,
        provider: "vimeo",
        layout: "landscape",
        ...(startSeconds !== undefined ? { startSeconds } : {}),
      };
    }
  }

  // 5. TikTok
  if (TIKTOK_HOSTS.has(host)) {
    const tiktokMatch =
      pathname.match(/^\/@[^/]+\/video\/(\d+)(?:\/|$)/i) ||
      pathname.match(/^\/(?:embed\/v2|video)\/(\d+)(?:\/|$)/i);
    if (tiktokMatch && tiktokMatch[1]) {
      return {
        kind: "iframe",
        src: `https://www.tiktok.com/embed/v2/${tiktokMatch[1]}`,
        provider: "tiktok",
        layout: "portrait",
      };
    }
  }

  // 6. Loom
  if (LOOM_HOSTS.has(host)) {
    const loomMatch = pathname.match(/^\/(?:share|embed)\/([A-Za-z0-9]+)(?:\/|$)/i);
    if (loomMatch && loomMatch[1] && LOOM_ID_RE.test(loomMatch[1])) {
      return {
        kind: "iframe",
        src: `https://www.loom.com/embed/${loomMatch[1]}`,
        provider: "loom",
        layout: "landscape",
      };
    }
  }

  // 7. Streamable
  if (STREAMABLE_HOSTS.has(host)) {
    const streamableMatch = pathname.match(/^\/(?:e\/)?([A-Za-z0-9]+)(?:\/|$)/i);
    if (streamableMatch && streamableMatch[1] && STREAMABLE_ID_RE.test(streamableMatch[1])) {
      return {
        kind: "iframe",
        src: `https://streamable.com/e/${streamableMatch[1]}`,
        provider: "streamable",
        layout: "landscape",
      };
    }
  }

  // 8. Direct HTML5 video files (HTTPS only to prevent mixed-content blocking)
  if (parsed.protocol === "https:" && /\.(mp4|webm|mov|m4v)$/i.test(pathname)) {
    const { startSeconds } = extractMediaTimeRange(parsed);
    return {
      kind: "video",
      src: parsed.href,
      provider: "direct",
      layout: "landscape",
      ...(startSeconds !== undefined ? { startSeconds } : {}),
    };
  }

  return null;
};

/**
 * Builds a shareable timestamped URL for the current playhead.
 * Rewrites YouTube Shorts (`/shorts/<id>`) to `/watch?v=<id>&t=<sec>s` because YouTube's
 * Shorts player ignores `?t=` query params, uses `#t=<sec>` on direct video files, and
 * `#t=<sec>s` on Vimeo.
 */
export const buildTimestampedVideoUrl = (rawUrl: string, seconds: number): string => {
  const whole = Math.max(0, Math.floor(seconds));
  const parsed = parseSafeHttpUrl(rawUrl);
  if (!parsed || whole <= 0) return rawUrl;

  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname;

  const ytId = extractYouTubeId(parsed.href);
  if (ytId) {
    if (YOUTUBE_HOSTS.has(host) && /^\/shorts\//i.test(pathname)) {
      return `https://www.youtube.com/watch?v=${ytId}&t=${whole}s`;
    }
    parsed.searchParams.set("t", `${whole}s`);
    return parsed.toString();
  }

  if (VIMEO_HOSTS.has(host)) {
    parsed.hash = `t=${whole}s`;
    return parsed.toString();
  }

  if (parsed.protocol === "https:" && /\.(mp4|webm|mov|m4v)$/i.test(pathname)) {
    parsed.hash = `t=${whole}`;
    return parsed.toString();
  }

  return rawUrl;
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
    .sort(
      (a, b) =>
        b.totalRuns - a.totalRuns ||
        b.speedRuns - a.speedRuns ||
        b.skillRuns - a.skillRuns ||
        b.freeRuns - a.freeRuns,
    );

  const setters = allAthletes
    .filter((a) => (a.setterStats?.totalSets || 0) > 0)
    .sort(compareSettersByRecord);

  const coaches = allAthletes
    .filter((a) => Boolean(a.coaching))
    .sort((a, b) => compareCoachesByCredentials(a.coaching!, b.coaching!));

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
    const coachSearchKey =
      a.coachSearchKey ||
      (a.coaching ? buildCoachSearchKey(a.name, a.coaching, a.cities, a.countries) : "");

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

export type ShareOrCopyResult = "shared" | "copied" | "cancelled" | "failed";

/**
 * Uses the native Web Share API when available on touch/mobile browsers, falling back
 * to copyTextWithFallback on desktop or when navigator.share is unsupported.
 */
export async function shareOrCopyUrl(payload: {
  title: string;
  text?: string;
  url: string;
}): Promise<ShareOrCopyResult> {
  const isCoarsePointer =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches;

  if (
    isCoarsePointer &&
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function"
  ) {
    try {
      await navigator.share({
        title: payload.title,
        text: payload.text,
        url: payload.url,
      });
      return "shared";
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return "cancelled";
      }
      // Fall through to clipboard copy if native share fails for non-cancellation reasons
    }
  }

  const copied = await copyTextWithFallback(payload.url);
  return copied ? "copied" : "failed";
}

export const MAX_WALKING_ROUTE_STOPS = 10;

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


