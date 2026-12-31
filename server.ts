import express from "express";
import http from "http";
import path from "path";
import fsSync from "fs";
import fs from "fs/promises";
import crypto from "crypto";
import zlib from "zlib";
import { promisify } from "util";
import { pathToFileURL } from "url";
import {
  createFoldedSlug,
  serializeDirectorySnapshot,
  serializeSnapshot,
} from "./src/lib/apw-utils.ts";
import { ByteBoundedLru } from "./src/lib/byte-bounded-lru.ts";
import { computeAPWState, validateMinimumFeedIntegrity } from "./src/lib/apw-compute.ts";
import { fetchAPWPayloads, type MemberTabCacheEntry } from "./src/lib/apw-sheets.ts";
import {
  OG_IMAGE_CACHE_BUST,
  buildAthleteJsonLd,
  buildDefaultWebApplicationJsonLd,
  buildRobotsTxt,
  buildSitemapXml,
  buildSpotJsonLd,
  deriveSnapshotLastmod,
  describeAthlete,
  describeSpot,
  getStaticRouteOgTitle,
  getStaticRouteTitle,
  injectMetaTags,
  isKnownAppRoute,
  resolveAthleteLookup,
  resolveSpotLookup,
  safeDecodeRouteSegment,
} from "./src/lib/apw-meta.ts";
import type { KpiStats } from "./src/types.ts";
import type { EntityBackdropLookup, GlobalOgView } from "./src/lib/apw-og.ts";
let ogModulePromise: Promise<typeof import("./src/lib/apw-og.ts")> | null = null;
function loadOgModule() {
  if (!ogModulePromise) {
    ogModulePromise = import("./src/lib/apw-og.ts");
  }
  return ogModulePromise;
}
import {
  buildCspPolicy,
  extractInlineScriptHashes,
  shouldIncludeFrameAncestorsForHost,
} from "./src/lib/apw-static-csp.ts";
import type { Athlete, ComputedAPWState, SpotRecord } from "./src/types.ts";

const gzipAsync = promisify(zlib.gzip);
const brotliAsync = promisify(zlib.brotliCompress);

const PORT = Number(process.env.PORT || 3000);
const CACHE_TTL_MS = 60 * 1000;
const MEMBER_TABS_TTL_MS = 10 * 60 * 1000;
const MIN_FORCE_REFRESH_MS = 30 * 1000;

const CRITICAL_CORE_FEEDS = new Set([
  "speedCourses",
  "skillCourses",
  "speedLiveFeed",
  "skillLiveFeed",
  "freeLiveFeed",
  "coaches",
]);

const CORE_FEED_FIELDS = [
  ["speedCourses", "speedCoursesCsv"],
  ["speedRankingsM", "speedRankingsMCsv"],
  ["speedRankingsF", "speedRankingsFCsv"],
  ["speedLiveFeed", "speedLiveFeedCsv"],
  ["skillCourses", "skillCoursesCsv"],
  ["skillRankingsM", "skillRankingsMCsv"],
  ["skillRankingsF", "skillRankingsFCsv"],
  ["skillLiveFeed", "skillLiveFeedCsv"],
  ["freeLiveFeed", "freeLiveFeedCsv"],
  ["coaches", "coachesCsv"],
] as const;

interface CompressedPayload {
  raw: Buffer;
  gzip: Buffer;
  brotli: Buffer;
  etag: string;
}

interface SnapshotCacheEntry {
  data: ComputedAPWState;
  bySlug: Map<string, Athlete>;
  bySpotId: Map<string, SpotRecord>;
  spotClearerCounts: Map<string, number>;
  entityBackdrops?: EntityBackdropLookup;
  directory: CompressedPayload;
  full?: CompressedPayload;
  rawPayloadHash: string;
  fetchedAt: number;
}

const serverStartedAt = Date.now();
let degradedSnapshotFallbacks = 0;
let lastDegradedReason: string | null = null;
let lastDegradedAt: number | null = null;
let snapshotCache: SnapshotCacheEntry | null = null;
let inflightSnapshot: Promise<SnapshotCacheEntry> | null = null;
let inflightSnapshotForcesMembers = false;
let inflightFullPayload: { etag: string; promise: Promise<CompressedPayload> } | null = null;

const memberTabCacheMap = new Map<string, MemberTabCacheEntry>();
const lastGoodCoreCsvs = new Map<string, string>();
const OG_BACKDROP_CACHE_DIR = path.resolve(process.cwd(), ".cache/og-backdrops");
const OG_FLAG_CACHE_DIR = path.resolve(process.cwd(), ".cache/og-flags");

async function compressBuffer(raw: Buffer, etagPrefix = ""): Promise<CompressedPayload> {
  const [gzip, brotli] = await Promise.all([
    gzipAsync(raw, { level: 6 }),
    brotliAsync(raw, {
      params: {
        [zlib.constants.BROTLI_PARAM_QUALITY]: 5,
      },
    }),
  ]);
  const hash = crypto.createHash("sha256").update(raw).digest("hex").slice(0, 20);
  const etag = `"${etagPrefix}${hash}"`;
  return { raw, gzip, brotli, etag };
}

async function compressPayload(jsonStr: string, etagPrefix = ""): Promise<CompressedPayload> {
  return compressBuffer(Buffer.from(jsonStr, "utf-8"), etagPrefix);
}

async function getFullSnapshotPayload(entry: SnapshotCacheEntry): Promise<CompressedPayload> {
  if (entry.full) return entry.full;
  if (inflightFullPayload && inflightFullPayload.etag === entry.directory.etag) {
    return inflightFullPayload.promise;
  }
  const promise = compressPayload(JSON.stringify(serializeSnapshot(entry.data)), "full-")
    .then((compressed) => {
      entry.full = compressed;
      return compressed;
    })
    .finally(() => {
      if (inflightFullPayload?.etag === entry.directory.etag) {
        inflightFullPayload = null;
      }
    });
  inflightFullPayload = { etag: entry.directory.etag, promise };
  return promise;
}

async function sendCompressedBody(
  req: express.Request,
  res: express.Response,
  contentType: string,
  raw: Buffer,
  gzip?: Buffer,
  brotli?: Buffer,
  statusCode = 200,
) {
  const accept = String(req.headers["accept-encoding"] || "").toLowerCase();
  res.status(statusCode);
  res.setHeader("Vary", "Accept-Encoding");
  res.setHeader("Content-Type", contentType);

  if (accept.includes("br")) {
    const body =
      brotli ||
      (await brotliAsync(raw, {
        params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 },
      }));
    res.setHeader("Content-Encoding", "br");
    res.setHeader("Content-Length", String(body.length));
    return req.method === "HEAD" ? res.end() : res.send(body);
  }
  if (accept.includes("gzip")) {
    const body = gzip || (await gzipAsync(raw, { level: 5 }));
    res.setHeader("Content-Encoding", "gzip");
    res.setHeader("Content-Length", String(body.length));
    return req.method === "HEAD" ? res.end() : res.send(body);
  }
  res.setHeader("Content-Length", String(raw.length));
  return req.method === "HEAD" ? res.end() : res.send(raw);
}

async function sendCompressedJson(
  req: express.Request,
  res: express.Response,
  raw: Buffer,
  gzip?: Buffer,
  brotli?: Buffer,
) {
  return sendCompressedBody(req, res, "application/json; charset=utf-8", raw, gzip, brotli, 200);
}

