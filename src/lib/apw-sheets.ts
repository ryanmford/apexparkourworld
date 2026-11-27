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
}

interface CsvFetchResult {
  ok: boolean;
  text: string;
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchCsvWithTimeout(
  url: string,
  timeoutMs: number,
  retries: number,
  cacheMode?: RequestCache,
): Promise<CsvFetchResult> {
  const attempts = Math.max(1, retries + 1);
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const init: RequestInit = {};
      if (cacheMode) init.cache = cacheMode;
      if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
        init.signal = AbortSignal.timeout(timeoutMs);
      }
      const res = await fetch(url, init);
      if (res.ok) {
        const contentType = (res.headers.get("content-type") || "").toLowerCase();
        const text = await res.text();
        const head = text.trimStart().slice(0, 32).toLowerCase();
        const isHtmlError =
          contentType.includes("text/html") ||
          head.startsWith("<!doctype") ||
          head.startsWith("<html");
        if (text.trim().length > 0 && !isHtmlError) {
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
    }
  }
  return { ok: false, text: "" };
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
    memberTabTtlMs = 10 * 60 * 1000,
    forceMemberRefresh = false,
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
    styleLiveFeedRes,
    coachesRes,
  ] = await Promise.all([
    fetchCsvWithTimeout(exportUrl(CONFIG.SPEED_SHEET_ID, CONFIG.GIDS.COURSE_STATS), coreTimeoutMs, retries, cacheMode),
    fetchCsvWithTimeout(exportUrl(CONFIG.SPEED_SHEET_ID, CONFIG.GIDS.RANKINGS_M), coreTimeoutMs, retries, cacheMode),
    fetchCsvWithTimeout(exportUrl(CONFIG.SPEED_SHEET_ID, CONFIG.GIDS.RANKINGS_F), coreTimeoutMs, retries, cacheMode),
    fetchCsvWithTimeout(exportUrl(CONFIG.SPEED_SHEET_ID, CONFIG.GIDS.LIVE_FEED), coreTimeoutMs, retries, cacheMode),
    fetchCsvWithTimeout(exportUrl(CONFIG.SKILL_SHEET_ID, CONFIG.GIDS.COURSE_STATS), coreTimeoutMs, retries, cacheMode),
    fetchCsvWithTimeout(exportUrl(CONFIG.SKILL_SHEET_ID, CONFIG.GIDS.RANKINGS_M), coreTimeoutMs, retries, cacheMode),
    fetchCsvWithTimeout(exportUrl(CONFIG.SKILL_SHEET_ID, CONFIG.GIDS.RANKINGS_F), coreTimeoutMs, retries, cacheMode),
    fetchCsvWithTimeout(exportUrl(CONFIG.SKILL_SHEET_ID, CONFIG.GIDS.LIVE_FEED), coreTimeoutMs, retries, cacheMode),
    fetchCsvWithTimeout(exportUrl(CONFIG.SKILL_SHEET_ID, CONFIG.GIDS.STYLE_LIVE_FEED), coreTimeoutMs, retries, cacheMode),
    fetchCsvWithTimeout(exportUrl(CONFIG.COACHES_SHEET_ID, CONFIG.GIDS.COACHES_OVERALL), coreTimeoutMs, retries, cacheMode),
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
  if (!styleLiveFeedRes.ok) failedFeeds.push("styleLiveFeed");
  if (!coachesRes.ok) failedFeeds.push("coaches");

  const failedMemberTabs: string[] = [];
  let memberTabs: Array<{ name: string; csv: string }> = [];

  if (cachedMemberTabs) {
    memberTabs = cachedMemberTabs;
  } else {
    const coachNames = extractCoachNamesFromCsv(coachesRes.text);
    const now = Date.now();
    const namesToFetch: string[] = [];

    for (const name of coachNames) {
      const key = name.trim().toLowerCase();
      const cached = cachedMemberTabMap?.get(key);
      if (!forceMemberRefresh && cached && now - cached.fetchedAt < memberTabTtlMs) {
        memberTabs.push({ name, csv: cached.csv });
      } else {
        namesToFetch.push(name);
      }
    }

    for (let i = 0; i < namesToFetch.length; i += batchSize) {
      const batch = namesToFetch.slice(i, i + batchSize);
      const batchResults = await Promise.all(
        batch.map(async (name) => {
          const key = name.trim().toLowerCase();
          const res = await fetchCsvWithTimeout(
            namedUrl(CONFIG.COACHES_SHEET_ID, name),
            memberTimeoutMs,
            retries,
            cacheMode,
          );
          if (res.ok) {
            cachedMemberTabMap?.set(key, { csv: res.text, fetchedAt: Date.now() });
            return { name, csv: res.text };
          }
          failedMemberTabs.push(name);
          const stale = cachedMemberTabMap?.get(key);
          return { name, csv: stale?.csv || "" };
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
    styleLiveFeedCsv: styleLiveFeedRes.text,
    coachesCsv: coachesRes.text,
    memberTabs,
    failedFeeds,
    failedMemberTabs,
  };
}
