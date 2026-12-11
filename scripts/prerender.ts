import fs from "fs/promises";
import path from "path";
import zlib from "zlib";
import { promisify } from "util";
import { fileURLToPath } from "url";
import { serializeDirectorySnapshot, serializeSnapshot } from "../src/lib/apw-utils.ts";
import { computeAPWState, validateMinimumFeedIntegrity } from "../src/lib/apw-compute.ts";
import { fetchAPWPayloads } from "../src/lib/apw-sheets.ts";
import {
  buildAthleteJsonLd,
  buildRobotsTxt,
  buildSitemapXml,
  buildSpotJsonLd,
  describeAthlete,
  describeSpot,
  getStaticRouteTitle,
  injectMetaTags,
} from "../src/lib/apw-meta.ts";
import {
  buildAthleteOgSvg,
  buildGlobalOgSvg,
  buildSpotOgSvg,
  fetchMapboxSpotBackdropWithMeta,
  fetchTwemojiFlagWithMeta,
  getMapboxOgToken,
  pruneUnusedBackdropCacheFiles,
  pruneUnusedFlagCacheFiles,
  pruneUnusedRenderedOgCacheFiles,
  renderSvgToPngCached,
} from "../src/lib/apw-og.ts";
import { injectStaticCspMeta } from "../src/lib/apw-static-csp.ts";
import type { Athlete, ComputedAPWState } from "../src/types.ts";

const gzipAsync = promisify(zlib.gzip);
const brotliAsync = promisify(zlib.brotliCompress);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.join(__dirname, "..");
const DIST_DIR = path.join(ROOT, "dist");

async function writeWithCompressedSidecars(filePath: string, content: string): Promise<void> {
  const raw = Buffer.from(content, "utf-8");
  const [gz, br] = await Promise.all([
    gzipAsync(raw, { level: 9 }),
    brotliAsync(raw, {
      params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 6 },
    }),
  ]);
  await Promise.all([
    fs.writeFile(filePath, raw),
    fs.writeFile(`${filePath}.gz`, gz),
    fs.writeFile(`${filePath}.br`, br),
  ]);
}

async function fetchLiveState(): Promise<ComputedAPWState> {
  console.log("Fetching live Google Sheets data for static prerender...");
  const payload = await fetchAPWPayloads({
    timeoutMs: 15000,
    memberTimeoutMs: 10000,
    retries: 2,
    batchSize: 8,
  });
  const state = computeAPWState(payload);
  const integrity = validateMinimumFeedIntegrity(payload, state);
  if (!integrity.ok) {
    throw new Error(
      `Aborting static prerender due to degraded upstream feeds: ${integrity.reason}`,
    );
  }
  return state;
}

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let index = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const current = items[index++];
      await worker(current);
    }
  });
  await Promise.all(runners);
}

