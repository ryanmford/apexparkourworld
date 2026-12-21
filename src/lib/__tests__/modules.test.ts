import { describe, expect, it } from "vitest";
import {
  auditSnapshotIntegrity,
  formatIntegritySummary,
} from "../snapshot-integrity";
import {
  buildIndexedLocations,
  buildIndexedSpots,
  buildIndexedUnmappedCourses,
  computeGlobalSearchItems,
} from "../../components/common/search-engine";
import type { RecentSearchItem } from "../../store/useAppStore";
import type { Athlete, ComputedAPWState, SetterCourseMeta, SpotRecord } from "../../types";

function makeAthlete(overrides: Partial<Athlete> & { slug: string; name: string }): Athlete {
  return {
    id: overrides.slug,
    searchKey: `${overrides.name.toLowerCase()} ${overrides.cities?.join(" ").toLowerCase() ?? ""}`.trim(),
    gender: "men",
    flag: "🇺🇸",
    totalRuns: 15,
    level: 15,
    speedRuns: 10,
    speedLevel: 10,
    skillRuns: 3,
    skillLevel: 3,
    freeRuns: 2,
    freeLevel: 2,
    uniqueCities: 1,
    uniqueCountries: 1,
    cities: ["Denver"],
    countries: ["United States"],
    runs: [],
    audits: [],
    ...overrides,
  };
}

function makeSpot(overrides: Partial<SpotRecord> & { id: string; slug: string; name: string }): SpotRecord {
  return {
    track: "speed",
    city: "Denver",
    state: "CO",
    country: "United States",
    flag: "🇺🇸",
    lat: 39.7392,
    lng: -104.9903,
    leadSlugs: ["alex-chen"],
    assistSlugs: [],
    leadNames: ["Alex Chen"],
    assistNames: [],
    rulesUrl: "https://youtu.be/dQw4w9WgXcQ",
    ...overrides,
  };
}

function makeValidState(): ComputedAPWState {
  const alex = makeAthlete({
    slug: "alex-chen",
    name: "Alex Chen",
    runs: [
      {
        id: "r1",
        track: "speed",
        date: "2025-11-10",
        course: "Downtown Sprint",
        location: "Denver, USA",
        videoUrl: "https://youtu.be/dQw4w9WgXcQ",
      },
    ],
  });
  const spot = makeSpot({
    id: "speed:downtown-sprint",
    slug: "downtown-sprint",
    name: "Downtown Sprint",
    clearers: [{ slug: "alex-chen", date: "2025-11-10", videoUrl: "https://youtu.be/dQw4w9WgXcQ" }],
  });
  return {
    players: [alex],
    setters: [alex],
    coaches: [],
    allAthletes: [alex],
    spots: [spot],
    recentEvents: [],
    kpiStats: {
      totalPlayers: 1,
      totalCoaches: 0,
      totalRuns: 15,
      totalSpeedRuns: 10,
      totalSkillRuns: 3,
      totalFreeRuns: 2,
      totalCountries: 1,
      totalCities: 1,
      totalSpots: 1,
      totalFoundationsEarned: 0,
      totalEtherAthletes: 0,
      totalVideoProofs: 1,
      runsTrend: [],
      playersTrend: [],
      countriesTrend: [],
      coachesTrend: [],
    },
    generatedAt: Date.now(),
  };
}

describe("snapshot-integrity audit", () => {
  it("passes cleanly on valid snapshot state and formats summary", () => {
    const report = auditSnapshotIntegrity(makeValidState());
    expect(report.ok).toBe(true);
    expect(report.errors).toEqual([]);
    expect(report.warnings).toEqual([]);
    expect(report.stats.checkedUrls).toBeGreaterThanOrEqual(3);
    expect(formatIntegritySummary(report)).toContain("Snapshot integrity: PASS");
  });

  it("flags duplicate slugs, invalid GPS coords, and unsafe non-HTTP URLs as hard errors", () => {
    const state = makeValidState();
    state.allAthletes.push(
      makeAthlete({
        slug: "alex-chen",
        name: "Duplicate Alex",
        totalRuns: -3,
        runs: [
          {
            id: "bad-url",
            track: "speed",
            date: "2025-11-11",
            course: "Bad Course",
            location: "Denver",
            videoUrl: "javascript:alert(1)",
          },
        ],
      }),
    );
    state.spots.push(
      makeSpot({
        id: "speed:null-island",
        slug: "null-island",
        name: "Null Island Spot",
        lat: 0,
        lng: 0,
        leadSlugs: ["ghost-setter"],
      }),
    );

    const report = auditSnapshotIntegrity(state);
    expect(report.ok).toBe(false);
    expect(report.errors.some((e) => e.includes("Duplicate athlete slug"))).toBe(true);
    expect(report.errors.some((e) => e.includes("invalid negative"))).toBe(true);
    expect(report.errors.some((e) => e.includes("Unsafe non-HTTP(S) URL"))).toBe(true);
    expect(report.errors.some((e) => e.includes("invalid GPS coordinates"))).toBe(true);
    expect(report.stats.orphanSetterRefs).toBe(1);
    expect(report.warnings.some((w) => w.includes("ghost-setter"))).toBe(true);
  });
});

