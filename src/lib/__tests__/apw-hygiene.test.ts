import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  MAX_WALKING_ROUTE_STOPS,
  UTM_STORAGE_KEY,
  buildSessionWalkingRouteUrl,
  buildSisterAppUrl,
  buildSpotSetAuditTemplate,
  buildTimestampedVideoUrl,
  captureIncomingUtmParams,
  cleanFoundationsAssignmentTitle,
  computeSessionQueueProjection,
  createFoldedSlug,
  extractGoogleDriveResourceKey,
  extractInstagramShortcode,
  extractInstagramSlideIndex,
  extractYouTubeId,
  foldSpecialLatin,
  formatEntityFlags,
  getCoachCertPalette,
  getLevelConfig,
  getTrackTextColor,
  hydrateSnapshot,
  isAllowedUtmForwardHost,
  isAthleteDetailsHydrated,
  isInstagramUrl,
  matchesSingleCharAthletePrefix,
  normalizeForSearch,
  parseUtcDateTimestamp,
  rankSearchMatch,
  resolveCountryEntities,
  resolveExternalVideoHostMeta,
  resolveVideoEmbed,
  resolveVideoThumbnailUrl,
  serializeDirectorySnapshot,
  withStoredUtmParams,
} from "../apw-utils";
import {
  computeAPWState,
  validateSnapshotContinuity,
  type RawAPWPayloads,
  type SnapshotContinuityBaseline,
} from "../apw-compute";
import { appendPromoUtm, getEligiblePromos } from "../promo-policy";
import {
  buildCspPolicy,
  extractInlineScriptHashes,
  injectStaticCspMeta,
  rewriteWorkboxIndexRevision,
  shouldIncludeFrameAncestorsForHost,
} from "../apw-static-csp";
import { ByteBoundedLru } from "../byte-bounded-lru";
import { normalizeForSearch as normalizeDirect } from "../text-normalize";
import { resolveVideoEmbed as resolveVideoEmbedDirect } from "../video-embeds";
import { resolveCountryEntities as resolveCountryEntitiesDirect } from "../geo-flags";
import { buildSessionWalkingRouteUrl as buildSessionRouteDirect } from "../session-route";
import {
  OG_IMAGE_CACHE_BUST,
  getStaticRouteOgTitle,
  getStaticRouteTitle,
  injectMetaTags,
  isKnownAppRoute,
  resolveAthleteLookup,
  resolveSpotLookup,
} from "../apw-meta";
import {
  CLUSTER_MAX_ZOOM,
  DEFAULT_ZOOM,
  SINGLE_SPOT_FOCUS_ZOOM,
  buildApwClusterDonutExpression,
  buildSessionRouteGeoJson,
  buildSessionShareUrl,
  buildSpotFootprintGeoJson,
  buildSpotsGeoJson,
  buildStreetViewPanoUrl,
  computeCircuitTerrainStats,
  computeSessionCircuitDistanceKm,
  optimizeNearestNeighborCircuit,
  parseCircuitUrlParams,
  renderApwClusterDonutSprite,
} from "../../components/views/map/map-utils";
import { detectIOSBrowserState } from "../../hooks/usePWAInstall";
import {
  HAS_INTER,
  OG_SAFE_BOTTOM_Y,
  buildAthleteOgSvg,
  buildEntityBackdropLookup,
  buildGlobalOgSvg,
  buildSpotOgSvg,
  fetchTwemojiFlagWithMeta,
  getCoachCertHexStyle,
  pruneUnusedFlagCacheFiles,
  pruneUnusedRenderedOgCacheFiles,
  renderSvgToPngCached,
  resetTwemojiFlagCacheForTests,
} from "../apw-og";
import { validateSheetCsvPayload } from "../apw-sheets";
import { resolveInitialThemeMode, useAppStore } from "../../store/useAppStore";
import {
  buildAthletePersonSuggestions,
  extractCoordsFromMapsUrl,
  filterPersonSuggestions,
  findClosestSpotWithinMeters,
  formatSpotCityCountry,
  parseAndFormatCoordinates,
  parseMapboxReverseFeatures,
} from "../submit-geo";
import { STAT_DEFINITIONS, getCompareRowHintKey } from "../stat-definitions";
import {
  ensureMapboxPreconnect,
  isSlowOrSaveDataConnection,
  resolveInitialProfileSlug,
  resolveInitialRouteKey,
} from "../route-preload";
import {
  MAX_SESSION_QUEUE_SPOTS,
  SESSION_QUEUE_STORAGE_KEY,
  cleanCircuitTitle,
  useSessionQueueStore,
} from "../../store/useSessionQueueStore";
import { useDataStore } from "../../store/useDataStore";
import { hasPositiveSortMetric } from "../../components/list/leaderboard/LeaderboardShared";
import {
  clearInMemoryAthleteDetailsForTests,
  fetchAthleteDetail,
  prefetchAthleteDetail,
} from "../../hooks/useAPWData";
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

  it("uses standardized 'Apex Movement CO', 'Apex Speed Run', and 'Apex Skill Run' sister-app branding and omits unbuilt apexfreerun.com outbound links", () => {
    const targets = [
      path.join(SRC_ROOT, "components/common/APWHeader.tsx"),
      path.join(SRC_ROOT, "components/common/APWFooter.tsx"),
    ];
    const violations: string[] = [];
    for (const file of targets) {
      const content = fs.readFileSync(file, "utf-8");
      if (/\bApex Movement\b(?!\s+CO\b)/i.test(content)) {
        violations.push(`${path.relative(process.cwd(), file)}: missing CO`);
      }
    }
    const homeHeroContent = fs.readFileSync(
      path.join(SRC_ROOT, "components/views/home/HomeHero.tsx"),
      "utf-8",
    );
    expect(homeHeroContent).not.toContain("buildSisterAppUrl");
    expect(homeHeroContent).toContain("100dvh-186px");

    const abbreviatedSisterLabelRegex =
      /(?:>\s*(?:Open\s+)?(?:Speed|Skill)\s+Run\s*<|["'`](?:Open\s+)?(?:Speed|Skill)\s+Run["'`])/;
    for (const file of componentFiles) {
      const content = fs.readFileSync(file, "utf-8");
      if (abbreviatedSisterLabelRegex.test(content)) {
        violations.push(
          `${path.relative(process.cwd(), file)}: abbreviated sister-app label missing 'Apex ' prefix`,
        );
      }
    }
    for (const file of allSrcFiles) {
      const content = fs.readFileSync(file, "utf-8");
      if (/apexfreerun\.com/i.test(content)) {
        violations.push(`${path.relative(process.cwd(), file)}: premature apexfreerun.com link`);
      }
    }
    expect(fs.existsSync(path.resolve(process.cwd(), "public/assets/aistudio"))).toBe(false);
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
      path.join(SRC_ROOT, "components/common/APWHeader.tsx"),
      path.join(SRC_ROOT, "components/common/APWNavDock.tsx"),
      path.join(SRC_ROOT, "components/common/APWBaseModal.tsx"),
      path.join(SRC_ROOT, "components/common/APWModalShell.tsx"),
      path.join(SRC_ROOT, "components/common/APWFoundationsModal.tsx"),
      path.join(SRC_ROOT, "components/common/APWVideoModal.tsx"),
      path.join(SRC_ROOT, "components/common/APWGlobalSearch.tsx"),
      path.join(SRC_ROOT, "components/inspector/passport/StoryCardPreviewModal.tsx"),
      path.join(SRC_ROOT, "components/views/map/MapTopBar.tsx"),
      path.join(SRC_ROOT, "components/views/map/MapCanvas.tsx"),
      path.join(SRC_ROOT, "components/views/map/SessionQueueDrawer.tsx"),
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

  it("keeps MapTopBar, MapCanvas, and SpotPreviewCard completely free of backdrop-blur over the WebGL canvas", () => {
    const mapOverlays = [
      path.join(SRC_ROOT, "components/views/map/MapTopBar.tsx"),
      path.join(SRC_ROOT, "components/views/map/MapCanvas.tsx"),
      path.join(SRC_ROOT, "components/views/map/SpotPreviewCard.tsx"),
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
    expect(indexHtml).toContain("favicon-32x32.png");
    expect(indexHtml).not.toContain("https://api.mapbox.com");

    const favicon32 = path.join(repoRoot, "public/favicon-32x32.png");
    expect(fs.existsSync(favicon32)).toBe(true);
    expect(fs.statSync(favicon32).size).toBeGreaterThan(100);
  });

  it("locks all horizontal scroll rails (overflow-x-auto / overflow-x-scroll) to 1D horizontal scrolling with overflow-y-hidden", () => {
    const violations: string[] = [];
    const classAttrRegex = /className\s*=\s*(?:"([^"]+)"|\{[^}]*"([^"]+)"[^}]*\})/g;
    for (const file of componentFiles) {
      const content = fs.readFileSync(file, "utf-8");
      for (const match of content.matchAll(classAttrRegex)) {
        const classList = match[1] || match[2] || "";
        if (/\boverflow-x-(?:auto|scroll)\b/.test(classList)) {
          if (!/\boverflow-y-(?:hidden|clip)\b/.test(classList)) {
            violations.push(`${path.relative(process.cwd(), file)}: "${classList}"`);
          }
        }
      }
    }
    expect(violations).toEqual([]);

    const passportSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/inspector/PlayerPassport.tsx"),
      "utf-8",
    );
    expect(passportSrc).not.toContain("-mb-px");
  });

  it("locks modal backdrops with touch-none, pins APWModalShell dialog headers sticky top-0, and protects nested scrollers in useSwipeSheet", () => {
    const backdropTargets = [
      path.join(SRC_ROOT, "components/common/APWBaseModal.tsx"),
      path.join(SRC_ROOT, "components/common/APWModalShell.tsx"),
      path.join(SRC_ROOT, "components/common/APWVideoModal.tsx"),
      path.join(SRC_ROOT, "components/common/APWGlobalSearch.tsx"),
      path.join(SRC_ROOT, "components/inspector/passport/StoryCardPreviewModal.tsx"),
    ];
    for (const file of backdropTargets) {
      const content = fs.readFileSync(file, "utf-8");
      expect(content).toMatch(/apw-backdrop-in[^"\n]*\btouch-none\b/);
    }

    const stickyHeaderTargets = [
      path.join(SRC_ROOT, "components/common/APWSubmitModal.tsx"),
      path.join(SRC_ROOT, "components/common/APWFooter.tsx"),
      path.join(SRC_ROOT, "components/common/APWFoundationsModal.tsx"),
    ];
    for (const file of stickyHeaderTargets) {
      const content = fs.readFileSync(file, "utf-8");
      expect(content).toMatch(/\bsticky top-0\b/);
    }

    const swipeSrc = fs.readFileSync(path.join(SRC_ROOT, "hooks/useSwipeSheet.ts"), "utf-8");
    expect(swipeSrc).toContain("isInsideNestedActiveScroller");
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

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe("APW-024 ecosystem upgrades (Mapbox preconnect, UTMs, static CSP, Session Queue & zero-render prefetch)", () => {
  it("injects lazy Mapbox preconnect link into document.head only once", () => {
    const appended: Array<{ rel: string; href: string; crossOrigin: string }> = [];
    const mockHead = {
      querySelector: (selector: string) =>
        selector.includes("https://api.mapbox.com") && appended.length > 0 ? appended[0] : null,
      appendChild: (el: { rel: string; href: string; crossOrigin: string }) => {
        appended.push(el);
        return el;
      },
    };
    try {
      vi.stubGlobal("document", {
        head: mockHead,
        createElement: () => ({ rel: "", href: "", crossOrigin: "" }),
      });
      ensureMapboxPreconnect();
      ensureMapboxPreconnect();
      expect(appended).toHaveLength(1);
      expect(appended[0]).toEqual({
        rel: "preconnect",
        href: "https://api.mapbox.com",
        crossOrigin: "",
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("captures incoming utm_* params only when utm_source is anchored, blocks non-allowlisted outbound hosts, and forwards across sister/Skool/promo URLs without clobbering", () => {
    const sessionStorage = createMemoryStorage();
    try {
      // 1. Source-less partial utm_* params must NOT establish orphan attribution
      vi.stubGlobal("window", {
        sessionStorage,
        location: { search: "?utm_medium=social&utm_campaign=orphan" },
      });
      expect(captureIncomingUtmParams()).toEqual({});
      expect(sessionStorage.getItem(UTM_STORAGE_KEY)).toBeNull();

      // 2. Valid utm_source establishes attribution
      vi.stubGlobal("window", {
        sessionStorage,
        location: { search: "?utm_source=ig_bio&utm_medium=social&utm_term=denver_jam" },
      });

      const captured = captureIncomingUtmParams();
      expect(captured).toEqual({
        utm_source: "ig_bio",
        utm_medium: "social",
        utm_term: "denver_jam",
      });
      expect(JSON.parse(sessionStorage.getItem(UTM_STORAGE_KEY) || "{}")).toEqual(captured);

      // 3. Partial follow-up utm_campaign merges without clobbering existing utm_source
      vi.stubGlobal("window", {
        sessionStorage,
        location: { search: "?utm_campaign=spring_jam" },
      });
      expect(captureIncomingUtmParams()).toEqual({
        utm_source: "ig_bio",
        utm_medium: "social",
        utm_term: "denver_jam",
        utm_campaign: "spring_jam",
      });

      const sisterUrl = buildSisterAppUrl("https://apexspeedrun.com", {
        path: "/courses/civic-center#top",
        theme: "dark",
      });
      const parsedSister = new URL(sisterUrl);
      expect(parsedSister.pathname).toBe("/courses/civic-center");
      expect(parsedSister.hash).toBe("#top");
      expect(parsedSister.searchParams.get("theme")).toBe("dark");
      expect(parsedSister.searchParams.get("utm_source")).toBe("ig_bio");
      expect(parsedSister.searchParams.get("utm_medium")).toBe("social");
      expect(parsedSister.searchParams.get("utm_term")).toBe("denver_jam");

      // Explicit params on target URL are never overwritten
      const preserved = withStoredUtmParams("https://apexskillrun.com/?utm_source=explicit_override");
      expect(new URL(preserved).searchParams.get("utm_source")).toBe("explicit_override");
      expect(new URL(preserved).searchParams.get("utm_term")).toBe("denver_jam");

      // Allowlist guard: Skool & Apex ecosystem hosts receive UTMs; external third-party hosts never leak UTMs
      expect(isAllowedUtmForwardHost("www.skool.com")).toBe(true);
      expect(isAllowedUtmForwardHost("apexmovement.co")).toBe(true);
      expect(isAllowedUtmForwardHost("youtu.be")).toBe(false);
      expect(isAllowedUtmForwardHost("evil-apexmovement.co")).toBe(false);
      expect(withStoredUtmParams("https://youtu.be/dQw4w9WgXcQ")).toBe("https://youtu.be/dQw4w9WgXcQ");

      // forwardUtms: false omits stored session UTMs so promo attribution stays clean
      const cleanSister = buildSisterAppUrl("https://apexmovement.co/coach", {
        theme: "dark",
        forwardUtms: false,
      });
      expect(new URL(cleanSister).searchParams.get("utm_source")).toBeNull();

      // Promo footer preserves incoming utm_term while keeping canonical apexparkourworld utm_source
      const promoUrl = appendPromoUtm(
        "https://apexmovement.co/coach?theme=light",
        "coach-mentorship",
        "page",
      );
      const parsedPromo = new URL(promoUrl);
      expect(parsedPromo.searchParams.get("utm_source")).toBe("apexparkourworld");
      expect(parsedPromo.searchParams.get("utm_campaign")).toBe("coach-mentorship");
      expect(parsedPromo.searchParams.get("utm_term")).toBe("denver_jam");

      // 4. A new incoming utm_source replaces stale campaign tags from the prior source
      vi.stubGlobal("window", {
        sessionStorage,
        location: { search: "?utm_source=youtube_desc" },
      });
      expect(captureIncomingUtmParams()).toEqual({
        utm_source: "youtube_desc",
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("computes static SHA-256 inline-script CSP meta tags while ignoring external and JSON-LD scripts and omitting frame-ancestors", () => {
    const sampleHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <script>window.__APW_THEME__ = "dark";</script>
    <script type="application/ld+json">{"@context":"https://schema.org"}</script>
    <script type="module" src="/assets/index.js"></script>
  </head>
  <body></body>
</html>`;

    const hashes = extractInlineScriptHashes(sampleHtml);
    expect(hashes).toHaveLength(1);
    expect(hashes[0]).toMatch(/^'sha256-[A-Za-z0-9+/=]+'$/);

    const injected = injectStaticCspMeta(sampleHtml);
    expect(injected).toContain('<meta http-equiv="Content-Security-Policy"');
    expect(injected).toContain(hashes[0]);
    expect(injected).not.toContain("script-src 'self' 'unsafe-inline'");
    expect(injected).not.toContain("frame-ancestors");

    // Idempotent re-injection replaces previous meta tag rather than duplicating
    const reInjected = injectStaticCspMeta(injected);
    const metaMatches = reInjected.match(/http-equiv="Content-Security-Policy"/g) || [];
    expect(metaMatches).toHaveLength(1);
  });

  it("computes Session Queue Level-Up projections, separates already-cleared PR stops, and builds capped multi-stop walking routes", () => {
    const baseSpot = {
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
        ...baseSpot,
        id: "speed-cleared",
        courseId: 7,
        slug: "civic-sprint",
        name: "Civic Sprint",
        track: "speed",
        lat: 39.7392,
        lng: -104.9903,
      },
      {
        ...baseSpot,
        id: "speed-new",
        courseId: 8,
        slug: "creek-dash",
        name: "Creek Dash",
        track: "speed",
        lat: 39.745,
        lng: -104.995,
      },
      {
        ...baseSpot,
        id: "skill-new",
        courseId: 9,
        slug: "plaza-rail",
        name: "Plaza Rail",
        track: "skill",
        lat: 39.75,
        lng: -105.0,
      },
    ];

    const athlete: Athlete = {
      id: "maya-pace",
      slug: "maya-pace",
      name: "Maya Pace",
      gender: "women",
      flag: "🇺🇸",
      totalRuns: 24,
      level: 24,
      speedRuns: 9,
      speedLevel: 9, // White -> +1 crosses into Yellow (10)!
      skillRuns: 15,
      skillLevel: 15, // Yellow -> +1 stays Yellow (16)
      freeRuns: 0,
      freeLevel: 0,
      uniqueCountries: 1,
      uniqueCities: 1,
      countries: ["USA"],
      cities: ["Denver"],
      courseIds: [7],
      runs: [],
      audits: [],
      setterCourses: [],
      searchKey: "maya pace",
    };

    const proj = computeSessionQueueProjection(spots, athlete);
    expect(proj.totalSpots).toBe(3);
    expect(proj.alreadyClearedCount).toBe(1);
    expect(proj.unclearedCount).toBe(2);
    expect(proj.speedGain).toBe(1);
    expect(proj.skillGain).toBe(1);
    expect(proj.projectedSpeedLevel).toBe(10);
    expect(proj.projectedSkillLevel).toBe(16);
    expect(proj.projectedTotalRuns).toBe(26);
    expect(proj.speedTierBefore.label).toBe("White");
    expect(proj.speedTierAfter.label).toBe("Yellow");
    expect(proj.speedTierUp).toBe(true);
    expect(proj.skillTierUp).toBe(false);

    // Walking route without GPS origin uses spot[0] -> spot[last] with middle waypoints
    const routeNoGps = buildSessionWalkingRouteUrl(spots, null);
    expect(routeNoGps).toBeTruthy();
    const parsedNoGps = new URL(routeNoGps!);
    expect(parsedNoGps.searchParams.get("travelmode")).toBe("walking");
    expect(parsedNoGps.searchParams.get("origin")).toBe("39.7392,-104.9903");
    expect(parsedNoGps.searchParams.get("destination")).toBe("39.75,-105");
    expect(parsedNoGps.searchParams.get("waypoints")).toBe("39.745,-104.995");

    // Walking route with GPS origin routes from user -> spot[last] with spot[0..last-1] as waypoints
    const routeWithGps = buildSessionWalkingRouteUrl(spots, { lat: 39.73, lng: -104.98 });
    const parsedWithGps = new URL(routeWithGps!);
    expect(parsedWithGps.searchParams.get("origin")).toBe("39.73,-104.98");
    expect(parsedWithGps.searchParams.get("waypoints")).toBe("39.7392,-104.9903|39.745,-104.995");
    expect(parsedWithGps.searchParams.get("destination")).toBe("39.75,-105");

    // Caps stops at MAX_WALKING_ROUTE_STOPS (10)
    const manySpots = Array.from({ length: 14 }, (_, idx) => ({
      lat: 39.7 + idx * 0.01,
      lng: -105.0 + idx * 0.01,
    }));
    const cappedUrl = new URL(buildSessionWalkingRouteUrl(manySpots, null)!);
    const waypointCount = (cappedUrl.searchParams.get("waypoints") || "").split("|").filter(Boolean).length;
    expect(waypointCount + 2).toBe(MAX_WALKING_ROUTE_STOPS);
  });

  it("persists, reorders, caps, and clears useSessionQueueStore in localStorage", () => {
    const localStorage = createMemoryStorage();
    try {
      vi.stubGlobal("window", { localStorage });
      useSessionQueueStore.getState().clearQueue();

      expect(useSessionQueueStore.getState().toggleSpot("s1")).toBe(true);
      expect(useSessionQueueStore.getState().toggleSpot("s2")).toBe(true);
      expect(useSessionQueueStore.getState().toggleSpot("s3")).toBe(true);
      expect(useSessionQueueStore.getState().spotIds).toEqual(["s1", "s2", "s3"]);

      useSessionQueueStore.getState().moveSpot("s3", -1);
      expect(useSessionQueueStore.getState().spotIds).toEqual(["s1", "s3", "s2"]);
      expect(JSON.parse(localStorage.getItem(SESSION_QUEUE_STORAGE_KEY) || "[]")).toEqual([
        "s1",
        "s3",
        "s2",
      ]);

      // Toggling existing spot removes it
      expect(useSessionQueueStore.getState().toggleSpot("s3")).toBe(false);
      expect(useSessionQueueStore.getState().spotIds).toEqual(["s1", "s2"]);

      // Enforces MAX_SESSION_QUEUE_SPOTS cap and deduplication
      const oversized = Array.from({ length: MAX_SESSION_QUEUE_SPOTS + 5 }, (_, i) => `spot-${i}`);
      useSessionQueueStore.getState().setSpotIds(["spot-0", ...oversized]);
      expect(useSessionQueueStore.getState().spotIds).toHaveLength(MAX_SESSION_QUEUE_SPOTS);

      useSessionQueueStore.getState().setIsOpen(true);
      useSessionQueueStore.getState().clearQueue();
      expect(useSessionQueueStore.getState().spotIds).toEqual([]);
      expect(useSessionQueueStore.getState().isOpen).toBe(false);
      expect(localStorage.getItem(SESSION_QUEUE_STORAGE_KEY)).toBeNull();
    } finally {
      useSessionQueueStore.getState().clearQueue();
      vi.unstubAllGlobals();
    }
  });

  it("warms athlete detail silently on hover without mutating useDataStore, then promotes synchronously on click", async () => {
    clearInMemoryAthleteDetailsForTests();
    const summaryAthlete: Athlete = {
      id: "alex-rivera",
      slug: "alex-rivera",
      name: "Alex Rivera",
      gender: "men",
      flag: "🇺🇸",
      totalRuns: 1,
      level: 1,
      speedRuns: 1,
      speedLevel: 1,
      skillRuns: 0,
      skillLevel: 0,
      freeRuns: 0,
      freeLevel: 0,
      uniqueCountries: 1,
      uniqueCities: 1,
      countries: ["USA"],
      cities: ["Denver"],
      detailsLoaded: false,
      runs: [],
      audits: [],
      setterCourses: [],
      searchKey: "alex rivera",
    };

    const fullAthlete: Athlete = {
      ...summaryAthlete,
      detailsLoaded: true,
      runs: [
        {
          id: "run-1",
          track: "speed",
          date: "2026-04-01",
          course: "Civic Sprint",
          location: "Denver, CO, USA",
          city: "Denver",
          country: "USA",
          flag: "🇺🇸",
          videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        },
      ],
    };

    let networkCalls = 0;
    try {
      useDataStore.setState({
        allAthletes: [summaryAthlete],
        bySlug: { "alex-rivera": summaryAthlete },
        detailLoadingSlugs: {},
        detailErrors: {},
      });

      vi.stubGlobal("fetch", async () => {
        networkCalls += 1;
        return new Response(JSON.stringify({ athlete: fullAthlete }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      });

      // 1. Hover prefetch warms memory silently without touching Zustand store
      prefetchAthleteDetail("alex-rivera");
      await new Promise((resolve) => setTimeout(resolve, 25));

      expect(networkCalls).toBe(1);
      expect(useDataStore.getState().detailLoadingSlugs).toEqual({});
      expect(useDataStore.getState().bySlug["alex-rivera"]?.detailsLoaded).toBe(false);

      // 2. Subsequent click promotes warm detail immediately without a second fetch
      const promoted = await fetchAthleteDetail("alex-rivera");
      expect(networkCalls).toBe(1);
      expect(promoted?.detailsLoaded).toBe(true);
      expect(promoted?.runs).toHaveLength(1);
      expect(useDataStore.getState().bySlug["alex-rivera"]?.detailsLoaded).toBe(true);
    } finally {
      clearInMemoryAthleteDetailsForTests();
      vi.unstubAllGlobals();
    }
  });
});

describe("APW-025 upgrades (precomputed spot clearers, Foundations catalog, cold profile deep links, OG PNG cache & Session Queue v2)", () => {
  it("precomputes deduplicated spot.clearers ordered by discipline runs and aggregates 24-item foundationsCatalog across directory snapshots", () => {
    expect(cleanFoundationsAssignmentTitle("1. Apply quadrupedal movement", 1)).toBe(
      "Apply quadrupedal movement",
    );
    expect(cleanFoundationsAssignmentTitle("Apply drill 14 (14/26)", 14)).toBe("Apply drill 14");
    expect(cleanFoundationsAssignmentTitle("#3 — Precision landing", 3)).toBe("Precision landing");

    const payloads: RawAPWPayloads = {
      speedCoursesCsv: [
        "Course,City,State,Country,Lead Setter,Coords,Date Set",
        'Civic Sprint,Denver,CO,USA,Alex Setter,"39.7392, -104.9903",2026-01-05',
        'Creek Dash,Denver,CO,USA,Alex Setter,"39.7450, -104.9950",2026-01-06',
      ].join("\n"),
      speedRankingsMCsv: "",
      speedRankingsFCsv: "",
      speedLiveFeedCsv: [
        "Course,Player,Time,Division,Date,Flag,Video proof",
        // Maya clears Civic Sprint twice (first without link, later PR with video link) + Creek Dash -> 3 speedRuns
        "Civic Sprint,Maya Pace,13.4,F,2026-02-01,🇺🇸,",
        "Civic Sprint,Maya Pace,12.8,F,2026-03-10,🇺🇸,https://youtu.be/mayapr00001",
        "Creek Dash,Maya Pace,15.1,F,2026-03-11,🇺🇸,https://youtu.be/mayacreek01",
        // Leo clears Civic Sprint once -> 1 speedRun
        "Civic Sprint,Leo Vance,14.0,M,2026-02-15,🇫🇷,https://youtu.be/leosprint01",
      ].join("\n"),
      skillCoursesCsv: "",
      skillRankingsMCsv: "",
      skillRankingsFCsv: "",
      skillLiveFeedCsv: "",
      freeLiveFeedCsv: "",
      coachesCsv: "Name,L1,Strength,Speed,L2\nMaya Pace,100%,0%,0%,0%\nLeo Vance,50%,0%,0%,0%",
      memberTabs: [
        {
          name: "Maya Pace",
          csv: [
            "ColA,Assignment,Done,Video Proof,Date",
            ...Array.from(
              { length: 24 },
              (_, idx) =>
                `,${idx + 1}. Movement drill ${idx + 1},TRUE,https://youtu.be/mayafnd${String(idx + 1).padStart(4, "0")},2026-04-01`,
            ),
          ].join("\n"),
        },
        {
          name: "Leo Vance",
          csv: [
            "ColA,Assignment,Done,Video Proof,Date",
            ",1. Movement drill 1,TRUE,https://youtu.be/leofnd00001,2026-04-02",
            ",2. Movement drill 2,TRUE,add link here,2026-04-02",
          ].join("\n"),
        },
      ],
    };

    const computed = computeAPWState(payloads);
    const civicSpot = computed.spots.find((s) => s.name === "Civic Sprint")!;
    expect(civicSpot).toBeDefined();
    expect(civicSpot.clearerCount).toBe(2);
    // Maya (3 speedRuns) ranks ahead of Leo (1 speedRun), deduplicated to 1 entry with her verified PR videoUrl
    expect(civicSpot.clearers).toEqual([
      {
        slug: "maya-pace",
        date: "2026-03-10",
        videoUrl: "https://youtu.be/mayapr00001",
      },
      {
        slug: "leo-vance",
        date: "2026-02-15",
        videoUrl: "https://youtu.be/leosprint01",
      },
    ]);

    expect(computed.foundationsCatalog).toBeDefined();
    expect(computed.foundationsCatalog).toHaveLength(24);
    expect(computed.foundationsCatalog![0]).toMatchObject({
      number: 1,
      title: "Movement drill 1",
      completedCount: 2,
      proofCount: 2,
      sampleAthleteSlug: "maya-pace",
      sampleAthleteName: "Maya Pace",
      sampleVideoUrl: "https://youtu.be/mayafnd0001",
    });
    // Assignment #2 had Leo checked without proof link -> completedCount remains 1 (only verified Maya)
    expect(computed.foundationsCatalog![1].completedCount).toBe(1);

    // Preserved across lean v4 directory snapshot round-trip
    const dirWire = serializeDirectorySnapshot(computed);
    expect(dirWire.foundationsCatalog).toHaveLength(24);
    const hydrated = hydrateSnapshot(dirWire);
    expect(hydrated.foundationsCatalog).toHaveLength(24);
    expect(hydrated.spots.find((s) => s.name === "Civic Sprint")?.clearers).toHaveLength(2);
  });

  it("extracts profile slugs on cold /players/:slug, /setters/:slug, and /coaches/:slug deep links", () => {
    expect(resolveInitialProfileSlug("/players/maya-pace")).toBe("maya-pace");
    expect(resolveInitialProfileSlug("/setters/alex-setter/")).toBe("alex-setter");
    expect(resolveInitialProfileSlug("/coaches/s%C3%B8ren-hansen")).toBe("søren-hansen");
    expect(
      resolveInitialProfileSlug("/apexparkourworld/players/maya-pace", "/apexparkourworld/"),
    ).toBe("maya-pace");
    expect(resolveInitialProfileSlug("/players")).toBeNull();
    expect(resolveInitialProfileSlug("/map/civic-sprint")).toBeNull();
    expect(resolveInitialProfileSlug("/")).toBeNull();
  });

  it("caches content-hashed rendered OG PNGs on disk and prunes stale PNG artifacts", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "apw-og-png-cache-"));
    const svgA =
      '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="#09090b"/></svg>';
    const svgB =
      '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="#18181b"/></svg>';

    try {
      const first = await renderSvgToPngCached(svgA, { cacheDir: tmpDir });
      expect(first.source).toBe("rendered");
      expect(first.png.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))).toBe(true);

      const second = await renderSvgToPngCached(svgA, { cacheDir: tmpDir });
      expect(second.source).toBe("disk");
      expect(second.cacheFilename).toBe(first.cacheFilename);
      expect(second.png.equals(first.png)).toBe(true);

      const third = await renderSvgToPngCached(svgB, { cacheDir: tmpDir });
      expect(third.source).toBe("rendered");
      expect(third.cacheFilename).not.toBe(first.cacheFilename);

      const pruned = await pruneUnusedRenderedOgCacheFiles(
        tmpDir,
        new Set([third.cacheFilename]),
      );
      expect(pruned).toBe(1);
      expect(fs.existsSync(path.join(tmpDir, first.cacheFilename))).toBe(false);
      expect(fs.existsSync(path.join(tmpDir, third.cacheFilename))).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("builds Session Queue v2 WebGL route LineString + numbered stop Point features and shareable /map?session= URLs", () => {
    const baseSpot = {
      city: "Denver",
      state: "CO",
      country: "USA",
      flag: "🇺🇸",
      leadNames: [],
      leadSlugs: [],
      assistNames: [],
      assistSlugs: [],
    };
    const s1: SpotRecord = {
      ...baseSpot,
      id: "spot-1",
      slug: "civic-sprint",
      name: "Civic Sprint",
      track: "speed",
      lat: 39.7392,
      lng: -104.9903,
    };
    const s2: SpotRecord = {
      ...baseSpot,
      id: "spot-2",
      slug: "plaza-rail",
      name: "Plaza Rail",
      track: "skill",
      lat: 39.745,
      lng: -104.995,
    };

    expect(buildSessionRouteGeoJson([], null).features).toHaveLength(0);

    // Single stop without GPS origin -> 1 stop Point feature, no LineString
    const single = buildSessionRouteGeoJson([s1], null);
    expect(single.features).toHaveLength(1);
    expect(single.features[0].properties).toMatchObject({
      kind: "stop",
      order: 1,
      spotId: "spot-1",
      track: "speed",
    });

    // Two stops with GPS origin -> 1 LineString (3 vertices) + 2 numbered stop Points
    const multiWithGps = buildSessionRouteGeoJson([s1, s2], { lat: 39.73, lng: -104.98 });
    expect(multiWithGps.features).toHaveLength(3);
    const routeFeature = multiWithGps.features.find((f) => f.properties.kind === "route")!;
    expect(routeFeature.geometry.type).toBe("LineString");
    expect((routeFeature.geometry as GeoJSON.LineString).coordinates).toEqual([
      [-104.98, 39.73],
      [-104.9903, 39.7392],
      [-104.995, 39.745],
    ]);
    const stopOrders = multiWithGps.features
      .filter((f) => f.properties.kind === "stop")
      .map((f) => f.properties.order);
    expect(stopOrders).toEqual([1, 2]);

    expect(buildSessionShareUrl([s1, s2], "/")).toBe(
      "https://apexparkourworld.com/map?circuit=civic-sprint,plaza-rail",
    );
    expect(buildSessionShareUrl([s1, s2], "/apexparkourworld/", { title: "  Denver   Downtown Loop  " })).toBe(
      "https://apexparkourworld.com/apexparkourworld/map?circuit=civic-sprint,plaza-rail&title=Denver%20Downtown%20Loop",
    );
    expect(buildSessionShareUrl([], "/", { title: "Ignored When Empty" })).toBe(
      "https://apexparkourworld.com/map",
    );

    expect(
      parseCircuitUrlParams("?circuit=civic-sprint,plaza-rail,civic-sprint&title=Denver%20Downtown%20Loop"),
    ).toEqual({
      tokens: ["civic-sprint", "plaza-rail"],
      title: "Denver Downtown Loop",
      paramKey: "circuit",
    });
    // Backwards-compatible ?session= support
    expect(parseCircuitUrlParams("?session=civic-sprint,plaza-rail")).toEqual({
      tokens: ["civic-sprint", "plaza-rail"],
      title: "",
      paramKey: "session",
    });
  });

  it("keeps Foundations details unhydrated after skipMemberTabs fallback, merges static Foundations shards onto fresher live runs, and preserves hydrated assignments", async () => {
    clearInMemoryAthleteDetailsForTests();
    const basePayloads: RawAPWPayloads = {
      speedCoursesCsv: [
        "Course,City,State,Country,Lead Setter,Coords,Date Set",
        'Civic Sprint,Denver,CO,USA,Maya Pace,"39.7392, -104.9903",2026-01-05',
      ].join("\n"),
      speedRankingsMCsv: "",
      speedRankingsFCsv: "Name,Flag,Instagram,Hometown\nMaya Pace,🇺🇸,@mayapace,\"Denver, CO\"",
      speedLiveFeedCsv: [
        "Course,Player,Time,Division,Date,Flag,Video proof",
        "Civic Sprint,Maya Pace,12.8,F,2026-03-01,🇺🇸,https://youtu.be/mayasprint1",
      ].join("\n"),
      skillCoursesCsv: "",
      skillRankingsMCsv: "",
      skillRankingsFCsv: "",
      skillLiveFeedCsv: "",
      freeLiveFeedCsv: "",
      coachesCsv: "Name,L1,Strength,Speed,L2",
      memberTabs: [
        {
          name: "Maya Pace",
          csv: [
            "ColA,Assignment,Done,Video Proof,Date",
            ...Array.from(
              { length: 24 },
              (_, idx) =>
                `,${idx + 1}. Movement drill ${idx + 1},TRUE,https://youtu.be/mayafnd${String(idx + 1).padStart(4, "0")},2026-04-01`,
            ),
          ].join("\n"),
        },
      ],
    };

    const fullBuildState = computeAPWState(basePayloads);
    const fullMayaShard = fullBuildState.allAthletes.find((a) => a.slug === "maya-pace")!;
    expect(fullMayaShard.foundations?.assignments).toHaveLength(24);
    expect(isAthleteDetailsHydrated(fullMayaShard)).toBe(true);

    // 1. Static boot hydrates lean directory snapshot (assignments stripped to [])
    const dirSnapshot = serializeDirectorySnapshot(fullBuildState);
    useDataStore.getState().hydrateState(dirSnapshot);
    const afterDir = useDataStore.getState().bySlug["maya-pace"]!;
    expect(afterDir.foundations?.completedCount).toBe(24);
    expect(afterDir.foundations?.assignments).toHaveLength(0);
    expect(isAthleteDetailsHydrated(afterDir)).toBe(false);
    expect(useDataStore.getState().foundationsCatalog).toHaveLength(24);

    // 2. Live Google Sheets browser fallback runs with skipMemberTabs: true AND +1 new Free Run (0 -> 1)
    const liveFallbackPayloads: RawAPWPayloads = {
      ...basePayloads,
      freeLiveFeedCsv: [
        "Date,Player,✅ / ❌,Division,Event,Video proof,City,State,Country",
        "2026-04-10,Maya Pace,✅,F,Roof Flow,https://youtu.be/mayafree001,Denver,CO,USA",
      ].join("\n"),
      memberTabs: [],
    };
    const prevMap = new Map(
      Object.entries(useDataStore.getState().bySlug).map(([k, v]) => [k, v]),
    );
    const liveComputed = computeAPWState(liveFallbackPayloads, prevMap);
    const liveMaya = liveComputed.allAthletes.find((a) => a.slug === "maya-pace")!;
    expect(liveMaya.freeRuns).toBe(1);
    expect(liveMaya.foundations?.assignments).toHaveLength(0);
    // Crucial regression guard: skipMemberTabs MUST NOT mark detailsLoaded true while Foundations rows are empty
    expect(liveMaya.detailsLoaded).toBe(false);
    expect(isAthleteDetailsHydrated(liveMaya)).toBe(false);

    useDataStore.getState().hydrateState(liveComputed);
    // Catalog from prebuilt directory snapshot survives liveComputed.foundationsCatalog === undefined
    expect(useDataStore.getState().foundationsCatalog).toHaveLength(24);

    // 3. Opening Maya's Passport fetches prebuilt /athletes/maya-pace.json (which predated her live Free Run)
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ athlete: fullMayaShard }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    try {
      const hydratedMaya = await fetchAthleteDetail("maya-pace", false);
      expect(hydratedMaya).not.toBeNull();
      const inStore = useDataStore.getState().bySlug["maya-pace"]!;
      expect(inStore.freeRuns).toBe(1);
      expect(inStore.runs).toHaveLength(2);
      expect(inStore.foundations?.assignments).toHaveLength(24);
      expect(inStore.foundations?.assignments[0].videoUrl).toBe("https://youtu.be/mayafnd0001");
      expect(isAthleteDetailsHydrated(inStore)).toBe(true);

      // 4. Subsequent background skipMemberTabs refresh preserves already-hydrated Foundations assignments
      useDataStore.getState().hydrateState(liveComputed);
      const afterRefresh = useDataStore.getState().bySlug["maya-pace"]!;
      expect(afterRefresh.foundations?.assignments).toHaveLength(24);
      expect(isAthleteDetailsHydrated(afterRefresh)).toBe(true);
    } finally {
      globalThis.fetch = originalFetch;
      clearInMemoryAthleteDetailsForTests();
    }
  });

  it("resolves YouTube i.ytimg.com thumbnail links as playable embeds, prefers inline-playable Foundations catalog samples, and allows TikTok in frame-src CSP", () => {
    const thumbUrl = "https://i.ytimg.com/vi/cJnXQ4Gjs4c/maxresdefault.jpg";
    expect(extractYouTubeId(thumbUrl)).toBe("cJnXQ4Gjs4c");
    expect(resolveVideoEmbed(thumbUrl)).toMatchObject({
      kind: "iframe",
      provider: "youtube",
      layout: "landscape",
      src: "https://www.youtube-nocookie.com/embed/cJnXQ4Gjs4c?autoplay=1&rel=0&playsinline=1",
    });

    const cspHtml = injectStaticCspMeta("<!doctype html><html><head><meta charset=\"utf-8\" /></head><body></body></html>");
    expect(cspHtml).toContain("https://www.tiktok.com");

    // Earned graduate with YouTube proof beats earned graduate with higher totalRuns (3 > 1) but Drive/Instagram proof
    const payloads: RawAPWPayloads = {
      speedCoursesCsv: [
        "Course,City,State,Country,Lead Setter,Coords,Date Set",
        'C1,Denver,CO,USA,Drive Grad,"39.7300, -104.9900",2026-01-01',
        'C2,Denver,CO,USA,Drive Grad,"39.7400, -104.9800",2026-01-02',
        'C3,Denver,CO,USA,Drive Grad,"39.7500, -104.9700",2026-01-03',
      ].join("\n"),
      speedRankingsMCsv: "Name,Flag\nDrive Grad,🇺🇸\nYoutube Grad,🇺🇸",
      speedRankingsFCsv: "",
      speedLiveFeedCsv: [
        "Course,Player,Time,Division,Date,Flag,Video proof",
        "C1,Drive Grad,11.0,M,2026-03-01,🇺🇸,https://youtu.be/aaaaaaaaaaa",
        "C2,Drive Grad,12.0,M,2026-03-02,🇺🇸,https://youtu.be/bbbbbbbbbbb",
        "C3,Drive Grad,13.0,M,2026-03-03,🇺🇸,https://youtu.be/ccccccccccc",
        "C1,Youtube Grad,14.0,M,2026-03-01,🇺🇸,https://youtu.be/ddddddddddd",
      ].join("\n"),
      skillCoursesCsv: "",
      skillRankingsMCsv: "",
      skillRankingsFCsv: "",
      skillLiveFeedCsv: "",
      freeLiveFeedCsv: "",
      coachesCsv: "Name,L1,Strength,Speed,L2",
      memberTabs: [
        {
          name: "Drive Grad",
          csv: [
            "ColA,Assignment,Done,Video Proof,Date",
            ...Array.from(
              { length: 24 },
              (_, idx) =>
                `,${idx + 1}. Drill ${idx + 1},TRUE,https://drive.google.com/file/d/drivefile${idx + 1}/view,2026-04-05`,
            ),
          ].join("\n"),
        },
        {
          name: "Youtube Grad",
          csv: [
            "ColA,Assignment,Done,Video Proof,Date",
            ...Array.from(
              { length: 24 },
              (_, idx) =>
                `,${idx + 1}. Drill ${idx + 1},TRUE,https://youtu.be/ytproof${String(idx + 1).padStart(4, "0")},2026-04-01`,
            ),
          ].join("\n"),
        },
      ],
    };

    const computed = computeAPWState(payloads);
    expect(computed.allAthletes.find((a) => a.slug === "drive-grad")?.totalRuns).toBe(3);
    expect(computed.allAthletes.find((a) => a.slug === "youtube-grad")?.totalRuns).toBe(1);
    expect(computed.foundationsCatalog?.[0].sampleAthleteSlug).toBe("youtube-grad");
    expect(computed.foundationsCatalog?.[0].sampleVideoUrl).toBe("https://youtu.be/ytproof0001");
  });
});

describe("APW-027 upgrades (multi-country entities, featuredClip preservation, Speed/Free accent swap & Session Queue cap feedback)", () => {
  it("resolves multi-country cells and multi-flag strings without truncating dual flags", () => {
    const dual = resolveCountryEntities("Tunisia, France", "🇹🇳 🇫🇷");
    expect(dual.map((e) => e.name)).toEqual(["Tunisia", "France"]);
    expect(dual.map((e) => e.flag)).toEqual(["🇹🇳", "🇫🇷"]);
    expect(formatEntityFlags("🇹🇳 🇫🇷")).toBe("🇹🇳 🇫🇷");
    expect(formatEntityFlags("🇭🇰 🇺🇸 🇬🇧 🇯🇵", 3)).toBe("🇭🇰 🇺🇸 🇬🇧");
  });

  it("aligns Speed (Fire Orange), Skill (Electric Blue), and Free (Electric Violet) track accents while preserving Level-Up tier colors", () => {
    expect(getTrackTextColor("speed")).toContain("orange");
    expect(getTrackTextColor("skill")).toContain("blue");
    expect(getTrackTextColor("SKI")).toContain("blue");
    expect(getTrackTextColor("free")).toContain("purple");
    expect(getTrackTextColor("FRE")).toContain("purple");

    // Level-Up System tiers strictly retain Orange for 20–29, Blue for 50–59, and Purple for 60–69
    expect(getLevelConfig(24).label).toBe("Orange");
    expect(getLevelConfig(54).label).toBe("Blue");
    expect(getLevelConfig(54).textColor).toContain("blue");
    expect(getLevelConfig(64).label).toBe("Purple");
    expect(getLevelConfig(64).textColor).toContain("purple");
  });

  it("precomputes featuredClip on directory snapshots and triggers lastCapRejectedAt when Session Queue exceeds 25 spots", () => {
    const payloads: RawAPWPayloads = {
      speedCoursesCsv: [
        "Course,City,State,Country,Lead Setter,Coords,Date Set",
        'Civic Sprint,Denver,CO,USA,Maya Pace,"39.7392, -104.9903",2026-01-05',
      ].join("\n"),
      speedRankingsMCsv: "",
      speedRankingsFCsv: 'Name,Flag,Country\nMaya Pace,🇹🇳 🇫🇷,"Tunisia, France"',
      speedLiveFeedCsv: [
        "Course,Player,Time,Division,Date,Flag,Video proof",
        "Civic Sprint,Maya Pace,12.8,F,2026-03-10,🇹🇳 🇫🇷,https://youtu.be/mayafeat001",
      ].join("\n"),
      skillCoursesCsv: "",
      skillRankingsMCsv: "",
      skillRankingsFCsv: "",
      skillLiveFeedCsv: "",
      freeLiveFeedCsv: "",
      coachesCsv: "Name,L1,Strength,Speed,L2",
      memberTabs: [],
    };

    const computed = computeAPWState(payloads);
    const maya = computed.allAthletes.find((a) => a.slug === "maya-pace")!;
    expect(maya.flag).toBe("🇹🇳 🇫🇷");
    expect(maya.countries).toEqual(expect.arrayContaining(["Tunisia", "France", "USA"]));
    expect(maya.featuredClip).toMatchObject({
      track: "speed",
      course: "Civic Sprint",
      videoUrl: "https://youtu.be/mayafeat001",
    });

    const dirWire = serializeDirectorySnapshot(computed);
    const hydrated = hydrateSnapshot(dirWire);
    const hydratedMaya = hydrated.allAthletes.find((a) => a.slug === "maya-pace")!;
    expect(hydratedMaya.featuredClip?.videoUrl).toBe("https://youtu.be/mayafeat001");

    // Session queue cap rejection feedback
    const localStorage = createMemoryStorage();
    try {
      vi.stubGlobal("window", { localStorage });
      useSessionQueueStore.getState().clearQueue();
      const fullIds = Array.from({ length: MAX_SESSION_QUEUE_SPOTS }, (_, i) => `spot-${i}`);
      useSessionQueueStore.getState().setSpotIds(fullIds);
      expect(useSessionQueueStore.getState().lastCapRejectedAt).toBe(0);

      expect(useSessionQueueStore.getState().toggleSpot("spot-overflow")).toBe(false);
      expect(useSessionQueueStore.getState().lastCapRejectedAt).toBeGreaterThan(0);

      useSessionQueueStore.getState().dismissCapWarning();
      expect(useSessionQueueStore.getState().lastCapRejectedAt).toBe(0);

      useSessionQueueStore.getState().addSpot("spot-overflow-2");
      expect(useSessionQueueStore.getState().lastCapRejectedAt).toBeGreaterThan(0);

      useSessionQueueStore.getState().removeSpot("spot-0");
      expect(useSessionQueueStore.getState().lastCapRejectedAt).toBe(0);
    } finally {
      useSessionQueueStore.getState().clearQueue();
      vi.unstubAllGlobals();
    }
  });

  it("hides 0-score players, setters, and coaches when sorting by a specific category", () => {
    const speedOnlyPlayer: Athlete = {
      id: "p1",
      slug: "speed-only",
      name: "Speed Only",
      searchKey: "speed only",
      gender: "open",
      totalRuns: 8,
      level: 8,
      speedRuns: 8,
      speedLevel: 8,
      skillRuns: 0,
      skillLevel: 0,
      freeRuns: 0,
      freeLevel: 0,
      uniqueCities: 1,
      uniqueCountries: 1,
      cities: ["Denver"],
      countries: ["USA"],
      runs: [],
      audits: [],
      setterStats: {
        totalSets: 2,
        leadSets: 0,
        assistSets: 2,
        speedSets: 2,
        skillSets: 0,
        speedLeadSets: 0,
        skillLeadSets: 0,
        uniqueCities: 1,
        uniqueCountries: 1,
      },
      coaching: {
        l1: 100,
        strength: 0,
        speed: 50,
        l2: 0,
        total: 150,
      },
    };

    expect(hasPositiveSortMetric(speedOnlyPlayer, "players", "total", "certs")).toBe(true);
    expect(hasPositiveSortMetric(speedOnlyPlayer, "players", "speed", "certs")).toBe(true);
    expect(hasPositiveSortMetric(speedOnlyPlayer, "players", "skill", "certs")).toBe(false);
    expect(hasPositiveSortMetric(speedOnlyPlayer, "players", "free", "certs")).toBe(false);

    expect(hasPositiveSortMetric(speedOnlyPlayer, "setters", "total", "certs", "total")).toBe(true);
    expect(hasPositiveSortMetric(speedOnlyPlayer, "setters", "total", "certs", "speed")).toBe(true);
    expect(hasPositiveSortMetric(speedOnlyPlayer, "setters", "total", "certs", "skill")).toBe(false);
    expect(hasPositiveSortMetric(speedOnlyPlayer, "setters", "total", "certs", "leads")).toBe(false);

    expect(hasPositiveSortMetric(speedOnlyPlayer, "coaches", "total", "certs")).toBe(true);
    expect(hasPositiveSortMetric(speedOnlyPlayer, "coaches", "total", "l1")).toBe(true);
    expect(hasPositiveSortMetric(speedOnlyPlayer, "coaches", "total", "speed")).toBe(true);
    expect(hasPositiveSortMetric(speedOnlyPlayer, "coaches", "total", "strength")).toBe(false);
    expect(hasPositiveSortMetric(speedOnlyPlayer, "coaches", "total", "l2")).toBe(false);
  });

  it("enforces strict 1-char athlete prefix matching, builds Set-a-Spot audit templates, optimizes GPS-free session circuits, and recognizes /stats", () => {
    const sample = {
      name: "Søren Vance",
      slug: "soren-vance",
      instagram: "@parkour_soren",
    };
    expect(matchesSingleCharAthletePrefix(sample, "s")).toBe(true);
    expect(matchesSingleCharAthletePrefix(sample, "v")).toBe(true);
    expect(matchesSingleCharAthletePrefix(sample, "p")).toBe(true); // @parkour_soren prefix
    // Rejects arbitrary letters from country/city ("u" in United States, "d" in Denver, "n" inside Soren)
    expect(matchesSingleCharAthletePrefix(sample, "u")).toBe(false);
    expect(matchesSingleCharAthletePrefix(sample, "d")).toBe(false);
    expect(matchesSingleCharAthletePrefix(sample, "n")).toBe(false);

    const speedSet = buildSpotSetAuditTemplate({
      track: "speed",
      spotName: "Civic Center Sprint",
      location: "Denver, United States",
      coordinates: "39.7392, -104.9903",
      leadSetter: "Søren Vance",
      assistSetters: "Maya Pace",
      rulesVideoUrl: "https://youtu.be/dQw4w9WgXcQ",
    });
    expect(speedSet).toContain("APW Spot Set — Speed Course");
    expect(speedSet).toContain("Course Name: Civic Center Sprint");
    expect(speedSet).toContain("Assist Setters: Maya Pace");
    expect(speedSet).toContain("Rules / Walkthrough Video: https://youtu.be/dQw4w9WgXcQ");

    const skillSetDefaults = buildSpotSetAuditTemplate({ track: "skill" });
    expect(skillSetDefaults).toContain("APW Spot Set — Skill Challenge");
    expect(skillSetDefaults).toContain("Challenge Name: [Challenge Name]");
    expect(skillSetDefaults).not.toContain("Assist Setters:");

    // GPS-free circuit optimization anchors on stop #1 and swaps distant stop #2 behind nearby stop #3
    const stops = [
      { id: "stop-a", lat: 39.7392, lng: -104.9903 }, // Downtown Denver
      { id: "stop-far", lat: 40.015, lng: -105.2705 }, // Boulder (~39 km away)
      { id: "stop-near", lat: 39.7405, lng: -104.989 }, // 1 block from stop-a
    ];
    const unoptimizedKm = computeSessionCircuitDistanceKm(stops, null);
    const optimized = optimizeNearestNeighborCircuit(stops, null);
    expect(optimized.map((s) => s.id)).toEqual(["stop-a", "stop-near", "stop-far"]);
    const optimizedKm = computeSessionCircuitDistanceKm(optimized, null);
    expect(optimizedKm).toBeLessThan(unoptimizedKm);

    // GPS-anchored optimization starts from Boulder anchor -> picks stop-far first
    const boulderAnchored = optimizeNearestNeighborCircuit(stops, {
      lat: 40.016,
      lng: -105.271,
    });
    expect(boulderAnchored[0].id).toBe("stop-far");

    // /stats parity route recognition
    expect(isKnownAppRoute("/stats")).toBe(true);
    expect(isKnownAppRoute("/stats/")).toBe(true);
    expect(getStaticRouteTitle("/stats")).toBe("Players Leaderboard | APEX PARKOUR WORLD");
  });
});

describe("APW-030 cross-app parity & regression guards", () => {
  it("enforces unconditional 16px .apw-input-text, font-synthesis-weight: none on .font-display, and zero negative vertical margins in components", () => {
    const css = fs.readFileSync(path.join(SRC_ROOT, "index.css"), "utf-8");
    expect(css).toMatch(/\.apw-input-text\s*\{[^}]*font-size:\s*1rem;/);
    expect(css).not.toMatch(/\.apw-input-text\s*\{[^}]*0\.875rem/);
    expect(css).toMatch(/\.font-display\s*\{[^}]*font-synthesis-weight:\s*none;/);
    expect(css).toContain('"Apple Color Emoji"');

    const componentFiles = collectTsFiles(path.join(SRC_ROOT, "components"));
    const negativeVerticalMarginViolations: string[] = [];
    for (const file of componentFiles) {
      const content = fs.readFileSync(file, "utf-8");
      if (/(?<![a-z0-9-])-(?:my|mt|mb)-\d/.test(content)) {
        negativeVerticalMarginViolations.push(path.relative(process.cwd(), file));
      }
    }
    expect(negativeVerticalMarginViolations).toEqual([]);
  });

  it("preserves window.history.state and captures apw_utm_v1 pre-paint in index.html, and recognizes /submit end-to-end", () => {
    const indexHtml = fs.readFileSync(path.resolve(process.cwd(), "index.html"), "utf-8");
    expect(indexHtml).toContain("window.history.replaceState(window.history.state,");
    expect(indexHtml).toContain('"apw_utm_v1"');

    expect(isKnownAppRoute("/submit")).toBe(true);
    expect(isKnownAppRoute("/submit/")).toBe(true);
    expect(getStaticRouteTitle("/submit")).toBe("Verify Your Progress | APEX PARKOUR WORLD");
    expect(resolveInitialRouteKey("/submit")).toBe("submit");
    expect(resolveInitialRouteKey("/apexparkourworld/submit", "/apexparkourworld/")).toBe(
      "submit",
    );

    const prerenderSrc = fs.readFileSync(
      path.resolve(process.cwd(), "scripts/prerender.ts"),
      "utf-8",
    );
    expect(prerenderSrc).toContain('path.join(DIST_DIR, "stats")');
    expect(prerenderSrc).toContain('path.join(DIST_DIR, "submit")');
    expect(prerenderSrc).toContain("`${siteBaseUrl}/submit`");
  });
});

describe("APW-031 / HQ-015 ecosystem sync guards", () => {
  it("enforces HQ-015 Skill (Electric Blue #3b82f6) and Free (Electric Violet #a855f7) discipline accents across UI, Mapbox, OG, promos, and AGENTS.md", () => {
    const headerSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/common/APWHeader.tsx"),
      "utf-8",
    );
    expect(headerSrc).toMatch(/bg-\[#3b82f6\][\s\S]{0,360}APEX SKILL RUN/);

    const heroSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/views/home/HomeHero.tsx"),
      "utf-8",
    );
    const barOrder = [
      heroSrc.indexOf("bg-[#f4792f]"),
      heroSrc.indexOf("bg-[#3b82f6]"),
      heroSrc.indexOf("bg-[#a855f7]"),
    ];
    expect(barOrder.every((idx) => idx >= 0)).toBe(true);
    expect(barOrder).toEqual([...barOrder].sort((a, b) => a - b));

    const mapCanvasSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/views/map/MapCanvas.tsx"),
      "utf-8",
    );
    const mapLayersSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/views/map/map-layers.ts"),
      "utf-8",
    );
    expect(mapLayersSrc).toContain('"#3b82f6"');
    expect(mapCanvasSrc).not.toContain('"#a855f7"');
    expect(mapLayersSrc).not.toContain('"#a855f7"');

    const skillSpot: SpotRecord = {
      id: "skill:boulder-rail",
      slug: "boulder-rail",
      track: "skill",
      name: "Boulder Rail",
      city: "Boulder",
      state: "CO",
      country: "USA",
      flag: "🇺🇸",
      lat: 40.015,
      lng: -105.2705,
      leadNames: ["Maya Pace"],
      leadSlugs: ["maya-pace"],
      assistNames: [],
      assistSlugs: [],
    };
    const spotOg = buildSpotOgSvg(skillSpot);
    expect(spotOg).toContain("SKILL CHALLENGE");
    expect(spotOg).toContain("#3b82f6");
    expect(spotOg).not.toContain("#a855f7");

    const setterAthlete: Athlete = {
      id: "s1",
      slug: "maya-pace",
      name: "Maya Pace",
      searchKey: "maya pace",
      gender: "open",
      totalRuns: 55,
      level: 55,
      speedRuns: 0,
      speedLevel: 0,
      skillRuns: 55,
      skillLevel: 55,
      freeRuns: 0,
      freeLevel: 0,
      uniqueCities: 1,
      uniqueCountries: 1,
      cities: ["Boulder"],
      countries: ["USA"],
      runs: [],
      audits: [],
      setterStats: {
        totalSets: 4,
        leadSets: 4,
        assistSets: 0,
        speedSets: 1,
        skillSets: 3,
        speedLeadSets: 1,
        skillLeadSets: 3,
        uniqueCities: 1,
        uniqueCountries: 1,
      },
    };
    const setterOg = buildAthleteOgSvg(setterAthlete, "setter", "apexparkourworld.com");
    expect(setterOg).toContain("SKILL SETS");
    expect(setterOg).toContain("#3b82f6");
    expect(setterOg).not.toContain("#a855f7");

    const promos = getEligiblePromos({
      scope: "page",
      pageKind: "home",
      theme: "dark",
    });
    expect(promos.find((p) => p.id === "skill-run")?.accent).toBe("blue");
    expect(promos.find((p) => p.id === "speed-run")?.accent).toBe("orange");

    const agentsMd = fs.readFileSync(path.resolve(process.cwd(), "AGENTS.md"), "utf-8");
    expect(agentsMd).toContain("Electric Blue (`#3b82f6`) for **Skill** / Apex Skill Run");
    expect(agentsMd).toContain("Electric Violet (`#a855f7`) for **Free**");
  });

  it("respects Save-Data and 2G connections in isSlowOrSaveDataConnection while keeping 3-font Latin preloads, Skool UTM forwarding, and Workbox redirect ignores", () => {
    try {
      vi.stubGlobal("navigator", { connection: { saveData: true, effectiveType: "4g" } });
      expect(isSlowOrSaveDataConnection()).toBe(true);

      vi.stubGlobal("navigator", { connection: { saveData: false, effectiveType: "slow-2g" } });
      expect(isSlowOrSaveDataConnection()).toBe(true);

      vi.stubGlobal("navigator", { connection: { saveData: false, effectiveType: "2g" } });
      expect(isSlowOrSaveDataConnection()).toBe(true);

      vi.stubGlobal("navigator", { connection: { saveData: false, effectiveType: "4g" } });
      expect(isSlowOrSaveDataConnection()).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }

    const indexHtml = fs.readFileSync(path.resolve(process.cwd(), "index.html"), "utf-8");
    expect(indexHtml).toContain("fonts/space-grotesk-latin-wght-normal.woff2");
    expect(indexHtml).toContain("fonts/inter-latin-wght-normal.woff2");
    expect(indexHtml).toContain("fonts/jetbrains-mono-latin-wght-normal.woff2");
    expect(indexHtml).toMatch(/#root:empty::before\s*\{[^}]*"JetBrains Mono"/);

    const submitSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/common/APWSubmitModal.tsx"),
      "utf-8",
    );
    expect(submitSrc).toContain("withStoredUtmParams(CONFIG.LINKS.SKOOL)");
    expect(submitSrc).toContain("withStoredUtmParams(CONFIG.LINKS.SKOOL_VERIFY)");

    const footerSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/common/APWFooter.tsx"),
      "utf-8",
    );
    expect(footerSrc).toContain("withStoredUtmParams(CONFIG.LINKS.SKOOL)");

    const viteConfigSrc = fs.readFileSync(path.resolve(process.cwd(), "vite.config.ts"), "utf-8");
    expect(viteConfigSrc).toContain("'**/submit/**'");
    expect(viteConfigSrc).toContain("'**/stats/**'");
  });

  it("portals APWModalShell and APWVideoModal to document.body, replaces deprecated lucide-react brand icons with SocialIcons, and resets named circuit state on empty queue", () => {
    const modalShellSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/common/APWModalShell.tsx"),
      "utf-8",
    );
    const videoModalSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/common/APWVideoModal.tsx"),
      "utf-8",
    );
    expect(modalShellSrc).toContain("createPortal(");
    expect(modalShellSrc).toContain("document.body");
    expect(videoModalSrc).toContain("createPortal(");
    expect(videoModalSrc).toContain("document.body");

    const footerSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/common/APWFooter.tsx"),
      "utf-8",
    );
    expect(footerSrc).toContain('from "./SocialIcons"');
    expect(footerSrc).not.toMatch(/\b(Instagram|Youtube)\b\s*[,}]/);

    expect(cleanCircuitTitle("  12345678901234567890123456789012345678901234567890  ")).toHaveLength(48);

    useSessionQueueStore.getState().clearQueue();
    useSessionQueueStore.getState().setSpotIds(["spot-a", "spot-b"]);
    useSessionQueueStore.getState().setCircuitTitle("LoDo Evening Loop");
    useSessionQueueStore.getState().setCircuitOnly(true);
    expect(useSessionQueueStore.getState().circuitTitle).toBe("LoDo Evening Loop");
    expect(useSessionQueueStore.getState().circuitOnly).toBe(true);

    useSessionQueueStore.getState().removeSpot("spot-a");
    useSessionQueueStore.getState().removeSpot("spot-b");
    expect(useSessionQueueStore.getState().spotIds).toEqual([]);
    expect(useSessionQueueStore.getState().circuitTitle).toBe("");
    expect(useSessionQueueStore.getState().circuitOnly).toBe(false);
  });
});

describe("APW-033 ecosystem parity & infrastructure guards", () => {
  it("rejects impossible calendar dates in parseUtcDateTimestamp instead of rolling over", () => {
    expect(parseUtcDateTimestamp("2026-02-31")).toBe(0);
    expect(parseUtcDateTimestamp("02/31/2026")).toBe(0);
    expect(parseUtcDateTimestamp("2026-04-31")).toBe(0);
    expect(parseUtcDateTimestamp("04/31/2026")).toBe(0);
    expect(parseUtcDateTimestamp("2025-02-29")).toBe(0);
    expect(parseUtcDateTimestamp("2024-02-29")).toBe(Date.UTC(2024, 1, 29));
    expect(parseUtcDateTimestamp("02/29/2024")).toBe(Date.UTC(2024, 1, 29));
  });

  it("allows apexmovement.substack.com and path-scoped ryanmford.github.io Apex routes for UTM forwarding", () => {
    expect(isAllowedUtmForwardHost("apexmovement.substack.com")).toBe(true);
    expect(isAllowedUtmForwardHost("ryanmford.github.io", "/apexparkourworld/players")).toBe(true);
    expect(isAllowedUtmForwardHost("ryanmford.github.io", "/apexspeedrun/spots")).toBe(true);
    expect(isAllowedUtmForwardHost("ryanmford.github.io", "/apexskillrun/")).toBe(true);
    expect(isAllowedUtmForwardHost("ryanmford.github.io", "/unrelated-project/")).toBe(false);
    expect(isAllowedUtmForwardHost("ryanmford.github.io")).toBe(false);

    const mockStorage = new Map<string, string>();
    const sessionStorageMock = {
      getItem: (key: string) => mockStorage.get(key) ?? null,
      setItem: (key: string, val: string) => mockStorage.set(key, val),
      removeItem: (key: string) => mockStorage.delete(key),
    };
    vi.stubGlobal("sessionStorage", sessionStorageMock);
    vi.stubGlobal("window", {
      sessionStorage: sessionStorageMock,
      location: { search: "?utm_source=ig&utm_campaign=launch" },
    });
    try {
      captureIncomingUtmParams();
      expect(withStoredUtmParams("https://apexmovement.substack.com/p/update")).toContain(
        "utm_source=ig",
      );
      expect(
        withStoredUtmParams("https://ryanmford.github.io/apexparkourworld/submit"),
      ).toContain("utm_campaign=launch");
      expect(withStoredUtmParams("https://ryanmford.github.io/unrelated-repo")).toBe(
        "https://ryanmford.github.io/unrelated-repo",
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("rejects >50% continuity regressions in validateSnapshotContinuity while passing healthy updates", () => {
    const makeList = (n: number) => Array.from({ length: n }, () => ({}));
    const healthyPrev: SnapshotContinuityBaseline = {
      allAthletes: makeList(320),
      coaches: makeList(48),
      setters: makeList(64),
      spots: makeList(210),
      kpiStats: {
        totalPlayers: 320,
        totalRuns: 2400,
        totalSpeedRuns: 900,
        totalSkillRuns: 1100,
        totalFreeRuns: 400,
        totalCoaches: 48,
        totalSpots: 210,
        totalSetters: 64,
      },
    };
    const makeNext = (overrides?: { spots?: number; setters?: number }) =>
      ({
        allAthletes: makeList(326) as Athlete[],
        players: makeList(326) as Athlete[],
        coaches: makeList(48) as Athlete[],
        setters: makeList(overrides?.setters ?? 64) as Athlete[],
        spots: makeList(overrides?.spots ?? 210) as SpotRecord[],
        foundationsCatalog: [],
        bySlug: {},
        recentEvents: [],
        kpiStats: {
          totalPlayers: 326,
          totalRuns: 2450,
          totalSpeedRuns: 910,
          totalSkillRuns: 1130,
          totalFreeRuns: 410,
          totalCoaches: 48,
          totalSpots: overrides?.spots ?? 210,
          mappedSpots: overrides?.spots ?? 210,
          totalSetters: overrides?.setters ?? 64,
          totalCountries: 25,
          totalCities: 80,
          totalClips: 2450,
          foundationsEarned: 30,
          certifiedCoaches: 12,
        },
      }) as unknown as Parameters<typeof validateSnapshotContinuity>[1];

    expect(validateSnapshotContinuity(healthyPrev, makeNext()).ok).toBe(true);

    const verdict = validateSnapshotContinuity(healthyPrev, makeNext({ spots: 40, setters: 12 }));
    expect(verdict.ok).toBe(false);
    expect(verdict.reason).toContain("spots");
    expect(verdict.reason).toContain("setters");
  });

  it("rewrites Workbox index.html precache revision to match post-prerender HTML MD5", () => {
    const sampleSw =
      'self.__WB_MANIFEST=[{url:"assets/app.js",revision:null},{url:"index.html",revision:"00000000000000000000000000000000"}];';
    const postPrerenderHtml =
      '<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src \'self\'"></head><body>APW</body></html>';
    const result = rewriteWorkboxIndexRevision(sampleSw, postPrerenderHtml);
    expect(result.replaced).toBe(true);
    expect(result.updated).not.toContain("00000000000000000000000000000000");
    expect(result.updated).toMatch(/\{url:"index\.html",revision:"[a-f0-9]{32}"\}/);
  });

  it("preserves cold-boot prehydrated setter details when directory snapshot hydrates afterward", () => {
    const prevSnapshot = useDataStore.getState();
    try {
      useDataStore.setState({
        players: [],
        setters: [],
        coaches: [],
        allAthletes: [],
        spots: [],
        unmappedCourses: undefined,
        bySlug: {},
        hasDirectoryHydrated: false,
      });

      const richSetter: Athlete = {
        id: "setter-1",
        slug: "jane-setter",
        name: "Jane Setter",
        gender: "women",
        flag: "🇺🇸",
        totalRuns: 0,
        speedRuns: 0,
        skillRuns: 0,
        freeRuns: 0,
        level: 0,
        speedLevel: 0,
        skillLevel: 0,
        freeLevel: 0,
        uniqueCities: 1,
        uniqueCountries: 1,
        cities: ["Denver"],
        countries: ["USA"],
        latestActivityDate: "2026-04-01",
        searchKey: "jane setter",
        runs: [],
        audits: [],
        detailsLoaded: true,
        setterCourses: [
          {
            spotId: "SPE-DEN-1",
            track: "speed",
            name: "Commons Sprint",
            role: "lead",
            dateSet: "2026-04-01",
            city: "Denver",
            country: "USA",
            flag: "🇺🇸",
          },
        ],
        setterStats: {
          totalSets: 2,
          leadSets: 2,
          assistSets: 0,
          speedSets: 1,
          skillSets: 1,
          speedLeadSets: 1,
          skillLeadSets: 1,
          uniqueCities: 1,
          uniqueCountries: 1,
          latestSetDate: "2026-04-01",
        },
      };

      // Simulate cold-boot /setters/jane-setter detail fetch arriving before directory snapshot
      useDataStore.getState().hydrateAthleteDetail(richSetter);
      expect(useDataStore.getState().hasDirectoryHydrated).toBe(false);
      expect(useDataStore.getState().bySlug["jane-setter"]?.setterCourses).toHaveLength(1);

      // Now hydrate thin directory snapshot (where setterCourses is empty/omitted)
      const thinSetter: Athlete = {
        ...richSetter,
        detailsLoaded: false,
        setterCourses: [],
      };
      useDataStore.getState().hydrateState({
        players: [thinSetter],
        setters: [thinSetter],
        coaches: [],
        allAthletes: [thinSetter],
        spots: [
          {
            id: "SPE-DEN-1",
            slug: "commons-sprint-denver",
            track: "speed",
            name: "Commons Sprint",
            city: "Denver",
            country: "USA",
            flag: "🇺🇸",
            lat: 39.755,
            lng: -105.007,
            leadNames: ["Jane Setter"],
            assistNames: [],
            leadSlugs: ["jane-setter"],
            assistSlugs: [],
          },
        ],
        foundationsCatalog: [],
        recentEvents: [],
        generatedAt: Date.now(),
        kpiStats: {
          totalPlayers: 1,
          totalSetters: 1,
          totalCoaches: 0,
          totalRuns: 0,
          totalSpeedRuns: 0,
          totalSkillRuns: 0,
          totalFreeRuns: 0,
          totalCountries: 1,
          totalCities: 1,
          totalSpots: 1,
          mappedSpots: 1,
          totalClips: 0,
          totalFoundationsEarned: 0,
          totalEtherAthletes: 0,
          totalVideoProofs: 0,
          runsTrend: [],
          playersTrend: [],
          countriesTrend: [],
          coachesTrend: [],
        },
      });

      expect(useDataStore.getState().hasDirectoryHydrated).toBe(true);
      expect(useDataStore.getState().bySlug["jane-setter"]?.setterCourses).toHaveLength(1);
    } finally {
      useDataStore.setState(prevSnapshot);
    }
  });

  it("keeps OpenGraph v3 text & stat blocks inside y <= 474, pairs entity spot backdrops, uses pure-entity ogTitle, and omits canonicalUrl on 404", () => {
    expect(OG_IMAGE_CACHE_BUST).toBe("v3");
    expect(OG_SAFE_BOTTOM_Y).toBe(474);

    const sampleSpot: SpotRecord = {
      id: "SPE-DEN-1",
      courseId: 101,
      slug: "commons-sprint-denver",
      track: "speed",
      name: "Commons Sprint",
      city: "Denver",
      state: "CO",
      country: "USA",
      flag: "🇺🇸",
      lat: 39.7555,
      lng: -105.0072,
      leadNames: ["Alex Runner"],
      assistNames: [],
      leadSlugs: ["alex-runner"],
      assistSlugs: [],
      clearerCount: 12,
    };

    const sampleAthlete: Athlete = {
      id: "ath-og-1",
      slug: "alex-runner",
      name: "Alex Runner",
      gender: "men",
      flag: "🇺🇸",
      totalRuns: 45,
      speedRuns: 20,
      skillRuns: 15,
      freeRuns: 10,
      level: 45,
      speedLevel: 20,
      skillLevel: 15,
      freeLevel: 10,
      coaching: { l1: 100, strength: 100, speed: 50, l2: 0, total: 250 },
      uniqueCities: 3,
      uniqueCountries: 2,
      cities: ["Denver"],
      countries: ["USA"],
      latestActivityDate: "2026-03-01",
      searchKey: "alex runner",
      runs: [
        {
          id: "r1",
          track: "speed",
          course: "Commons Sprint",
          location: "Denver, CO, USA",
          city: "Denver",
          country: "USA",
          date: "2026-03-01",
          videoUrl: "https://youtu.be/abc12345678",
        },
      ],
      audits: [],
      setterStats: {
        totalSets: 3,
        leadSets: 2,
        assistSets: 1,
        speedSets: 2,
        skillSets: 1,
        speedLeadSets: 2,
        skillLeadSets: 0,
        uniqueCities: 1,
        uniqueCountries: 1,
      },
    };

    const svgs = [
      buildAthleteOgSvg(sampleAthlete, "player", "apexparkourworld.com"),
      buildAthleteOgSvg(sampleAthlete, "setter", "apexparkourworld.com"),
      buildAthleteOgSvg(sampleAthlete, "coach", "apexparkourworld.com"),
      buildSpotOgSvg(sampleSpot, "apexparkourworld.com"),
      buildGlobalOgSvg(null, "home", "apexparkourworld.com"),
      buildGlobalOgSvg(null, "submit", "apexparkourworld.com"),
    ];

    for (const svg of svgs) {
      const textYs = Array.from(svg.matchAll(/<text\b[^>]*\by="(\d+(?:\.\d+)?)"/g)).map((m) =>
        Number(m[1]),
      );
      expect(textYs.length).toBeGreaterThan(0);
      for (const y of textYs) {
        expect(y).toBeLessThanOrEqual(OG_SAFE_BOTTOM_Y);
      }
    }
    expect(svgs[5]).toContain("VERIFY YOUR PROGRESS");

    const lookup = buildEntityBackdropLookup({
      allAthletes: [sampleAthlete],
      spots: [sampleSpot],
    });
    expect(lookup.bySetterSlug.get("alex-runner")?.id).toBe("SPE-DEN-1");
    expect(lookup.byPlayerSlug.get("alex-runner")?.id).toBe("SPE-DEN-1");

    expect(getStaticRouteOgTitle("/players")).toBe("Players Leaderboard");
    expect(getStaticRouteOgTitle("/submit")).toBe("Verify Your Progress");
    expect(getStaticRouteTitle("/submit")).toContain("| APEX PARKOUR WORLD");

    const notFoundHtml = injectMetaTags(
      '<!doctype html><html><head><title>Default</title><link rel="canonical" href="https://apexparkourworld.com/" /><meta property="og:title" content="Old" /><meta property="og:url" content="https://apexparkourworld.com/" /><meta name="twitter:url" content="https://apexparkourworld.com/" /></head><body></body></html>',
      {
        title: "Page Not Found | APEX PARKOUR WORLD",
        ogTitle: "Page Not Found",
        description: "Missing route.",
        imageUrl: "https://apexparkourworld.com/og-banner.png?v=v3",
        imageAlt: "APEX PARKOUR WORLD",
      },
    );
    expect(notFoundHtml).not.toContain('rel="canonical"');
    expect(notFoundHtml).not.toContain('property="og:url"');
    expect(notFoundHtml).not.toContain('name="twitter:url"');
    expect(notFoundHtml).toContain('property="og:title" content="Page Not Found"');
  });

  it("evaluates multi-start endpoints in optimizeNearestNeighborCircuit when no GPS anchor is set", () => {
    const denverMiddle: SpotRecord = {
      id: "mid",
      slug: "mid",
      track: "speed",
      name: "Downtown Denver",
      city: "Denver",
      country: "USA",
      flag: "🇺🇸",
      lat: 39.7392,
      lng: -104.9903,
      leadNames: [],
      assistNames: [],
      leadSlugs: [],
      assistSlugs: [],
    };
    const goldenWest: SpotRecord = {
      id: "west",
      slug: "west",
      track: "speed",
      name: "Golden West",
      city: "Golden",
      country: "USA",
      flag: "🇺🇸",
      lat: 39.7555,
      lng: -105.2211,
      leadNames: [],
      assistNames: [],
      leadSlugs: [],
      assistSlugs: [],
    };
    const auroraEast: SpotRecord = {
      id: "east",
      slug: "east",
      track: "skill",
      name: "Aurora East",
      city: "Aurora",
      country: "USA",
      flag: "🇺🇸",
      lat: 39.7294,
      lng: -104.8319,
      leadNames: [],
      assistNames: [],
      leadSlugs: [],
      assistSlugs: [],
    };

    const unordered = [denverMiddle, goldenWest, auroraEast];
    const optimized = optimizeNearestNeighborCircuit(unordered, null);
    expect(optimized[1].id).toBe("mid");
    expect(computeSessionCircuitDistanceKm(optimized, null)).toBeLessThan(
      computeSessionCircuitDistanceKm(unordered, null),
    );
  });

  it("enforces body portals, color-scheme sync, lazy global search, GPS spot capture, and trusted origin resolution", () => {
    const baseModalSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/common/APWBaseModal.tsx"),
      "utf-8",
    );
    const searchSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/common/APWGlobalSearch.tsx"),
      "utf-8",
    );
    const stackedPickerSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/views/map/StackedSpotPicker.tsx"),
      "utf-8",
    );
    const mapSheetSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/views/map/APWMapSheet.tsx"),
      "utf-8",
    );
    expect(baseModalSrc).toContain("createPortal(");
    expect(searchSrc).toContain("createPortal(");
    expect(mapSheetSrc).toContain("createPortal(");
    expect(stackedPickerSrc).toContain("<APWMapSheet");

    const appSrc = fs.readFileSync(path.join(SRC_ROOT, "App.tsx"), "utf-8");
    expect(appSrc).toContain('import("./components/common/APWGlobalSearch")');

    const indexHtml = fs.readFileSync(path.resolve(process.cwd(), "index.html"), "utf-8");
    const indexCss = fs.readFileSync(path.join(SRC_ROOT, "index.css"), "utf-8");
    const appStoreSrc = fs.readFileSync(path.join(SRC_ROOT, "store/useAppStore.ts"), "utf-8");
    expect(indexHtml).toContain("document.documentElement.style.colorScheme");
    expect(indexCss).toContain("color-scheme: dark;");
    expect(indexCss).toContain("color-scheme: light;");
    expect(appStoreSrc).toContain("document.documentElement.style.colorScheme = theme");

    const submitSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/common/APWSubmitModal.tsx"),
      "utf-8",
    );
    expect(submitSrc).toContain("navigator.geolocation.getCurrentPosition");
    expect(submitSrc).toContain("Use GPS");

    const serverSrc = fs.readFileSync(path.resolve(process.cwd(), "server.ts"), "utf-8");
    expect(serverSrc).toContain("resolveTrustedRequestOrigin");
  });
});