const COMPRESSIBLE_STATIC_TYPES: Record<string, string> = {
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

function compressedPayloadBytes(payload: CompressedPayload): number {
  return payload.raw.length + payload.gzip.length + payload.brotli.length;
}

interface StaticCachedAsset extends CompressedPayload {
  mtimeMs: number;
  size: number;
}

export function createCompressedStaticMiddleware(distPath: string) {
  const MAX_STATIC_CACHE = 80;
  const MAX_STATIC_CACHE_BYTES = 16 * 1024 * 1024;
  const assetCache = new ByteBoundedLru<StaticCachedAsset>(
    MAX_STATIC_CACHE,
    MAX_STATIC_CACHE_BYTES,
  );
  const inflightStatic = new Map<string, Promise<StaticCachedAsset | null>>();
  const resolvedRoot = path.resolve(distPath);

  const loadAndCompress = (
    fullPath: string,
    inflightKey: string,
    knownStat?: fsSync.Stats,
  ): Promise<StaticCachedAsset | null> => {
    const existing = inflightStatic.get(inflightKey);
    if (existing) return existing;

    const task = (async (): Promise<StaticCachedAsset | null> => {
      const stat = knownStat ?? (await fs.stat(fullPath));
      if (!stat.isFile() || stat.size < 512 || stat.size > 4 * 1024 * 1024) {
        return null;
      }
      const raw = await fs.readFile(fullPath);
      const compressed = await compressBuffer(raw, "st-");
      const entry: StaticCachedAsset = {
        ...compressed,
        mtimeMs: stat.mtimeMs,
        size: stat.size,
      };
      assetCache.set(fullPath, entry, compressedPayloadBytes(entry));
      return entry;
    })().finally(() => {
      inflightStatic.delete(inflightKey);
    });

    inflightStatic.set(inflightKey, task);
    return task;
  };

  return async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    const accept = String(req.headers["accept-encoding"] || "").toLowerCase();
    if (!accept.includes("br") && !accept.includes("gzip")) return next();

    const cleanPath = req.path.replace(/^\/+/, "");
    if (!cleanPath || cleanPath.endsWith("/")) return next();
    const ext = path.extname(cleanPath).toLowerCase();
    const contentType = COMPRESSIBLE_STATIC_TYPES[ext];
    if (!contentType) return next();

    const fullPath = path.resolve(resolvedRoot, cleanPath);
    if (!fullPath.startsWith(`${resolvedRoot}${path.sep}`)) return next();

    const normalized = fullPath.replace(/\\/g, "/");
    const isImmutable = normalized.includes("/assets/") || normalized.includes("/fonts/");

    try {
      let cached = assetCache.get(fullPath);
      if (isImmutable) {
        if (!cached) {
          cached = (await loadAndCompress(fullPath, fullPath)) ?? undefined;
          if (!cached) return next();
        }
      } else {
        const stat = await fs.stat(fullPath);
        if (!stat.isFile() || stat.size < 512 || stat.size > 4 * 1024 * 1024) {
          return next();
        }
        if (!cached || cached.mtimeMs !== stat.mtimeMs || cached.size !== stat.size) {
          const inflightKey = `${fullPath}:${stat.mtimeMs}:${stat.size}`;
          cached = (await loadAndCompress(fullPath, inflightKey, stat)) ?? undefined;
          if (!cached) return next();
        }
      }

      if (
        normalized.endsWith("/sw.js") ||
        normalized.endsWith("/registerSW.js") ||
        normalized.endsWith("/manifest.webmanifest")
      ) {
        res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
      } else if (isImmutable) {
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      } else {
        res.setHeader("Cache-Control", "public, max-age=3600");
      }

      res.setHeader("ETag", cached.etag);
      if (req.headers["if-none-match"] === cached.etag) {
        return res.status(304).end();
      }
      if (req.method === "HEAD") {
        res.setHeader("Vary", "Accept-Encoding");
        res.setHeader("Content-Type", contentType);
        if (accept.includes("br")) {
          res.setHeader("Content-Encoding", "br");
          res.setHeader("Content-Length", String(cached.brotli.length));
        } else if (accept.includes("gzip")) {
          res.setHeader("Content-Encoding", "gzip");
          res.setHeader("Content-Length", String(cached.gzip.length));
        } else {
          res.setHeader("Content-Length", String(cached.raw.length));
        }
        return res.status(200).end();
      }
      return await sendCompressedBody(req, res, contentType, cached.raw, cached.gzip, cached.brotli, 200);
    } catch {
      return next();
    }
  };
}

// Lightweight per-IP sliding-window true-LRU rate limiter using Express's trusted `req.ip`
export function createRateLimiter(maxRequests: number, windowMs: number, maxBuckets = 10_000) {
  const SWEEP_INTERVAL_MS = 5_000;
  const buckets = new Map<string, { count: number; resetAt: number }>();
  let lastSweepAt = 0;

  const sweepExpired = (now: number) => {
    lastSweepAt = now;
    for (const [k, v] of buckets) {
      if (v.resetAt <= now) buckets.delete(k);
    }
  };

  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const now = Date.now();
    const clientIp = req.ip || req.socket?.remoteAddress || "unknown";

    if (buckets.size > Math.min(2_500, Math.floor(maxBuckets / 4)) && now - lastSweepAt >= SWEEP_INTERVAL_MS) {
      sweepExpired(now);
    }

    const bucket = buckets.get(clientIp);
    if (!bucket || bucket.resetAt <= now) {
      if (bucket) {
        buckets.delete(clientIp);
      } else if (buckets.size >= maxBuckets) {
        // Sweep any expired keys first before evicting the least-recently-used active IP
        sweepExpired(now);
        if (buckets.size >= maxBuckets) {
          const lruKey = buckets.keys().next().value;
          if (lruKey !== undefined) buckets.delete(lruKey);
        }
      }
      buckets.set(clientIp, { count: 1, resetAt: now + windowMs });
      return next();
    }

    // Refresh insertion order on hit so active callers stay MRU and stale IPs evict first
    buckets.delete(clientIp);
    buckets.set(clientIp, bucket);

    if (bucket.count >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      return res.status(429).json({ error: "Too many requests. Try again shortly." });
    }
    bucket.count += 1;
    return next();
  };
}

function createRateLimiters() {
  return {
    ogRateLimit: createRateLimiter(60, 60 * 1000),
    refreshRateLimit: createRateLimiter(6, 60 * 1000),
  };
}

