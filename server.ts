import express from "express";
import http from "http";
import { createServer as createViteServer } from "vite";
import path from "path";
import fs from "fs/promises";
import crypto from "crypto";
import zlib from "zlib";
import { promisify } from "util";
import { serializeDirectorySnapshot, serializeSnapshot } from "./src/lib/apw-utils.ts";
import { computeAPWState } from "./src/lib/apw-compute.ts";
import { fetchAPWPayloads, type MemberTabCacheEntry } from "./src/lib/apw-sheets.ts";
import { describeAthlete, injectMetaTags } from "./src/lib/apw-meta.ts";
import {
  buildAthleteOgSvg,
  buildGlobalOgSvg,
  renderSvgToPng,
} from "./src/lib/apw-og.ts";
import type { Athlete, ComputedAPWState } from "./src/types.ts";

const gzipAsync = promisify(zlib.gzip);
const brotliAsync = promisify(zlib.brotliCompress);

const PORT = Number(process.env.PORT || 3000);
const CACHE_TTL_MS = 60 * 1000;
const MEMBER_TABS_TTL_MS = 10 * 60 * 1000;
const MIN_FORCE_REFRESH_MS = 30 * 1000;

const CRITICAL_CORE_FEEDS = new Set(["speedLiveFeed", "skillLiveFeed", "coaches"]);

interface CompressedPayload {
  raw: Buffer;
  gzip: Buffer;
  brotli: Buffer;
  etag: string;
}

interface SnapshotCacheEntry {
  data: ComputedAPWState;
  bySlug: Map<string, Athlete>;
  directory: CompressedPayload;
  full: CompressedPayload;
  rawPayloadHash: string;
  fetchedAt: number;
}

let snapshotCache: SnapshotCacheEntry | null = null;
let inflightSnapshot: Promise<SnapshotCacheEntry> | null = null;

const memberTabCacheMap = new Map<string, MemberTabCacheEntry>();

async function compressPayload(jsonStr: string, etagPrefix = ""): Promise<CompressedPayload> {
  const raw = Buffer.from(jsonStr, "utf-8");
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

async function sendCompressedJson(
  req: express.Request,
  res: express.Response,
  raw: Buffer,
  gzip?: Buffer,
  brotli?: Buffer,
) {
  const accept = String(req.headers["accept-encoding"] || "").toLowerCase();
  res.setHeader("Vary", "Accept-Encoding");
  res.setHeader("Content-Type", "application/json; charset=utf-8");

  if (accept.includes("br")) {
    const body =
      brotli ||
      (await brotliAsync(raw, {
        params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 },
      }));
    res.setHeader("Content-Encoding", "br");
    res.setHeader("Content-Length", String(body.length));
    return res.send(body);
  }
  if (accept.includes("gzip")) {
    const body = gzip || (await gzipAsync(raw, { level: 5 }));
    res.setHeader("Content-Encoding", "gzip");
    res.setHeader("Content-Length", String(body.length));
    return res.send(body);
  }
  res.setHeader("Content-Length", String(raw.length));
  return res.send(raw);
}

// Lightweight per-IP sliding-window rate limiter using Express's trusted `req.ip`
function createRateLimiter(maxRequests: number, windowMs: number) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const now = Date.now();
    const clientIp = req.ip || req.socket.remoteAddress || "unknown";

    if (buckets.size > 5000) {
      for (const [k, v] of buckets) {
        if (v.resetAt <= now) buckets.delete(k);
      }
    }

    const bucket = buckets.get(clientIp);
    if (!bucket || bucket.resetAt <= now) {
      buckets.set(clientIp, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (bucket.count >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      return res.status(429).json({ error: "Too many requests. Try again shortly." });
    }
    bucket.count += 1;
    return next();
  };
}

const ogRateLimit = createRateLimiter(60, 60 * 1000);
const refreshRateLimit = createRateLimiter(6, 60 * 1000);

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
  hash.update(payload.styleLiveFeedCsv || "");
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