describe("APW-034 4-app ecosystem parity & security hardening", () => {
  it("applies frame-ancestors 'none' on production or missing/spoofed headers and skips only verified local & preview iframe hosts", () => {
    expect(shouldIncludeFrameAncestorsForHost("apexparkourworld.com")).toBe(true);
    expect(shouldIncludeFrameAncestorsForHost("www.apexparkourworld.com:443")).toBe(true);
    // Default-closed when Host and X-Forwarded-Host are both absent/empty
    expect(shouldIncludeFrameAncestorsForHost("")).toBe(true);
    expect(shouldIncludeFrameAncestorsForHost("localhost:3000")).toBe(false);
    expect(shouldIncludeFrameAncestorsForHost("127.0.0.1:3000")).toBe(false);
    expect(shouldIncludeFrameAncestorsForHost("[::1]:3000")).toBe(false);
    expect(shouldIncludeFrameAncestorsForHost("ais-pre-xyz.run.app")).toBe(false);
    expect(shouldIncludeFrameAncestorsForHost("preview.aistudio.google.com")).toBe(false);
    expect(shouldIncludeFrameAncestorsForHost("sandbox.googleusercontent.com")).toBe(false);
    // Spoofed preview X-Forwarded-Host cannot bypass production Host enforcement
    expect(
      shouldIncludeFrameAncestorsForHost("apexparkourworld.com", "spoof.run.app"),
    ).toBe(true);
    expect(
      shouldIncludeFrameAncestorsForHost("spoof.run.app", "apexparkourworld.com"),
    ).toBe(true);
    // Both headers preview/local -> iframe preview allowed
    expect(
      shouldIncludeFrameAncestorsForHost("localhost:3000", "ais-pre-xyz.run.app"),
    ).toBe(false);
  });

  it("rejects empty, single-line, and 512-byte HTML interstitial CSV payloads in validateSheetCsvPayload", () => {
    expect(validateSheetCsvPayload("Name,Country\nAlex,USA", "text/html; charset=utf-8")).toEqual({
      ok: false,
      reason: "html_content_type",
    });
    expect(validateSheetCsvPayload("   \n  ", "text/csv")).toEqual({
      ok: false,
      reason: "empty_csv",
    });
    expect(
      validateSheetCsvPayload(
        `${" ".repeat(110)}\n<!DOCTYPE html><html><body>Sign in</body></html>`,
        "text/plain",
      ),
    ).toEqual({
      ok: false,
      reason: "html_interstitial",
    });
    expect(validateSheetCsvPayload("Name,Country,Runs", "text/csv")).toEqual({
      ok: false,
      reason: "single_line_csv",
    });
    expect(validateSheetCsvPayload("Name,Country\nAlex,USA\n", "text/csv")).toEqual({
      ok: true,
    });
  });

  it("strips application/ld+json blocks on 404 responses and loads bundled static Inter TTF fonts for Resvg OG cards", () => {
    const htmlWithJsonLd = [
      "<!doctype html><html><head>",
      "<title>APEX PARKOUR WORLD</title>",
      '<link rel="canonical" href="https://apexparkourworld.com/" />',
      '<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebSite"}</script>',
      "<script>window.__BOOT__=1;</script>",
      "</head><body></body></html>",
    ].join("");

    const notFoundOut = injectMetaTags(htmlWithJsonLd, {
      title: "Page Not Found | APEX PARKOUR WORLD",
      ogTitle: "APEX PARKOUR WORLD",
      description: "Not found.",
      imageUrl: `https://apexparkourworld.com/og-banner.png?v=${OG_IMAGE_CACHE_BUST}`,
      imageAlt: "APEX PARKOUR WORLD",
      stripJsonLd: true,
    });
    expect(notFoundOut).not.toContain("application/ld+json");
    expect(notFoundOut).toContain("window.__BOOT__=1;");

    expect(HAS_INTER).toBe(true);
    expect(
      fs.existsSync(path.resolve(process.cwd(), "assets/fonts/Inter-Medium.ttf")),
    ).toBe(true);
    expect(
      fs.existsSync(path.resolve(process.cwd(), "assets/fonts/Inter-Bold.ttf")),
    ).toBe(true);

    const serverSrc = fs.readFileSync(path.resolve(process.cwd(), "server.ts"), "utf-8");
    expect(serverSrc).toContain("ALLOWED_OG_QUERY_KEYS");
    expect(serverSrc).toContain("stripJsonLd: Boolean(meta.notFound)");
  });

  it("resolves initial theme with ?theme= > localStorage > OS prefers-color-scheme > DOM fallback", () => {
    expect(
      resolveInitialThemeMode({
        urlSearch: "?theme=light",
        storedTheme: "dark",
        prefersLight: false,
        domHasDarkClass: true,
      }),
    ).toBe("light");
    expect(
      resolveInitialThemeMode({
        urlSearch: "",
        storedTheme: "dark",
        prefersLight: true,
      }),
    ).toBe("dark");
    expect(
      resolveInitialThemeMode({
        urlSearch: "",
        storedTheme: null,
        prefersLight: true,
        domHasDarkClass: true,
      }),
    ).toBe("light");
    expect(
      resolveInitialThemeMode({
        urlSearch: "",
        storedTheme: null,
        prefersLight: false,
        domHasDarkClass: false,
      }),
    ).toBe("dark");
    expect(
      resolveInitialThemeMode({
        urlSearch: "",
        storedTheme: null,
        prefersLight: null,
        domHasDarkClass: false,
      }),
    ).toBe("light");

    const indexHtml = fs.readFileSync(path.resolve(process.cwd(), "index.html"), "utf-8");
    expect(indexHtml).toContain("(prefers-color-scheme: light)");
  });

  it("parses GPS coordinates, extracts Google Maps pin URLs, detects <=25m cross-discipline spot collisions, and ranks setter suggestions", () => {
    expect(parseAndFormatCoordinates("39.7392, -104.9903")).toEqual({
      lat: 39.7392,
      lng: -104.9903,
      formatted: "39.739200, -104.990300",
    });
    expect(parseAndFormatCoordinates("91.0, -104.99")).toBeNull();
    expect(parseAndFormatCoordinates("39.73, -181.5")).toBeNull();

    // Exact !3d!4d pin wins over @ viewport center
    const mapsPinUrl =
      "https://www.google.com/maps/place/Civic+Center/@39.738000,-104.992000,17z/data=!4m6!3m5!1s0x0:0x0!8m2!3d39.739236!4d-104.988899";
    expect(extractCoordsFromMapsUrl(mapsPinUrl)).toEqual({
      lat: 39.739236,
      lng: -104.988899,
      formatted: "39.739236, -104.988899",
    });
    expect(
      extractCoordsFromMapsUrl("https://maps.google.com/?q=39.7392,-104.9903+(Civic+Center)"),
    )?.toMatchObject({
      lat: 39.7392,
      lng: -104.9903,
    });
    expect(
      extractCoordsFromMapsUrl("https://www.google.com/maps/@35.681236,139.767125,18z"),
    )?.toMatchObject({
      lat: 35.681236,
      lng: 139.767125,
    });

    expect(
      formatSpotCityCountry({ city: "Denver", state: "Colorado", country: "United States" }),
    ).toBe("Denver, Colorado, United States");
    expect(formatSpotCityCountry({ city: "Lyon", state: "Auvergne", country: "France" })).toBe(
      "Lyon, France",
    );
    expect(
      parseMapboxReverseFeatures([
        {
          text: "Denver",
          place_type: ["place"],
          context: [
            { id: "region.1", text: "Colorado" },
            { id: "country.1", text: "United States" },
          ],
        },
      ]),
    )?.toMatchObject({
      city: "Denver",
      state: "Colorado",
      country: "United States",
      formatted: "Denver, Colorado, United States",
    });

    const existingSpots: SpotRecord[] = [
      {
        id: "SKI-DEN-1",
        slug: "civic-rail-precision",
        track: "skill",
        name: "Civic Rail Precision",
        city: "Denver",
        country: "United States",
        flag: "🇺🇸",
        lat: 39.7392,
        lng: -104.9903,
        leadNames: ["Ryan Ford"],
        assistNames: [],
        leadSlugs: ["ryan-ford"],
        assistSlugs: [],
      },
    ];
    const closeMatch = findClosestSpotWithinMeters(39.73928, -104.99035, existingSpots, 25);
    expect(closeMatch?.spot.id).toBe("SKI-DEN-1");
    expect(closeMatch?.meters).toBeLessThanOrEqual(25);
    expect(findClosestSpotWithinMeters(39.7415, -104.9903, existingSpots, 25)).toBeNull();

    const people = buildAthletePersonSuggestions([
      {
        id: "1",
        name: "Ryan Ford",
        slug: "ryan-ford",
        gender: "men",
        flag: "🇺🇸",
        speedRuns: 10,
        skillRuns: 10,
        freeRuns: 0,
        totalRuns: 20,
        level: 20,
        speedLevel: 10,
        skillLevel: 10,
        freeLevel: 0,
        uniqueCountries: 2,
        uniqueCities: 3,
        countries: [],
        cities: [],
        runs: [],
        audits: [],
        searchKey: "ryan ford",
        setterStats: {
          totalSets: 6,
          leadSets: 5,
          assistSets: 1,
          speedSets: 4,
          skillSets: 2,
          speedLeadSets: 4,
          skillLeadSets: 1,
          uniqueCountries: 1,
          uniqueCities: 1,
          countries: [],
          cities: [],
          latestSetDate: "2026-01-10",
        },
      },
      {
        id: "2",
        name: "Rylan Demo",
        slug: "rylan-demo",
        gender: "men",
        flag: "🇨🇦",
        speedRuns: 5,
        skillRuns: 0,
        freeRuns: 0,
        totalRuns: 5,
        level: 5,
        speedLevel: 5,
        skillLevel: 0,
        freeLevel: 0,
        uniqueCountries: 1,
        uniqueCities: 1,
        countries: [],
        cities: [],
        runs: [],
        audits: [],
        searchKey: "rylan demo",
      },
    ]);
    const filtered = filterPersonSuggestions(people, "ry");
    expect(filtered.map((p) => p.name)).toEqual(["Ryan Ford", "Rylan Demo"]);
    expect(filtered[0].subtitle).toBe("6 sets");
    expect(filterPersonSuggestions(people, "ry", ["Ryan Ford"]).map((p) => p.name)).toEqual([
      "Rylan Demo",
    ]);
  });

  it("wires StatHintPopout definitions, kept-alive MapListView scroll preservation, ErrorBoundary Return Home, and 4 dirty-gated CI cache buckets", () => {
    for (const def of Object.values(STAT_DEFINITIONS)) {
      expect(def.title.length).toBeGreaterThan(2);
      expect(def.body.length).toBeGreaterThan(15);
      expect(/\b(belts?|wristbands?)\b/i.test(`${def.title} ${def.body}`)).toBe(false);
    }
    expect(getCompareRowHintKey("Speed Level")).toBe("speedLevel");
    expect(getCompareRowHintKey("Total Clips")).toBe("clips");
    expect(getCompareRowHintKey("Certs Earned")).toBe("coachingCerts");
    expect(getCompareRowHintKey("Unknown Row")).toBeNull();

    const hintSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/common/StatHintPopout.tsx"),
      "utf-8",
    );
    expect(hintSrc).toContain("createPortal(");

    const errorBoundarySrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/common/ErrorBoundary.tsx"),
      "utf-8",
    );
    expect(errorBoundarySrc).toContain("Return Home");

    const mapViewSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/views/MapView.tsx"),
      "utf-8",
    );
    const mapListSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/views/map/MapListView.tsx"),
      "utf-8",
    );
    expect(mapViewSrc).toContain("hasVisitedList");
    expect(mapListSrc).toContain("savedScrollTopRef");

    const deployYml = fs.readFileSync(
      path.resolve(process.cwd(), ".github/workflows/deploy.yml"),
      "utf-8",
    );
    expect(deployYml).toContain("cancel-in-progress: false");
    expect(deployYml).toContain("apw-og-backdrops-v1");
    expect(deployYml).toContain("apw-og-flags-v1");
    expect(deployYml).toContain("apw-og-rendered-v1");
    expect(deployYml).toContain("apw-healthy-snapshot-v1");
    expect(deployYml).toContain(".cache/healthy-snapshot.dirty");
  });
});