async function run() {
  const startTime = Date.now();

  const rawOrigin = (process.env.SITE_ORIGIN || "https://ryanmford.github.io").trim().replace(/\/+$/, "");
  const rawBase = (process.env.VITE_BASE_PATH || "/").trim();
  const normalizedBase = `/${rawBase.replace(/^\/+|\/+$/g, "")}/`.replace(/^\/\/+$/, "/");
  const basePrefix = normalizedBase === "/" ? "" : normalizedBase.replace(/\/+$/, "");
  const siteBaseUrl = `${rawOrigin}${basePrefix}`;
  const siteHost = `${rawOrigin.replace(/^https?:\/\//i, "")}${basePrefix}`;

  const indexPath = path.join(DIST_DIR, "index.html");
  const rawBaseHtml = await fs.readFile(indexPath, "utf-8");
  const baseHtml = injectStaticCspMeta(rawBaseHtml);

  const data = await fetchLiveState();

  const athletesDir = path.join(DIST_DIR, "athletes");
  await fs.mkdir(athletesDir, { recursive: true });

  // Save deduplicated full & lean directory snapshots (+ .br/.gz sidecars) plus per-athlete static JSON for lazy hydration
  await Promise.all([
    writeWithCompressedSidecars(
      path.join(DIST_DIR, "snapshot.json"),
      JSON.stringify(serializeSnapshot(data)),
    ),
    writeWithCompressedSidecars(
      path.join(DIST_DIR, "snapshot-directory.json"),
      JSON.stringify(serializeDirectorySnapshot(data)),
    ),
    fs.writeFile(path.join(DIST_DIR, ".nojekyll"), ""),
  ]);

  await runWithConcurrency(data.allAthletes, 24, async (athlete) => {
    await fs.writeFile(
      path.join(athletesDir, `${athlete.slug}.json`),
      JSON.stringify({ athlete, generatedAt: data.generatedAt }),
    );
  });

  const ogDir = path.join(DIST_DIR, "og");
  await fs.mkdir(ogDir, { recursive: true });

  // Pre-render global routes + OG images
  const globalViews: Array<{
    key: "home" | "players" | "setters" | "coaches" | "map" | "hof";
    routeDir: string;
    title: string;
    description: string;
    alt: string;
  }> = [
    {
      key: "home",
      routeDir: "home",
      title: getStaticRouteTitle("/home"),
      description:
        "Track level-up progressions across Speed, Skill, and Free, Foundations video proofs, and Coaching Certifications on the public record.",
      alt: "APEX PARKOUR WORLD public progression record",
    },
    {
      key: "map",
      routeDir: "map",
      title: getStaticRouteTitle("/map"),
      description: `Explore ${data.kpiStats.mappedSpots ?? data.spots.length} mapped Speed courses and Skill challenges across ${data.kpiStats.totalCountries} countries.`,
      alt: "APEX PARKOUR WORLD Global Spot Map",
    },
    {
      key: "players",
      routeDir: "players",
      title: getStaticRouteTitle("/players"),
      description: `${data.kpiStats.totalPlayers} players across ${data.kpiStats.totalCountries} countries on the APEX PARKOUR WORLD public record.`,
      alt: "APEX PARKOUR WORLD Players Leaderboard",
    },
    {
      key: "setters",
      routeDir: "setters",
      title: getStaticRouteTitle("/setters"),
      description: `${data.setters.length} course setters who built ${data.kpiStats.totalSpots} verified Speed and Skill spots on APEX PARKOUR WORLD.`,
      alt: "APEX PARKOUR WORLD Setters Leaderboard",
    },
    {
      key: "coaches",
      routeDir: "coaches",
      title: getStaticRouteTitle("/coaches"),
      description: `${data.coaches.length} coaches tracking L1, Strength, Speed, and L2 certification progress on APEX PARKOUR WORLD.`,
      alt: "APEX PARKOUR WORLD Coaches Leaderboard",
    },
    {
      key: "hof",
      routeDir: "hof",
      title: getStaticRouteTitle("/hof"),
      description: `All-time cross-discipline progression records across ${data.kpiStats.totalPlayers} players and ${data.kpiStats.totalCountries} countries.`,
      alt: "APEX PARKOUR WORLD Hall of Fame",
    },
  ];

  const renderedOgCacheDir = path.join(ROOT, ".cache", "og-rendered");
  const renderedOgStats = {
    cacheHits: 0,
    rendered: 0,
  };
  const activeRenderedOgFilenames = new Set<string>();
  const renderCachedOg = async (svg: string): Promise<Buffer> => {
    const res = await renderSvgToPngCached(svg, { cacheDir: renderedOgCacheDir });
    activeRenderedOgFilenames.add(res.cacheFilename);
    if (res.source === "disk") {
      renderedOgStats.cacheHits++;
    } else {
      renderedOgStats.rendered++;
    }
    return res.png;
  };

  for (const view of globalViews) {
    const ogFile = `${view.key}.png`;
    const png = await renderCachedOg(buildGlobalOgSvg(data, view.key, siteHost));
    await fs.writeFile(path.join(ogDir, ogFile), png);

    const canonicalUrl =
      view.key === "home" ? `${siteBaseUrl}/` : `${siteBaseUrl}/${view.routeDir}`;
    const html = injectMetaTags(baseHtml, {
      title: view.title,
      description: view.description,
      imageUrl: `${siteBaseUrl}/og/${ogFile}`,
      imageAlt: view.alt,
      canonicalUrl,
    });

    if (view.key === "home") {
      await fs.writeFile(indexPath, html);
      // Clean SPA fallback for static hosts: keep noindex, nofollow for crawlers,
      // but use neutral brand OG tags so newly added athletes/spots shared before the
      // next hourly rebuild never cache "Page Not Found" preview cards.
      let fallbackHtml = injectMetaTags(baseHtml, {
        title: view.title,
        description: view.description,
        imageUrl: `${siteBaseUrl}/og/${ogFile}`,
        imageAlt: view.alt,
        canonicalUrl: `${siteBaseUrl}/`,
      });
      if (!fallbackHtml.includes('name="robots"')) {
        fallbackHtml = fallbackHtml.replace(
          "</head>",
          () => '    <meta name="robots" content="noindex, nofollow" />\n  </head>',
        );
      }
      await fs.writeFile(path.join(DIST_DIR, "404.html"), fallbackHtml);

      // Lightweight canonical redirect stub for legacy /home bookmarks on static hosts
      const homeCanonicalTarget = `${siteBaseUrl}/`;
      const homeStubHtml = injectStaticCspMeta(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="robots" content="noindex, follow" />
    <link rel="canonical" href="${homeCanonicalTarget}" />
    <meta http-equiv="refresh" content="0;url=${homeCanonicalTarget}" />
    <title>Redirecting to APEX PARKOUR WORLD</title>
    <script>window.location.replace(${JSON.stringify(homeCanonicalTarget)} + window.location.search + window.location.hash);</script>
  </head>
  <body>
    <p>Redirecting to <a href="${homeCanonicalTarget}">APEX PARKOUR WORLD</a>...</p>
  </body>
</html>
`);
      const homeDir = path.join(DIST_DIR, view.routeDir);
      await fs.mkdir(homeDir, { recursive: true });
      await fs.writeFile(path.join(homeDir, "index.html"), homeStubHtml);

      // Lightweight canonical redirect stub for legacy /stats links -> /players on static hosts
      const statsCanonicalTarget = `${siteBaseUrl}/players`;
      const statsStubHtml = injectStaticCspMeta(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="robots" content="noindex, follow" />
    <link rel="canonical" href="${statsCanonicalTarget}" />
    <meta http-equiv="refresh" content="0;url=${statsCanonicalTarget}" />
    <title>Redirecting to Players Leaderboard | APEX PARKOUR WORLD</title>
    <script>window.location.replace(${JSON.stringify(statsCanonicalTarget)} + window.location.search + window.location.hash);</script>
  </head>
  <body>
    <p>Redirecting to <a href="${statsCanonicalTarget}">Players Leaderboard</a>...</p>
  </body>
</html>
`);
      const statsDir = path.join(DIST_DIR, "stats");
      await fs.mkdir(statsDir, { recursive: true });
      await fs.writeFile(path.join(statsDir, "index.html"), statsStubHtml);

      // Prerendered /submit deep-link entrypoint so shared submission links resolve 200 OK on static hosts
      const submitHtml = injectMetaTags(baseHtml, {
        title: getStaticRouteTitle("/submit"),
        description:
          "Submit public video proof for Speed, Skill, Free, Foundations, and Coaching verification, or set a verified parkour spot on APEX PARKOUR WORLD.",
        imageUrl: `${siteBaseUrl}/og/${ogFile}`,
        imageAlt: "Verify Your Progress — APEX PARKOUR WORLD",
        canonicalUrl: `${siteBaseUrl}/submit`,
      });
      const submitDir = path.join(DIST_DIR, "submit");
      await fs.mkdir(submitDir, { recursive: true });
      await fs.writeFile(path.join(submitDir, "index.html"), submitHtml);
    } else {
      const dir = path.join(DIST_DIR, view.routeDir);
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(path.join(dir, "index.html"), html);
    }
  }

  // Pre-render all player, setter & coach profile pages + OG share cards
  const targets: Array<{ athlete: Athlete; section: "players" | "setters" | "coaches" }> = [];
  for (const athlete of data.allAthletes) {
    if (athlete.totalRuns > 0 || (!athlete.coaching && !athlete.setterStats)) {
      targets.push({ athlete, section: "players" });
    }
    if (athlete.setterStats && athlete.setterStats.totalSets > 0) {
      targets.push({ athlete, section: "setters" });
    }
    if (athlete.coaching) {
      targets.push({ athlete, section: "coaches" });
    }
  }

  const flagCacheDir = path.join(ROOT, ".cache", "og-flags");
  const assetsDirtyMarker = path.join(ROOT, ".cache", "og-assets.dirty");
  await fs.rm(assetsDirtyMarker, { force: true }).catch(() => {});

  const flagStats = {
    cacheHits: 0,
    fetched: 0,
    failed: 0,
  };
  const activeFlagFilenames = new Set<string>();
  const recordFlagResult = (res: Awaited<ReturnType<typeof fetchTwemojiFlagWithMeta>>) => {
    if (res.cacheFilename) activeFlagFilenames.add(res.cacheFilename);
    if (res.source === "disk" || res.source === "memory") {
      flagStats.cacheHits++;
    } else if (res.source === "network") {
      flagStats.fetched++;
    } else if (res.cacheFilename) {
      flagStats.failed++;
    }
  };

  const courseClearerCounts = new Map<number, number>();
  for (const athlete of data.allAthletes) {
    if (athlete.courseIds) {
      for (const cid of athlete.courseIds) {
        courseClearerCounts.set(cid, (courseClearerCounts.get(cid) || 0) + 1);
      }
    }
  }
  const clearerCountBySpotId = new Map<string, number>();
  for (const spot of data.spots) {
    if (typeof spot.courseId === "number") {
      const count = courseClearerCounts.get(spot.courseId) || 0;
      if (count > 0) clearerCountBySpotId.set(spot.id, count);
    }
  }

  console.log(`Pre-rendering ${targets.length} athlete/setter/coach pages and OG cards...`);
  await runWithConcurrency(targets, 12, async ({ athlete, section }) => {
    const ogType: "player" | "setter" | "coach" =
      section === "coaches" ? "coach" : section === "setters" ? "setter" : "player";
    const ogFile = `${ogType}-${athlete.slug}.png`;
    const flagRes = await fetchTwemojiFlagWithMeta(athlete.flag, { cacheDir: flagCacheDir });
    recordFlagResult(flagRes);
    const png = await renderCachedOg(
      buildAthleteOgSvg(athlete, ogType, siteHost, { flagDataUri: flagRes.dataUri }),
    );
    await fs.writeFile(path.join(ogDir, ogFile), png);

    const imageUrl = `${siteBaseUrl}/og/${ogFile}`;
    const canonicalUrl = `${siteBaseUrl}/${section}/${athlete.slug}`;
    const html = injectMetaTags(baseHtml, {
      title: `${athlete.name} | APEX PARKOUR WORLD`,
      description: describeAthlete(athlete),
      imageUrl,
      imageAlt: `${athlete.name} — APEX PARKOUR WORLD Public Record`,
      canonicalUrl,
      jsonLd: buildAthleteJsonLd(athlete, canonicalUrl, imageUrl, ogType),
    });

    const routeDir = path.join(DIST_DIR, section, athlete.slug);
    await fs.mkdir(routeDir, { recursive: true });
    await fs.writeFile(path.join(routeDir, "index.html"), html);
  });

  // Pre-render static spot share pages (/map/:spotSlug) + Spot OG cards
  const hasMapboxToken = Boolean(getMapboxOgToken());
  const backdropCacheDir = process.env.OG_BACKDROP_CACHE_DIR
    ? path.resolve(process.env.OG_BACKDROP_CACHE_DIR)
    : path.join(ROOT, ".cache", "og-backdrops");
  const backdropDirtyMarker = path.join(path.dirname(backdropCacheDir), "og-backdrops.dirty");
  await fs.rm(backdropDirtyMarker, { force: true }).catch(() => {});

  const backdropStats = {
    cacheHits: 0,
    fetched: 0,
    failed: 0,
    authBlocked: 0,
  };
  const activeBackdropFilenames = new Set<string>();

  console.log(
    `Pre-rendering ${data.spots.length} spot pages and OG cards${hasMapboxToken ? " (with cached Mapbox satellite backdrops)" : ""}...`,
  );
  await runWithConcurrency(data.spots, hasMapboxToken ? 6 : 12, async (spot) => {
    const ogFile = `spot-${spot.slug}.png`;
    let backdropDataUri: string | null = null;
    const [backdropRes, flagRes] = await Promise.all([
      hasMapboxToken
        ? fetchMapboxSpotBackdropWithMeta(spot, { cacheDir: backdropCacheDir })
        : Promise.resolve(null),
      fetchTwemojiFlagWithMeta(spot.flag, { cacheDir: flagCacheDir }),
    ]);
    recordFlagResult(flagRes);
    if (backdropRes) {
      backdropDataUri = backdropRes.dataUri;
      if (backdropRes.cacheFilename) {
        activeBackdropFilenames.add(backdropRes.cacheFilename);
      }
      if (backdropRes.source === "disk" || backdropRes.source === "memory") {
        backdropStats.cacheHits++;
      } else if (backdropRes.source === "network") {
        backdropStats.fetched++;
      } else if (backdropRes.source === "auth-blocked") {
        backdropStats.authBlocked++;
      } else {
        backdropStats.failed++;
      }
    }
    const clearerCount = spot.clearerCount ?? clearerCountBySpotId.get(spot.id) ?? 0;
    const png = await renderCachedOg(
      buildSpotOgSvg(spot, siteHost, {
        backdropDataUri,
        flagDataUri: flagRes.dataUri,
        clearerCount,
      }),
    );
    await fs.writeFile(path.join(ogDir, ogFile), png);

    const trackLabel = spot.track === "speed" ? "Speed Course" : "Skill Challenge";
    const imageUrl = `${siteBaseUrl}/og/${ogFile}`;
    const canonicalUrl = `${siteBaseUrl}/map/${spot.slug}`;
    const html = injectMetaTags(baseHtml, {
      title: `${spot.name} (${trackLabel}) | APEX PARKOUR WORLD`,
      description: describeSpot(spot),
      imageUrl,
      imageAlt: `${spot.name} — APEX PARKOUR WORLD Spot Map`,
      canonicalUrl,
      jsonLd: buildSpotJsonLd(spot, canonicalUrl, imageUrl),
    });

    const routeDir = path.join(DIST_DIR, "map", spot.slug);
    await fs.mkdir(routeDir, { recursive: true });
    await fs.writeFile(path.join(routeDir, "index.html"), html);
  });

  const [prunedFlags, prunedRenderedOg] = await Promise.all([
    pruneUnusedFlagCacheFiles(flagCacheDir, activeFlagFilenames),
    pruneUnusedRenderedOgCacheFiles(renderedOgCacheDir, activeRenderedOgFilenames),
  ]);
  let prunedBackdrops = 0;
  if (hasMapboxToken) {
    prunedBackdrops = await pruneUnusedBackdropCacheFiles(backdropCacheDir, activeBackdropFilenames);
    console.log(
      `Mapbox OG backdrops: ${backdropStats.cacheHits} cache hits, ${backdropStats.fetched} fetched, ${prunedBackdrops} pruned, ${backdropStats.failed} failed${backdropStats.authBlocked ? `, ${backdropStats.authBlocked} auth-blocked` : ""}`,
    );
  }
  console.log(
    `Twemoji OG flags: ${flagStats.cacheHits} cache hits, ${flagStats.fetched} fetched, ${prunedFlags} pruned, ${flagStats.failed} failed`,
  );
  console.log(
    `Rendered OG PNGs: ${renderedOgStats.cacheHits} cache hits, ${renderedOgStats.rendered} rendered, ${prunedRenderedOg} pruned`,
  );

  if (
    backdropStats.fetched > 0 ||
    prunedBackdrops > 0 ||
    flagStats.fetched > 0 ||
    prunedFlags > 0 ||
    renderedOgStats.rendered > 0 ||
    prunedRenderedOg > 0
  ) {
    await fs.mkdir(path.dirname(assetsDirtyMarker), { recursive: true });
    await fs.writeFile(
      assetsDirtyMarker,
      JSON.stringify({
        backdrops: { fetched: backdropStats.fetched, pruned: prunedBackdrops },
        flags: { fetched: flagStats.fetched, pruned: prunedFlags },
        renderedOg: { rendered: renderedOgStats.rendered, pruned: prunedRenderedOg },
        at: new Date().toISOString(),
      }),
      "utf-8",
    );
  }

  const sitemapUrls = [
    ...globalViews.map((v) =>
      v.key === "home" ? `${siteBaseUrl}/` : `${siteBaseUrl}/${v.routeDir}`,
    ),
    `${siteBaseUrl}/submit`,
    ...targets.map(({ athlete, section }) => `${siteBaseUrl}/${section}/${athlete.slug}`),
    ...data.spots.map((spot) => `${siteBaseUrl}/map/${spot.slug}`),
  ];
  await Promise.all([
    fs.writeFile(path.join(DIST_DIR, "sitemap.xml"), buildSitemapXml(sitemapUrls), "utf-8"),
    fs.writeFile(path.join(DIST_DIR, "robots.txt"), buildRobotsTxt(siteBaseUrl), "utf-8"),
    fs.rm(path.join(DIST_DIR, "assets", "aistudio"), { recursive: true, force: true }).catch(() => {}),
  ]);

  console.log(
    `Prerendering complete (${data.allAthletes.length} athletes, ${targets.length} profile routes, ${data.spots.length} spots, sitemap.xml, robots.txt) in ${((Date.now() - startTime) / 1000).toFixed(2)}s -> ${siteBaseUrl}`,
  );
}

run().catch((err) => {
  console.error("Prerender failed:", err);
  process.exit(1);
});
