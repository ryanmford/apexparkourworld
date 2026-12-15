import { CONFIG } from "./apw-utils.ts";
import { extractCoachNamesFromCsv, type RawAPWPayloads } from "./apw-compute.ts";

export interface MemberTabCacheEntry {
  csv: string;
  fetchedAt: number;
}

export interface FetchPayloadsOptions {
  timeoutMs?: number;
  coreTimeoutMs?: number;
  memberTimeoutMs?: number;
  batchSize?: number;
  retries?: number;
  cacheMode?: RequestCache;
  /** Optional cached coach Foundations tabs to avoid scraping every coach tab on fast 60s refreshes. */
  cachedMemberTabs?: Array<{ name: string; csv: string }>;
  /** Optional per-tab cache map so individual healthy tabs stay cached even if one tab fails. */
  cachedMemberTabMap?: Map<string, MemberTabCacheEntry>;
  memberTabTtlMs?: number;
  forceMemberRefresh?: boolean;
  /** Skip per-member Foundations tab scraping on browser fallback refreshes so clients never fire 50+ Google Sheets requests. */
  skipMemberTabs?: boolean;
}

interface CsvFetchResult {
  ok: boolean;
  text: string;
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function createTimeoutSignal(timeoutMs: number): {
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
 * Validates that an upstream Google Sheets CSV export response contains at least 2 lines
 * (header + >=1 row) and is not a 200-status HTML sign-in, quota, or error interstitial within
 * the first 512 characters.
 */
export function validateSheetCsvPayload(
  rawText: string,
  contentType = "",
): { ok: boolean; reason?: string } {
  const lowerCt = (contentType || "").toLowerCase();
  if (lowerCt.includes("text/html")) {
    return { ok: false, reason: "html_content_type" };
  }
  const trimmed = String(rawText || "").trim();
  if (!trimmed) {
    return { ok: false, reason: "empty_csv" };
  }
  const probe = trimmed.slice(0, 512);
  if (/<(?:!doctype\s+html|html|head|body)\b/i.test(probe)) {
    return { ok: false, reason: "html_interstitial" };
  }
  if (!trimmed.includes("\n")) {
    return { ok: false, reason: "single_line_csv" };
  }
  return { ok: true };
}

async function fetchCsvWithTimeout(
  url: string,
  timeoutMs: number,
  retries: number,
  cacheMode?: RequestCache,
): Promise<CsvFetchResult> {
  const attempts = Math.max(1, retries + 1);
  for (let attempt = 0; attempt < attempts; attempt++) {
    const timeout = createTimeoutSignal(timeoutMs);
    try {
      const init: RequestInit = {};
      if (cacheMode) init.cache = cacheMode;
      if (timeout.signal) init.signal = timeout.signal;
      const res = await fetch(url, init);
      if (res.ok) {
        const contentType = res.headers.get("content-type") || "";
        const text = await res.text();
        const validation = validateSheetCsvPayload(text, contentType);
        if (validation.ok) {
          return { ok: true, text };
        }
        if (attempt < attempts - 1) {
          await delay(400 * (attempt + 1));
          continue;
        }
        return { ok: false, text: "" };
      }
      // Retry on 429 or 5xx with brief backoff
      if (attempt < attempts - 1 && (res.status === 429 || res.status >= 500)) {
        await delay(350 * (attempt + 1));
        continue;
      }
      return { ok: false, text: "" };
    } catch {
      if (attempt < attempts - 1) {
        await delay(350 * (attempt + 1));
      }
    } finally {
      timeout.clear();
    }
  }
  return { ok: false, text: "" };
}

const NON_MEMBER_WORKBOOK_TABS = new Set([
  "overall",
  "train",
  "social",
  "template",
  "instructions",
  "readme",
  "summary",
  "leaderboards",
  "leaderboard",
  "dashboard",
  "overview",
  "settings",
  "config",
]);

interface DiscoveredTab {
  name: string;
  gid?: string;
}

/**
 * Discovers all sheet tabs (`{ name, gid }`) in a public Google Sheets workbook via its
 * lightweight `htmlview` manifest so player/member tabs that are not listed on the
 * `Overall` coaches tab (e.g. non-coach Foundations players) are still discovered and synced.
 * Returns an empty array silently if unavailable (e.g. browser CORS fallback).
 */
export async function discoverWorkbookTabs(
  sheetId: string,
  timeoutMs = 8000,
  cacheMode?: RequestCache,
): Promise<DiscoveredTab[]> {
  const timeout = createTimeoutSignal(timeoutMs);
  try {
    const init: RequestInit = {};
    if (cacheMode) init.cache = cacheMode;
    if (timeout.signal) init.signal = timeout.signal;
    const url = `https://docs.google.com/spreadsheets/d/${sheetId}/htmlview?cb=${Date.now()}`;
    const res = await fetch(url, init);
    if (!res.ok) return [];
    const html = await res.text();
    const tabs: DiscoveredTab[] = [];
    const seen = new Set<string>();
    const re =
      /items\.push\(\{name:\s*"((?:\\.|[^"\\])*)"\s*,\s*pageUrl:\s*"(?:\\.|[^"\\])*"\s*,\s*gid:\s*"(\d+)"/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(html)) !== null) {
      let decodedName = match[1];
      try {
        decodedName = JSON.parse(`"${match[1]}"`);
      } catch {
        // keep raw name if unescape fails
      }
      const cleanName = decodedName.trim();
      const key = cleanName.toLowerCase();
      if (!cleanName || NON_MEMBER_WORKBOOK_TABS.has(key) || seen.has(key)) continue;
      seen.add(key);
      tabs.push({ name: cleanName, gid: match[2] });
    }
    return tabs;
  } catch {
    return [];
  } finally {
    timeout.clear();
  }
}

/**
 * Shared Google Sheets CSV fetcher used by the Node server, static prerender script,
 * and client-side direct/fallback sync path.
 */
export async function fetchAPWPayloads(
  options: FetchPayloadsOptions = {},
): Promise<RawAPWPayloads> {
  const {
    timeoutMs,
    coreTimeoutMs = timeoutMs ?? 12000,
    memberTimeoutMs = timeoutMs ?? 8000,
    batchSize = 8,
    retries = 0,
    cacheMode,
    cachedMemberTabs,
    cachedMemberTabMap,
    memberTabTtlMs = 2 * 60 * 1000,
    forceMemberRefresh = false,
    skipMemberTabs = false,
  } = options;

  const cb = Date.now();
  const exportUrl = (sheetId: string, gid: string) =>
    `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=${gid}&cb=${cb}`;
  const namedUrl = (sheetId: string, sheetName: string) =>
    `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheetName)}&cb=${cb}`;

  const [
    speedCoursesRes,
    speedRankingsMRes,
    speedRankingsFRes,
    speedLiveFeedRes,
    skillCoursesRes,
    skillRankingsMRes,
    skillRankingsFRes,
    skillLiveFeedRes,
    freeLiveFeedRes,
    coachesRes,
    discoveredTabs,
  ] = await Promise.all([
    fetchCsvWithTimeout(exportUrl(CONFIG.SPEED_SHEET_ID, CONFIG.GIDS.COURSE_STATS), coreTimeoutMs, retries, cacheMode),
    fetchCsvWithTimeout(exportUrl(CONFIG.SPEED_SHEET_ID, CONFIG.GIDS.RANKINGS_M), coreTimeoutMs, retries, cacheMode),
    fetchCsvWithTimeout(exportUrl(CONFIG.SPEED_SHEET_ID, CONFIG.GIDS.RANKINGS_F), coreTimeoutMs, retries, cacheMode),
    fetchCsvWithTimeout(exportUrl(CONFIG.SPEED_SHEET_ID, CONFIG.GIDS.LIVE_FEED), coreTimeoutMs, retries, cacheMode),
    fetchCsvWithTimeout(exportUrl(CONFIG.SKILL_SHEET_ID, CONFIG.GIDS.COURSE_STATS), coreTimeoutMs, retries, cacheMode),
    fetchCsvWithTimeout(exportUrl(CONFIG.SKILL_SHEET_ID, CONFIG.GIDS.RANKINGS_M), coreTimeoutMs, retries, cacheMode),
    fetchCsvWithTimeout(exportUrl(CONFIG.SKILL_SHEET_ID, CONFIG.GIDS.RANKINGS_F), coreTimeoutMs, retries, cacheMode),
    fetchCsvWithTimeout(exportUrl(CONFIG.SKILL_SHEET_ID, CONFIG.GIDS.LIVE_FEED), coreTimeoutMs, retries, cacheMode),
    fetchCsvWithTimeout(exportUrl(CONFIG.SKILL_SHEET_ID, CONFIG.GIDS.FREE_LIVE_FEED), coreTimeoutMs, retries, cacheMode),
    fetchCsvWithTimeout(exportUrl(CONFIG.COACHES_SHEET_ID, CONFIG.GIDS.COACHES_OVERALL), coreTimeoutMs, retries, cacheMode),
    cachedMemberTabs || skipMemberTabs
      ? Promise.resolve<DiscoveredTab[]>([])
      : discoverWorkbookTabs(CONFIG.COACHES_SHEET_ID, memberTimeoutMs, cacheMode),
  ]);

  const failedFeeds: string[] = [];
  if (!speedCoursesRes.ok) failedFeeds.push("speedCourses");
  if (!speedRankingsMRes.ok) failedFeeds.push("speedRankingsM");
  if (!speedRankingsFRes.ok) failedFeeds.push("speedRankingsF");
  if (!speedLiveFeedRes.ok) failedFeeds.push("speedLiveFeed");
  if (!skillCoursesRes.ok) failedFeeds.push("skillCourses");
  if (!skillRankingsMRes.ok) failedFeeds.push("skillRankingsM");
  if (!skillRankingsFRes.ok) failedFeeds.push("skillRankingsF");
  if (!skillLiveFeedRes.ok) failedFeeds.push("skillLiveFeed");
  if (!freeLiveFeedRes.ok) failedFeeds.push("freeLiveFeed");
  if (!coachesRes.ok) failedFeeds.push("coaches");

  const failedMemberTabs: string[] = [];
  let memberTabs: Array<{ name: string; csv: string }> = [];

  if (cachedMemberTabs) {
    memberTabs = cachedMemberTabs;
  } else if (!skipMemberTabs) {
    // Merge all tabs discovered on the workbook manifest with names listed on the Overall tab
    const targetTabMap = new Map<string, DiscoveredTab>();
    for (const tab of discoveredTabs) {
      const key = tab.name.trim().toLowerCase();
      if (!targetTabMap.has(key)) {
        targetTabMap.set(key, tab);
      }
    }
    const coachNames = extractCoachNamesFromCsv(coachesRes.text);
    for (const name of coachNames) {
      const key = name.trim().toLowerCase();
      if (!targetTabMap.has(key)) {
        targetTabMap.set(key, { name });
      }
    }

    const now = Date.now();
    const tabsToFetch: DiscoveredTab[] = [];

    for (const tab of targetTabMap.values()) {
      const key = tab.name.trim().toLowerCase();
      const cached = cachedMemberTabMap?.get(key);
      if (!forceMemberRefresh && cached && now - cached.fetchedAt < memberTabTtlMs) {
        memberTabs.push({ name: tab.name, csv: cached.csv });
      } else {
        tabsToFetch.push(tab);
      }
    }

    for (let i = 0; i < tabsToFetch.length; i += batchSize) {
      const batch = tabsToFetch.slice(i, i + batchSize);
      const batchResults = await Promise.all(
        batch.map(async (tab) => {
          const key = tab.name.trim().toLowerCase();
          // Prefer direct CSV export by gid when discovered (freshest uncached export),
          // falling back to named gviz query when gid is unknown or fails.
          let res: CsvFetchResult = tab.gid
            ? await fetchCsvWithTimeout(
                exportUrl(CONFIG.COACHES_SHEET_ID, tab.gid),
                memberTimeoutMs,
                retries,
                cacheMode,
              )
            : { ok: false, text: "" };
          if (!res.ok) {
            res = await fetchCsvWithTimeout(
              namedUrl(CONFIG.COACHES_SHEET_ID, tab.name),
              memberTimeoutMs,
              retries,
              cacheMode,
            );
          }
          if (res.ok) {
            cachedMemberTabMap?.set(key, { csv: res.text, fetchedAt: Date.now() });
            return { name: tab.name, csv: res.text };
          }
          failedMemberTabs.push(tab.name);
          const stale = cachedMemberTabMap?.get(key);
          return { name: tab.name, csv: stale?.csv || "" };
        }),
      );
      memberTabs.push(...batchResults);
    }
  }

  return {
    speedCoursesCsv: speedCoursesRes.text,
    speedRankingsMCsv: speedRankingsMRes.text,
    speedRankingsFCsv: speedRankingsFRes.text,
    speedLiveFeedCsv: speedLiveFeedRes.text,
    skillCoursesCsv: skillCoursesRes.text,
    skillRankingsMCsv: skillRankingsMRes.text,
    skillRankingsFCsv: skillRankingsFRes.text,
    skillLiveFeedCsv: skillLiveFeedRes.text,
    freeLiveFeedCsv: freeLiveFeedRes.text,
    coachesCsv: coachesRes.text,
    memberTabs,
    failedFeeds,
    failedMemberTabs,
  };
}
