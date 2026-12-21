import type { AddressInfo } from "net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp, resetServerCachesForTests } from "../../../server.ts";
import type { ComputedAPWState } from "../../types.ts";

const TEST_HTML_TEMPLATE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>APEX PARKOUR WORLD</title>
    <meta name="description" content="Default description" />
    <meta property="og:title" content="APEX PARKOUR WORLD" />
    <meta property="og:description" content="Default description" />
    <meta property="og:image" content="/og/home.png" />
    <meta property="og:image:alt" content="Default alt" />
    <meta property="og:url" content="https://apexparkourworld.com/" />
    <meta name="twitter:title" content="APEX PARKOUR WORLD" />
    <meta name="twitter:description" content="Default description" />
    <meta name="twitter:image" content="/og/home.png" />
    <link rel="canonical" href="https://apexparkourworld.com/" />
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>`;

function buildSeededState(): ComputedAPWState {
  const alex = {
    id: "alex-chen",
    slug: "alex-chen",
    name: "Alex Chen",
    searchKey: "alex chen denver usa",
    gender: "men" as const,
    flag: "🇺🇸",
    totalRuns: 12,
    level: 12,
    speedRuns: 7,
    speedLevel: 7,
    skillRuns: 3,
    skillLevel: 3,
    freeRuns: 2,
    freeLevel: 2,
    uniqueCities: 2,
    uniqueCountries: 1,
    cities: ["Denver", "Boulder"],
    countries: ["United States"],
    homeCountry: "United States",
    latestActivityDate: "2025-11-12",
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
    },
    coaching: {
      l1: 100,
      strength: 100,
      speed: 50,
      l2: 0,
      total: 250,
    },
    courseIds: [0],
    detailsLoaded: true,
    runs: [
      {
        id: "r1",
        track: "speed" as const,
        date: "2025-11-12",
        timestamp: Date.UTC(2025, 10, 12),
        course: "Downtown Sprint",
        location: "Denver, USA",
        city: "Denver",
        country: "United States",
        flag: "🇺🇸",
        videoUrl: "https://youtu.be/dQw4w9WgXcQ",
      },
    ],
    audits: [
      {
        level: 1,
        date: "2025-11-12",
        timestamp: Date.UTC(2025, 10, 12),
        track: "SPE" as const,
        courses: [
          {
            name: "Downtown Sprint",
            date: "2025-11-12",
            flag: "🇺🇸",
            videoUrl: "https://youtu.be/dQw4w9WgXcQ",
          },
        ],
      },
    ],
  };

  const spot = {
    id: "speed:downtown-sprint",
    slug: "downtown-sprint",
    track: "speed" as const,
    name: "Downtown Sprint",
    city: "Denver",
    state: "CO",
    country: "United States",
    flag: "🇺🇸",
    lat: 39.7392,
    lng: -104.9903,
    dateSet: "2025-06-01",
    leadSlugs: ["alex-chen"],
    assistSlugs: [],
    leadNames: ["Alex Chen"],
    assistNames: [],
    rulesUrl: "https://youtu.be/dQw4w9WgXcQ",
    courseId: 0,
    clearerCount: 1,
    clearClipCount: 1,
    firstClear: {
      athleteSlug: "alex-chen",
      athleteName: "Alex Chen",
      athleteFlag: "🇺🇸",
      date: "2025-11-12",
      videoUrl: "https://youtu.be/dQw4w9WgXcQ",
    },
    clearers: [
      {
        slug: "alex-chen",
        date: "2025-11-12",
        videoUrl: "https://youtu.be/dQw4w9WgXcQ",
      },
    ],
  };

  return {
    players: [alex],
    setters: [alex],
    coaches: [alex],
    allAthletes: [alex],
    spots: [spot],
    courseIndex: ["downtown sprint"],
    courseLabels: ["Downtown Sprint"],
    recentEvents: [],
    kpiStats: {
      totalPlayers: 1,
      totalCoaches: 1,
      totalSetters: 1,
      totalRuns: 12,
      totalClips: 12,
      totalSpeedRuns: 7,
      totalSkillRuns: 3,
      totalFreeRuns: 2,
      totalCountries: 1,
      totalCities: 2,
      totalSpots: 1,
      mappedSpots: 1,
      totalFoundationsEarned: 0,
      totalEtherAthletes: 0,
      totalVideoProofs: 1,
      runsTrend: [],
      playersTrend: [],
      countriesTrend: [],
      coachesTrend: [],
    },
    generatedAt: 1_760_000_000_000,
  };
}

describe("Express server HTTP integration", () => {
  let baseUrl = "";
  let closeServer: () => Promise<void>;

  beforeAll(async () => {
    resetServerCachesForTests();
    const { httpServer } = await createApp({
      isProd: true,
      enableVite: false,
      htmlTemplate: TEST_HTML_TEMPLATE,
      initialState: buildSeededState(),
    });

    await new Promise<void>((resolve) => {
      httpServer.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = httpServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;

    closeServer = () =>
      new Promise<void>((resolve, reject) => {
        httpServer.close((err) => (err ? reject(err) : resolve()));
      });
  });

  afterAll(async () => {
    if (closeServer) {
      await closeServer();
    }
    resetServerCachesForTests();
  });

  it("serves /api/health with warmed snapshot telemetry and byte-bounded cache stats", async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-powered-by")).toBeNull();

    const body = (await res.json()) as Record<string, unknown>;
    expect(body.ok).toBe(true);
    expect(body.warmed).toBe(true);
    expect(body.athletes).toBe(1);
    expect(body.spots).toBe(1);
    expect(body.athleteCache).toMatchObject({ entries: expect.any(Number), bytes: expect.any(Number) });
    expect(body.ogCache).toMatchObject({ entries: expect.any(Number), bytes: expect.any(Number) });
  });

  it("serves lean directory and full snapshots with conditional ETag 304 support", async () => {
    const dirRes = await fetch(`${baseUrl}/api/snapshot`);
    expect(dirRes.status).toBe(200);
    const dirEtag = dirRes.headers.get("etag");
    expect(dirEtag).toMatch(/^"dir-/);
    const dirJson = (await dirRes.json()) as {
      isDirectory?: boolean;
      allAthletes: Array<{ slug: string; runs: unknown[] }>;
    };
    expect(dirJson.isDirectory).toBe(true);
    expect(dirJson.allAthletes).toHaveLength(1);
    expect(dirJson.allAthletes[0].runs).toEqual([]);

    const notModified = await fetch(`${baseUrl}/api/snapshot`, {
      headers: { "If-None-Match": dirEtag! },
    });
    expect(notModified.status).toBe(304);

    const fullRes = await fetch(`${baseUrl}/api/snapshot?full=1`);
    expect(fullRes.status).toBe(200);
    const fullEtag = fullRes.headers.get("etag");
    expect(fullEtag).toMatch(/^"full-/);
    expect(fullEtag).not.toBe(dirEtag);
    const fullJson = (await fullRes.json()) as {
      isDirectory?: boolean;
      allAthletes: Array<{ slug: string; runs: Array<{ course: string }> }>;
    };
    expect(fullJson.isDirectory).toBe(false);
    expect(fullJson.allAthletes[0].runs[0].course).toBe("Downtown Sprint");
  });

  it("hydrates individual athletes via /api/athletes/:slug with ETag, 404, and 400 validation", async () => {
    const res = await fetch(`${baseUrl}/api/athletes/alex-chen`);
    expect(res.status).toBe(200);
    const etag = res.headers.get("etag");
    expect(etag).toBeTruthy();
    const json = (await res.json()) as { athlete: { slug: string; runs: unknown[] } };
    expect(json.athlete.slug).toBe("alex-chen");
    expect(json.athlete.runs).toHaveLength(1);

    const cached304 = await fetch(`${baseUrl}/api/athletes/alex-chen`, {
      headers: { "If-None-Match": etag! },
    });
    expect(cached304.status).toBe(304);

    const missing = await fetch(`${baseUrl}/api/athletes/unknown-athlete`);
    expect(missing.status).toBe(404);

    const badSlug = await fetch(`${baseUrl}/api/athletes/%00bad`);
    expect(badSlug.status).toBe(400);
  });

  it("rejects malformed or unknown /api/og.png queries and unknown /api/* routes", async () => {
    const unknownParam = await fetch(`${baseUrl}/api/og.png?bogus=1`);
    expect(unknownParam.status).toBe(404);
    expect(unknownParam.headers.get("x-robots-tag")).toBe("noindex, nofollow");

    const ambiguous = await fetch(`${baseUrl}/api/og.png?slug=alex-chen&spot=downtown-sprint`);
    expect(ambiguous.status).toBe(404);

    const badView = await fetch(`${baseUrl}/api/og.png?view=admin`);
    expect(badView.status).toBe(404);

    const missingSpot = await fetch(`${baseUrl}/api/og.png?spot=does-not-exist`);
    expect(missingSpot.status).toBe(404);

    const missingApi = await fetch(`${baseUrl}/api/nonexistent`);
    expect(missingApi.status).toBe(404);
  });

  it("performs 301 canonical redirects for /home and /stats preserving query strings", async () => {
    const homeRedirect = await fetch(`${baseUrl}/home?ref=nav`, { redirect: "manual" });
    expect(homeRedirect.status).toBe(301);
    expect(homeRedirect.headers.get("location")).toBe("/?ref=nav");

    const statsRedirect = await fetch(`${baseUrl}/stats?track=speed`, { redirect: "manual" });
    expect(statsRedirect.status).toBe(301);
    expect(statsRedirect.headers.get("location")).toBe("/players?track=speed");
  });

  it("generates robots.txt and sitemap.xml covering seeded profile and spot routes", async () => {
    const robots = await fetch(`${baseUrl}/robots.txt`);
    expect(robots.status).toBe(200);
    const robotsText = await robots.text();
    expect(robotsText).toContain("User-agent: *");
    expect(robotsText).toContain("Sitemap:");

    const sitemap = await fetch(`${baseUrl}/sitemap.xml`);
    expect(sitemap.status).toBe(200);
    const xml = await sitemap.text();
    expect(xml).toContain("/players/alex-chen</loc>");
    expect(xml).toContain("/setters/alex-chen</loc>");
    expect(xml).toContain("/coaches/alex-chen</loc>");
    expect(xml).toContain("/map/downtown-sprint</loc>");
  });

  it("injects route-specific meta tags, JSON-LD, and proper 404/noindex handling on HTML routes", async () => {
    const athleteRes = await fetch(`${baseUrl}/players/alex-chen`);
    expect(athleteRes.status).toBe(200);
    const athleteHtml = await athleteRes.text();
    expect(athleteHtml).toContain("<title>Alex Chen | APEX PARKOUR WORLD</title>");
    expect(athleteHtml).toContain('"@type":"Person"');

    const spotRes = await fetch(`${baseUrl}/map/downtown-sprint`);
    expect(spotRes.status).toBe(200);
    const spotHtml = await spotRes.text();
    expect(spotHtml).toContain("<title>Downtown Sprint (Speed Course) | APEX PARKOUR WORLD</title>");
    expect(spotHtml).toContain('"@type":"SportsActivityLocation"');

    const missingAthlete = await fetch(`${baseUrl}/players/nobody-here`);
    expect(missingAthlete.status).toBe(404);
    expect(missingAthlete.headers.get("cache-control")).toBe("no-store");
    const missingAthleteHtml = await missingAthlete.text();
    expect(missingAthleteHtml).toContain('name="robots" content="noindex, nofollow"');

    const unknownRoute = await fetch(`${baseUrl}/definitely-not-a-route`);
    expect(unknownRoute.status).toBe(404);
    const unknownHtml = await unknownRoute.text();
    expect(unknownHtml).toContain('name="robots" content="noindex, nofollow"');
  });

  it("applies strict production CSP frame-ancestors and HSTS for production apex host", async () => {
    const res = await fetch(`${baseUrl}/api/health`, {
      headers: {
        "X-Forwarded-Host": "apexparkourworld.com",
        "X-Forwarded-Proto": "https",
      },
    });
    expect(res.status).toBe(200);
    const csp = res.headers.get("content-security-policy") || "";
    expect(csp).toContain("frame-ancestors 'self'");
    expect(csp).toContain("default-src 'self'");
    expect(res.headers.get("strict-transport-security")).toContain("max-age=31536000");
    expect(res.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
  });
});
