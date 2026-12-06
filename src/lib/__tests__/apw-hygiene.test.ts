import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildSisterAppUrl,
  createFoldedSlug,
  foldSpecialLatin,
  getCoachCertPalette,
  normalizeForSearch,
  rankSearchMatch,
} from "../apw-utils";
import { resolveAthleteLookup, resolveSpotLookup } from "../apw-meta";
import {
  CLUSTER_MAX_ZOOM,
  DEFAULT_ZOOM,
  SINGLE_SPOT_FOCUS_ZOOM,
  buildSpotsGeoJson,
} from "../../components/views/map/map-utils";
import {
  buildAthleteOgSvg,
  fetchTwemojiFlagWithMeta,
  getCoachCertHexStyle,
  pruneUnusedFlagCacheFiles,
  resetTwemojiFlagCacheForTests,
} from "../apw-og";
import { resolveInitialRouteKey } from "../route-preload";
import type { Athlete, SpotRecord } from "../../types";

const SRC_ROOT = path.resolve(process.cwd(), "src");

function collectTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "__tests__" || entry.name === "node_modules") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe("APW source hygiene contracts", () => {
  const allSrcFiles = collectTsFiles(SRC_ROOT);
  const componentFiles = collectTsFiles(path.join(SRC_ROOT, "components"));

  it("never calls window.alert, window.confirm, or window.open in src/", () => {
    const violations: string[] = [];
    for (const file of allSrcFiles) {
      const content = fs.readFileSync(file, "utf-8");
      if (/\bwindow\.(alert|confirm|open)\s*\(/.test(content)) {
        violations.push(path.relative(process.cwd(), file));
      }
    }
    expect(violations).toEqual([]);
  });

  it("uses Level-Up System terminology without legacy belt or wristband wording in UI/meta", () => {
    const targets = [
      ...componentFiles,
      path.join(SRC_ROOT, "lib/apw-meta.ts"),
      path.join(SRC_ROOT, "lib/apw-og.ts"),
      path.join(SRC_ROOT, "lib/apw-story-card.ts"),
    ];
    const violations: string[] = [];
    for (const file of targets) {
      const content = fs.readFileSync(file, "utf-8");
      if (/\b(belts?|wristbands?)\b/i.test(content)) {
        violations.push(path.relative(process.cwd(), file));
      }
    }
    expect(violations).toEqual([]);
  });

  it("keeps all search input placeholders strictly lowercase", () => {
    const violations: string[] = [];
    const placeholderRegex = /placeholder\s*=\s*"([^"]*search[^"]*)"/gi;
    for (const file of componentFiles) {
      const content = fs.readFileSync(file, "utf-8");
      for (const match of content.matchAll(placeholderRegex)) {
        const value = match[1];
        if (value.startsWith("Search")) {
          violations.push(`${path.relative(process.cwd(), file)}: "${value}"`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("enforces >=44px mobile touch targets on explicit min-h classes in interactive buttons and links", () => {
    const violations: string[] = [];
    // Inspect <button ...> and <a ...> opening tags for bare min-h-[20px..43px] without a responsive prefix
    const interactiveTagRegex = /<(?:button|a)\b[\s\S]*?>/g;
    const smallMinHeightRegex = /(?<![a-z0-9]:)min-h-\[(?:2\d|3\d|4[0-3])px\]/g;
    for (const file of componentFiles) {
      const content = fs.readFileSync(file, "utf-8");
      for (const tagMatch of content.matchAll(interactiveTagRegex)) {
        const matches = tagMatch[0].match(smallMinHeightRegex);
        if (matches && matches.length > 0) {
          violations.push(`${path.relative(process.cwd(), file)}: ${matches.join(", ")}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("uses standardized 'Apex Movement CO' branding and omits unbuilt apexfreerun.com outbound links", () => {
    const targets = [
      path.join(SRC_ROOT, "components/common/APWHeader.tsx"),
      path.join(SRC_ROOT, "components/common/APWFooter.tsx"),
      path.join(SRC_ROOT, "components/views/home/HomeHero.tsx"),
    ];
    const violations: string[] = [];
    for (const file of targets) {
      const content = fs.readFileSync(file, "utf-8");
      if (/\bApex Movement\b(?!\s+CO\b)/i.test(content)) {
        violations.push(`${path.relative(process.cwd(), file)}: missing CO`);
      }
    }
    for (const file of allSrcFiles) {
      const content = fs.readFileSync(file, "utf-8");
      if (/apexfreerun\.com/i.test(content)) {
        violations.push(`${path.relative(process.cwd(), file)}: premature apexfreerun.com link`);
      }
    }
    expect(violations).toEqual([]);
  });

  it("eliminates legacy SPD/SKL/STL/Spd/Skl/Stl discipline abbreviations across UI, meta, OG, and story cards", () => {
    const targets = [
      ...componentFiles,
      path.join(SRC_ROOT, "lib/apw-meta.ts"),
      path.join(SRC_ROOT, "lib/apw-og.ts"),
      path.join(SRC_ROOT, "lib/apw-story-card.ts"),
    ];
    const violations: string[] = [];
    for (const file of targets) {
      const content = fs.readFileSync(file, "utf-8");
      if (/\b(SPD|SKL|STL|Spd|Skl|Stl)\b/.test(content)) {
        violations.push(path.relative(process.cwd(), file));
      }
    }
    expect(violations).toEqual([]);
  });

  it("keeps mobile-visible overlays and nav dock free of unprefixed backdrop-blur classes", () => {
    const targets = [
      path.join(SRC_ROOT, "components/common/APWNavDock.tsx"),
      path.join(SRC_ROOT, "components/common/APWBaseModal.tsx"),
      path.join(SRC_ROOT, "components/common/APWModalShell.tsx"),
      path.join(SRC_ROOT, "components/common/APWVideoModal.tsx"),
      path.join(SRC_ROOT, "components/common/APWGlobalSearch.tsx"),
      path.join(SRC_ROOT, "components/views/map/MapTopBar.tsx"),
      path.join(SRC_ROOT, "components/views/map/MapCanvas.tsx"),
    ];
    const unprefixedBlurRegex = /(?<![a-z0-9]:)backdrop-blur-(?:xs|sm|md|lg|xl|2xl|3xl)\b/;
    const violations: string[] = [];
    for (const file of targets) {
      const content = fs.readFileSync(file, "utf-8");
      if (unprefixedBlurRegex.test(content)) {
        violations.push(path.relative(process.cwd(), file));
      }
    }
    expect(violations).toEqual([]);
  });

  it("keeps static 404.html marked noindex without leaking Page Not Found into OG tags", () => {
    const prerenderSrc = fs.readFileSync(
      path.resolve(process.cwd(), "scripts/prerender.ts"),
      "utf-8",
    );
    expect(prerenderSrc).toContain('name="robots" content="noindex, nofollow"');
    expect(prerenderSrc).not.toContain("Page Not Found | APEX PARKOUR WORLD");
  });

  it("layers APWVideoModal above APWModalShell and APWBaseModal (z-[260])", () => {
    const videoModalSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/common/APWVideoModal.tsx"),
      "utf-8",
    );
    expect(videoModalSrc).toContain("z-[260]");
  });

  it("maintains a single canonical package-lock.json without stale bun/yarn/pnpm lockfiles", () => {
    const repoRoot = process.cwd();
    expect(fs.existsSync(path.join(repoRoot, "package-lock.json"))).toBe(true);
    expect(fs.existsSync(path.join(repoRoot, "bun.lock"))).toBe(false);
    expect(fs.existsSync(path.join(repoRoot, "bun.lockb"))).toBe(false);
    expect(fs.existsSync(path.join(repoRoot, "yarn.lock"))).toBe(false);
    expect(fs.existsSync(path.join(repoRoot, "pnpm-lock.yaml"))).toBe(false);
  });

  it("keeps MapTopBar and MapCanvas completely free of backdrop-blur over the WebGL canvas", () => {
    const mapOverlays = [
      path.join(SRC_ROOT, "components/views/map/MapTopBar.tsx"),
      path.join(SRC_ROOT, "components/views/map/MapCanvas.tsx"),
    ];
    for (const file of mapOverlays) {
      const content = fs.readFileSync(file, "utf-8");
      expect(content).not.toMatch(/backdrop-blur-/);
    }
  });

  it("ships self-hosted variable .woff2 fonts without third-party Google Fonts requests in index.html", () => {
    const repoRoot = process.cwd();
    const expectedFonts = [
      "inter-latin-wght-normal.woff2",
      "inter-latin-ext-wght-normal.woff2",
      "space-grotesk-latin-wght-normal.woff2",
      "space-grotesk-latin-ext-wght-normal.woff2",
      "jetbrains-mono-latin-wght-normal.woff2",
      "jetbrains-mono-latin-ext-wght-normal.woff2",
    ];
    for (const file of expectedFonts) {
      const fullPath = path.join(repoRoot, "public/fonts", file);
      expect(fs.existsSync(fullPath)).toBe(true);
      expect(fs.statSync(fullPath).size).toBeGreaterThan(10_000);
    }
    const indexHtml = fs.readFileSync(path.join(repoRoot, "index.html"), "utf-8");
    expect(indexHtml).not.toContain("fonts.googleapis.com");
    expect(indexHtml).not.toContain("fonts.gstatic.com");
  });
});

describe("rankSearchMatch & special-Latin diacritic parity", () => {
  it("ranks exact (0) < prefix (1) < word-boundary (2) < substring (3) < miss (4) and normalizes diacritics", () => {
    const exact = rankSearchMatch("José", "jose");
    const prefix = rankSearchMatch("Josephine", "jose");
    const wordBoundary = rankSearchMatch("San José Plaza", "jose");
    const substring = rankSearchMatch("Majoséline", "jose");
    const miss = rankSearchMatch("Boulder", "jose");

    expect(exact).toBe(0);
    expect(prefix).toBe(1);
    expect(wordBoundary).toBe(2);
    expect(substring).toBe(3);
    expect(miss).toBe(4);
  });

  it("folds special Latin characters (ø, ł, ß/ẞ, æ, œ, đ, þ, ı/İ, ħ, ŧ, ŀ) across search and fallback entity lookup", () => {
    expect(foldSpecialLatin("Søren Łódź Straße GROẞ Ægir Œuvre Đorđe Þór Işık İstanbul Ħamrun Ŧáł Ŀleida")).toBe(
      "Soren Lódź Strasse GROSs Aegir Oeuvre Dorde Thór Işik Istanbul Hamrun Tál Lleida",
    );
    expect(normalizeForSearch("Søren Łódź Straße Ægir Œuvre Đorđe Þór Işık İstanbul")).toBe(
      "soren lodz strasse aegir oeuvre dorde thor isik istanbul",
    );
    expect(normalizeForSearch("Łódź")).toBe("lodz");
    expect(rankSearchMatch("Søren Hansen", "soren")).toBe(1);
    expect(rankSearchMatch("Işık Kaya", "isik")).toBe(1);
    expect(createFoldedSlug("ÉVRY 1")).toBe("evry-1");
    expect(createFoldedSlug("Søren Hansen")).toBe("soren-hansen");
    expect(createFoldedSlug("Işık İstanbul")).toBe("isik-istanbul");

    const athlete = {
      slug: "sren-hansen",
      name: "Søren Hansen",
    } as Athlete;
    expect(resolveAthleteLookup("soren-hansen", [athlete])).toBe(athlete);
    expect(resolveAthleteLookup("søren-hansen", [athlete])).toBe(athlete);
    expect(resolveAthleteLookup("sren-hansen", [athlete])).toBe(athlete);

    const spot = {
      id: "spot-evry-1",
      slug: "evry-1",
      name: "ÉVRY 1",
    } as SpotRecord;
    expect(resolveSpotLookup("évry-1", [spot])).toBe(spot);
    expect(resolveSpotLookup("evry-1", [spot])).toBe(spot);
  });

  it("returns 4 (no match) for empty queries or empty text", () => {
    expect(rankSearchMatch("Alex", "")).toBe(4);
    expect(rankSearchMatch("", "alex")).toBe(4);
    expect(rankSearchMatch("Alex", "   ")).toBe(4);
  });

  it("inserts ?theme= before #fragments in buildSisterAppUrl and keeps Coach cert palette distinct from Player tiers", () => {
    expect(buildSisterAppUrl("https://apexmovement.co/#programs", { theme: "dark" })).toBe(
      "https://apexmovement.co?theme=dark#programs",
    );
    expect(
      buildSisterAppUrl("https://apexspeedrun.com", {
        path: "/courses/central-plaza#leaderboard",
        theme: "light",
      }),
    ).toBe("https://apexspeedrun.com/courses/central-plaza?theme=light#leaderboard");

    expect(getCoachCertPalette(0).bar).toContain("zinc");
    expect(getCoachCertPalette(45).bar).toContain("sky");
    expect(getCoachCertPalette(100).bar).toContain("emerald");

    expect(getCoachCertHexStyle(0)).toMatchObject({ border: "#27272a", label: "NOT STARTED" });
    expect(getCoachCertHexStyle(45)).toMatchObject({ border: "#38bdf8", label: "IN PROGRESS" });
    expect(getCoachCertHexStyle(100)).toMatchObject({ border: "#10b981", label: "CERTIFIED" });

    const coachSvg = buildAthleteOgSvg(
      {
        id: "coach-maya",
        slug: "coach-maya",
        name: "Coach Maya",
        gender: "open",
        flag: "🇺🇸",
        totalRuns: 0,
        level: 0,
        speedRuns: 0,
        speedLevel: 0,
        skillRuns: 0,
        skillLevel: 0,
        freeRuns: 0,
        freeLevel: 0,
        uniqueCountries: 1,
        uniqueCities: 1,
        countries: ["USA"],
        cities: ["Denver"],
        runs: [],
        audits: [],
        setterCourses: [],
        searchKey: "coach maya",
        coaching: { l1: 100, strength: 45, speed: 0, l2: 100, total: 245 },
      },
      "coach",
    );
    expect(coachSvg).toContain("CERTIFIED");
    expect(coachSvg).toContain("IN PROGRESS");
    expect(coachSvg).toContain("NOT STARTED");
    expect(coachSvg).not.toContain("ETHER");

    expect(resolveInitialRouteKey("/")).toBe("home");
    expect(resolveInitialRouteKey("/map/civic-center")).toBe("map");
    expect(resolveInitialRouteKey("/players/maya-pace")).toBe("rankings");
    expect(resolveInitialRouteKey("/setters")).toBe("rankings");
    expect(resolveInitialRouteKey("/coaches/maya-pace")).toBe("rankings");
    expect(resolveInitialRouteKey("/hof")).toBe("hof");
    expect(resolveInitialRouteKey("/apexparkourworld/map", "/apexparkourworld/")).toBe("map");
  });
});

describe("Mapbox high-zoom labels & Denver viewport defaults", () => {
  it("uses tuned globe zoom, cluster cutoff, and single-spot focus zoom", () => {
    expect(DEFAULT_ZOOM).toBe(2.2);
    expect(CLUSTER_MAX_ZOOM).toBe(12);
    expect(SINGLE_SPOT_FOCUS_ZOOM).toBe(16);
  });

  it("builds truncated spotLabel on top stacked feature only", () => {
    const base = {
      track: "skill" as const,
      city: "Denver",
      state: "CO",
      country: "USA",
      flag: "🇺🇸",
      leadNames: [],
      leadSlugs: [],
      assistNames: [],
      assistSlugs: [],
    };
    const spots: SpotRecord[] = [
      {
        ...base,
        id: "s1",
        slug: "s1",
        name: "Very Long Rooftop Precision Challenge Line",
        lat: 39.7392,
        lng: -104.9903,
      },
      {
        ...base,
        id: "s2",
        slug: "s2",
        name: "Civic Center Rail",
        lat: 39.7392,
        lng: -104.9903,
      },
    ];
    const geo = buildSpotsGeoJson(spots, new Set());
    expect(geo.features[0].properties.isStackTop).toBe(0);
    expect(geo.features[0].properties.spotLabel).toBe("");
    expect(geo.features[1].properties.isStackTop).toBe(1);
    expect(geo.features[1].properties.spotLabel).toBe("Civic Center Rail +1");
  });
});

describe("Twemoji flag disk cache + pruning", () => {
  it("fetches from network once, serves disk cache across memory resets, rejects unsafe SVG, and prunes orphans", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "apw-flag-cache-"));
    const validSvg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><rect width="36" height="36" fill="#0052b4"/></svg>';

    try {
      resetTwemojiFlagCacheForTests();
      let fetchCount = 0;
      const mockFetch = (async () => {
        fetchCount += 1;
        return new Response(validSvg, {
          status: 200,
          headers: { "content-type": "image/svg+xml" },
        });
      }) as unknown as typeof fetch;

      // 1. Cold network fetch writes disk cache
      const first = await fetchTwemojiFlagWithMeta("🇺🇸", {
        cacheDir: tmpDir,
        fetchImpl: mockFetch,
      });
      expect(first.source).toBe("network");
      expect(first.cacheFilename).toBe("1f1fa-1f1f8.svg");
      expect(first.dataUri).toMatch(/^data:image\/svg\+xml;base64,/);
      expect(fetchCount).toBe(1);

      // 2. Second call hits in-memory cache
      const second = await fetchTwemojiFlagWithMeta("🇺🇸", {
        cacheDir: tmpDir,
        fetchImpl: mockFetch,
      });
      expect(second.source).toBe("memory");
      expect(fetchCount).toBe(1);

      // 3. After memory reset, hits disk cache without calling fetch
      resetTwemojiFlagCacheForTests();
      const third = await fetchTwemojiFlagWithMeta("🇺🇸", {
        cacheDir: tmpDir,
        fetchImpl: mockFetch,
      });
      expect(third.source).toBe("disk");
      expect(third.dataUri).toBe(first.dataUri);
      expect(fetchCount).toBe(1);

      // 4. Rejects malicious SVG containing <script>
      const badFetch = (async () =>
        new Response('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', {
          status: 200,
        })) as unknown as typeof fetch;
      const rejected = await fetchTwemojiFlagWithMeta("🇫🇷", {
        cacheDir: tmpDir,
        fetchImpl: badFetch,
      });
      expect(rejected.dataUri).toBeNull();
      expect(rejected.source).toBe("none");

      // 5. Prunes stale orphan .svg files while retaining active flags
      fs.writeFileSync(path.join(tmpDir, "1f1ec-1f1e7.svg"), validSvg, "utf-8");
      const pruned = await pruneUnusedFlagCacheFiles(tmpDir, new Set(["1f1fa-1f1f8.svg"]));
      expect(pruned).toBe(1);
      expect(fs.existsSync(path.join(tmpDir, "1f1fa-1f1f8.svg"))).toBe(true);
      expect(fs.existsSync(path.join(tmpDir, "1f1ec-1f1e7.svg"))).toBe(false);
    } finally {
      resetTwemojiFlagCacheForTests();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
