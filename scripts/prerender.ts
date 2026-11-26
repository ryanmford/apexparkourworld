import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { CONFIG } from "../src/lib/apw-utils.ts";
import {
  computeAPWState,
  extractCoachNamesFromCsv,
  type RawAPWPayloads,
} from "../src/lib/apw-compute.ts";
import {
  buildAthleteOgSvg,
  buildGlobalOgSvg,
  renderSvgToPng,
} from "../src/lib/apw-og.ts";
import type { Athlete, ComputedAPWState } from "../src/types.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.join(__dirname, "..");
const DIST_DIR = path.join(ROOT, "dist");

function escapeHtml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function fetchCsvWithTimeout(url: string, timeoutMs = 15000): Promise<string> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
      if (res.ok) return await res.text();
    } catch {
      // retry once
    }
  }
  return "";
}

async function fetchLiveState(): Promise<ComputedAPWState> {
  const cb = Date.now();
  const exportUrl = (sheetId: string, gid: string) =>
    `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=${gid}&cb=${cb}`;
  const namedUrl = (sheetId: string, sheetName: string) =>
    `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheetName)}&cb=${cb}`;

  console.log("Fetching live Google Sheets data for static prerender...");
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
        csv: await fetchCsvWithTimeout(namedUrl(CONFIG.COACHES_SHEET_ID, name), 10000),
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

  return computeAPWState(payload);
}

interface PageMeta {
  title: string;
  description: string;
  imageUrl: string;
  imageAlt: string;
  canonicalUrl: string;
}

function injectMetaTags(template: string, meta: PageMeta): string {
  const safeTitle = escapeHtml(meta.title);
  const safeDesc = escapeHtml(meta.description);
  const safeImage = escapeHtml(meta.imageUrl);
  const safeAlt = escapeHtml(meta.imageAlt);
  const safeUrl = escapeHtml(meta.canonicalUrl);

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

function describeAthlete(athlete: Athlete): string {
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
  return (
    parts.join(" · ") ||
    `${athlete.name}'s verified public progression record on APEX PARKOUR WORLD.`
  );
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

  const indexPath = path.join(DIST_DIR, "index.html");
  const baseHtml = await fs.readFile(indexPath, "utf-8");

  const data = await fetchLiveState();

  // Save static snapshot for instant first-paint hydration on GitHub Pages
  await fs.writeFile(path.join(DIST_DIR, "snapshot.json"), JSON.stringify(data));
  await fs.writeFile(path.join(DIST_DIR, ".nojekyll"), "");

  const ogDir = path.join(DIST_DIR, "og");
  await fs.mkdir(ogDir, { recursive: true });

  // Pre-render global routes + OG images
  const globalViews: Array<{
    key: "home" | "players" | "coaches" | "hof";
    routeDir: string;
    title: string;
    description: string;
    alt: string;
  }> = [
    {
      key: "home",
      routeDir: "home",
      title: "APEX PARKOUR WORLD",
      description:
        "Track belt progressions across Speed, Skill, and Style, Foundations video proofs, and Coaching Certifications on the public record.",
      alt: "APEX PARKOUR WORLD public progression record",
    },
    {
      key: "players",
      routeDir: "players",
      title: "Players Leaderboard | APEX PARKOUR WORLD",
      description: `${data.kpiStats.totalPlayers} players across ${data.kpiStats.totalCountries} countries on the APEX PARKOUR WORLD public record.`,
      alt: "APEX PARKOUR WORLD Players Leaderboard",
    },
    {
      key: "coaches",
      routeDir: "coaches",
      title: "Coaches Leaderboard | APEX PARKOUR WORLD",
      description: `${data.coaches.length} coaches tracking L1, Strength, Speed, and L2 certification progress on APEX PARKOUR WORLD.`,
      alt: "APEX PARKOUR WORLD Coaches Leaderboard",
    },
    {
      key: "hof",
      routeDir: "hof",
      title: "Hall of Fame | APEX PARKOUR WORLD",
      description: `All-time cross-discipline progression records across ${data.kpiStats.totalPlayers} players and ${data.kpiStats.totalCountries} countries.`,
      alt: "APEX PARKOUR WORLD Hall of Fame",
    },
  ];

  for (const view of globalViews) {
    const ogFile = `${view.key}.png`;
    const png = renderSvgToPng(buildGlobalOgSvg(data, view.key));
    await fs.writeFile(path.join(ogDir, ogFile), png);

    const html = injectMetaTags(baseHtml, {
      title: view.title,
      description: view.description,
      imageUrl: `${siteBaseUrl}/og/${ogFile}`,
      imageAlt: view.alt,
      canonicalUrl: `${siteBaseUrl}/${view.routeDir}`,
    });

    if (view.key === "home") {
      await fs.writeFile(indexPath, html);
    }
    const dir = path.join(DIST_DIR, view.routeDir);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, "index.html"), html);
  }

  // Pre-render all player & coach profile pages + OG share cards
  const targets: Array<{ athlete: Athlete; section: "players" | "coaches" }> = [];
  for (const athlete of data.allAthletes) {
    if (athlete.totalRuns > 0 || !athlete.coaching) {
      targets.push({ athlete, section: "players" });
    }
    if (athlete.coaching) {
      targets.push({ athlete, section: "coaches" });
    }
  }

  console.log(`Pre-rendering ${targets.length} athlete/coach pages and OG cards...`);
  await runWithConcurrency(targets, 12, async ({ athlete, section }) => {
    const ogType = section === "coaches" ? "coach" : "player";
    const ogFile = `${ogType}-${athlete.slug}.png`;
    const png = renderSvgToPng(buildAthleteOgSvg(athlete, ogType));
    await fs.writeFile(path.join(ogDir, ogFile), png);

    const html = injectMetaTags(baseHtml, {
      title: `${athlete.name} | APEX PARKOUR WORLD`,
      description: describeAthlete(athlete),
      imageUrl: `${siteBaseUrl}/og/${ogFile}`,
      imageAlt: `${athlete.name} — APEX PARKOUR WORLD Public Record`,
      canonicalUrl: `${siteBaseUrl}/${section}/${athlete.slug}`,
    });

    const routeDir = path.join(DIST_DIR, section, athlete.slug);
    await fs.mkdir(routeDir, { recursive: true });
    await fs.writeFile(path.join(routeDir, "index.html"), html);
  });

  console.log(
    `Prerendering complete (${data.allAthletes.length} athletes, ${targets.length} routes) in ${((Date.now() - startTime) / 1000).toFixed(2)}s -> ${siteBaseUrl}`,
  );
}

run().catch((err) => {
  console.error("Prerender failed:", err);
  process.exit(1);
});