function hasValidAdminRefreshToken(req: express.Request): boolean {
  const expected = process.env.APW_ADMIN_REFRESH_TOKEN?.trim();
  if (!expected) return false;
  const provided = String(req.headers["x-apw-refresh-token"] || "").trim();
  if (!provided) return false;
  const expectedBuf = Buffer.from(expected, "utf-8");
  const providedBuf = Buffer.from(provided, "utf-8");
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

function hashRawPayloads(payload: Awaited<ReturnType<typeof fetchAPWPayloads>>): string {
  const hash = crypto.createHash("sha256");
  hash.update(payload.speedCoursesCsv);
  hash.update("\0");
  hash.update(payload.speedRankingsMCsv);
  hash.update("\0");
  hash.update(payload.speedRankingsFCsv);
  hash.update("\0");
  hash.update(payload.speedLiveFeedCsv);
  hash.update("\0");
  hash.update(payload.skillCoursesCsv);
  hash.update("\0");
  hash.update(payload.skillRankingsMCsv);
  hash.update("\0");
  hash.update(payload.skillRankingsFCsv);
  hash.update("\0");
  hash.update(payload.skillLiveFeedCsv);
  hash.update("\0");
  hash.update(payload.freeLiveFeedCsv ?? payload.styleLiveFeedCsv ?? "");
  hash.update("\0");
  hash.update(payload.coachesCsv);
  for (const tab of payload.memberTabs) {
    hash.update("\0");
    hash.update(tab.name);
    hash.update("\0");
    hash.update(tab.csv);
  }
  return hash.digest("hex");
}

function applyLastGoodCoreFallbacks(
  payload: Awaited<ReturnType<typeof fetchAPWPayloads>>,
): string[] {
  const failedSet = new Set(payload.failedFeeds || []);
  const unresolvedFailed: string[] = [];

  for (const [feedName, fieldKey] of CORE_FEED_FIELDS) {
    const currentValue = payload[fieldKey];
    if (!failedSet.has(feedName) && typeof currentValue === "string" && currentValue.trim().length > 0) {
      lastGoodCoreCsvs.set(feedName, currentValue);
    } else if (failedSet.has(feedName)) {
      const priorGood = lastGoodCoreCsvs.get(feedName);
      if (priorGood) {
        payload[fieldKey] = priorGood;
      } else {
        unresolvedFailed.push(feedName);
      }
    }
  }
  return unresolvedFailed;
}

async function buildSnapshotCacheEntryFromState(
  data: ComputedAPWState,
  rawPayloadHash = "seeded",
): Promise<SnapshotCacheEntry> {
  const bySlug = new Map<string, Athlete>();
  const courseClearerCounts = new Map<number, number>();
  for (const athlete of data.allAthletes) {
    bySlug.set(athlete.slug, athlete);
    if (athlete.courseIds) {
      for (const cid of athlete.courseIds) {
        courseClearerCounts.set(cid, (courseClearerCounts.get(cid) || 0) + 1);
      }
    }
  }
  const bySpotId = new Map<string, SpotRecord>();
  const spotClearerCounts = new Map<string, number>();
  for (const spot of data.spots) {
    bySpotId.set(spot.id, spot);
    const count =
      typeof spot.clearerCount === "number"
        ? spot.clearerCount
        : typeof spot.courseId === "number"
          ? courseClearerCounts.get(spot.courseId) || 0
          : 0;
    if (count > 0) spotClearerCounts.set(spot.id, count);
  }

  // Only compress the lean directory payload eagerly; full payload compresses lazily on `?full=1`
  const directory = await compressPayload(JSON.stringify(serializeDirectorySnapshot(data)), "dir-");

  return {
    data,
    bySlug,
    bySpotId,
    spotClearerCounts,
    directory,
    rawPayloadHash,
    fetchedAt: Date.now(),
  };
}

async function buildFreshSnapshot(forceMemberRefresh = false): Promise<SnapshotCacheEntry> {
  let payload = await fetchAPWPayloads({
    timeoutMs: 12000,
    memberTimeoutMs: 8000,
    retries: 2,
    batchSize: 8,
    cachedMemberTabMap: memberTabCacheMap,
    memberTabTtlMs: MEMBER_TABS_TTL_MS,
    forceMemberRefresh,
  });

  let unresolvedFailed = applyLastGoodCoreFallbacks(payload);
  let failedCritical = unresolvedFailed.filter((f) => CRITICAL_CORE_FEEDS.has(f));

  // On cold boot, retry once more if any critical feed failed so we never cache a partial snapshot
  if (!snapshotCache && failedCritical.length > 0) {
    console.warn(
      `Cold boot missing critical feeds (${failedCritical.join(", ")}); retrying full fetch...`,
    );
    payload = await fetchAPWPayloads({
      timeoutMs: 15000,
      memberTimeoutMs: 8000,
      retries: 2,
      batchSize: 8,
      cachedMemberTabMap: memberTabCacheMap,
      memberTabTtlMs: MEMBER_TABS_TTL_MS,
      forceMemberRefresh,
    });
    unresolvedFailed = applyLastGoodCoreFallbacks(payload);
    failedCritical = unresolvedFailed.filter((f) => CRITICAL_CORE_FEEDS.has(f));
  }

  // Prune stale member tabs that are no longer present in the coaches roster
  if (!(payload.failedFeeds || []).includes("coaches") && payload.memberTabs.length > 0) {
    const activeMemberKeys = new Set(payload.memberTabs.map((t) => t.name.trim().toLowerCase()));
    for (const key of memberTabCacheMap.keys()) {
      if (!activeMemberKeys.has(key)) {
        memberTabCacheMap.delete(key);
      }
    }
  }

  // Skip recomputation and compression when upstream CSV bytes are completely unchanged
  const rawPayloadHash = hashRawPayloads(payload);
  if (
    snapshotCache &&
    failedCritical.length === 0 &&
    rawPayloadHash === snapshotCache.rawPayloadHash
  ) {
    snapshotCache = {
      ...snapshotCache,
      fetchedAt: Date.now(),
    };
    return snapshotCache;
  }

  const data = computeAPWState(payload, snapshotCache?.bySlug);

  // Guard healthy cache against partial or degraded upstream Google Sheets responses
  if (snapshotCache) {
    const prevCount = snapshotCache.data.allAthletes.length;
    const nextCount = data.allAthletes.length;
    const prevRuns = snapshotCache.data.kpiStats.totalRuns;
    const nextRuns = data.kpiStats.totalRuns;
    const prevSpeed = snapshotCache.data.kpiStats.totalSpeedRuns;
    const nextSpeed = data.kpiStats.totalSpeedRuns;
    const prevSkill = snapshotCache.data.kpiStats.totalSkillRuns;
    const nextSkill = data.kpiStats.totalSkillRuns;
    const prevFree = snapshotCache.data.kpiStats.totalFreeRuns;
    const nextFree = data.kpiStats.totalFreeRuns;
    const prevCoaches = snapshotCache.data.coaches.length;
    const nextCoaches = data.coaches.length;
    const prevSpots = snapshotCache.data.spots.length;
    const nextSpots = data.spots.length;
    const prevSetters = snapshotCache.data.setters.length;
    const nextSetters = data.setters.length;

    const degraded =
      failedCritical.length > 0 ||
      nextCount === 0 ||
      (prevCount >= 10 && nextCount < Math.floor(prevCount * 0.5)) ||
      (prevRuns >= 20 && nextRuns < Math.floor(prevRuns * 0.5)) ||
      (prevSpeed >= 20 && nextSpeed < Math.floor(prevSpeed * 0.5)) ||
      (prevSkill >= 10 && nextSkill < Math.floor(prevSkill * 0.5)) ||
      (prevFree >= 10 && nextFree < Math.floor(prevFree * 0.5)) ||
      (prevCoaches >= 5 && nextCoaches < Math.floor(prevCoaches * 0.5)) ||
      (prevSpots >= 20 && nextSpots < Math.floor(prevSpots * 0.5)) ||
      (prevSetters >= 10 && nextSetters < Math.floor(prevSetters * 0.5));

    if (degraded) {
      degradedSnapshotFallbacks += 1;
      lastDegradedAt = Date.now();
      const reasons: string[] = [];
      if (failedCritical.length > 0) reasons.push(`failed:${failedCritical.join(",")}`);
      if (nextCount === 0 || (prevCount >= 10 && nextCount < Math.floor(prevCount * 0.5))) {
        reasons.push(`athletes:${nextCount}/${prevCount}`);
      }
      if (prevRuns >= 20 && nextRuns < Math.floor(prevRuns * 0.5)) {
        reasons.push(`runs:${nextRuns}/${prevRuns}`);
      }
      if (prevSpeed >= 20 && nextSpeed < Math.floor(prevSpeed * 0.5)) {
        reasons.push(`speed:${nextSpeed}/${prevSpeed}`);
      }
      if (prevSkill >= 10 && nextSkill < Math.floor(prevSkill * 0.5)) {
        reasons.push(`skill:${nextSkill}/${prevSkill}`);
      }
      if (prevFree >= 10 && nextFree < Math.floor(prevFree * 0.5)) {
        reasons.push(`free:${nextFree}/${prevFree}`);
      }
      if (prevCoaches >= 5 && nextCoaches < Math.floor(prevCoaches * 0.5)) {
        reasons.push(`coaches:${nextCoaches}/${prevCoaches}`);
      }
      if (prevSpots >= 20 && nextSpots < Math.floor(prevSpots * 0.5)) {
        reasons.push(`spots:${nextSpots}/${prevSpots}`);
      }
      if (prevSetters >= 10 && nextSetters < Math.floor(prevSetters * 0.5)) {
        reasons.push(`setters:${nextSetters}/${prevSetters}`);
      }
      lastDegradedReason = reasons.join("; ") || "threshold_drop";
      console.warn(
        `Retaining previous healthy snapshot (${prevCount} athletes, ${prevRuns} runs, ${prevSpeed} speed, ${prevSkill} skill, ${prevFree} free, ${prevCoaches} coaches, ${prevSpots} spots, ${prevSetters} setters); discarded degraded fetch (${nextCount} athletes, ${nextRuns} runs, ${nextSpeed} speed, ${nextSkill} skill, ${nextFree} free, ${nextCoaches} coaches, ${nextSpots} spots, ${nextSetters} setters, failed: ${failedCritical.join(",") || "none"}).`,
      );
      snapshotCache = {
        ...snapshotCache,
        fetchedAt: Date.now(),
      };
      return snapshotCache;
    }
  } else {
    const integrity = validateMinimumFeedIntegrity(payload, data);
    if (!integrity.ok || failedCritical.includes("speedCourses") || failedCritical.includes("skillCourses")) {
      throw new Error(
        `Upstream sheets returned incomplete cold-boot data (${integrity.reason || "missing feeds"}; failed: ${failedCritical.join(",") || "none"})`,
      );
    }
  }

  const entry = await buildSnapshotCacheEntryFromState(data, rawPayloadHash);
  snapshotCache = entry;

  // Pre-warm the default Home OG PNG on the next tick so social crawlers hit warm cache
  setImmediate(() => {
    void getCachedOgPngAsync("view:home", entry.directory.etag, async () => {
      const { buildGlobalOgSvg, renderSvgToPng } = await loadOgModule();
      return renderSvgToPng(buildGlobalOgSvg(entry.data, "home", CANONICAL_SITE_HOST));
    }).catch(() => {
      // non-fatal warm-up error
    });
  });

  return entry;
}

async function getSnapshot(
  forceRefresh = false,
  forceMemberRefresh = false,
  bypassCooldown = false,
): Promise<SnapshotCacheEntry> {
  const now = Date.now();
  if (snapshotCache && forceRefresh && !bypassCooldown && now - snapshotCache.fetchedAt < MIN_FORCE_REFRESH_MS) {
    return snapshotCache;
  }
  if (snapshotCache && !forceRefresh && now - snapshotCache.fetchedAt < CACHE_TTL_MS) {
    return snapshotCache;
  }

  // Stale-while-revalidate for passive requests when cached data exists
  if (snapshotCache && !forceRefresh) {
    if (!inflightSnapshot) {
      inflightSnapshotForcesMembers = false;
      inflightSnapshot = buildFreshSnapshot(false)
        .catch((err) => {
          console.warn("Background snapshot refresh failed:", err);
          return snapshotCache!;
        })
        .finally(() => {
          inflightSnapshot = null;
          inflightSnapshotForcesMembers = false;
        });
    }
    return snapshotCache;
  }

  // If an admin requested forceMemberRefresh while a non-member refresh is inflight, wait then run full member refresh
  if (inflightSnapshot && forceMemberRefresh && !inflightSnapshotForcesMembers) {
    await inflightSnapshot.catch(() => null);
  }

  if (!inflightSnapshot) {
    inflightSnapshotForcesMembers = forceMemberRefresh;
    inflightSnapshot = buildFreshSnapshot(forceMemberRefresh).finally(() => {
      inflightSnapshot = null;
      inflightSnapshotForcesMembers = false;
    });
  }
  return inflightSnapshot;
}

const MAX_OG_CACHE = 400;
const MAX_OG_CACHE_BYTES = 25 * 1024 * 1024;
let ogCacheEtag = "";
const ogPngCache = new ByteBoundedLru<Buffer>(MAX_OG_CACHE, MAX_OG_CACHE_BYTES);
const inflightOgPng = new Map<string, Promise<Buffer>>();

async function getCachedOgPngAsync(
  key: string,
  currentEtag: string,
  build: () => Promise<Buffer>,
): Promise<Buffer> {
  if (currentEtag && currentEtag !== ogCacheEtag) {
    ogPngCache.clear();
    inflightOgPng.clear();
    ogCacheEtag = currentEtag;
  }
  const hit = ogPngCache.get(key);
  if (hit) {
    return hit;
  }

  const pending = inflightOgPng.get(key);
  if (pending) return pending;

  const task = build()
    .then((png) => {
      if (currentEtag && currentEtag !== ogCacheEtag) return png;
      ogPngCache.set(key, png, png.length);
      return png;
    })
    .finally(() => {
      inflightOgPng.delete(key);
    });

  inflightOgPng.set(key, task);
  return task;
}

// Per-athlete compressed response LRU cache (invalidated when snapshot ETag changes)
const MAX_ATHLETE_CACHE = 250;
const MAX_ATHLETE_CACHE_BYTES = 24 * 1024 * 1024;
let athleteCacheEtag = "";
const athletePayloadCache = new ByteBoundedLru<CompressedPayload>(
  MAX_ATHLETE_CACHE,
  MAX_ATHLETE_CACHE_BYTES,
);

async function getCachedAthletePayload(
  athlete: Athlete,
  generatedAt: number,
  snapshotEtag: string,
): Promise<CompressedPayload> {
  if (snapshotEtag && snapshotEtag !== athleteCacheEtag) {
    athletePayloadCache.clear();
    athleteCacheEtag = snapshotEtag;
  }
  const hit = athletePayloadCache.get(athlete.slug);
  if (hit) {
    return hit;
  }
  const payload = await compressPayload(
    JSON.stringify({ athlete, generatedAt }),
    `ath-${athlete.slug}-`,
  );
  athletePayloadCache.set(athlete.slug, payload, compressedPayloadBytes(payload));
  return payload;
}

function getConfiguredSiteHost(): string {
  const rawHost = process.env.SITE_HOST?.trim();
  if (rawHost && /^[a-z0-9.-]+(:\d+)?$/i.test(rawHost)) {
    return rawHost;
  }
  const configured = process.env.APP_URL?.trim().replace(/\/+$/, "");
  if (configured && /^https?:\/\//i.test(configured)) {
    try {
      const parsed = new URL(configured);
      if (parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") {
        return parsed.host;
      }
    } catch {
      // fall through
    }
  }
  return "apexparkourworld.com";
}

const CANONICAL_SITE_HOST = getConfiguredSiteHost();

function isCustomApexDomainHost(host: string): boolean {
  if (!host || !/^[a-z0-9.-]+(:\d+)?$/i.test(host)) return false;
  const hostname = host.toLowerCase().split(":")[0];
  const explicitSiteHost = process.env.SITE_HOST?.trim().toLowerCase().split(":")[0];
  return (
    (Boolean(explicitSiteHost) && hostname === explicitSiteHost) ||
    hostname === "apexparkourworld.com" ||
    hostname === "www.apexparkourworld.com" ||
    hostname.endsWith(".apexparkourworld.com")
  );
}

export function isTrustedHost(host: string): boolean {
  if (!host || !/^[a-z0-9.-]+(:\d+)?$/i.test(host)) return false;
  const lower = host.toLowerCase();
  const hostname = lower.split(":")[0];
  const configuredSiteHost = getConfiguredSiteHost().toLowerCase();
  if (
    lower === configuredSiteHost ||
    hostname === configuredSiteHost.split(":")[0] ||
    isCustomApexDomainHost(lower) ||
    hostname === "ryanmford.github.io" ||
    hostname === "localhost" ||
    hostname === "127.0.0.1"
  ) {
    return true;
  }
  if (hostname.endsWith(".run.app") && hostname.length > ".run.app".length) {
    const sub = hostname.slice(0, -".run.app".length);
    return (
      sub.startsWith("ais-dev-") ||
      sub.startsWith("ais-pre-") ||
      sub.startsWith("apw-") ||
      sub.includes("apexparkourworld")
    );
  }
  if (hostname.endsWith(".onrender.com") && hostname.length > ".onrender.com".length) {
    const sub = hostname.slice(0, -".onrender.com".length);
    return sub.startsWith("apw-") || sub.includes("apexparkourworld");
  }
  return false;
}

export function resolveTrustedRequestOrigin(req: express.Request): string {
  const configured = process.env.APP_URL?.trim().replace(/\/+$/, "");
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured;
  }
  const fallbackHost = getConfiguredSiteHost();
  const forwardedRaw = (req.get("x-forwarded-host") || "").split(",")[0]?.trim() || "";
  const directHost = (req.get("host") || "").trim();

  let candidateHost: string;
  if (isCustomApexDomainHost(directHost)) {
    // Prefer a direct custom-domain Host unless X-Forwarded-Host is also an owned custom domain
    candidateHost = isCustomApexDomainHost(forwardedRaw) ? forwardedRaw : directHost;
  } else if (forwardedRaw) {
    // Never fall through to internal loopback Host when an explicit X-Forwarded-Host was rejected
    if (!isTrustedHost(forwardedRaw)) {
      return `https://${fallbackHost}`;
    }
    candidateHost = forwardedRaw;
  } else {
    candidateHost = directHost;
  }

  if (!candidateHost || !isTrustedHost(candidateHost)) {
    return `https://${fallbackHost}`;
  }
  const hostname = candidateHost.toLowerCase().split(":")[0];
  const isLoopback = hostname === "localhost" || hostname === "127.0.0.1";
  const proto = isLoopback ? (req.protocol === "https" ? "https" : "http") : "https";
  return `${proto}://${candidateHost}`;
}