async function buildFreshSnapshot(forceMemberRefresh = false): Promise<SnapshotCacheEntry> {
  const payload = await fetchAPWPayloads({
    timeoutMs: 12000,
    memberTimeoutMs: 8000,
    retries: 1,
    batchSize: 8,
    cachedMemberTabMap: memberTabCacheMap,
    memberTabTtlMs: MEMBER_TABS_TTL_MS,
    forceMemberRefresh,
  });

  const failedCritical = (payload.failedFeeds || []).filter((f) => CRITICAL_CORE_FEEDS.has(f));

  // Skip recomputation and 4x compression when upstream CSV bytes are completely unchanged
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
    const prevCoaches = snapshotCache.data.coaches.length;
    const nextCoaches = data.coaches.length;

    const degraded =
      failedCritical.length > 0 ||
      nextCount === 0 ||
      (prevCount >= 10 && nextCount < Math.floor(prevCount * 0.5)) ||
      (prevRuns >= 20 && nextRuns < Math.floor(prevRuns * 0.5)) ||
      (prevCoaches >= 5 && nextCoaches < Math.floor(prevCoaches * 0.5));

    if (degraded) {
      console.warn(
        `Retaining previous healthy snapshot (${prevCount} athletes, ${prevRuns} runs, ${prevCoaches} coaches); discarded degraded fetch (${nextCount} athletes, ${nextRuns} runs, ${nextCoaches} coaches, failed: ${failedCritical.join(",") || "none"}).`,
      );
      snapshotCache = {
        ...snapshotCache,
        fetchedAt: Date.now(),
      };
      return snapshotCache;
    }
  } else if (data.allAthletes.length === 0) {
    throw new Error("Upstream sheets returned zero athletes on cold boot");
  }

  const bySlug = new Map<string, Athlete>();
  for (const athlete of data.allAthletes) {
    bySlug.set(athlete.slug, athlete);
  }

  const [directory, full] = await Promise.all([
    compressPayload(JSON.stringify(serializeDirectorySnapshot(data)), "dir-"),
    compressPayload(JSON.stringify(serializeSnapshot(data)), "full-"),
  ]);

  const entry: SnapshotCacheEntry = {
    data,
    bySlug,
    directory,
    full,
    rawPayloadHash,
    fetchedAt: Date.now(),
  };
  snapshotCache = entry;
  return entry;
}

async function getSnapshot(forceRefresh = false): Promise<SnapshotCacheEntry> {
  const now = Date.now();
  if (snapshotCache && forceRefresh && now - snapshotCache.fetchedAt < MIN_FORCE_REFRESH_MS) {
    return snapshotCache;
  }
  if (snapshotCache && !forceRefresh && now - snapshotCache.fetchedAt < CACHE_TTL_MS) {
    return snapshotCache;
  }

  // Stale-while-revalidate for passive requests when cached data exists
  if (snapshotCache && !forceRefresh) {
    if (!inflightSnapshot) {
      inflightSnapshot = buildFreshSnapshot(false)
        .catch((err) => {
          console.warn("Background snapshot refresh failed:", err);
          return snapshotCache!;
        })
        .finally(() => {
          inflightSnapshot = null;
        });
    }
    return snapshotCache;
  }

  if (!inflightSnapshot) {
    inflightSnapshot = buildFreshSnapshot(forceRefresh).finally(() => {
      inflightSnapshot = null;
    });
  }
  return inflightSnapshot;
}

const MAX_OG_CACHE = 400;
const MAX_OG_CACHE_BYTES = 25 * 1024 * 1024;
let ogCacheEtag = "";
let ogCacheBytes = 0;
const ogPngCache = new Map<string, Buffer>();