describe("APW-035 ecosystem parity, broadcast ticker & zero-cost Mapbox scouting suite", () => {
  it("detects iOS Safari vs non-Safari iOS browsers (Chrome, Instagram, Firefox) cleanly", () => {
    const iosSafari = detectIOSBrowserState(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
      false,
    );
    expect(iosSafari).toEqual({ isIOS: true, isIOSNonSafari: false });

    const iosChrome = detectIOSBrowserState(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/122.0.0.0 Mobile/15E148 Safari/604.1",
      false,
    );
    expect(iosChrome).toEqual({ isIOS: true, isIOSNonSafari: true });

    const iosInstagram = detectIOSBrowserState(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 320.0.0",
      false,
    );
    expect(iosInstagram).toEqual({ isIOS: true, isIOSNonSafari: true });

    const standaloneIOS = detectIOSBrowserState(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148",
      true,
    );
    expect(standaloneIOS).toEqual({ isIOS: true, isIOSNonSafari: false });
  });

  it("generates Street View deep links, geodesic spot footprints, @2x SDF GPU cluster donut sprites, and deadbanded DEM circuit stats", () => {
    expect(buildStreetViewPanoUrl(39.7392, -104.9903)).toBe(
      "https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=39.7392%2C-104.9903",
    );
    expect(buildStreetViewPanoUrl(Number.NaN, -104.99)).toBe("");

    const emptyFootprint = buildSpotFootprintGeoJson({
      lat: 39.7392,
      lng: -104.9903,
      track: "speed",
      lengthMeters: undefined,
    });
    expect(emptyFootprint.features).toHaveLength(0);

    const speedFootprint = buildSpotFootprintGeoJson({
      lat: 39.7392,
      lng: -104.9903,
      track: "speed",
      lengthMeters: 60,
    });
    expect(speedFootprint.features).toHaveLength(1);
    expect(speedFootprint.features[0].geometry.coordinates[0]).toHaveLength(49);

    const unpinnedExpr = buildApwClusterDonutExpression(false, true);
    const pinnedExpr = buildApwClusterDonutExpression(true, false);
    expect(JSON.stringify(unpinnedExpr)).toContain("apw-cl-d:d:");
    expect(JSON.stringify(pinnedExpr)).toContain("apw-cl-p:l:");

    expect(renderApwClusterDonutSprite("invalid-id")).toBeNull();
    expect(renderApwClusterDonutSprite("apw-cl-p:d:9:10:1")).toBeNull();

    const splitSprite = renderApwClusterDonutSprite("apw-cl-d:d:1:10")!;
    expect(splitSprite.width).toBe(88);
    expect(splitSprite.height).toBe(88);
    expect(splitSprite.data.length).toBe(88 * 88 * 4);

    const pinnedWithPip = renderApwClusterDonutSprite("apw-cl-p:d:2:10:1")!;
    const pinnedNoPip = renderApwClusterDonutSprite("apw-cl-p:d:2:10:0")!;
    let diffPixels = 0;
    for (let i = 0; i < pinnedWithPip.data.length; i += 4) {
      if (
        pinnedWithPip.data[i] !== pinnedNoPip.data[i] ||
        pinnedWithPip.data[i + 3] !== pinnedNoPip.data[i + 3]
      ) {
        diffPixels += 1;
      }
    }
    expect(diffPixels).toBeGreaterThan(10);

    expect(computeCircuitTerrainStats([[39.7, -105.0]], () => 1600)).toBeNull();
    const flatJitter = computeCircuitTerrainStats(
      [
        [39.7, -105.0],
        [39.71, -105.0],
      ],
      ([, lat]) => 1600 + (Math.round(lat * 1000) % 2 === 0 ? 0.5 : -0.5),
      4,
    );
    expect(flatJitter).toEqual({
      gainMeters: 0,
      lossMeters: 0,
      minMeters: 1600,
      maxMeters: 1601,
      sampledStops: 2,
    });

    const hillRoute = computeCircuitTerrainStats(
      [
        [0, 0],
        [0, 1],
        [0, 2],
      ],
      ([lng]) => (lng <= 1 ? 100 + lng * 40 : 140 - (lng - 1) * 25),
      4,
    );
    expect(hillRoute).toEqual({
      gainMeters: 40,
      lossMeters: 25,
      minMeters: 100,
      maxMeters: 140,
      sampledStops: 3,
    });
  });

  it("wires Mapbox scouting suite, broadcast ticker guards, neutral 404 OG, and Vite artifact pruning", () => {
    const mapCanvasBundleSrc = [
      fs.readFileSync(path.join(SRC_ROOT, "components/views/map/MapCanvas.tsx"), "utf-8"),
      fs.readFileSync(path.join(SRC_ROOT, "components/views/map/map-layers.ts"), "utf-8"),
      fs.readFileSync(path.join(SRC_ROOT, "components/views/map/map-hover-popup.ts"), "utf-8"),
    ].join("\n");
    expect(mapCanvasBundleSrc).toContain("ScaleControl");
    expect(mapCanvasBundleSrc).toContain("STREET_SCALE_MIN_ZOOM = 14");
    expect(mapCanvasBundleSrc).not.toContain('aria-label="Zoom in"');
    expect(mapCanvasBundleSrc).not.toContain('aria-label="Zoom out"');
    expect(mapCanvasBundleSrc).toContain("mapbox://mapbox.mapbox-terrain-dem-v1");
    expect(mapCanvasBundleSrc).toContain("styleimagemissing");
    expect(mapCanvasBundleSrc).toContain("SELECTED_FOOTPRINT_SOURCE_ID");
    expect(mapCanvasBundleSrc).toContain("apw-map-popup-poster");

    const mapTopBarSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/views/map/MapTopBar.tsx"),
      "utf-8",
    );
    expect(mapTopBarSrc).not.toContain("All countries");
    expect(mapTopBarSrc).toContain("activities...");
    expect(mapTopBarSrc).toContain("displayedSpotCount");

    const tickerSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/common/APWLiveTicker.tsx"),
      "utf-8",
    );
    expect(tickerSrc).toContain("IntersectionObserver");
    expect(tickerSrc).toContain("visibilitychange");
    expect(tickerSrc).toContain("overflow-clip");

    const serverSrc = fs.readFileSync(path.resolve(process.cwd(), "server.ts"), "utf-8");
    expect(serverSrc).toContain("x-forwarded-host");
    expect(serverSrc).not.toContain('ogTitle: "Page Not Found"');
    expect(serverSrc).not.toContain('ogTitle: "Spot Not Found"');
    expect(serverSrc).not.toContain('ogTitle: "Record Not Found"');

    const viteCfg = fs.readFileSync(path.resolve(process.cwd(), "vite.config.ts"), "utf-8");
    expect(viteCfg).toContain("stripPlatformArtifactsPlugin");
    expect(viteCfg).toContain("**/papaparse-*.js");
  });
});

