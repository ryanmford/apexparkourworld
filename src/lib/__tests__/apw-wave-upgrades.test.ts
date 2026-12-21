import { execFileSync } from "node:child_process";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, resetServerCachesForTests } from "../../../server";
import { buildCspPolicy } from "../apw-static-csp";
import {
  resolveColdDeepLinkParentUrl,
  seedColdDeepLinkParentHistory,
} from "../apw-history";
import {
  buildDefaultWebApplicationJsonLd,
  deriveSnapshotLastmod,
  syncClientJsonLd,
} from "../apw-meta";
import { idbCache } from "../idb-cache";
import { computeVisualViewportMetrics } from "../../hooks/useVisualViewportMaxHeight";
import { resolveInitialThemeMode } from "../../store/useAppStore";
import { blobToDataUrl, isEmbeddedSocialWebView } from "../apw-story-card";
import {
  UTM_STORAGE_KEY,
  captureIncomingUtmParams,
  inferAthleteHomeTurf,
  selectRecommendedUnclearedSpot,
  withApwUtmSource,
} from "../apw-utils";
import { useSessionQueueStore } from "../../store/useSessionQueueStore";
import type { Athlete, SpotRecord } from "../../types";

function makeAthleteStub(overrides: Partial<Athlete> = {}): Athlete {
  return {
    id: "ath-1",
    name: "Maya Pace",
    slug: "maya-pace",
    searchKey: "maya pace",
    gender: "women",
    flag: "🇺🇸",
    homeCountry: "United States",
    hometown: "Denver, CO",
    countries: ["United States"],
    cities: ["Denver"],
    uniqueCountries: 1,
    uniqueCities: 1,
    speedRuns: 4,
    skillRuns: 3,
    freeRuns: 0,
    totalRuns: 7,
    level: 7,
    speedLevel: 4,
    skillLevel: 3,
    freeLevel: 0,
    runs: [],
    audits: [],
    courseIds: [],
    setterCourseIds: [],
    ...overrides,
  };
}

function makeSpotStub(overrides: Partial<SpotRecord> = {}): SpotRecord {
  return {
    id: "spot-civic-sprint",
    slug: "civic-sprint",
    courseId: 101,
    name: "Civic Center Sprint",
    track: "speed",
    lat: 39.7392,
    lng: -104.9903,
    city: "Denver",
    state: "Colorado",
    country: "United States",
    flag: "🇺🇸",
    leadNames: ["Alex Setter"],
    leadSlugs: ["alex-setter"],
    assistNames: [],
    assistSlugs: [],
    clearerCount: 6,
    ...overrides,
  };
}

