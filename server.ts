import express from "express";
import http from "http";
import { createServer as createViteServer } from "vite";
import path from "path";
import fs from "fs/promises";
import crypto from "crypto";
import { CONFIG } from "./src/lib/apw-utils.ts";
import {
  computeAPWState,
  extractCoachNamesFromCsv,
  type RawAPWPayloads,
} from "./src/lib/apw-compute.ts";
import {
  buildAthleteOgSvg,
  buildGlobalOgSvg,
  renderSvgToPng,
} from "./src/lib/apw-og.ts";
import type { ComputedAPWState } from "./src/types.ts";

const PORT = Number(process.env.PORT || 3000);
const CACHE_TTL_MS = 60 * 1000;
const MIN_FORCE_REFRESH_MS = 10 * 1000;

const ALLOWED_SHEETS: Record<string, string> = {
  speed: CONFIG.SPEED_SHEET_ID,
  skill: CONFIG.SKILL_SHEET_ID,
  coaches: CONFIG.COACHES_SHEET_ID,
};

const ALLOWED_GIDS = new Set<string>(Object.values(CONFIG.GIDS));

function escapeHtml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function fetchCsvWithTimeout(url: string, timeoutMs = 12000): Promise<string> {
  try {
    const res = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return "";
    return await res.text();
  } catch {
    return "";
  }
}

interface SnapshotCacheEntry {
  data: ComputedAPWState;
  json: string;
  etag: string;
  fetchedAt: number;
}

let snapshotCache: SnapshotCacheEntry | null = null;
let inflightSnapshot: Promise<SnapshotCacheEntry> | null = null;

async function buildFreshSnapshot(): Promise<SnapshotCacheEntry> {
  const cb = Date.now();
  const exportUrl = (sheetId: string, gid: string) =>
    `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=${gid}&cb=${cb}`;
  const namedUrl = (sheetId: string, sheetName: string) =>
    `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheetName)}&cb=${cb}`;

  const [
    speedCoursesCsv,
    speedRankingsMCsv,
    speedRankingsFCsv,
    speedLiveFeedCsv,
    skillCoursesCsv,
    skillRankingsMCsv,
    skillRankingsFCsv,
    skillLiveFeedCsv,
    styleLiveFeedCsv,
    coachesCsv,
  ] = await Promise.all([
    fetchCsvWithTimeout(exportUrl(CONFIG.SPEED_SHEET_ID, CONFIG.GIDS.COURSE_STATS)),
    fetchCsvWithTimeout(exportUrl(CONFIG.SPEED_SHEET_ID, CONFIG.GIDS.RANKINGS_M)),
    fetchCsvWithTimeout(exportUrl(CONFIG.SPEED_SHEET_ID, CONFIG.GIDS.RANKINGS_F)),
    fetchCsvWithTimeout(exportUrl(CONFIG.SPEED_SHEET_ID, CONFIG.GIDS.LIVE_FEED)),
    fetchCsvWithTimeout(exportUrl(CONFIG.SKILL_SHEET_ID, CONFIG.GIDS.COURSE_STATS)),
    fetchCsvWithTimeout(exportUrl(CONFIG.SKILL_SHEET_ID, CONFIG.GIDS.RANKINGS_M)),
    fetchCsvWithTimeout(exportUrl(CONFIG.SKILL_SHEET_ID, CONFIG.GIDS.RANKINGS_F)),
    fetchCsvWithTimeout(exportUrl(CONFIG.SKILL_SHEET_ID, CONFIG.GIDS.LIVE_FEED)),
    fetchCsvWithTimeout(exportUrl(CONFIG.SKILL_SHEET_ID, CONFIG.GIDS.STYLE_LIVE_FEED)),
    fetchCsvWithTimeout(exportUrl(CONFIG.COACHES_SHEET_ID, CONFIG.GIDS.COACHES_OVERALL)),
  ]);

  const coachNames = extractCoachNamesFromCsv(coachesCsv);
  const memberTabs: Array<{ name: string; csv: string }> = [];

  const BATCH_SIZE = 8;
  for (let i = 0; i < coachNames.length; i += BATCH_SIZE) {
    const batch = coachNames.slice(i, i + BATCH_SIZE);
    const batchResults = await Promise.all(
      batch.map(async (name) => ({
        name,
        csv: await fetchCsvWithTimeout(namedUrl(CONFIG.COACHES_SHEET_ID, name), 8000),
      })),
    );
    memberTabs.push(...batchResults);
  }

  const payload: RawAPWPayloads = {
    speedCoursesCsv,
    speedRankingsMCsv,
    speedRankingsFCsv,
    speedLiveFeedCsv,
    skillCoursesCsv,
    skillRankingsMCsv,
    skillRankingsFCsv,
    skillLiveFeedCsv,
    styleLiveFeedCsv,
    coachesCsv,
    memberTabs,
  };

  const data = computeAPWState(payload);
  const json = JSON.stringify(data);
  const etag = `"${crypto.createHash("sha256").update(json).digest("hex").slice(0, 20)}"`;

  const entry: SnapshotCacheEntry = {
    data,
    json,
    etag,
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
      inflightSnapshot = buildFreshSnapshot().finally(() => {
        inflightSnapshot = null;
      });
    }
    return snapshotCache;
  }

  if (!inflightSnapshot) {
    inflightSnapshot = buildFreshSnapshot().finally(() => {
      inflightSnapshot = null;
    });
  }
  return inflightSnapshot;
}