describe("APW-036 4-app ecosystem audit upgrades (security, iconography, segmented controls, OG v3, jump flash)", () => {
  it("hardens isKnownAppRoute against percent-encoded path traversal, control chars, malformed URIs, and overlong slugs", () => {
    expect(isKnownAppRoute("/players/alex-runner")).toBe(true);
    expect(isKnownAppRoute("/setters/alex-runner")).toBe(true);
    expect(isKnownAppRoute("/coaches/alex-runner")).toBe(true);
    expect(isKnownAppRoute("/map/commons-sprint-denver")).toBe(true);
    expect(isKnownAppRoute("/players/jos%C3%A9-silva")).toBe(true);

    // Reject dot segments, percent-encoded traversal, slashes, control chars, invalid encoding, >512 chars
    expect(isKnownAppRoute("/players/..")).toBe(false);
    expect(isKnownAppRoute("/players/.")).toBe(false);
    expect(isKnownAppRoute("/players/%2e%2e")).toBe(false);
    expect(isKnownAppRoute("/players/%2E")).toBe(false);
    expect(isKnownAppRoute("/map/foo%2fbar")).toBe(false);
    expect(isKnownAppRoute("/map/foo%5cbar")).toBe(false);
    expect(isKnownAppRoute("/players/abc%00def")).toBe(false);
    expect(isKnownAppRoute("/players/%E0%A4%A")).toBe(false);
    expect(isKnownAppRoute(`/players/${"a".repeat(513)}`)).toBe(false);
  });

  it("enforces Workbox cleanupOutdatedCaches, CI actions/cache v5, og:image:type, OG 404 noindex nofollow, and telemetry-free footer", () => {
    const viteCfg = fs.readFileSync(path.resolve(process.cwd(), "vite.config.ts"), "utf-8");
    expect(viteCfg).toContain("cleanupOutdatedCaches: true");

    const deployYml = fs.readFileSync(
      path.resolve(process.cwd(), ".github/workflows/deploy.yml"),
      "utf-8",
    );
    expect(deployYml).toContain("actions/cache/restore@v5");
    expect(deployYml).toContain("actions/cache/save@v5");
    expect(deployYml).not.toContain("actions/cache/restore@v4");
    expect(deployYml).not.toContain("actions/cache/save@v4");

    const indexHtml = fs.readFileSync(path.resolve(process.cwd(), "index.html"), "utf-8");
    expect(indexHtml).toContain('property="og:image:type" content="image/png"');

    const serverSrc = fs.readFileSync(path.resolve(process.cwd(), "server.ts"), "utf-8");
    expect(serverSrc).toMatch(/X-Robots-Tag",\s*"noindex, nofollow"/);

    const footerSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/common/APWFooter.tsx"),
      "utf-8",
    );
    expect(footerSrc).not.toContain("Syncing record");
    expect(footerSrc).not.toContain("Updated ");
    expect(footerSrc).not.toContain("useDataStore");
  });

  it("enforces unified ecosystem iconography (zero ExternalLink/Share2/Sparkles/fractional strokeWidth) across src/components", () => {
    const walk = (dir: string): string[] => {
      const out: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...walk(full));
        else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) out.push(full);
      }
      return out;
    };
    const componentFiles = walk(path.join(SRC_ROOT, "components"));
    expect(componentFiles.length).toBeGreaterThan(20);
    for (const file of componentFiles) {
      const src = fs.readFileSync(file, "utf-8");
      expect(src, `${path.relative(SRC_ROOT, file)} must not use ExternalLink`).not.toMatch(
        /\bExternalLink\b/,
      );
      expect(src, `${path.relative(SRC_ROOT, file)} must not use Share2`).not.toMatch(/\bShare2\b/);
      expect(src, `${path.relative(SRC_ROOT, file)} must not use Sparkles`).not.toMatch(
        /\bSparkles\b/,
      );
      expect(
        src,
        `${path.relative(SRC_ROOT, file)} must not use fractional strokeWidth`,
      ).not.toMatch(/strokeWidth=\{\d+\.\d+\}/);
    }
  });

  it("wires shared APWSegmentedControl, HOF state-safe replaceState + HOFSkeleton, OG v3 crisp strip, and pinned jump flash", () => {
    const hofSrc = fs.readFileSync(path.join(SRC_ROOT, "components/views/HOFView.tsx"), "utf-8");
    expect(hofSrc).toContain("APWSegmentedControl");
    expect(hofSrc).toContain("HOFSkeleton");
    expect(hofSrc).toContain("window.history.replaceState(window.history.state,");
    expect(hofSrc).not.toContain("window.history.replaceState(null,");

    const toolbarSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/list/leaderboard/LeaderboardToolbar.tsx"),
      "utf-8",
    );
    expect(toolbarSrc).toContain("APWSegmentedControl");

    const mapTopBarSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/views/map/MapTopBar.tsx"),
      "utf-8",
    );
    expect(mapTopBarSrc).toContain("APWSegmentedControl");

    const leaderboardSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/list/APWLeaderboardTable.tsx"),
      "utf-8",
    );
    expect(leaderboardSrc).toContain("highlightedSlug");

    const globalOg = buildGlobalOgSvg(null, "home", "apexparkourworld.com");
    expect(globalOg).toContain('width="1056" height="168" rx="18"');
    expect(globalOg).toContain('fill="#ffffff"');
  });
});