describe("APW-041 wave upgrades", () => {
  beforeEach(() => {
    idbCache.resetIdbCacheForTests();
    useSessionQueueStore.getState().clearQueue();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    resetServerCachesForTests();
  });

  it("loads server.ts cleanly under Node 22 native strip-only TypeScript execution and sets 65s/66s keep-alive timeouts", async () => {
    const repoRoot = path.resolve(__dirname, "../../..");
    const out = execFileSync(
      process.execPath,
      [
        "-e",
        "process.env.VITEST='1'; import('./server.ts').then((m) => { if (typeof m.createApp !== 'function') process.exit(2); console.log('STRIP_OK'); process.exit(0); });",
      ],
      { cwd: repoRoot, encoding: "utf8", timeout: 10_000 },
    );
    expect(out.trim()).toBe("STRIP_OK");

    const { httpServer } = await createApp({ isProd: true, enableVite: false });
    expect(httpServer.keepAliveTimeout).toBe(65_000);
    expect(httpServer.headersTimeout).toBe(66_000);
  });

  it("round-trips values through zero-dependency idbCache fallback cleanly", async () => {
    expect(await idbCache.getItem("missing")).toBeNull();
    await idbCache.setItem("apw_test_key", { hello: "world", count: 3 });
    expect(await idbCache.getItem("apw_test_key")).toEqual({ hello: "world", count: 3 });
    await idbCache.removeItem("apw_test_key");
    expect(await idbCache.getItem("apw_test_key")).toBeNull();
  });

  it("allowlists docs.google.com and accounts.google.com in static CSP frame-src for Google Drive mobile playback", () => {
    const csp = buildCspPolicy({ isProd: true, inlineScriptHashes: ["'sha256-abc='"] });
    expect(csp).toContain("https://drive.google.com");
    expect(csp).toContain("https://docs.google.com");
    expect(csp).toContain("https://accounts.google.com");
  });

  it("resolves and seeds loop-proof cold deep-link parent history entries across root and GitHub Pages basenames", () => {
    expect(resolveColdDeepLinkParentUrl("/players/maya-pace", "", "/")).toEqual({
      parentAppPath: "/players",
      parentSearch: "",
      parentFullUrl: "/players",
    });
    expect(
      resolveColdDeepLinkParentUrl(
        "/apexparkourworld/coaches/maya-pace/",
        "",
        "/apexparkourworld/",
      ),
    ).toEqual({
      parentAppPath: "/coaches",
      parentSearch: "",
      parentFullUrl: "/apexparkourworld/coaches",
    });
    expect(
      resolveColdDeepLinkParentUrl("/map/civic-sprint", "?track=speed", "/"),
    ).toEqual({
      parentAppPath: "/map",
      parentSearch: "?track=speed",
      parentFullUrl: "/map?track=speed",
    });
    expect(
      resolveColdDeepLinkParentUrl("/map", "?spot=civic-sprint&track=skill", "/"),
    ).toEqual({
      parentAppPath: "/map",
      parentSearch: "?track=skill",
      parentFullUrl: "/map?track=skill",
    });
    expect(resolveColdDeepLinkParentUrl("/players", "", "/")).toBeNull();

    const calls: Array<{ op: "replace" | "push"; state: unknown; url: string }> = [];
    const mockHistory = {
      state: null as unknown,
      replaceState(state: unknown, _unused: string, url?: string | URL | null) {
        this.state = state;
        calls.push({ op: "replace", state, url: String(url || "") });
      },
      pushState(state: unknown, _unused: string, url?: string | URL | null) {
        this.state = state;
        calls.push({ op: "push", state, url: String(url || "") });
      },
    };
    vi.stubGlobal("window", {
      location: {
        pathname: "/players/maya-pace",
        search: "?tab=runs",
        hash: "",
      },
      history: mockHistory,
    });

    expect(seedColdDeepLinkParentHistory("/")).toBe(true);
    expect(calls.map((c) => [c.op, c.url])).toEqual([
      ["replace", "/players"],
      ["push", "/players/maya-pace?tab=runs"],
    ]);
    // Second call must be idempotent so Back never re-seeds in a loop
    expect(seedColdDeepLinkParentHistory("/")).toBe(false);
  });

  it("computes Android Chrome 108+ visualViewport bottom keyboard inset and clamped available height", () => {
    const gboardOpen = computeVisualViewportMetrics({
      innerHeight: 844,
      vvHeight: 504,
      vvOffsetTop: 0,
      rectTop: 0,
      bottomGapPx: 0,
      minHeightPx: 180,
      edgeToEdge: true,
    });
    expect(gboardOpen.keyboardInsetPx).toBe(340);
    expect(gboardOpen.availablePx).toBe(504);

    const minorToolbarShift = computeVisualViewportMetrics({
      innerHeight: 844,
      vvHeight: 800,
      vvOffsetTop: 0,
      rectTop: 48,
      bottomGapPx: 12,
      minHeightPx: 180,
      edgeToEdge: false,
    });
    expect(minorToolbarShift.keyboardInsetPx).toBe(0);
    expect(minorToolbarShift.availablePx).toBe(740);
  });

  it("derives accurate snapshot <lastmod> dates and syncs/strips client JSON-LD cleanly", () => {
    const lastmod = deriveSnapshotLastmod({
      allAthletes: [
        makeAthleteStub({ latestActivityDate: "2026-11-18" }),
        makeAthleteStub({ slug: "future-typo", latestActivityDate: "2099-01-01" }),
      ],
      spots: [makeSpotStub({ dateSet: "2026-12-04" })],
      generatedAt: Date.parse("2026-12-01T00:00:00Z"),
    });
    expect(lastmod).toBe("2026-12-04");

    const scripts: Array<{ type: string; textContent: string; remove: () => void }> = [];
    const mockDoc = {
      head: {
        querySelector(sel: string) {
          if (sel === 'script[type="application/ld+json"]') {
            return scripts[0] || null;
          }
          return null;
        },
        appendChild(el: { type: string; textContent: string; remove: () => void }) {
          scripts.push(el);
        },
      },
      createElement(_tag: string) {
        const node = {
          type: "",
          textContent: "",
          remove() {
            const idx = scripts.indexOf(node);
            if (idx >= 0) scripts.splice(idx, 1);
          },
        };
        return node;
      },
    } as unknown as Document;

    const webAppLd = buildDefaultWebApplicationJsonLd("https://apexparkourworld.com/");
    syncClientJsonLd(mockDoc, webAppLd);
    expect(scripts).toHaveLength(1);
    expect(JSON.parse(scripts[0].textContent)["@type"]).toBe("WebApplication");

    // Client-side 404 strips JSON-LD completely
    syncClientJsonLd(mockDoc, null);
    expect(scripts).toHaveLength(0);
  });

  it("falls back to pre-paint datasetTheme when ?theme= was stripped and localStorage is blocked", () => {
    expect(
      resolveInitialThemeMode({
        urlSearch: "",
        datasetTheme: "light",
        storedTheme: null,
        prefersLight: false,
        domHasDarkClass: false,
      }),
    ).toBe("light");
  });

  it("detects embedded social WebViews and encodes PNG Blobs as data URLs for broken blob: previews", async () => {
    expect(
      isEmbeddedSocialWebView(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) Mobile/15E148 Instagram 325.0.0",
      ),
    ).toBe(true);
    expect(isEmbeddedSocialWebView("Mozilla/5.0 (Android 14; Mobile) [FBAN/FB4A;FBAV/450.0]")).toBe(
      true,
    );
    expect(isEmbeddedSocialWebView("Mozilla/5.0 BytedanceWebview/d8a21c6 TikTok 34.1")).toBe(true);
    expect(
      isEmbeddedSocialWebView(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/17.4 Safari/605.1.15",
      ),
    ).toBe(false);

    if (typeof FileReader !== "undefined") {
      const pngBlob = new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" });
      const dataUrl = await blobToDataUrl(pngBlob);
      expect(dataUrl.startsWith("data:image/png;base64,")).toBe(true);
    }
  });

  it("tags outbound ecosystem URLs with utm_source=apexparkourworld unless an inbound campaign utm_source is active", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      sessionStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
      location: { search: "" },
    });

    const tagged = new URL(withApwUtmSource("https://apexspeedrun.com/?theme=dark", "app_switcher"));
    expect(tagged.searchParams.get("theme")).toBe("dark");
    expect(tagged.searchParams.get("utm_source")).toBe("apexparkourworld");
    expect(tagged.searchParams.get("utm_medium")).toBe("app_switcher");

    // Non-allowlisted external hosts stay untouched
    expect(withApwUtmSource("https://example.com/page", "footer")).toBe("https://example.com/page");

    // Active inbound campaign utm_source wins over default apexparkourworld fallback
    captureIncomingUtmParams("?utm_source=youtube&utm_medium=video");
    expect(store.get(UTM_STORAGE_KEY)).toBeTruthy();
    const campaignTagged = new URL(
      withApwUtmSource("https://apexskillrun.com/", "app_switcher"),
    );
    expect(campaignTagged.searchParams.get("utm_source")).toBe("youtube");
    expect(campaignTagged.searchParams.get("utm_medium")).toBe("video");
  });

  it("infers athlete home turf and recommends city/country uncleared spots without overriding 0-run Foundations beginners", () => {
    const denverSpot = makeSpotStub({
      id: "spot-denver-rail",
      slug: "denver-rail",
      courseId: 201,
      name: "Denver Tech Rail",
      track: "skill",
      city: "Denver",
      country: "United States",
      clearerCount: 9,
    });
    const parisSpot = makeSpotStub({
      id: "spot-paris-wall",
      slug: "paris-wall",
      courseId: 202,
      name: "Evry Wall Run",
      track: "speed",
      lat: 48.6298,
      lng: 2.4418,
      city: "Evry",
      country: "France",
      flag: "🇫🇷",
      clearerCount: 20,
    });

    const runner = makeAthleteStub({
      hometown: "Denver, CO",
      homeCountry: "United States",
      totalRuns: 5,
    });
    expect(inferAthleteHomeTurf(runner, [denverSpot, parisSpot])).toEqual({
      city: "Denver",
      country: "USA",
    });

    const cityRec = selectRecommendedUnclearedSpot({
      athlete: runner,
      spots: [denverSpot, parisSpot],
      preferredTrack: "skill",
      anchorCoords: null,
    });
    expect(cityRec?.matchKind).toBe("city");
    expect(cityRec?.spot.slug).toBe("denver-rail");

    // 0-run brand-new beginner with no home turf and no GPS returns null so Foundations 0/24 stays primary
    const brandNew = makeAthleteStub({
      hometown: undefined,
      homeCountry: "",
      countries: [],
      cities: [],
      totalRuns: 0,
      speedRuns: 0,
      skillRuns: 0,
    });
    expect(
      selectRecommendedUnclearedSpot({
        athlete: brandNew,
        spots: [denverSpot, parisSpot],
        anchorCoords: null,
      }),
    ).toBeNull();
  });

  it("manages SessionQueue Field Mode checklist state and prunes completed stops on spot removal or clear", () => {
    const store = useSessionQueueStore;
    // Cannot enable Field Mode when queue is empty
    store.getState().setFieldMode(true);
    expect(store.getState().fieldMode).toBe(false);

    store.getState().setSpotIds(["spot-a", "spot-b", "spot-c"]);
    store.getState().setFieldMode(true);
    expect(store.getState().fieldMode).toBe(true);

    expect(store.getState().toggleSpotCompleted("spot-a")).toBe(true);
    expect(store.getState().toggleSpotCompleted("spot-b")).toBe(true);
    expect(store.getState().completedSpotIds).toEqual(["spot-a", "spot-b"]);

    // Removing a queued spot automatically prunes its completed state
    store.getState().removeSpot("spot-a");
    expect(store.getState().completedSpotIds).toEqual(["spot-b"]);

    store.getState().resetCompletedSpots();
    expect(store.getState().completedSpotIds).toEqual([]);

    store.getState().clearQueue();
    expect(store.getState().spotIds).toEqual([]);
    expect(store.getState().fieldMode).toBe(false);
  });
});