interface DynamicMeta {
  title: string;
  ogTitle?: string;
  description: string;
  imagePath: string;
  imageAlt: string;
  canonicalPath: string;
  notFound?: boolean;
  athlete?: Athlete;
  section?: "player" | "setter" | "coach";
  spot?: SpotRecord;
}

export function getDynamicMeta(
  pathname: string,
  cache: SnapshotCacheEntry | null,
  query?: { spot?: string; setter?: string },
): DynamicMeta {
  const cleanPath = pathname.replace(/\/+$/, "") || "/";
  const neutralNotFoundOgTitle = "APEX PARKOUR WORLD";
  const neutralNotFoundDescription =
    "Track level-up progressions across Speed, Skill, and Free, Foundations video proofs, and Coaching Certifications on the public record.";
  const notFoundMeta: DynamicMeta = {
    title: "Page Not Found | APEX PARKOUR WORLD",
    ogTitle: neutralNotFoundOgTitle,
    description: neutralNotFoundDescription,
    imagePath: `/api/og.png?v=${OG_IMAGE_CACHE_BUST}`,
    imageAlt: "APEX PARKOUR WORLD public progression record",
    canonicalPath: "/",
    notFound: true,
  };

  if (!isKnownAppRoute(cleanPath)) {
    return notFoundMeta;
  }

  const coldRouteOg = (() => {
    if (cleanPath === "/submit") {
      return {
        imagePath: `/api/og.png?view=submit&v=${OG_IMAGE_CACHE_BUST}`,
        imageAlt: "Verify Your Progress — APEX PARKOUR WORLD",
      };
    }
    if (cleanPath === "/map" || /^\/map\/[^/?#]+$/i.test(cleanPath)) {
      return {
        imagePath: `/api/og.png?view=map&v=${OG_IMAGE_CACHE_BUST}`,
        imageAlt: "APEX PARKOUR WORLD Global Spot Map",
      };
    }
    if (cleanPath === "/setters" || /^\/setters\/[^/?#]+$/i.test(cleanPath)) {
      return {
        imagePath: `/api/og.png?view=setters&v=${OG_IMAGE_CACHE_BUST}`,
        imageAlt: "APEX PARKOUR WORLD Setters Leaderboard",
      };
    }
    if (cleanPath === "/coaches" || /^\/coaches\/[^/?#]+$/i.test(cleanPath)) {
      return {
        imagePath: `/api/og.png?view=coaches&v=${OG_IMAGE_CACHE_BUST}`,
        imageAlt: "APEX PARKOUR WORLD Coaches Leaderboard",
      };
    }
    if (cleanPath === "/hof") {
      return {
        imagePath: `/api/og.png?view=hof&v=${OG_IMAGE_CACHE_BUST}`,
        imageAlt: "APEX PARKOUR WORLD Hall of Fame",
      };
    }
    if (
      cleanPath === "/players" ||
      cleanPath === "/stats" ||
      /^\/players\/[^/?#]+$/i.test(cleanPath)
    ) {
      return {
        imagePath: `/api/og.png?view=players&v=${OG_IMAGE_CACHE_BUST}`,
        imageAlt: "APEX PARKOUR WORLD Players Leaderboard",
      };
    }
    return {
      imagePath: `/api/og.png?v=${OG_IMAGE_CACHE_BUST}`,
      imageAlt: "APEX PARKOUR WORLD public progression record",
    };
  })();

  const defaultMeta: DynamicMeta = {
    title: getStaticRouteTitle(cleanPath),
    ogTitle: getStaticRouteOgTitle(cleanPath),
    description:
      cleanPath === "/submit"
        ? "Submit public video proof for Speed, Skill, Free, Foundations, and Coaching verification, or set a verified parkour spot on APEX PARKOUR WORLD."
        : "Track level-up progressions across Speed, Skill, and Free, Foundations video proofs, and Coaching Certifications on the public record.",
    imagePath: coldRouteOg.imagePath,
    imageAlt: coldRouteOg.imageAlt,
    canonicalPath:
      cleanPath === "/home" ? "/" : cleanPath === "/stats" ? "/players" : cleanPath,
  };

  if (!cache) return defaultMeta;

  const match = cleanPath.match(/^\/(players|setters|coaches)\/([^/?#]+)$/i);
  if (!match) {
    if (cleanPath === "/map" || /^\/map\/[^/?#]+$/i.test(cleanPath)) {
      const mapSlugMatch = cleanPath.match(/^\/map\/([^/?#]+)$/i);
      const decodedPathSpot = mapSlugMatch ? safeDecodeRouteSegment(mapSlugMatch[1]) : null;
      if (mapSlugMatch && decodedPathSpot === null) {
        return {
          title: "Spot Not Found | APEX PARKOUR WORLD",
          ogTitle: neutralNotFoundOgTitle,
          description: neutralNotFoundDescription,
          imagePath: `/api/og.png?view=map&v=${OG_IMAGE_CACHE_BUST}`,
          imageAlt: "APEX PARKOUR WORLD Global Spot Map",
          canonicalPath: "/map",
          notFound: true,
        };
      }
      const rawSpot = decodedPathSpot
        ? decodedPathSpot.toLowerCase()
        : typeof query?.spot === "string"
          ? query.spot.trim().toLowerCase()
          : "";
      if (rawSpot) {
        const spot = resolveSpotLookup(rawSpot, cache.data.spots, cache.bySpotId);
        if (spot) {
          const trackLabel = spot.track === "speed" ? "Speed Course" : "Skill Challenge";
          const pureSpotTitle = `${spot.name} (${trackLabel})`;
          return {
            title: `${pureSpotTitle} | APEX PARKOUR WORLD`,
            ogTitle: pureSpotTitle,
            description: describeSpot(spot),
            imagePath: `/api/og.png?spot=${encodeURIComponent(spot.id)}&v=${OG_IMAGE_CACHE_BUST}`,
            imageAlt: `${spot.name} — APEX PARKOUR WORLD Spot Map`,
            canonicalPath: `/map/${encodeURIComponent(spot.slug)}`,
            spot,
          };
        }
        if (mapSlugMatch) {
          return {
            title: "Spot Not Found | APEX PARKOUR WORLD",
            ogTitle: neutralNotFoundOgTitle,
            description: neutralNotFoundDescription,
            imagePath: `/api/og.png?view=map&v=${OG_IMAGE_CACHE_BUST}`,
            imageAlt: "APEX PARKOUR WORLD Global Spot Map",
            canonicalPath: "/map",
            notFound: true,
          };
        }
      }
      const rawSetter = typeof query?.setter === "string" ? query.setter.trim() : "";
      if (rawSetter) {
        const setter = resolveAthleteLookup(rawSetter, cache.data.allAthletes, cache.bySlug);
        if (setter?.setterStats && setter.setterStats.totalSets > 0) {
          return {
            title: `Spots set by ${setter.name} | APEX PARKOUR WORLD`,
            ogTitle: `Spots set by ${setter.name}`,
            description: `Explore ${setter.setterStats.totalSets} verified Speed and Skill spots set by ${setter.name} across ${setter.setterStats.uniqueCities} cities on APEX PARKOUR WORLD.`,
            imagePath: `/api/og.png?slug=${encodeURIComponent(setter.slug)}&type=setter&v=${OG_IMAGE_CACHE_BUST}`,
            imageAlt: `Spots set by ${setter.name} — APEX PARKOUR WORLD`,
            canonicalPath: `/map?setter=${encodeURIComponent(setter.slug)}`,
          };
        }
      }
      const mappedCount = cache.data.kpiStats.mappedSpots ?? cache.data.spots.length;
      return {
        title: getStaticRouteTitle("/map"),
        ogTitle: getStaticRouteOgTitle("/map"),
        description: `Explore ${mappedCount} mapped Speed courses and Skill challenges across ${cache.data.kpiStats.totalCountries} countries.`,
        imagePath: `/api/og.png?view=map&v=${OG_IMAGE_CACHE_BUST}`,
        imageAlt: "APEX PARKOUR WORLD Global Spot Map",
        canonicalPath: "/map",
      };
    }
    if (cleanPath === "/setters") {
      return {
        title: getStaticRouteTitle("/setters"),
        ogTitle: getStaticRouteOgTitle("/setters"),
        description: `${cache.data.setters.length} course setters who built ${cache.data.kpiStats.totalSpots} verified Speed and Skill spots on APEX PARKOUR WORLD.`,
        imagePath: `/api/og.png?view=setters&v=${OG_IMAGE_CACHE_BUST}`,
        imageAlt: "APEX PARKOUR WORLD Setters Leaderboard",
        canonicalPath: "/setters",
      };
    }
    if (cleanPath === "/coaches") {
      return {
        title: getStaticRouteTitle("/coaches"),
        ogTitle: getStaticRouteOgTitle("/coaches"),
        description: `${cache.data.coaches.length} coaches tracking L1, Strength, Speed, and L2 certification progress on APEX PARKOUR WORLD.`,
        imagePath: `/api/og.png?view=coaches&v=${OG_IMAGE_CACHE_BUST}`,
        imageAlt: "APEX PARKOUR WORLD Coaches Leaderboard",
        canonicalPath: "/coaches",
      };
    }
    if (cleanPath === "/hof") {
      return {
        title: getStaticRouteTitle("/hof"),
        ogTitle: getStaticRouteOgTitle("/hof"),
        description: `All-time cross-discipline progression records across ${cache.data.kpiStats.totalPlayers} players and ${cache.data.kpiStats.totalCountries} countries.`,
        imagePath: `/api/og.png?view=hof&v=${OG_IMAGE_CACHE_BUST}`,
        imageAlt: "APEX PARKOUR WORLD Hall of Fame",
        canonicalPath: "/hof",
      };
    }
    if (cleanPath === "/players" || cleanPath === "/stats") {
      return {
        title: getStaticRouteTitle("/players"),
        ogTitle: getStaticRouteOgTitle("/players"),
        description: `${cache.data.kpiStats.totalPlayers} players across ${cache.data.kpiStats.totalCountries} countries on the APEX PARKOUR WORLD public record.`,
        imagePath: `/api/og.png?view=players&v=${OG_IMAGE_CACHE_BUST}`,
        imageAlt: "APEX PARKOUR WORLD Players Leaderboard",
        canonicalPath: "/players",
      };
    }
    if (cleanPath === "/submit") {
      return {
        title: getStaticRouteTitle("/submit"),
        ogTitle: getStaticRouteOgTitle("/submit"),
        description:
          "Submit public video proof for Speed, Skill, Free, Foundations, and Coaching verification, or set a verified parkour spot on APEX PARKOUR WORLD.",
        imagePath: `/api/og.png?view=submit&v=${OG_IMAGE_CACHE_BUST}`,
        imageAlt: "Verify Your Progress — APEX PARKOUR WORLD",
        canonicalPath: "/submit",
      };
    }
    if (cleanPath === "/" || cleanPath === "/home") {
      return defaultMeta;
    }
    return notFoundMeta;
  }

  const rawSection = match[1].toLowerCase();
  const section: "player" | "setter" | "coach" =
    rawSection === "coaches" ? "coach" : rawSection === "setters" ? "setter" : "player";
  const canonicalSection =
    section === "coach" ? "coaches" : section === "setter" ? "setters" : "players";
  const decodedSlug = safeDecodeRouteSegment(match[2]);
  const athlete = decodedSlug
    ? resolveAthleteLookup(decodedSlug, cache.data.allAthletes, cache.bySlug)
    : null;
  if (!athlete) {
    return {
      title: "Record Not Found | APEX PARKOUR WORLD",
      ogTitle: neutralNotFoundOgTitle,
      description: neutralNotFoundDescription,
      imagePath: `/api/og.png?v=${OG_IMAGE_CACHE_BUST}`,
      imageAlt: "APEX PARKOUR WORLD public progression record",
      canonicalPath: `/${canonicalSection}`,
      notFound: true,
    };
  }

  return {
    title: `${athlete.name} | APEX PARKOUR WORLD`,
    ogTitle: athlete.name,
    description: describeAthlete(athlete),
    imagePath: `/api/og.png?slug=${encodeURIComponent(athlete.slug)}&type=${section}&v=${OG_IMAGE_CACHE_BUST}`,
    imageAlt: `${athlete.name} — APEX PARKOUR WORLD Public Record`,
    canonicalPath: `/${canonicalSection}/${athlete.slug}`,
    athlete,
    section,
  };
}

function renderHtmlWithMeta(
  template: string,
  meta: DynamicMeta,
  origin: string,
  kpiStats?: Partial<KpiStats> | null,
): string {
  const imageUrl = origin ? `${origin}${meta.imagePath}` : meta.imagePath;
  const resolvedCanonical = origin ? `${origin}${meta.canonicalPath}` : meta.canonicalPath;
  const canonicalUrl = meta.notFound ? undefined : resolvedCanonical;
  const jsonLd =
    meta.notFound
      ? undefined
      : meta.athlete && meta.section
        ? buildAthleteJsonLd(meta.athlete, resolvedCanonical, imageUrl, meta.section)
        : meta.spot
          ? buildSpotJsonLd(meta.spot, resolvedCanonical, imageUrl)
          : buildDefaultWebApplicationJsonLd(resolvedCanonical, kpiStats);

  let html = injectMetaTags(template, {
    title: meta.title,
    ogTitle: meta.ogTitle,
    description: meta.description,
    imageUrl,
    imageAlt: meta.imageAlt,
    canonicalUrl,
    jsonLd,
    stripJsonLd: Boolean(meta.notFound),
  });
  if (meta.notFound && !html.includes('name="robots"')) {
    html = html.replace(
      "</head>",
      () => '    <meta name="robots" content="noindex, nofollow" />\n  </head>',
    );
  }
  return html;
}

const SOCIAL_OR_SEARCH_CRAWLER_RE =
  /Twitterbot|facebookexternalhit|Facebot|Slackbot|Discordbot|WhatsApp|LinkedInBot|TelegramBot|Applebot|Googlebot|bingbot|DuckDuckBot|Baiduspider|YandexBot|Pinterest|Embedly|Quora Link Preview|redditbot|vkShare|Iframely/i;

function isSocialOrSearchCrawler(userAgent?: string | string[]): boolean {
  const ua = Array.isArray(userAgent) ? userAgent.join(" ") : String(userAgent || "");
  return SOCIAL_OR_SEARCH_CRAWLER_RE.test(ua);
}

async function getSnapshotWithShortWait(timeoutMs = 2000): Promise<SnapshotCacheEntry | null> {
  if (snapshotCache) return snapshotCache;
  if (timeoutMs <= 0) {
    void getSnapshot().catch(() => null);
    return null;
  }
  try {
    return await Promise.race([
      getSnapshot(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
    ]);
  } catch {
    return null;
  }
}

export interface CreateAppOptions {
  /** Override NODE_ENV === "production" behavior (e.g., in HTTP integration tests). */
  isProd?: boolean;
  /** Disable Vite dev middleware when testing Express routes directly. Defaults to !isProd. */
  enableVite?: boolean;
  /** Override dist directory path for static serving / index.html lookup. */
  distPath?: string;
  /** Provide an explicit HTML template string (bypasses reading dist/index.html from disk). */
  htmlTemplate?: string;
  /** Seed an in-memory snapshot immediately without hitting upstream Google Sheets. */
  initialState?: ComputedAPWState | null;
}

export function resetServerCachesForTests(): void {
  snapshotCache = null;
  inflightSnapshot = null;
  inflightSnapshotForcesMembers = false;
  inflightFullPayload = null;
  ogCacheEtag = "";
  ogPngCache.clear();
  inflightOgPng.clear();
  athleteCacheEtag = "";
  athletePayloadCache.clear();
  memberTabCacheMap.clear();
  lastGoodCoreCsvs.clear();
  degradedSnapshotFallbacks = 0;
  lastDegradedReason = null;
  lastDegradedAt = null;
}

export async function createApp(options: CreateAppOptions = {}) {
  const app = express();
  const httpServer = http.createServer(app);
  // Outlive 60s Cloud Run / Google Frontend / ALB idle proxy timeouts to prevent 502 socket races
  httpServer.keepAliveTimeout = 65_000;
  httpServer.headersTimeout = 66_000;
  const isProd = options.isProd ?? process.env.NODE_ENV === "production";
  const enableVite = options.enableVite ?? !isProd;
  const { ogRateLimit, refreshRateLimit } = createRateLimiters();

  if (options.initialState !== undefined) {
    if (options.initialState === null) {
      snapshotCache = null;
    } else {
      snapshotCache = await buildSnapshotCacheEntryFromState(options.initialState, "seeded");
    }
  }

  const distPath = options.distPath ?? path.resolve(process.cwd(), "dist");
  const prodIndexPath = path.join(distPath, "index.html");
  let prodIndexTemplate = options.htmlTemplate ?? "";
  if (isProd && !prodIndexTemplate) {
    // Synchronously prime dist/index.html when already built on disk so cold request #1
    // always receives inline script SHA-256 CSP hashes, falling back cleanly if dist/ is still building.
    try {
      prodIndexTemplate = fsSync.readFileSync(prodIndexPath, "utf-8");
    } catch {
      prodIndexTemplate = "";
    }
  }
  let prodScriptHashes: string[] = prodIndexTemplate
    ? extractInlineScriptHashes(prodIndexTemplate)
    : [];
  let cspHeader = buildCspPolicy({
    isProd,
    inlineScriptHashes: prodScriptHashes,
    includeFrameAncestors: false,
  });
  let frameLockedCspHeader = buildCspPolicy({
    isProd,
    inlineScriptHashes: prodScriptHashes,
    includeFrameAncestors: true,
  });
  let inflightProdIndexRead: Promise<string | null> | null = null;

  async function ensureProductionIndexHtml(): Promise<string | null> {
    if (prodIndexTemplate) return prodIndexTemplate;
    if (inflightProdIndexRead) return inflightProdIndexRead;
    inflightProdIndexRead = fs
      .readFile(prodIndexPath, "utf-8")
      .then((html) => {
        prodIndexTemplate = html;
        prodScriptHashes = extractInlineScriptHashes(html);
        cspHeader = buildCspPolicy({
          isProd,
          inlineScriptHashes: prodScriptHashes,
          includeFrameAncestors: false,
        });
        frameLockedCspHeader = buildCspPolicy({
          isProd,
          inlineScriptHashes: prodScriptHashes,
          includeFrameAncestors: true,
        });
        return html;
      })
      .catch((err) => {
        console.warn("Production dist/index.html not ready yet:", (err as Error)?.message || err);
        return null;
      })
      .finally(() => {
        inflightProdIndexRead = null;
      });
    return inflightProdIndexRead;
  }

  if (isProd && !prodIndexTemplate) {
    // Non-blocking warm read: never crash server boot before httpServer.listen if dist/ is still building
    void ensureProductionIndexHtml();
  }

  const SERVICE_UNAVAILABLE_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="robots" content="noindex, nofollow" />
    <title>Starting Up | APEX PARKOUR WORLD</title>
  </head>
  <body style="margin:0;background:#030303;color:#f4f4f5;font-family:system-ui,-apple-system,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px;text-align:center;">
    <div>
      <h1 style="font-size:18px;letter-spacing:0.12em;margin:0 0 8px;">APEX PARKOUR WORLD</h1>
      <p style="font-size:14px;color:#a1a1aa;margin:0;">Build artifacts are warming up. Refresh in a few seconds.</p>
    </div>
  </body>
</html>`;

  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader(
      "Permissions-Policy",
      "camera=(), microphone=(), payment=(), usb=(), geolocation=(self)",
    );
    const enforceFrameLock =
      isProd &&
      shouldIncludeFrameAncestorsForHost(
        req.headers.host,
        req.headers["x-forwarded-host"],
      );
    res.setHeader("Content-Security-Policy", enforceFrameLock ? frameLockedCspHeader : cspHeader);
    const forwardedProto = String(req.headers["x-forwarded-proto"] || "")
      .split(",")[0]
      ?.trim()
      .toLowerCase();
    if (isProd && (req.secure || forwardedProto === "https")) {
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    next();
  });

  app.get("/api/snapshot", async (req, res, next) => {
    const forceRefresh = req.query.refresh === "1" || req.query.refresh === "true";
    if (forceRefresh) {
      return refreshRateLimit(req, res, next);
    }
    return next();
  }, async (req, res) => {
    try {
      const forceRefresh = req.query.refresh === "1" || req.query.refresh === "true";
      const isAdminForce = forceRefresh && hasValidAdminRefreshToken(req);
      const wantFull = req.query.full === "1" || req.query.full === "true";
      const entry = await getSnapshot(forceRefresh, isAdminForce, isAdminForce);
      const bundle = wantFull ? await getFullSnapshotPayload(entry) : entry.directory;
      res.setHeader("ETag", bundle.etag);
      res.setHeader("Cache-Control", forceRefresh ? "no-store" : "no-cache");
      if (!forceRefresh && req.headers["if-none-match"] === bundle.etag) {
        return res.status(304).end();
      }
      return await sendCompressedJson(req, res, bundle.raw, bundle.gzip, bundle.brotli);
    } catch (err) {
      console.error("Snapshot error:", err);
      return res.status(502).json({ error: "Unable to aggregate live sheet snapshot" });
    }
  });

  // Single-athlete deep-link & lazy-hydration endpoint (O(1) lookup + async LRU compression)
  const hasUnsafeSlugChars = (s: string): boolean => {
    for (let i = 0; i < s.length; i++) {
      const code = s.charCodeAt(i);
      if (code <= 0x1f || code === 0x7f || code === 0x2f || code === 0x5c) {
        return true;
      }
    }
    return false;
  };

  app.get("/api/athletes/:slug", async (req, res, next) => {
    const forceRefresh = req.query.refresh === "1" || req.query.refresh === "true";
    if (forceRefresh) {
      return refreshRateLimit(req, res, next);
    }
    return next();
  }, async (req, res) => {
    try {
      const rawParam = typeof req.params.slug === "string" ? req.params.slug : "";
      const decodedSlug = safeDecodeRouteSegment(rawParam);
      if (
        !decodedSlug ||
        decodedSlug.length > 160 ||
        hasUnsafeSlugChars(decodedSlug) ||
        !createFoldedSlug(decodedSlug)
      ) {
        return res.status(400).json({ error: "Invalid athlete slug" });
      }
      const forceRefresh = req.query.refresh === "1" || req.query.refresh === "true";
      const isAdminForce = forceRefresh && hasValidAdminRefreshToken(req);
      const entry = await getSnapshot(forceRefresh, isAdminForce, isAdminForce);
      const athlete = resolveAthleteLookup(decodedSlug, entry.data.allAthletes, entry.bySlug);
      if (!athlete) {
        return res.status(404).json({ error: "Athlete not found" });
      }
      const snapshotVersion = entry.directory.etag;
      const athleteEtag = `"ath-${snapshotVersion.replace(/"/g, "")}-${athlete.slug}"`;
      res.setHeader("ETag", athleteEtag);
      res.setHeader("Cache-Control", forceRefresh ? "no-store" : "no-cache");
      if (!forceRefresh && req.headers["if-none-match"] === athleteEtag) {
        return res.status(304).end();
      }
      const cached = await getCachedAthletePayload(
        athlete,
        entry.data.generatedAt,
        snapshotVersion,
      );
      return await sendCompressedJson(req, res, cached.raw, cached.gzip, cached.brotli);
    } catch (err) {
      console.error("Athlete lookup error:", err);
      return res.status(502).json({ error: "Unable to load athlete record" });
    }
  });

  // Dynamic 1200x630 OpenGraph PNG social share cards (strict canonical params + rate limit)
  const ALLOWED_OG_QUERY_KEYS = new Set(["slug", "spot", "type", "view", "v"]);
  const VALID_OG_VIEWS = new Set<GlobalOgView>([
    "home",
    "players",
    "setters",
    "coaches",
    "map",
    "hof",
    "submit",
  ]);
  const sendOgNotFound = (res: express.Response, message = "OpenGraph card not found") => {
    res.setHeader("Cache-Control", "no-store, max-age=0");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    return res.status(404).json({ error: message });
  };

  app.get("/api/og.png", ogRateLimit, async (req, res) => {
    try {
      for (const [key, val] of Object.entries(req.query)) {
        if (!ALLOWED_OG_QUERY_KEYS.has(key) || typeof val !== "string") {
          return sendOgNotFound(res, "Invalid OpenGraph query parameter");
        }
      }

      const hasSlugParam = req.query.slug !== undefined;
      const hasSpotParam = req.query.spot !== undefined;
      if (hasSlugParam && hasSpotParam) {
        return sendOgNotFound(res, "Ambiguous OpenGraph entity parameters");
      }

      const rawSlug = hasSlugParam ? String(req.query.slug).trim() : "";
      const safeSlug =
        rawSlug.length > 0 &&
        rawSlug.length <= 160 &&
        !hasUnsafeSlugChars(rawSlug) &&
        Boolean(createFoldedSlug(rawSlug))
          ? rawSlug
          : "";
      if (hasSlugParam && !safeSlug) {
        return sendOgNotFound(res, "Invalid athlete OpenGraph slug");
      }

      const rawSpot = hasSpotParam ? String(req.query.spot).trim() : "";
      const safeSpot =
        rawSpot.length > 0 &&
        rawSpot.length <= 200 &&
        !hasUnsafeSlugChars(rawSpot) &&
        Boolean(createFoldedSlug(rawSpot))
          ? rawSpot
          : "";
      if (hasSpotParam && !safeSpot) {
        return sendOgNotFound(res, "Invalid spot OpenGraph slug");
      }

      const hasTypeParam = req.query.type !== undefined;
      const rawType = hasTypeParam ? String(req.query.type).trim().toLowerCase() : "player";
      if (hasTypeParam && rawType !== "player" && rawType !== "setter" && rawType !== "coach") {
        return sendOgNotFound(res, "Invalid OpenGraph profile type");
      }
      const preferredType: "player" | "setter" | "coach" =
        rawType === "coach" ? "coach" : rawType === "setter" ? "setter" : "player";

      const hasViewParam = req.query.view !== undefined;
      const rawView = hasViewParam ? String(req.query.view).trim().toLowerCase() : "home";
      if (hasViewParam && !VALID_OG_VIEWS.has(rawView as GlobalOgView)) {
        return sendOgNotFound(res, "Invalid OpenGraph view");
      }
      if (hasViewParam && (hasSlugParam || hasSpotParam)) {
        return sendOgNotFound(res, "Ambiguous OpenGraph view and entity parameters");
      }
      const safeView = rawView as GlobalOgView;

      const [
        cache,
        {
          buildAthleteOgSvg,
          buildEntityBackdropLookup,
          buildGlobalOgSvg,
          buildSpotOgSvg,
          fetchMapboxSpotBackdropDataUri,
          fetchTwemojiFlagDataUri,
          renderSvgToPng,
        },
      ] = await Promise.all([getSnapshotWithShortWait(4000), loadOgModule()]);
      const siteHost = CANONICAL_SITE_HOST;

      if (!cache) {
        if (hasSlugParam || hasSpotParam) {
          res.setHeader("Cache-Control", "no-store, max-age=0");
          res.setHeader("Retry-After", "3");
          return res.status(503).json({ error: "Public record warming up" });
        }
        const png = renderSvgToPng(buildGlobalOgSvg(null, safeView, siteHost));
        res.setHeader("Cache-Control", "no-store, max-age=0");
        res.setHeader("Content-Type", "image/png");
        res.setHeader("Content-Length", String(png.length));
        return res.send(png);
      }

      const currentEtag = cache.directory.etag;
      const spot = safeSpot ? resolveSpotLookup(safeSpot, cache.data.spots, cache.bySpotId) : null;
      if (hasSpotParam && !spot) {
        return sendOgNotFound(res, "Spot not found");
      }
      const athlete =
        !spot && safeSlug
          ? resolveAthleteLookup(safeSlug, cache.data.allAthletes, cache.bySlug)
          : null;
      if (hasSlugParam && !athlete) {
        return sendOgNotFound(res, "Athlete not found");
      }

      const cacheKey = spot
        ? `spot:${spot.id}`
        : athlete
          ? `ath:${athlete.slug}:${preferredType}`
          : `view:${safeView}`;

      const png = await getCachedOgPngAsync(cacheKey, currentEtag, async () => {
        if (spot) {
          const [backdropDataUri, flagDataUri] = await Promise.all([
            fetchMapboxSpotBackdropDataUri(spot, { cacheDir: OG_BACKDROP_CACHE_DIR }),
            fetchTwemojiFlagDataUri(spot.flag, { cacheDir: OG_FLAG_CACHE_DIR }),
          ]);
          const clearerCount = cache.spotClearerCounts.get(spot.id) ?? 0;
          return renderSvgToPng(
            buildSpotOgSvg(spot, siteHost, { backdropDataUri, flagDataUri, clearerCount }),
          );
        }
        if (athlete) {
          if (!cache.entityBackdrops) {
            cache.entityBackdrops = buildEntityBackdropLookup(cache.data);
          }
          const refSpot =
            preferredType === "setter"
              ? cache.entityBackdrops.bySetterSlug.get(athlete.slug) ??
                cache.entityBackdrops.byPlayerSlug.get(athlete.slug)
              : preferredType === "player"
                ? cache.entityBackdrops.byPlayerSlug.get(athlete.slug)
                : undefined;
          const [flagDataUri, backdropDataUri] = await Promise.all([
            fetchTwemojiFlagDataUri(athlete.flag, { cacheDir: OG_FLAG_CACHE_DIR }),
            refSpot
              ? fetchMapboxSpotBackdropDataUri(refSpot, { cacheDir: OG_BACKDROP_CACHE_DIR })
              : Promise.resolve(null),
          ]);
          return renderSvgToPng(
            buildAthleteOgSvg(athlete, preferredType, siteHost, { flagDataUri, backdropDataUri }),
          );
        }
        return renderSvgToPng(buildGlobalOgSvg(cache.data, safeView, siteHost));
      });

      const ogEtag = `"og-${OG_IMAGE_CACHE_BUST}-${currentEtag.replace(/"/g, "")}-${cacheKey}"`;
      res.setHeader("ETag", ogEtag);
      res.setHeader("Cache-Control", "public, max-age=300, stale-while-revalidate=3600");
      if (req.headers["if-none-match"] === ogEtag) {
        return res.status(304).end();
      }
      res.setHeader("Content-Type", "image/png");
      res.setHeader("Content-Length", String(png.length));
      return res.send(png);
    } catch (err) {
      console.error("OG PNG generation error:", err);
      return res.status(500).json({ error: "Unable to render OpenGraph image" });
    }
  });

  app.get("/api/health", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const isAdminCaller = hasValidAdminRefreshToken(req);
    return res.status(200).json({
      ok: true,
      warmed: Boolean(snapshotCache),
      uptimeSec: Math.floor((Date.now() - serverStartedAt) / 1000),
      fetchedAt: snapshotCache?.fetchedAt ?? null,
      etag: snapshotCache?.directory.etag ?? null,
      athletes: snapshotCache?.data.allAthletes.length ?? 0,
      players: snapshotCache?.data.kpiStats.totalPlayers ?? 0,
      setters: snapshotCache?.data.kpiStats.totalSetters ?? snapshotCache?.data.setters.length ?? 0,
      coaches: snapshotCache?.data.kpiStats.totalCoaches ?? 0,
      countries: snapshotCache?.data.kpiStats.totalCountries ?? 0,
      spots: snapshotCache?.data.spots.length ?? 0,
      runs: snapshotCache?.data.kpiStats.totalRuns ?? 0,
      clips: snapshotCache?.data.kpiStats.totalClips ?? 0,
      degraded: Boolean(lastDegradedReason),
      degradedFallbacks: degradedSnapshotFallbacks,
      ...(isAdminCaller ? { lastDegradedReason } : {}),
      lastDegradedAt,
      ogCache: {
        entries: ogPngCache.size,
        bytes: ogPngCache.bytes,
        hits: ogPngCache.hits,
        misses: ogPngCache.misses,
      },
      athleteCache: {
        entries: athletePayloadCache.size,
        bytes: athletePayloadCache.bytes,
        hits: athletePayloadCache.hits,
        misses: athletePayloadCache.misses,
      },
    });
  });

  app.all("/api/*", (_req, res) => {
    return res.status(404).json({ error: "API route not found" });
  });

  // Canonicalize legacy /home path to / with a permanent HTTP 301 redirect (query preserved safely)
  app.get(["/home", "/home/"], (req, res) => {
    let search = "";
    try {
      search = new URL(req.originalUrl, "http://localhost").search;
    } catch {
      // Keep empty search string if URL parsing fails
    }
    return res.redirect(301, `/${search}`);
  });

  // Cross-app parity redirect: /stats (Apex Speed Run route) -> /players
  app.get(["/stats", "/stats/"], (req, res) => {
    let search = "";
    try {
      search = new URL(req.originalUrl, "http://localhost").search;
    } catch {
      // Keep empty search string if URL parsing fails
    }
    return res.redirect(301, `/players${search}`);
  });

  app.get("/robots.txt", (req, res) => {
    const origin = resolveTrustedRequestOrigin(req);
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=3600");
    return res.status(200).send(buildRobotsTxt(origin));
  });

  app.get("/sitemap.xml", async (req, res) => {
    const origin = resolveTrustedRequestOrigin(req);
    const cache = await getSnapshotWithShortWait(2000);
    const urls: string[] = [
      `${origin}/`,
      `${origin}/map`,
      `${origin}/players`,
      `${origin}/setters`,
      `${origin}/coaches`,
      `${origin}/hof`,
      `${origin}/submit`,
    ];
    if (cache) {
      for (const athlete of cache.data.allAthletes) {
        if (athlete.totalRuns > 0 || (!athlete.coaching && !athlete.setterStats)) {
          urls.push(`${origin}/players/${athlete.slug}`);
        }
        if (athlete.setterStats && athlete.setterStats.totalSets > 0) {
          urls.push(`${origin}/setters/${athlete.slug}`);
        }
        if (athlete.coaching) {
          urls.push(`${origin}/coaches/${athlete.slug}`);
        }
      }
      for (const spot of cache.data.spots) {
        urls.push(`${origin}/map/${spot.slug}`);
      }
    }
    const xml = buildSitemapXml(urls, deriveSnapshotLastmod(cache?.data));
    res.setHeader("Cache-Control", "public, max-age=300, stale-while-revalidate=3600");
    return await sendCompressedBody(
      req,
      res,
      "application/xml; charset=utf-8",
      Buffer.from(xml, "utf-8"),
    );
  });

  if (enableVite) {
    const disableHmr = process.env.DISABLE_HMR === "true";
    const vitePromise = import("vite").then(({ createServer: createViteServer }) =>
      createViteServer({
        server: {
          middlewareMode: true,
          hmr: disableHmr ? false : { server: httpServer },
          ...(disableHmr ? { ws: false as const } : {}),
        },
        appType: "custom",
      }),
    );

    app.use((req, res, next) => {
      vitePromise.then((vite) => vite.middlewares(req, res, next)).catch(next);
    });

    app.get("*", async (req, res, next) => {
      let viteInstance: Awaited<typeof vitePromise> | null = null;
      try {
        viteInstance = await vitePromise;
        const url = req.originalUrl;
        let template = await fs.readFile(path.resolve(process.cwd(), "index.html"), "utf-8");
        template = await viteInstance.transformIndexHtml(url, template);
        const isDeepProfile = /^\/(players|setters|coaches)\/[^/]+\/?$/i.test(req.path);
        const spotQuery = typeof req.query.spot === "string" ? req.query.spot : undefined;
        const setterQuery = typeof req.query.setter === "string" ? req.query.setter : undefined;
        const isDeepMap =
          /^\/map\/[^/]+\/?$/i.test(req.path) ||
          (req.path.startsWith("/map") && Boolean(spotQuery || setterQuery));
        const coldWaitMs = isSocialOrSearchCrawler(req.headers["user-agent"]) ? 1800 : 0;
        const cache =
          isDeepProfile || isDeepMap ? await getSnapshotWithShortWait(coldWaitMs) : snapshotCache;
        const meta = getDynamicMeta(req.path, cache, { spot: spotQuery, setter: setterQuery });
        const html = renderHtmlWithMeta(
          template,
          meta,
          resolveTrustedRequestOrigin(req),
          cache?.data.kpiStats,
        );
        res
          .status(meta.notFound ? 404 : 200)
          .set({ "Content-Type": "text/html; charset=utf-8" })
          .end(html);
      } catch (e) {
        viteInstance?.ssrFixStacktrace(e as Error);
        next(e);
      }
    });
  } else {
    app.use(createCompressedStaticMiddleware(distPath));
    app.use(
      express.static(distPath, {
        index: false,
        setHeaders: (res, filePath) => {
          const normalized = filePath.replace(/\\/g, "/");
          if (
            normalized.endsWith("/sw.js") ||
            normalized.endsWith("/registerSW.js") ||
            normalized.endsWith("/manifest.webmanifest")
          ) {
            res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
          } else if (normalized.includes("/assets/") || normalized.includes("/fonts/")) {
            res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          } else {
            res.setHeader("Cache-Control", "public, max-age=3600");
          }
        },
      }),
    );

    const MAX_HTML_CACHE = 256;
    const MAX_HTML_CACHE_BYTES = 16 * 1024 * 1024;
    const htmlCache = new ByteBoundedLru<{ status: number; payload: CompressedPayload }>(
      MAX_HTML_CACHE,
      MAX_HTML_CACHE_BYTES,
    );
    let htmlCacheEtag = "";

    app.get("*", async (req, res, next) => {
      try {
        const activeTemplate = await ensureProductionIndexHtml();
        if (!activeTemplate) {
          res.setHeader("Cache-Control", "no-store");
          res.setHeader("Retry-After", "5");
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          return res.status(503).send(SERVICE_UNAVAILABLE_HTML);
        }

        const isDeepProfile = /^\/(players|setters|coaches)\/[^/]+\/?$/i.test(req.path);
        const spotQuery = typeof req.query.spot === "string" ? req.query.spot : undefined;
        const setterQuery = typeof req.query.setter === "string" ? req.query.setter : undefined;
        const isDeepMap =
          /^\/map\/[^/]+\/?$/i.test(req.path) ||
          (req.path.startsWith("/map") && Boolean(spotQuery || setterQuery));
        const coldWaitMs = isSocialOrSearchCrawler(req.headers["user-agent"]) ? 1800 : 0;
        const cache =
          isDeepProfile || isDeepMap ? await getSnapshotWithShortWait(coldWaitMs) : snapshotCache;
        const activeEtag = cache?.directory.etag || "cold";
        if (activeEtag !== htmlCacheEtag) {
          htmlCache.clear();
          htmlCacheEtag = activeEtag;
        }

        const origin = resolveTrustedRequestOrigin(req);
        const htmlKey = `${origin}|${req.path}|${spotQuery || ""}|${setterQuery || ""}`;
        let cachedHtml = htmlCache.get(htmlKey);
        if (!cachedHtml) {
          const meta = getDynamicMeta(req.path, cache, { spot: spotQuery, setter: setterQuery });
          const html = renderHtmlWithMeta(activeTemplate, meta, origin, cache?.data.kpiStats);
          const status = meta.notFound ? 404 : 200;
          const payload = await compressPayload(html, "html-");
          cachedHtml = { status, payload };
          if (status === 200 && activeEtag !== "cold") {
            htmlCache.set(htmlKey, cachedHtml, compressedPayloadBytes(payload));
          }
        }

        if (cachedHtml.status === 200) {
          res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
          res.setHeader("ETag", cachedHtml.payload.etag);
          if (req.headers["if-none-match"] === cachedHtml.payload.etag) {
            return res.status(304).end();
          }
        } else {
          res.setHeader("Cache-Control", "no-store");
        }

        return await sendCompressedBody(
          req,
          res,
          "text/html; charset=utf-8",
          cachedHtml.payload.raw,
          cachedHtml.payload.gzip,
          cachedHtml.payload.brotli,
          cachedHtml.status,
        );
      } catch (e) {
        return next(e);
      }
    });
  }

  const seedSnapshot = async (state: ComputedAPWState | null) => {
    if (state === null) {
      snapshotCache = null;
      return;
    }
    snapshotCache = await buildSnapshotCacheEntryFromState(state, `seeded-${state.generatedAt}`);
  };

  return { app, httpServer, seedSnapshot };
}

export async function startServer() {
  const { httpServer } = await createApp();

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`APEX PARKOUR WORLD server listening on http://localhost:${PORT}`);
    // Pre-warm cache in background on boot
    getSnapshot().catch((err) => console.warn("Initial snapshot warm-up failed:", err));
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}; closing APEX PARKOUR WORLD server...`);
    httpServer.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
  return httpServer;
}

const isDirectServerExecution = (() => {
  if (process.env.VITEST) return false;
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return pathToFileURL(path.resolve(entry)).href === import.meta.url;
  } catch {
    return false;
  }
})();

if (isDirectServerExecution) {
  void startServer();
}