describe("APW-037 video player reliability, Google Drive adaptive stage & clip playlists", () => {
  it("preserves Google Drive resourcekey, Vimeo unlisted hash, Loom/Streamable embeds, and Instagram /share + img_index metadata", () => {
    const driveRkUrl =
      "https://drive.google.com/file/d/1yQLGV-GKuJJdTUIR4DAW11PQaAQ2WffU/view?usp=sharing&resourcekey=0-AbCdEf1234";
    expect(extractGoogleDriveResourceKey(driveRkUrl)).toBe("0-AbCdEf1234");
    expect(resolveVideoEmbed(driveRkUrl)).toMatchObject({
      kind: "iframe",
      provider: "gdrive-file",
      src: "https://drive.google.com/file/d/1yQLGV-GKuJJdTUIR4DAW11PQaAQ2WffU/preview?resourcekey=0-AbCdEf1234",
    });
    expect(resolveVideoThumbnailUrl(driveRkUrl, "sm")).toBe(
      "https://drive.google.com/thumbnail?id=1yQLGV-GKuJJdTUIR4DAW11PQaAQ2WffU&sz=w400&resourcekey=0-AbCdEf1234",
    );

    const drivePlainUrl = "https://drive.google.com/file/d/1yQLGV-GKuJJdTUIR4DAW11PQaAQ2WffU/view";
    expect(resolveVideoThumbnailUrl(drivePlainUrl, "sm")).toBe(
      "https://lh3.googleusercontent.com/d/1yQLGV-GKuJJdTUIR4DAW11PQaAQ2WffU=w400",
    );

    expect(resolveVideoEmbed("https://vimeo.com/123456789/abcdef1234#t=42s")).toMatchObject({
      kind: "iframe",
      provider: "vimeo",
      src: "https://player.vimeo.com/video/123456789?h=abcdef1234&autoplay=1#t=42s",
      startSeconds: 42,
    });

    expect(
      resolveVideoEmbed("https://www.loom.com/share/a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4"),
    ).toMatchObject({
      kind: "iframe",
      provider: "loom",
      src: "https://www.loom.com/embed/a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4",
    });

    expect(resolveVideoEmbed("https://streamable.com/abc123")).toMatchObject({
      kind: "iframe",
      provider: "streamable",
      src: "https://streamable.com/e/abc123",
    });

    const igShareUrl = "https://www.instagram.com/share/reel/BAc1234567/?img_index=3";
    expect(isInstagramUrl(igShareUrl)).toBe(true);
    expect(extractInstagramShortcode(igShareUrl)).toBeNull();
    expect(extractInstagramSlideIndex(igShareUrl)).toBe(3);
    expect(resolveVideoThumbnailUrl(igShareUrl, "lg")).toBeNull();
    expect(resolveExternalVideoHostMeta(igShareUrl)).toMatchObject({
      provider: "instagram",
      providerLabel: "Instagram",
      slideIndex: 3,
    });

    expect(resolveExternalVideoHostMeta("https://www.skool.com/parkour/test-post")).toMatchObject({
      provider: "skool",
      providerLabel: "Skool",
    });
    expect(resolveExternalVideoHostMeta("https://www.icloud.com/iclouddrive/0abc123")).toMatchObject({
      provider: "icloud",
      providerLabel: "iCloud Drive",
    });
    expect(
      resolveExternalVideoHostMeta("https://docs.google.com/document/d/1abc123456789/edit"),
    ).toMatchObject({
      provider: "gdocs",
      providerLabel: "Google Docs",
      kind: "document",
    });
  });

  it("rewrites YouTube Shorts timestamps to /watch?v=&t= and uses #t fragments for direct video and Vimeo", () => {
    expect(buildTimestampedVideoUrl("https://www.youtube.com/shorts/dQw4w9WgXcQ", 14.8)).toBe(
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=14s",
    );
    expect(buildTimestampedVideoUrl("https://youtu.be/dQw4w9WgXcQ", 25)).toBe(
      "https://youtu.be/dQw4w9WgXcQ?t=25s",
    );
    expect(buildTimestampedVideoUrl("https://cdn.example.com/run.mp4", 9.9)).toBe(
      "https://cdn.example.com/run.mp4#t=9",
    );
    expect(buildTimestampedVideoUrl("https://vimeo.com/123456789", 18)).toBe(
      "https://vimeo.com/123456789#t=18s",
    );
    expect(buildTimestampedVideoUrl("https://www.youtube.com/shorts/dQw4w9WgXcQ", 0)).toBe(
      "https://www.youtube.com/shorts/dQw4w9WgXcQ",
    );
  });

  it("manages in-modal video playlists cleanly in useAppStore and allows Loom/Streamable in CSP", () => {
    const store = useAppStore.getState();
    store.openVideo("https://youtu.be/dQw4w9WgXcQ", "Clip 2", {
      playlist: [
        { url: "https://youtu.be/11111111111", title: "Walkthrough", badge: "Walkthrough" },
        { url: "https://youtu.be/dQw4w9WgXcQ", title: "First Clear", badge: "First clear" },
        { url: "https://youtu.be/22222222222", title: "Alex Clear", badge: "Alex" },
      ],
      initialIndex: 1,
    });
    expect(useAppStore.getState().playingVideoIndex).toBe(1);
    expect(useAppStore.getState().playingVideoTitle).toBe("First Clear");
    expect(useAppStore.getState().playingVideoPlaylist).toHaveLength(3);

    useAppStore.getState().selectVideoIndex(2);
    expect(useAppStore.getState().playingVideoIndex).toBe(2);
    expect(useAppStore.getState().playingVideoUrl).toBe("https://youtu.be/22222222222");
    expect(useAppStore.getState().playingVideoTitle).toBe("Alex Clear");

    useAppStore.getState().selectVideoIndex(99);
    expect(useAppStore.getState().playingVideoIndex).toBe(2);

    useAppStore.getState().closeVideo();
    expect(useAppStore.getState().playingVideoUrl).toBeNull();
    expect(useAppStore.getState().playingVideoPlaylist).toEqual([]);
    expect(useAppStore.getState().playingVideoIndex).toBe(0);

    const csp = buildCspPolicy({ isProd: true });
    expect(csp).toContain("https://www.loom.com");
    expect(csp).toContain("https://streamable.com");
    expect(csp).toContain("https://www.tiktok.com");
    expect(csp).not.toContain("https://www.instagram.com");
  });

  it("enforces handle-only swipe, video/iframe swipe exclusion, adaptive Drive stage, and non-poster-gated SpotPreviewCard Play tile", () => {
    const swipeSrc = fs.readFileSync(path.join(SRC_ROOT, "hooks/useSwipeSheet.ts"), "utf-8");
    expect(swipeSrc).toContain("video, iframe");
    expect(swipeSrc).toContain("handleOnly");

    const videoModalSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/common/APWVideoModal.tsx"),
      "utf-8",
    );
    expect(videoModalSrc).toContain("handleOnly: true");
    expect(videoModalSrc).toContain("driveOrientation");
    expect(videoModalSrc).toContain("buildTimestampedVideoUrl");
    expect(videoModalSrc).toContain("hasYtTelemetry");
    expect(videoModalSrc).toContain("selectVideoIndex");
    expect(videoModalSrc).not.toContain("(isDriveFile || isDriveFolder) && isEmbeddedFrame");

    const modalBehaviorSrc = fs.readFileSync(
      path.join(SRC_ROOT, "hooks/useModalBehavior.ts"),
      "utf-8",
    );
    expect(modalBehaviorSrc).toContain("pendingReleasedVideoHistoryId");
    expect(modalBehaviorSrc).toContain("if (pendingReleasedVideoHistoryId !== modalHistoryId)");

    const previewCardSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/views/map/SpotPreviewCard.tsx"),
      "utf-8",
    );
    expect(previewCardSrc).toContain("{previewVideo && onOpenVideo && (");
    expect(previewCardSrc).not.toContain("{posterUrl && previewVideo && onOpenVideo && (");
  });
});