function getCachedOgPng(key: string, currentEtag: string, build: () => Buffer): Buffer {
  if (currentEtag && currentEtag !== ogCacheEtag) {
    ogPngCache.clear();
    ogCacheBytes = 0;
    ogCacheEtag = currentEtag;
  }
  const hit = ogPngCache.get(key);
  if (hit) {
    // True LRU promotion on cache hit
    ogPngCache.delete(key);
    ogPngCache.set(key, hit);
    return hit;
  }

  const png = build();
  while (
    ogPngCache.size > 0 &&
    (ogPngCache.size >= MAX_OG_CACHE || ogCacheBytes + png.length > MAX_OG_CACHE_BYTES)
  ) {
    const oldestKey = ogPngCache.keys().next().value;
    if (!oldestKey) break;
    const evicted = ogPngCache.get(oldestKey);
    if (evicted) ogCacheBytes = Math.max(0, ogCacheBytes - evicted.length);
    ogPngCache.delete(oldestKey);
  }
  ogPngCache.set(key, png);
  ogCacheBytes += png.length;
  return png;
}

// Per-athlete compressed response LRU cache (invalidated when snapshot ETag changes)
const MAX_ATHLETE_CACHE = 250;
let athleteCacheEtag = "";
const athletePayloadCache = new Map<string, CompressedPayload>();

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
    athletePayloadCache.delete(athlete.slug);
    athletePayloadCache.set(athlete.slug, hit);
    return hit;
  }
  const payload = await compressPayload(
    JSON.stringify({ athlete, generatedAt }),
    `ath-${athlete.slug}-`,
  );
  if (athletePayloadCache.size >= MAX_ATHLETE_CACHE) {
    const oldest = athletePayloadCache.keys().next().value;
    if (oldest) athletePayloadCache.delete(oldest);
  }
  athletePayloadCache.set(athlete.slug, payload);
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

function isTrustedHost(host: string): boolean {
  const lower = host.toLowerCase();
  const hostname = lower.split(":")[0];
  return (
    lower === CANONICAL_SITE_HOST.toLowerCase() ||
    hostname === CANONICAL_SITE_HOST.toLowerCase().split(":")[0] ||
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname.endsWith(".run.app") ||
    hostname.endsWith(".apexparkourworld.com")
  );
}

function getRequestOrigin(req: express.Request): string {
  const configured = process.env.APP_URL?.trim().replace(/\/+$/, "");
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured;
  }
  const host = (req.get("host") || "").trim();
  if (!host || !/^[a-z0-9.-]+(:\d+)?$/i.test(host) || !isTrustedHost(host)) {
    return `https://${CANONICAL_SITE_HOST}`;
  }
  const proto = req.protocol === "https" ? "https" : "http";
  return `${proto}://${host}`;
}

interface DynamicMeta {
  title: string;
  description: string;
  imagePath: string;
  imageAlt: string;
  canonicalPath: string;
  notFound?: boolean;
}

function getDynamicMeta(pathname: string, cache: SnapshotCacheEntry | null): DynamicMeta {
  const defaultMeta: DynamicMeta = {
    title: "APEX PARKOUR WORLD",
    description:
      "Track belt progressions across Speed, Skill, and Style, Foundations video proofs, and Coaching Certifications on the public record.",
    imagePath: "/api/og.png",
    imageAlt: "APEX PARKOUR WORLD public progression record",
    canonicalPath: pathname === "/" ? "/home" : pathname,
  };

  if (!cache) return defaultMeta;

  const match = pathname.match(/^\/(players|coaches)\/([a-z0-9-]+)\/?$/i);
  if (!match) {
    if (pathname.startsWith("/coaches")) {
      return {
        title: "Coaches Leaderboard | APEX PARKOUR WORLD",
        description: `${cache.data.coaches.length} coaches tracking L1, Strength, Speed, and L2 certification progress on APEX PARKOUR WORLD.`,
        imagePath: "/api/og.png?view=coaches",
        imageAlt: "APEX PARKOUR WORLD Coaches Leaderboard",
        canonicalPath: "/coaches",
      };
    }
    if (pathname.startsWith("/hof")) {
      return {
        title: "Hall of Fame | APEX PARKOUR WORLD",
        description: `All-time cross-discipline progression records across ${cache.data.kpiStats.totalPlayers} players and ${cache.data.kpiStats.totalCountries} countries.`,
        imagePath: "/api/og.png?view=hof",
        imageAlt: "APEX PARKOUR WORLD Hall of Fame",
        canonicalPath: "/hof",
      };
    }
    if (pathname.startsWith("/players")) {
      return {
        title: "Players Leaderboard | APEX PARKOUR WORLD",
        description: `${cache.data.kpiStats.totalPlayers} players across ${cache.data.kpiStats.totalCountries} countries on the APEX PARKOUR WORLD public record.`,
        imagePath: "/api/og.png?view=players",
        imageAlt: "APEX PARKOUR WORLD Players Leaderboard",
        canonicalPath: "/players",
      };
    }
    return defaultMeta;
  }

  const section = match[1].toLowerCase() === "coaches" ? "coach" : "player";
  const slug = match[2].toLowerCase();
  const athlete = cache.bySlug.get(slug);
  if (!athlete) {
    return {
      title: "Record Not Found | APEX PARKOUR WORLD",
      description: "No public record matches that profile URL on APEX PARKOUR WORLD.",
      imagePath: "/api/og.png",
      imageAlt: "APEX PARKOUR WORLD public progression record",
      canonicalPath: `/${section === "coach" ? "coaches" : "players"}`,
      notFound: true,
    };
  }

  return {
    title: `${athlete.name} | APEX PARKOUR WORLD`,
    description: describeAthlete(athlete),
    imagePath: `/api/og.png?slug=${encodeURIComponent(athlete.slug)}&type=${section}`,
    imageAlt: `${athlete.name} — APEX PARKOUR WORLD Public Record`,
    canonicalPath: `/${section === "coach" ? "coaches" : "players"}/${athlete.slug}`,
  };
}