const MAX_OG_CACHE = 200;
let ogCacheEtag = "";
const ogPngCache = new Map<string, Buffer>();

function getCachedOgPng(key: string, currentEtag: string, build: () => Buffer): Buffer {
  if (currentEtag && currentEtag !== ogCacheEtag) {
    ogPngCache.clear();
    ogCacheEtag = currentEtag;
  }
  const hit = ogPngCache.get(key);
  if (hit) return hit;

  const png = build();
  if (ogPngCache.size >= MAX_OG_CACHE) {
    const oldest = ogPngCache.keys().next().value;
    if (oldest) ogPngCache.delete(oldest);
  }
  ogPngCache.set(key, png);
  return png;
}

function getRequestOrigin(req: express.Request): string {
  const configured = process.env.APP_URL?.trim().replace(/\/+$/, "");
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured;
  }
  const rawProto = (req.headers["x-forwarded-proto"] as string | undefined)?.split(",")[0]?.trim();
  const proto = rawProto === "https" || rawProto === "http" ? rawProto : req.protocol || "https";
  const host = (req.headers["x-forwarded-host"] as string | undefined)?.split(",")[0]?.trim() || req.get("host") || "";
  if (!host || !/^[a-z0-9.-]+(:\d+)?$/i.test(host)) {
    return "";
  }
  return `${proto}://${host}`;
}

interface DynamicMeta {
  title: string;
  description: string;
  imagePath: string;
  imageAlt: string;
  canonicalPath: string;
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
  const athlete = cache.data.allAthletes.find((a) => a.slug === slug);
  if (!athlete) return defaultMeta;

  const parts: string[] = [];
  if (athlete.totalRuns > 0) {
    const stylePart = athlete.styleLevel > 0 ? ` · Style Lvl ${athlete.styleLevel}` : "";
    parts.push(
      `Speed Lvl ${athlete.speedLevel} · Skill Lvl ${athlete.skillLevel}${stylePart} · ${athlete.totalRuns} total runs`,
    );
  }
  if (athlete.coaching) {
    parts.push(`Coaching ${athlete.coaching.total}/400 pts`);
  }
  if (athlete.foundations?.earned) {
    parts.push("Foundations 26/26 Earned");
  }

  return {
    title: `${athlete.name} | APEX PARKOUR WORLD`,
    description:
      parts.join(" · ") ||
      `${athlete.name}'s verified public progression record on APEX PARKOUR WORLD.`,
    imagePath: `/api/og.png?slug=${encodeURIComponent(athlete.slug)}&type=${section}`,
    imageAlt: `${athlete.name} — APEX PARKOUR WORLD Public Record`,
    canonicalPath: `/${section === "coach" ? "coaches" : "players"}/${athlete.slug}`,
  };
}

