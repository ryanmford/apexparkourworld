import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { serializeDirectorySnapshot, serializeSnapshot } from "../src/lib/apw-utils.ts";
import { computeAPWState } from "../src/lib/apw-compute.ts";
import { fetchAPWPayloads } from "../src/lib/apw-sheets.ts";
import { buildAthleteJsonLd, describeAthlete, injectMetaTags } from "../src/lib/apw-meta.ts";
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

async function fetchLiveState(): Promise<ComputedAPWState> {
  console.log("Fetching live Google Sheets data for static prerender...");
  const payload = await fetchAPWPayloads({
    timeoutMs: 15000,
    memberTimeoutMs: 10000,
    retries: 1,
    batchSize: 8,
  });
  return computeAPWState(payload);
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
  const baseHtml = await fs.readFile(indexPath, "utf-8");

  const data = await fetchLiveState();

  const athletesDir = path.join(DIST_DIR, "athletes");
  await fs.mkdir(athletesDir, { recursive: true });

  // Save deduplicated full & lean directory snapshots plus per-athlete static JSON for lazy hydration
  await Promise.all([
    fs.writeFile(
      path.join(DIST_DIR, "snapshot.json"),
      JSON.stringify(serializeSnapshot(data)),
    ),
    fs.writeFile(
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
    const png = renderSvgToPng(buildGlobalOgSvg(data, view.key, siteHost));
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
      // Clean SPA fallback for static hosts without pinning unknown paths to /home canonical
      const fallbackHtml = injectMetaTags(baseHtml, {
        title: view.title,
        description: view.description,
        imageUrl: `${siteBaseUrl}/og/${ogFile}`,
        imageAlt: view.alt,
      });
      await fs.writeFile(path.join(DIST_DIR, "404.html"), fallbackHtml);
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
    const png = renderSvgToPng(buildAthleteOgSvg(athlete, ogType, siteHost));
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

  console.log(
    `Prerendering complete (${data.allAthletes.length} athletes, ${targets.length} routes) in ${((Date.now() - startTime) / 1000).toFixed(2)}s -> ${siteBaseUrl}`,
  );
}

run().catch((err) => {
  console.error("Prerender failed:", err);
  process.exit(1);
});