describe("APWGlobalSearch search-engine", () => {
  const alex = makeAthlete({
    slug: "alex-chen",
    name: "Alex Chen",
    speedRuns: 35,
    speedLevel: 35,
    totalRuns: 45,
    level: 45,
    setterStats: {
      totalSets: 4,
      leadSets: 3,
      assistSets: 1,
      speedSets: 3,
      skillSets: 1,
      speedLeadSets: 2,
      skillLeadSets: 1,
      uniqueCities: 1,
      uniqueCountries: 1,
    },
  });
  const maria = makeAthlete({
    slug: "maria-lopez",
    name: "Maria Lopez",
    gender: "women",
    flag: "🇪🇸",
    cities: ["Madrid"],
    countries: ["Spain"],
    searchKey: "maria lopez madrid spain",
    coachSearchKey: "maria lopez coach l1 strength speed l2",
    totalRuns: 20,
    level: 20,
    coaching: { l1: 100, strength: 100, speed: 100, l2: 100, total: 400 },
  });
  const spots: SpotRecord[] = [
    makeSpot({ id: "speed:downtown-sprint", slug: "downtown-sprint", name: "Downtown Sprint", city: "Denver" }),
    makeSpot({
      id: "skill:plaza-lache",
      slug: "plaza-lache",
      track: "skill",
      name: "Plaza Lache",
      city: "Madrid",
      country: "Spain",
      flag: "🇪🇸",
      lat: 40.4168,
      lng: -3.7038,
      leadSlugs: ["maria-lopez"],
      leadNames: ["Maria Lopez"],
    }),
  ];
  const unmapped: SetterCourseMeta[] = [
    {
      id: "unmapped:1",
      track: "speed",
      name: "Secret Roofline",
      city: "Boulder",
      country: "United States",
      leadSlugs: ["alex-chen"],
      assistSlugs: [],
    },
  ];

  const athletes = [alex, maria];
  const bySlug: Record<string, Athlete> = {
    [alex.slug]: alex,
    [maria.slug]: maria,
  };
  const spotBySlug = new Map(spots.map((s) => [s.slug, s]));
  const indexedSpots = buildIndexedSpots(spots);
  const indexedLocations = buildIndexedLocations(spots, athletes);
  const indexedUnmapped = buildIndexedUnmappedCourses(unmapped, bySlug);

  const noopHandlers = {
    navigateFromSearch: () => {},
    selectAthlete: () => {},
    addRecentSearch: () => {},
    openSubmitModal: () => {},
    openFoundationsModal: () => {},
    closeSearch: () => {},
  };

  const runSearch = (
    query: string,
    opts?: {
      pinnedAthleteSlug?: string | null;
      recentSearches?: RecentSearchItem[];
    },
  ) =>
    computeGlobalSearchItems({
      query,
      allAthletes: athletes,
      bySlug,
      spots,
      spotBySlug,
      indexedSpots,
      indexedLocations,
      indexedUnmappedCourses: indexedUnmapped,
      courseIndex: ["downtown sprint", "plaza lache"],
      courseLabels: ["Downtown Sprint", "Plaza Lache"],
      pinnedAthleteSlug: opts?.pinnedAthleteSlug ?? null,
      recentSearches: opts?.recentSearches ?? [],
      userLocation: null,
      queuedSpotCount: 0,
      handlers: noopHandlers,
    });

  it("shows pinned athlete, recent searches, and quick jumps when query is empty", () => {
    const items = runSearch("", {
      pinnedAthleteSlug: "alex-chen",
      recentSearches: [{ kind: "athlete", slug: "maria-lopez" }],
    });
    expect(items.some((i) => i.group === "Pinned" && i.athlete?.slug === "alex-chen")).toBe(true);
    expect(items.some((i) => i.group === "Recent" && i.athlete?.slug === "maria-lopez")).toBe(true);
    expect(items.some((i) => i.group === "Quick Jump" && i.key === "jump-map")).toBe(true);
    expect(items.some((i) => i.group === "Quick Jump" && i.key === "jump-verify")).toBe(true);
  });

  it("matches athletes, spots, cities, unmapped courses, and level-tier shortcuts accurately", () => {
    const spotResults = runSearch("downtown sprint");
    expect(spotResults.some((i) => i.group === "Spots" && i.actionLabel === "Downtown Sprint")).toBe(
      true,
    );

    const cityResults = runSearch("madrid");
    expect(cityResults.some((i) => i.group === "Locations" && i.actionLabel?.includes("Madrid"))).toBe(
      true,
    );
    expect(cityResults.some((i) => i.athlete?.slug === "maria-lopez")).toBe(true);

    const coachIntent = runSearch("coach maria");
    const mariaHit = coachIntent.find((i) => i.athlete?.slug === "maria-lopez");
    expect(mariaHit?.section).toBe("coaches");

    const tierShortcut = runSearch("red speed");
    expect(
      tierShortcut.some(
        (i) => i.group === "Quick Jump" && i.actionLabel?.toLowerCase().includes("red"),
      ),
    ).toBe(true);

    const unmappedHit = runSearch("secret roofline");
    expect(
      unmappedHit.some(
        (i) => i.group === "Spots" && i.actionLabel === "Secret Roofline",
      ),
    ).toBe(true);
  });
});