function injectMetaTags(template: string, meta: DynamicMeta, origin: string): string {
  const safeTitle = escapeHtml(meta.title);
  const safeDesc = escapeHtml(meta.description);
  const safeImage = escapeHtml(origin ? `${origin}${meta.imagePath}` : meta.imagePath);
  const safeAlt = escapeHtml(meta.imageAlt);
  const safeUrl = escapeHtml(origin ? `${origin}${meta.canonicalPath}` : meta.canonicalPath);

  return template
    .replace(/<title>.*?<\/title>/s, `<title>${safeTitle}</title>`)
    .replace(/<meta name="title"[^>]*>/i, `<meta name="title" content="${safeTitle}" />`)
    .replace(/<meta name="description"[^>]*>/i, `<meta name="description" content="${safeDesc}" />`)
    .replace(/<link rel="canonical"[^>]*>/i, `<link rel="canonical" href="${safeUrl}" />`)
    .replace(/<meta property="og:url"[^>]*>/i, `<meta property="og:url" content="${safeUrl}" />`)
    .replace(/<meta property="og:title"[^>]*>/i, `<meta property="og:title" content="${safeTitle}" />`)
    .replace(
      /<meta property="og:description"[^>]*>/i,
      `<meta property="og:description" content="${safeDesc}" />`,
    )
    .replace(/<meta property="og:image"[^>]*>/i, `<meta property="og:image" content="${safeImage}" />`)
    .replace(/<meta property="og:image:alt"[^>]*>/i, `<meta property="og:image:alt" content="${safeAlt}" />`)
    .replace(
      /<meta name="twitter:title"[^>]*>/i,
      `<meta name="twitter:title" content="${safeTitle}" />`,
    )
    .replace(
      /<meta name="twitter:description"[^>]*>/i,
      `<meta name="twitter:description" content="${safeDesc}" />`,
    )
    .replace(/<meta name="twitter:image"[^>]*>/i, `<meta name="twitter:image" content="${safeImage}" />`)
    .replace(/<meta name="twitter:image:alt"[^>]*>/i, `<meta name="twitter:image:alt" content="${safeAlt}" />`);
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

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const isProd = process.env.NODE_ENV === "production";

  app.get("/api/snapshot", async (req, res) => {
    try {
      const forceRefresh = req.query.refresh === "1" || req.query.refresh === "true";
      const entry = await getSnapshot(forceRefresh);
      res.setHeader("ETag", entry.etag);
      res.setHeader("Cache-Control", forceRefresh ? "no-store" : "no-cache");
      if (!forceRefresh && req.headers["if-none-match"] === entry.etag) {
        return res.status(304).end();
      }
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      return res.send(entry.json);
    } catch (err) {
      console.error("Snapshot error:", err);
      return res.status(502).json({ error: "Unable to aggregate live sheet snapshot" });
    }
  });

  // Dynamic 1200x630 OpenGraph PNG social share cards
  app.get("/api/og.png", async (req, res) => {
    try {
      const rawSlug = typeof req.query.slug === "string" ? req.query.slug.trim().toLowerCase() : "";
      const safeSlug = /^[a-z0-9-]{1,80}$/.test(rawSlug) ? rawSlug : "";
      const rawType = typeof req.query.type === "string" ? req.query.type.trim().toLowerCase() : "";
      const preferredType: "player" | "coach" = rawType === "coach" ? "coach" : "player";
      const rawView = typeof req.query.view === "string" ? req.query.view.trim().toLowerCase() : "home";
      const safeView: "home" | "players" | "coaches" | "hof" =
        rawView === "players" || rawView === "coaches" || rawView === "hof" ? rawView : "home";

      const cache = await getSnapshotWithShortWait(4000);
      const currentEtag = cache?.etag || "empty";
      const athlete =
        safeSlug && cache
          ? cache.data.allAthletes.find((a) => a.slug === safeSlug) || null
          : null;

      const cacheKey = athlete
        ? `ath:${athlete.slug}:${preferredType}`
        : `view:${safeView}`;

      const png = getCachedOgPng(cacheKey, currentEtag, () => {
        const svg = athlete
          ? buildAthleteOgSvg(athlete, preferredType)
          : buildGlobalOgSvg(cache?.data || null, safeView);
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

  // Strictly allowlisted sheet proxy (prevents arbitrary URL fetching)
  app.get("/api/proxy-sheet", async (req, res) => {
    const sheetKey = typeof req.query.sheet === "string" ? req.query.sheet : "";
    const gid = typeof req.query.gid === "string" ? req.query.gid : "";
    const sheetId = ALLOWED_SHEETS[sheetKey];

    if (!sheetId || !ALLOWED_GIDS.has(gid)) {
      return res.status(400).json({ error: "Invalid sheet or gid parameter" });
    }

    const upstreamUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=${gid}&cb=${Date.now()}`;
    const csv = await fetchCsvWithTimeout(upstreamUrl);
    if (!csv) {
      return res.status(502).json({ error: "Upstream sheet unavailable" });
    }
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=120");
    return res.send(csv);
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
        const html = injectMetaTags(template, meta, getRequestOrigin(req));
        res.status(200).set({ "Content-Type": "text/html; charset=utf-8" }).end(html);
      } catch (e) {
        vite.ssrFixStacktrace(e as Error);
        next(e);
      }
    });
  } else {
    const distPath = path.resolve(process.cwd(), "dist");
    const indexTemplate = await fs.readFile(path.join(distPath, "index.html"), "utf-8");
    app.use(express.static(distPath, { index: false, maxAge: "1h" }));

    app.get("*", async (req, res) => {
      const isDeepProfile = /^\/(players|coaches)\/[a-z0-9-]+\/?$/i.test(req.path);
      const cache = isDeepProfile ? await getSnapshotWithShortWait(2000) : snapshotCache;
      const meta = getDynamicMeta(req.path, cache);
      const html = injectMetaTags(indexTemplate, meta, getRequestOrigin(req));
      res.status(200).set({ "Content-Type": "text/html; charset=utf-8" }).end(html);
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`APEX PARKOUR WORLD server listening on http://localhost:${PORT}`);
    // Pre-warm cache in background on boot
    getSnapshot().catch((err) => console.warn("Initial snapshot warm-up failed:", err));
  });
}

startServer();