describe("APW-038 cross-device hardening, unified primitives, modular utilities, and byte-bounded server caches", () => {
  it("detects iPadOS 13+ Safari and non-Safari browsers via MacIntel + maxTouchPoints", () => {
    const ipadDesktopUa =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15";
    const ipadSafari = detectIOSBrowserState(ipadDesktopUa, false, {
      platform: "MacIntel",
      maxTouchPoints: 5,
    });
    expect(ipadSafari.isIOS).toBe(true);
    expect(ipadSafari.isIOSNonSafari).toBe(false);

    const ipadChrome = detectIOSBrowserState(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/125.0.0.0 Mobile/15E148 Safari/604.1",
      false,
      { platform: "MacIntel", maxTouchPoints: 5 },
    );
    expect(ipadChrome.isIOS).toBe(true);
    expect(ipadChrome.isIOSNonSafari).toBe(true);

    const macDesktop = detectIOSBrowserState(ipadDesktopUa, false, {
      platform: "MacIntel",
      maxTouchPoints: 0,
    });
    expect(macDesktop.isIOS).toBe(false);
  });

  it("enforces entry count, byte budget, LRU promotion, and oversized rejection in ByteBoundedLru", () => {
    const cache = new ByteBoundedLru<string>(3, 100);
    expect(cache.set("oversized", "x", 150)).toBe(false);
    expect(cache.size).toBe(0);
    expect(cache.bytes).toBe(0);

    expect(cache.set("a", "A", 40)).toBe(true);
    expect(cache.set("b", "B", 40)).toBe(true);
    expect(cache.bytes).toBe(80);

    // Promote "a" so "b" becomes least recently used
    expect(cache.get("a")).toBe("A");
    // Adding 40 bytes exceeds 100-byte cap -> evicts "b", keeps "a" and "c"
    expect(cache.set("c", "C", 40)).toBe(true);
    expect(cache.get("b")).toBeUndefined();
    expect(cache.get("a")).toBe("A");
    expect(cache.get("c")).toBe("C");
    expect(cache.bytes).toBe(80);

    // Entry cap eviction with tiny entries
    const small = new ByteBoundedLru<number>(2, 1024);
    small.set("1", 1, 10);
    small.set("2", 2, 10);
    small.set("3", 3, 10);
    expect(small.size).toBe(2);
    expect(small.get("1")).toBeUndefined();
    expect(small.get("3")).toBe(3);

    small.clear();
    expect(small.size).toBe(0);
    expect(small.bytes).toBe(0);
  });

  it("exposes modular text, geo-flag, video-embed, and session-route modules cleanly with re-export parity", () => {
    expect(normalizeDirect("Łukasz Østergaard")).toBe("lukasz ostergaard");
    expect(resolveCountryEntitiesDirect("USA / France").map((e) => e.name)).toEqual([
      "USA",
      "France",
    ]);
    expect(resolveVideoEmbedDirect("https://youtu.be/dQw4w9WgXcQ?t=15")?.startSeconds).toBe(15);
    expect(
      buildSessionRouteDirect([{ lat: 39.75, lng: -104.99 }]),
    ).toContain("travelmode=walking");
  });

  it("enforces reactive modal stack sync, WebGL restore, cross-tab storage sync, and unified 3-link header", () => {
    const appSrc = fs.readFileSync(path.join(SRC_ROOT, "App.tsx"), "utf-8");
    expect(appSrc).toContain("useHasOpenModal()");
    expect(appSrc).toContain("min-h-dvh");

    const tickerSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/common/APWLiveTicker.tsx"),
      "utf-8",
    );
    expect(tickerSrc).toContain("useHasOpenModal()");
    expect(tickerSrc).not.toContain("backgroundLocation");

    const headerSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/common/APWHeader.tsx"),
      "utf-8",
    );
    expect(headerSrc).toContain("Home");
    expect(headerSrc).toContain("Map");
    expect(headerSrc).toContain("Rankings");
    expect(headerSrc).not.toContain('label: "Hall of Fame"');

    const searchSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/common/APWGlobalSearch.tsx"),
      "utf-8",
    );
    expect(searchSrc).toContain("useModalHistoryEntry");
    expect(searchSrc).toContain("useVisualViewportMaxHeight");

    const mapCanvasSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/views/map/MapCanvas.tsx"),
      "utf-8",
    );
    expect(mapCanvasSrc).toContain("webglcontextrestored");
    expect(mapCanvasSrc).toContain("any-pointer: fine");

    const appStoreSrc = fs.readFileSync(path.join(SRC_ROOT, "store/useAppStore.ts"), "utf-8");
    expect(appStoreSrc).toContain("PINNED_ATHLETE_KEY");
    expect(appStoreSrc).toContain("RECENT_SEARCHES_KEY");

    const queueStoreSrc = fs.readFileSync(
      path.join(SRC_ROOT, "store/useSessionQueueStore.ts"),
      "utf-8",
    );
    expect(queueStoreSrc).toContain('window.addEventListener("storage"');

    const serverSrc = fs.readFileSync(path.resolve(process.cwd(), "server.ts"), "utf-8");
    expect(serverSrc).toContain("new ByteBoundedLru");
    expect(serverSrc).toContain("MAX_HTML_CACHE_BYTES");
    expect(serverSrc).toContain("MAX_ATHLETE_CACHE_BYTES");
    expect(serverSrc).toContain("MAX_STATIC_CACHE_BYTES");
  });

  it("enforces APW-039 CSS split, lazy map drawers, APWMapSheet unification, matchesMediaQuery, and build-time integrity audit", () => {
    const indexCss = fs.readFileSync(path.join(SRC_ROOT, "index.css"), "utf-8");
    const mapboxCss = fs.readFileSync(
      path.join(SRC_ROOT, "components/views/map/map-mapbox.css"),
      "utf-8",
    );
    expect(indexCss).toContain(".apw-hero-grid");
    expect(indexCss).not.toContain(".mapboxgl-popup");
    expect(mapboxCss).toContain(".mapboxgl-popup");

    const homeHeroSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/views/home/HomeHero.tsx"),
      "utf-8",
    );
    expect(homeHeroSrc).toContain("apw-hero-grid");
    expect(homeHeroSrc).not.toContain("backgroundImage:");

    const mapViewSrc = fs.readFileSync(path.join(SRC_ROOT, "components/views/MapView.tsx"), "utf-8");
    expect(mapViewSrc).toContain('import("./map/SpotInspectorDrawer")');
    expect(mapViewSrc).toContain('import("./map/SessionQueueDrawer")');
    expect(mapViewSrc).toContain('import("./map/MapListView")');

    const spotDrawerSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/views/map/SpotInspectorDrawer.tsx"),
      "utf-8",
    );
    const queueDrawerSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/views/map/SessionQueueDrawer.tsx"),
      "utf-8",
    );
    expect(spotDrawerSrc).toContain("<APWMapSheet");
    expect(queueDrawerSrc).toContain("<APWMapSheet");

    const storyModalSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/inspector/passport/StoryCardPreviewModal.tsx"),
      "utf-8",
    );
    const submitModalSrc = fs.readFileSync(
      path.join(SRC_ROOT, "components/common/APWSubmitModal.tsx"),
      "utf-8",
    );
    expect(storyModalSrc).toContain("useShareAction");
    expect(submitModalSrc).toContain("useShareAction");

    // No raw window.matchMedia calls anywhere in React UI components (use useMediaQuery / matchesMediaQuery)
    const componentFiles = collectTsFiles(path.join(SRC_ROOT, "components"));
    const rawMatchMediaViolations: string[] = [];
    for (const file of componentFiles) {
      const content = fs.readFileSync(file, "utf-8");
      if (/\bwindow\.matchMedia\s*\(/.test(content)) {
        rawMatchMediaViolations.push(path.relative(process.cwd(), file));
      }
    }
    expect(rawMatchMediaViolations).toEqual([]);

    const prerenderSrc = fs.readFileSync(
      path.resolve(process.cwd(), "scripts/prerender.ts"),
      "utf-8",
    );
    expect(prerenderSrc).toContain("auditSnapshotIntegrity");
  });
});







