import { normalizeForSearch } from "./text-normalize.ts";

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
  if (
    !stripped ||
    stripped === "?" ||
    stripped === "-" ||
    stripped === "—" ||
    /^n\/a$/i.test(stripped)
  ) {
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