function renderHtmlWithMeta(template: string, meta: DynamicMeta, origin: string): string {
  let html = injectMetaTags(template, {
    title: meta.title,
    description: meta.description,
    imageUrl: origin ? `${origin}${meta.imagePath}` : meta.imagePath,
    imageAlt: meta.imageAlt,
    canonicalUrl: origin ? `${origin}${meta.canonicalPath}` : meta.canonicalPath,
  });
  if (meta.notFound && !html.includes('name="robots"')) {
    html = html.replace("</head>", '    <meta name="robots" content="noindex" />\n  </head>');
  }
  return html;
}

async function getSnapshotWithShortWait(timeoutMs = 2000): Promise<SnapshotCacheEntry | null> {
  if (snapshotCache) return snapshotCache;
  try {
    return await Promise.race([
      getSnapshot(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
    ]);
  } catch {
    return null;
  }
}

const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: https:",
  "media-src 'self' https:",
  "connect-src 'self' https://docs.google.com https://*.googleusercontent.com",
  "frame-src 'self' https://www.youtube-nocookie.com https://www.youtube.com https://www.instagram.com https://drive.google.com https://player.vimeo.com https://www.tiktok.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
].join("; ");

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const isProd = process.env.NODE_ENV === "production";

  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    res.setHeader("Content-Security-Policy", CSP_HEADER);
    if (isProd && req.secure) {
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
      const wantFull = req.query.full === "1" || req.query.full === "true";
      const entry = await getSnapshot(forceRefresh);
      const bundle = wantFull ? entry.full : entry.directory;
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
  app.get("/api/athletes/:slug", async (req, res) => {
    try {
      const rawSlug = typeof req.params.slug === "string" ? req.params.slug.trim().toLowerCase() : "";
      if (!/^[a-z0-9-]{1,80}$/.test(rawSlug)) {
        return res.status(400).json({ error: "Invalid athlete slug" });
      }
      const entry = await getSnapshot(false);
      const athlete = entry.bySlug.get(rawSlug);
      if (!athlete) {
        return res.status(404).json({ error: "Athlete not found" });
      }
      const athleteEtag = `"ath-${entry.full.etag.replace(/"/g, "")}-${athlete.slug}"`;
      res.setHeader("ETag", athleteEtag);
      res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
      if (req.headers["if-none-match"] === athleteEtag) {
        return res.status(304).end();
      }
      const cached = await getCachedAthletePayload(
        athlete,
        entry.data.generatedAt,
        entry.full.etag,
      );
      return await sendCompressedJson(req, res, cached.raw, cached.gzip, cached.brotli);
    } catch (err) {
      console.error("Athlete lookup error:", err);
      return res.status(502).json({ error: "Unable to load athlete record" });
    }
  });

  // Dynamic 1200x630 OpenGraph PNG social share cards (trusted canonical host + rate limit)
  app.get("/api/og.png", ogRateLimit, async (req, res) => {
    try {
      const rawSlug = typeof req.query.slug === "string" ? req.query.slug.trim().toLowerCase() : "";
      const safeSlug = /^[a-z0-9-]{1,80}$/.test(rawSlug) ? rawSlug : "";
      const rawType = typeof req.query.type === "string" ? req.query.type.trim().toLowerCase() : "";
      const preferredType: "player" | "coach" = rawType === "coach" ? "coach" : "player";
      const rawView = typeof req.query.view === "string" ? req.query.view.trim().toLowerCase() : "home";
      const safeView: "home" | "players" | "coaches" | "hof" =
        rawView === "players" || rawView === "coaches" || rawView === "hof" ? rawView : "home";

      const cache = await getSnapshotWithShortWait(4000);
      const currentEtag = cache?.full.etag || "empty";
      const siteHost = CANONICAL_SITE_HOST;
      const athlete = safeSlug && cache ? cache.bySlug.get(safeSlug) || null : null;

      const cacheKey = athlete
        ? `ath:${athlete.slug}:${preferredType}`
        : `view:${safeView}`;

      const png = getCachedOgPng(cacheKey, currentEtag, () => {
        const svg = athlete
          ? buildAthleteOgSvg(athlete, preferredType, siteHost)
          : buildGlobalOgSvg(cache?.data || null, safeView, siteHost);
        return renderSvgToPng(svg);
      });

      const ogEtag = `"og-${currentEtag.replace(/"/g, "")}-${cacheKey}"`;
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

  if (!isProd) {
    const disableHmr = process.env.DISABLE_HMR === "true";
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
        ...(disableHmr ? { ws: false as const } : {}),
      },
      appType: "custom",
    });
    app.use(vite.middlewares);

    app.get("*", async (req, res, next) => {
      try {
        const url = req.originalUrl;
        let template = await fs.readFile(path.resolve(process.cwd(), "index.html"), "utf-8");
        template = await vite.transformIndexHtml(url, template);
        const isDeepProfile = /^\/(players|coaches)\/[a-z0-9-]+\/?$/i.test(req.path);
        const cache = isDeepProfile ? await getSnapshotWithShortWait(2000) : snapshotCache;
        const meta = getDynamicMeta(req.path, cache);
        const html = renderHtmlWithMeta(template, meta, getRequestOrigin(req));
        res
          .status(meta.notFound ? 404 : 200)
          .set({ "Content-Type": "text/html; charset=utf-8" })
          .end(html);
      } catch (e) {
        vite.ssrFixStacktrace(e as Error);
        next(e);
      }
    });
  } else {
    const distPath = path.resolve(process.cwd(), "dist");
    const indexTemplate = await fs.readFile(path.join(distPath, "index.html"), "utf-8");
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
          } else if (normalized.includes("/assets/")) {
            res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          } else {
            res.setHeader("Cache-Control", "public, max-age=3600");
          }
        },
      }),
    );

    app.get("*", async (req, res) => {
      const isDeepProfile = /^\/(players|coaches)\/[a-z0-9-]+\/?$/i.test(req.path);
      const cache = isDeepProfile ? await getSnapshotWithShortWait(2000) : snapshotCache;
      const meta = getDynamicMeta(req.path, cache);
      const html = renderHtmlWithMeta(indexTemplate, meta, getRequestOrigin(req));
      res
        .status(meta.notFound ? 404 : 200)
        .set({ "Content-Type": "text/html; charset=utf-8" })
        .end(html);
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`APEX PARKOUR WORLD server listening on http://localhost:${PORT}`);
    // Pre-warm cache in background on boot
    getSnapshot().catch((err) => console.warn("Initial snapshot warm-up failed:", err));
  });
}

startServer();
