import { describe, expect, it, vi } from "vitest";
import {
  computeAPWState,
  validateMinimumFeedIntegrity,
  type RawAPWPayloads,
} from "../apw-compute";
import {
  buildAuditPostTemplate,
  buildLevelUpGoalPlan,
  buildHeadToHeadCourseMatrix,
  buildHeadToHeadSetterMatrix,
  buildPassTargetSummary,
  buildSisterAthleteUrl,
  buildSisterSpotUrl,
  computeActivityStreaks,
  doesRunMatchSpot,
  getCollidingSpotNameKeys,
  hasAthleteClearedSpot,
  hydrateSnapshot,
  serializeDirectorySnapshot,
  serializeSnapshot,
} from "../apw-utils";
import {
  buildSpotJsonLd,
  describeSpot,
  getStaticRouteTitle,
  isKnownAppRoute,
  resolveSpotLookup,
} from "../apw-meta";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  buildAthleteOgSvg,
  buildSpotOgSvg,
  emojiToTwemojiCodepoint,
  fetchMapboxSpotBackdropWithMeta,
  getMapboxBackdropCacheFilename,
  getMapboxStaticSpotUrl,
  pruneUnusedBackdropCacheFiles,
  resetMapboxBackdropCacheForTests,
} from "../apw-og";
import { computeScopedSetterStatsMap } from "../../components/list/leaderboard/LeaderboardShared";
import {
  CLUSTER_CLICK_MAX_ZOOM,
  CLUSTER_MAX_ZOOM,
  CLUSTER_UNCLUSTER_ZOOM,
  COARSE_HOME_ANCHOR_STORAGE_KEY,
  DEFAULT_CENTER,
  DEFAULT_MOBILE_ZOOM,
  DEFAULT_ZOOM,
  WORLD_REGION_PRESETS,
  buildSpotShareUrl,
  buildSpotsGeoJson,
  buildUserAccuracyGeoJson,
  classifyCoordsToWorldRegion,
  classifyLanguagesToWorldRegion,
  classifyTimeZoneToWorldRegion,
  computeClusterExtent,
  countSpotsInViewport,
  formatCourseLength,
  formatDistance,
  getSoftProximityAnchor,
  haversineKm,
  isSpotInViewportBounds,
  loadCoarseHomeAnchor,
  normalizeHeading,
  resolveClusterClickCamera,
  resolveRegionalWorldView,
  saveCoarseHomeAnchor,
  shortestAngleDelta,
} from "../../components/views/map/map-utils";
import { computeSpotsFingerprint } from "../../store/useDataStore";
import type { Athlete, SetterCourseMeta, SpotRecord } from "../../types";

const emptyPayloads = (overrides: Partial<RawAPWPayloads> = {}): RawAPWPayloads => ({
  speedCoursesCsv: "",
  speedRankingsMCsv: "",
  speedRankingsFCsv: "",
  speedLiveFeedCsv: "",
  skillCoursesCsv: "",
  skillRankingsMCsv: "",
  skillRankingsFCsv: "",
  skillLiveFeedCsv: "",
  freeLiveFeedCsv: "",
  coachesCsv: "",
  memberTabs: [],
  ...overrides,
});

const makeSpot = (overrides: Partial<SpotRecord> = {}): SpotRecord => ({
  id: "spot-speed-central-plaza",
  slug: "central-plaza",
  courseId: 1,
  track: "speed",
  name: "Central Plaza",
  city: "Boulder",
  state: "CO",
  country: "USA",
  flag: "🇺🇸",
  lat: 40.015,
  lng: -105.2705,
  leadNames: ["Alex Setter"],
  leadSlugs: ["alex-setter"],
  assistNames: [],
  assistSlugs: [],
  dateSet: "2026-03-01",
  lengthMeters: 85,
  courseType: "Urban",
  ...overrides,
});

describe("Setter leaderboard scoping with mapped + unmapped courses (#2)", () => {
  it("combines mapped spots and unmappedCourses under country, track, and role filters", () => {
    const spots: SpotRecord[] = [
      makeSpot({
        id: "spot-speed-boulder",
        courseId: 1,
        track: "speed",
        name: "Boulder Dash",
        city: "Boulder",
        country: "USA",
        leadSlugs: ["alex-setter"],
        assistSlugs: ["jordan-assist"],
      }),
      makeSpot({
        id: "spot-skill-paris",
        courseId: 2,
        track: "skill",
        name: "Paris Rails",
        city: "Paris",
        country: "France",
        leadSlugs: ["alex-setter"],
        assistSlugs: [],
      }),
    ];

    const unmappedCourses: SetterCourseMeta[] = [
      {
        id: "unmapped-speed-denver",
        track: "speed",
        name: "Denver Hidden",
        city: "Denver",
        country: "USA",
        leadSlugs: ["alex-setter"],
        assistSlugs: ["alex-setter", "jordan-assist"],
      },
      {
        id: "unmapped-skill-tokyo",
        track: "skill",
        name: "Tokyo Indoor",
        city: "Tokyo",
        country: "Japan",
        leadSlugs: ["jordan-assist"],
        assistSlugs: [],
      },
    ];

    // Country = USA should count Boulder (mapped) + Denver (unmapped) for both setters,
    // without double-crediting Alex who appears in both leadSlugs and assistSlugs on Denver.
    const usaMap = computeScopedSetterStatsMap(spots, "USA", "all", "all", unmappedCourses);
    expect(usaMap).not.toBeNull();
    const alexUsa = usaMap!.get("alex-setter")!;
    expect(alexUsa.totalSets).toBe(2);
    expect(alexUsa.leadSets).toBe(2);
    expect(alexUsa.assistSets).toBe(0);
    expect(alexUsa.speedSets).toBe(2);
    expect(alexUsa.uniqueCities).toBe(2);
    expect(alexUsa.cities).toEqual(["Boulder", "Denver"]);

    const jordanUsa = usaMap!.get("jordan-assist")!;
    expect(jordanUsa.totalSets).toBe(2);
    expect(jordanUsa.leadSets).toBe(0);
    expect(jordanUsa.assistSets).toBe(2);

    // Role = lead + Country = USA should drop Jordan completely
    const usaLeadMap = computeScopedSetterStatsMap(spots, "USA", "all", "lead", unmappedCourses);
    expect(usaLeadMap!.has("alex-setter")).toBe(true);
    expect(usaLeadMap!.has("jordan-assist")).toBe(false);

    // Track = skill across all countries should count Paris (mapped) + Tokyo (unmapped)
    const skillMap = computeScopedSetterStatsMap(spots, "", "skill", "all", unmappedCourses);
    expect(skillMap!.get("alex-setter")?.totalSets).toBe(1);
    expect(skillMap!.get("alex-setter")?.countries).toEqual(["France"]);
    expect(skillMap!.get("jordan-assist")?.totalSets).toBe(1);
    expect(skillMap!.get("jordan-assist")?.countries).toEqual(["Japan"]);
  });

  it("emits unmappedCourses in computeAPWState and preserves them across snapshot serialization/hydration", () => {
    const quotedCsv = [
      "Course,City,State,Country,Lead Setter,Assistant Setter,Coords,Date Set",
      'Mapped Run,Boulder,CO,USA,Alex Setter,,"40.0150, -105.2705",2026-01-10',
      "Secret Indoor,Denver,CO,USA,Alex Setter,Jordan Assist,,2026-01-12",
    ].join("\n");

    const state = computeAPWState(emptyPayloads({ speedCoursesCsv: quotedCsv }));
    expect(state.spots).toHaveLength(1);
    expect(state.unmappedCourses).toHaveLength(1);
    expect(state.unmappedCourses![0].name).toBe("Secret Indoor");
    expect(state.unmappedCourses![0].leadSlugs).toEqual(["alex-setter"]);
    expect(state.unmappedCourses![0].assistSlugs).toEqual(["jordan-assist"]);

    const fullHydrated = hydrateSnapshot(serializeSnapshot(state));
    expect(fullHydrated.unmappedCourses).toHaveLength(1);
    expect(fullHydrated.unmappedCourses![0].city).toBe("Denver");

    const dirHydrated = hydrateSnapshot(serializeDirectorySnapshot(state));
    expect(dirHydrated.unmappedCourses).toHaveLength(1);
    expect(dirHydrated.unmappedCourses![0].name).toBe("Secret Indoor");
  });
});

describe("Setter nationality is not hijacked by set spot country (#3)", () => {
  it("leaves flag and homeCountry unset for a setter-only athlete who set spots abroad", () => {
    const speedCoursesCsv = [
      "Course,City,State,Country,Lead Setter,Coords,Date Set",
      'Shibuya Sprint,Tokyo,,Japan,Traveling Builder,"35.6595, 139.7004",2026-02-01',
    ].join("\n");

    const state = computeAPWState(emptyPayloads({ speedCoursesCsv }));
    const setter = state.allAthletes.find((a) => a.slug === "traveling-builder");
    expect(setter).toBeDefined();
    expect(setter!.setterStats?.totalSets).toBe(1);
    expect(setter!.setterStats?.countries).toEqual(["Japan"]);
    expect(setter!.flag).toBeUndefined();
    expect(setter!.homeCountry).toBeUndefined();
  });
});

describe("Colliding course names disambiguation (#4)", () => {
  it("disambiguates setterCourseIds 1:1 with spots[].courseId and blocks unlocated runs from falsely matching", () => {
    const speedCoursesCsv = [
      "Course,City,State,Country,Lead Setter,Coords,Date Set",
      'City Park,Boulder,CO,USA,Boulder Setter,"40.0150, -105.2705",2026-01-01',
      'City Park,Denver,CO,USA,Denver Setter,"39.7475, -104.9503",2026-01-05',
    ].join("\n");

    const speedLiveFeedCsv = [
      "Course,Player,City,Country,Time,Division,Date,Video",
      "City Park,Runner One,Denver,USA,14.2,M,2026-02-01,https://youtu.be/abc12345678",
      "City Park,Runner Two,,,15.0,M,2026-02-02,https://youtu.be/def12345678",
    ].join("\n");

    const state = computeAPWState(
      emptyPayloads({ speedCoursesCsv, speedLiveFeedCsv }),
    );

    expect(state.spots).toHaveLength(2);
    const boulderSpot = state.spots.find((s) => s.city === "Boulder")!;
    const denverSpot = state.spots.find((s) => s.city === "Denver")!;
    expect(boulderSpot.courseId).not.toBe(denverSpot.courseId);

    const boulderSetter = state.allAthletes.find((a) => a.slug === "boulder-setter")!;
    const denverSetter = state.allAthletes.find((a) => a.slug === "denver-setter")!;
    expect(boulderSetter.setterCourseIds).toEqual([boulderSpot.courseId]);
    expect(denverSetter.setterCourseIds).toEqual([denverSpot.courseId]);

    // Runner Two had no city/country on colliding "City Park" -> must NOT inherit Boulder's city/country
    const runnerTwo = state.allAthletes.find((a) => a.slug === "runner-two")!;
    expect(runnerTwo.runs).toHaveLength(1);
    expect(runnerTwo.runs[0].city).toBe("");
    expect(runnerTwo.runs[0].country).toBe("");

    // doesRunMatchSpot should match Runner One ONLY to Denver, and Runner Two to NEITHER
    const collidingKeys = getCollidingSpotNameKeys(state.spots);
    const runnerOne = state.allAthletes.find((a) => a.slug === "runner-one")!;
    expect(doesRunMatchSpot(runnerOne.runs[0], denverSpot, collidingKeys)).toBe(true);
    expect(doesRunMatchSpot(runnerOne.runs[0], boulderSpot, collidingKeys)).toBe(false);
    expect(doesRunMatchSpot(runnerTwo.runs[0], boulderSpot, collidingKeys)).toBe(false);
    expect(doesRunMatchSpot(runnerTwo.runs[0], denverSpot, collidingKeys)).toBe(false);

    // courseLabels disambiguates colliding course names with (City)
    expect(state.courseLabels?.[boulderSpot.courseId!]).toBe("City Park (Boulder)");
    expect(state.courseLabels?.[denverSpot.courseId!]).toBe("City Park (Denver)");
  });

  it("infers same-date training city for city-less runs on colliding course names when unambiguous", () => {
    const speedCoursesCsv = [
      "Course,City,State,Country,Lead Setter,Coords,Date Set",
      'City Park,Boulder,CO,USA,Boulder Setter,"40.0150, -105.2705",2026-01-01',
      'City Park,Denver,CO,USA,Denver Setter,"39.7475, -104.9503",2026-01-05',
      'Pearl Street Sprint,Boulder,CO,USA,Boulder Setter,"40.0176, -105.2797",2026-01-02',
    ].join("\n");

    const speedLiveFeedCsv = [
      "Course,Player,City,Country,Time,Division,Date,Video",
      "Pearl Street Sprint,Same Day Runner,,,11.8,M,2026-02-10,https://youtu.be/aaa12345678",
      "City Park,Same Day Runner,,,14.6,M,2026-02-10,https://youtu.be/bbb12345678",
    ].join("\n");

    const state = computeAPWState(emptyPayloads({ speedCoursesCsv, speedLiveFeedCsv }));
    const boulderSpot = state.spots.find((s) => s.name === "City Park" && s.city === "Boulder")!;
    const denverSpot = state.spots.find((s) => s.name === "City Park" && s.city === "Denver")!;
    const collidingKeys = getCollidingSpotNameKeys(state.spots);

    const athlete = state.allAthletes.find((a) => a.slug === "same-day-runner")!;
    const cityParkRun = athlete.runs.find((r) => r.course === "City Park")!;
    expect(cityParkRun.city).toBe("Boulder");
    expect(cityParkRun.country).toBe("USA");
    expect(doesRunMatchSpot(cityParkRun, boulderSpot, collidingKeys)).toBe(true);
    expect(doesRunMatchSpot(cityParkRun, denverSpot, collidingKeys)).toBe(false);
  });
});

describe("validateMinimumFeedIntegrity header detection after long CSV preambles (#16)", () => {
  it("validates coordinate and setter headers beyond 1500 preamble characters", () => {
    const longPreamble = Array.from(
      { length: 25 },
      (_, i) => `Intro Note Row ${i + 1},${"x".repeat(90)}`,
    ).join("\n");
    expect(longPreamble.length).toBeGreaterThan(2000);

    const speedCoursesCsv = [
      longPreamble,
      "Course,City,State,Country,Lead Setter,Coords,Date Set",
      'Preamble Plaza,Boulder,CO,USA,Alex Setter,"40.0150, -105.2705",2026-03-01',
    ].join("\n");

    const skillCoursesCsv = [
      "Challenge,City,State,Country,Lead Setter,Coords,Points",
      'Skill Spot,Boulder,CO,USA,Alex Setter,"40.0150, -105.2705",10',
    ].join("\n");

    const speedLiveFeedCsv = [
      "Course,Player,Time,Division,Date,Video",
      "Preamble Plaza,Player One,12.1,M,2026-03-02,https://youtu.be/abc12345678",
    ].join("\n");

    const skillLiveFeedCsv = [
      "Challenge,Player,✅ / ❌,Division,Date,Video",
      "Skill Spot,Player One,✅,M,2026-03-02,https://youtu.be/xyz12345678",
    ].join("\n");

    const coachesCsv = ["Name,L1,Strength,Speed,L2", "Coach One,100%,100%,0%,0%"].join("\n");

    const payload = emptyPayloads({
      speedCoursesCsv,
      skillCoursesCsv,
      speedLiveFeedCsv,
      skillLiveFeedCsv,
      coachesCsv,
    });
    const state = computeAPWState(payload);
    expect(validateMinimumFeedIntegrity(payload, state)).toEqual({ ok: true });

    // If spots are artificially emptied while the header has coordinates beyond char 1500, integrity must fail
    const brokenState = { ...state, spots: [] };
    const result = validateMinimumFeedIntegrity(payload, brokenState);
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/mappable GPS spots|0 mapped spots/i);
  });
});

describe("Map utilities (#7, #11)", () => {
  it("calculates haversine distance and formats locale-aware metric/imperial distances & course lengths", () => {
    const boulder = { lat: 40.015, lng: -105.2705 };
    const denver = { lat: 39.7392, lng: -104.9903 };
    const dist = haversineKm(boulder, denver);
    expect(dist).toBeGreaterThan(35);
    expect(dist).toBeLessThan(45);

    expect(formatDistance(0.005, "en-GB")).toBe("10 m");
    expect(formatDistance(0.45, "de-DE")).toBe("450 m");
    expect(formatDistance(3.26, "en-GB")).toBe("3.3 km");
    expect(formatDistance(142.4, "fr-FR")).toBe("142 km");

    expect(formatDistance(0.05, "en-US")).toBe("160 ft");
    expect(formatDistance(3.26, "en-US")).toBe("2.0 mi");
    expect(formatDistance(142.4, "en-US")).toBe("88 mi");

    expect(formatDistance(-1)).toBe("");
    expect(formatDistance(Number.NaN)).toBe("");

    expect(formatCourseLength(85, "en-GB")).toBe("85m");
    expect(formatCourseLength(85, "en-US")).toBe("85m (279 ft)");
    expect(formatCourseLength(0, "en-US")).toBe("");
  });

  it("annotates co-located spots with stackCount and marks exactly one isStackTop", () => {
    const spotA = makeSpot({ id: "spot-a", lat: 40.015001, lng: -105.270501 });
    const spotB = makeSpot({ id: "spot-b", lat: 40.015004, lng: -105.270504, track: "skill" });
    const spotC = makeSpot({ id: "spot-c", lat: 48.8566, lng: 2.3522 });

    const geo = buildSpotsGeoJson([spotA, spotB, spotC], new Set(["spot-b"]));
    expect(geo.features).toHaveLength(3);
    const byId = Object.fromEntries(geo.features.map((f) => [f.properties.spotId, f.properties]));

    expect(byId["spot-a"].stackCount).toBe(2);
    expect(byId["spot-b"].stackCount).toBe(2);
    expect(byId["spot-a"].isStackTop + byId["spot-b"].isStackTop).toBe(1);
    expect(byId["spot-b"].cleared).toBe(1);
    expect(byId["spot-a"].cleared).toBe(0);

    expect(byId["spot-c"].stackCount).toBe(1);
    expect(byId["spot-c"].isStackTop).toBe(1);
  });

  it("builds canonical share URLs for spot slugs across root and subpath deployments", () => {
    const spot = makeSpot({ slug: "central-plaza-boulder" });
    expect(buildSpotShareUrl(spot, "/")).toMatch(/\/map\/central-plaza-boulder$/);
    expect(buildSpotShareUrl(spot, "/apexparkourworld/")).toBe(
      "https://apexparkourworld.com/apexparkourworld/map/central-plaza-boulder",
    );
  });

  it("computes cluster extents for regional bounds, co-located points, antimeridian spans, and global spreads", () => {
    expect(computeClusterExtent([])).toBeNull();

    // Identical/co-located points collapse to point extent
    expect(
      computeClusterExtent([
        [-105.2705, 40.015],
        [-105.270502, 40.015001],
      ]),
    ).toEqual({
      type: "point",
      center: [-105.270501, 40.0150005],
    });

    // Regional Denver/Boulder cluster produces tight SW/NE bounds
    expect(
      computeClusterExtent([
        [-105.2705, 40.015],
        [-104.9903, 39.7392],
      ]),
    ).toEqual({
      type: "bounds",
      sw: [-105.2705, 39.7392],
      ne: [-104.9903, 40.015],
    });

    // Antimeridian cluster (Japan + Hawaii) shifts negative lng into [0, 360)
    const pacific = computeClusterExtent([
      [139.7, 35.68],
      [-157.85, 21.31],
    ]);
    expect(pacific).toEqual({
      type: "bounds",
      sw: [139.7, 21.31],
      ne: [202.15, 35.68],
    });

    // Truly worldwide cluster (>180° in both hemispheres) falls back to wide
    expect(
      computeClusterExtent([
        [-120, 35],
        [0, 51],
        [140, 35],
      ]),
    ).toEqual({ type: "wide" });
  });

  it("resolves fast cluster click camera jumps instead of tiny single-zoom increments", () => {
    // 1) Compact Colorado cluster clicked from US view jumps straight to boundsCamera (z=4 -> z=9.8)
    const coloradoJump = resolveClusterClickCamera({
      currentZoom: 4,
      clusterCenter: [-105.1, 39.8],
      extent: { type: "bounds", sw: [-105.3, 39.7], ne: [-104.9, 40.05] },
      boundsCamera: { center: [-105.1, 39.87], zoom: 9.8 },
      expansionZoom: 5,
    });
    expect(coloradoJump.zoom).toBe(9.8);
    expect(coloradoJump.center).toEqual([-105.1, 39.87]);

    // 2) Co-located spots cluster jumps straight past clusterMaxZoom to reveal stacked pin
    const stackedJump = resolveClusterClickCamera({
      currentZoom: 9.5,
      clusterCenter: [-104.99, 39.74],
      extent: { type: "point", center: [-104.99, 39.74] },
      boundsCamera: null,
      expansionZoom: 15,
    });
    expect(stackedJump.zoom).toBeGreaterThan(CLUSTER_MAX_ZOOM);
    expect(stackedJump.zoom).toBe(CLUSTER_UNCLUSTER_ZOOM);

    // 3) Wide outlier-skewed cluster where bounds fit barely advances jumps decisively toward dense centroid
    const wideJump = resolveClusterClickCamera({
      currentZoom: 2,
      clusterCenter: [-105.0, 39.74],
      extent: { type: "bounds", sw: [-150, 25], ne: [-70, 61] },
      boundsCamera: { center: [-110, 43], zoom: 2.5 },
      expansionZoom: 3,
    });
    expect(wideJump.center).toEqual([-105.0, 39.74]);
    expect(wideJump.zoom).toBeGreaterThanOrEqual(4.25);

    // 4) Never exceeds CLUSTER_CLICK_MAX_ZOOM
    const capped = resolveClusterClickCamera({
      currentZoom: 14,
      clusterCenter: [-104.99, 39.74],
      extent: { type: "bounds", sw: [-104.991, 39.74], ne: [-104.99, 39.741] },
      boundsCamera: { center: [-104.9905, 39.7405], zoom: 18 },
      expansionZoom: 15,
    });
    expect(capped.zoom).toBe(CLUSTER_CLICK_MAX_ZOOM);
  });

  it("normalizes compass headings, computes wrap-safe shortest angle deltas, and builds geodesic accuracy circles", () => {
    expect(normalizeHeading(-10)).toBe(350);
    expect(normalizeHeading(370)).toBe(10);
    expect(normalizeHeading(null)).toBeNull();
    expect(normalizeHeading(Number.NaN)).toBeNull();

    // Crossing North 355 -> 5 rotates +10 deg, never -350 deg
    expect(shortestAngleDelta(355, 5)).toBe(10);
    expect(shortestAngleDelta(5, 355)).toBe(-10);

    // Valid GPS accuracy produces a closed 65-point polygon around Boulder
    const circle = buildUserAccuracyGeoJson({ lat: 40.015, lng: -105.2705 }, 50);
    expect(circle.features).toHaveLength(1);
    const ring = circle.features[0].geometry.coordinates[0];
    expect(ring).toHaveLength(65);
    expect(ring[0][0]).toBeCloseTo(ring[ring.length - 1][0], 6);
    expect(ring[0][1]).toBeCloseTo(ring[ring.length - 1][1], 6);

    // Out-of-range or missing accuracy returns empty FeatureCollection
    expect(buildUserAccuracyGeoJson({ lat: 40.015, lng: -105.2705 }, 2).features).toHaveLength(0);
    expect(buildUserAccuracyGeoJson({ lat: 40.015, lng: -105.2705 }, 10000).features).toHaveLength(
      0,
    );
    expect(buildUserAccuracyGeoJson(null, 30).features).toHaveLength(0);
  });
});

describe("OG cards, Spot meta & JSON-LD (#13)", () => {
  it("renders assist-only spot OG card with ASSISTANT SETTER label and no duplicate name", () => {
    const assistOnlySpot = makeSpot({
      leadNames: [],
      leadSlugs: [],
      assistNames: ["Sam Helper"],
      assistSlugs: ["sam-helper"],
      dateSet: "2026-03-01-extended-extra-long",
      lengthMeters: 123456789012345,
    });
    const svg = buildSpotOgSvg(assistOnlySpot);
    expect(svg).toContain("ASSISTANT SETTER");
    expect(svg).not.toContain("LEAD SETTER");
    expect(svg).toContain("Sam Helper");
    expect(svg).not.toContain("+ SAM HELPER");
    expect(svg).toContain("VERIFIED SETTER");
    // Truncates overly long dateSet and length strings
    expect(svg).not.toContain("2026-03-01-extended-extra-long");
    expect(svg).not.toContain("123456789012345m");
  });

  it("preserves SETTER RECORD badge and setter-only geography on athlete OG cards", () => {
    const athlete: Athlete = {
      id: "athlete-1",
      slug: "alex-setter",
      name: "Alex Setter",
      searchKey: "alex setter",
      gender: "men",
      flag: "🇺🇸",
      runs: [],
      audits: [],
      speedRuns: 10,
      skillRuns: 5,
      freeRuns: 0,
      totalRuns: 15,
      level: 15,
      speedLevel: 10,
      skillLevel: 5,
      freeLevel: 0,
      uniqueCities: 8,
      uniqueCountries: 4,
      cities: [],
      countries: [],
      foundations: {
        earned: true,
        completedCount: 24,
        totalCount: 24,
        videoProofCount: 24,
        assignments: [],
      },
      setterStats: {
        totalSets: 3,
        leadSets: 2,
        assistSets: 1,
        speedSets: 2,
        skillSets: 1,
        speedLeadSets: 2,
        skillLeadSets: 0,
        uniqueCities: 0,
        uniqueCountries: 0,
        cities: [],
        countries: [],
      },
    };

    const setterSvg = buildAthleteOgSvg(athlete, "setter");
    expect(setterSvg).toContain("SETTER RECORD");
    // Must not fall back to running uniqueCountries (4) / uniqueCities (8)
    expect(setterSvg).not.toContain("4 COUNTRIES");
    expect(setterSvg).not.toContain("8 CITIES");
    // Foundations still appears in subtitle for setter card since top-right pill is SETTER RECORD
    expect(setterSvg).toContain("FOUNDATIONS 24/24");

    const playerSvg = buildAthleteOgSvg(athlete, "player");
    // On player card, FOUNDATIONS 24/24 appears once (top-right pill) and NOT duplicated in subtitle
    const foundationsMatches = playerSvg.match(/FOUNDATIONS 24\/24/g) || [];
    expect(foundationsMatches).toHaveLength(1);
  });

  it("builds SportsActivityLocation JSON-LD, descriptive copy, and supports 121-200 char spot slugs", () => {
    const longSlug = `speed-${"a".repeat(150)}`;
    const spot = makeSpot({
      slug: longSlug,
      leadNames: [],
      assistNames: ["Sam Helper"],
      points: 25,
      track: "skill",
      lengthMeters: undefined,
    });

    const desc = describeSpot(spot);
    expect(desc).toContain("Skill Challenge");
    expect(desc).not.toContain("25 pts");
    expect(desc).toContain("Set by Sam Helper.");

    const jsonLd = buildSpotJsonLd(
      spot,
      `https://apexparkourworld.com/map/${longSlug}`,
      `https://apexparkourworld.com/api/og.png?spot=${spot.id}`,
    );
    expect(jsonLd["@type"]).toBe("SportsActivityLocation");
    expect((jsonLd.geo as Record<string, unknown>)["@type"]).toBe("GeoCoordinates");
    expect((jsonLd.geo as Record<string, unknown>).latitude).toBe(spot.lat);
    expect((jsonLd.address as Record<string, unknown>).addressLocality).toBe("Boulder");

    expect(resolveSpotLookup(longSlug, [spot])).toBe(spot);
    expect(resolveSpotLookup("a".repeat(201), [spot])).toBeNull();
  });
});

describe("Spots cache fingerprint invalidation (#12)", () => {
  it("changes fingerprint when spot metadata, setter slugs, or unmappedCourses change", () => {
    const baseSpot = makeSpot();
    const unmapped: SetterCourseMeta[] = [
      {
        id: "u-1",
        track: "speed",
        name: "Indoor",
        city: "Denver",
        country: "USA",
        leadSlugs: ["alex"],
        assistSlugs: [],
      },
    ];

    const fpBase = computeSpotsFingerprint([baseSpot], unmapped);
    const fpCityChanged = computeSpotsFingerprint([{ ...baseSpot, city: "Denver" }], unmapped);
    const fpSetterChanged = computeSpotsFingerprint(
      [{ ...baseSpot, leadSlugs: ["other-setter"] }],
      unmapped,
    );
    const fpLengthChanged = computeSpotsFingerprint([{ ...baseSpot, lengthMeters: 90 }], unmapped);
    const fpUnmappedChanged = computeSpotsFingerprint([baseSpot], [
      { ...unmapped[0], leadSlugs: ["jordan"] },
    ]);

    expect(fpCityChanged).not.toBe(fpBase);
    expect(fpSetterChanged).not.toBe(fpBase);
    expect(fpLengthChanged).not.toBe(fpBase);
    expect(fpUnmappedChanged).not.toBe(fpBase);
  });
});

describe("Mapbox static OG backdrops, viewport recovery, Level-Up Planner & H2H matrices", () => {
  it("builds valid Mapbox static spot URLs and embeds satellite backdrop + attribution in Spot OG SVG", () => {
    const spot = makeSpot({ lat: 40.015, lng: -105.2705 });
    const url = getMapboxStaticSpotUrl(spot.lat, spot.lng, { token: "pk.test_token_123" });
    expect(url).toContain("https://api.mapbox.com/styles/v1/mapbox/satellite-streets-v12/static/");
    expect(url).toContain("-105.27050,40.01500,14,0/1200x630");
    expect(url).toContain("access_token=pk.test_token_123");
    expect(getMapboxStaticSpotUrl(spot.lat, spot.lng, { token: "" })).toBeNull();

    const withBackdrop = buildSpotOgSvg(spot, "apexparkourworld.com", {
      backdropDataUri: "data:image/jpeg;base64,AAAA",
    });
    expect(withBackdrop).toContain('href="data:image/jpeg;base64,AAAA"');
    expect(withBackdrop).toContain("MAPBOX · OPENSTREETMAP");

    const withoutBackdrop = buildSpotOgSvg(spot, "apexparkourworld.com");
    expect(withoutBackdrop).not.toContain("MAPBOX · OPENSTREETMAP");
  });

  it("checks spot visibility in standard, full-globe, and antimeridian-crossing viewport bounds", () => {
    const boulder = makeSpot({ id: "boulder", lat: 40.015, lng: -105.2705 });
    const tokyo = makeSpot({ id: "tokyo", lat: 35.6762, lng: 139.6503 });
    const honolulu = makeSpot({ id: "honolulu", lat: 21.3069, lng: -157.8583 });

    const coloradoBounds = { west: -109, south: 37, east: -102, north: 41 };
    expect(isSpotInViewportBounds(boulder, coloradoBounds)).toBe(true);
    expect(isSpotInViewportBounds(tokyo, coloradoBounds)).toBe(false);
    expect(countSpotsInViewport([boulder, tokyo, honolulu], coloradoBounds)).toBe(1);

    // Antimeridian crossing: west = 130 (Asia), east = -140 (Hawaii)
    const pacificBounds = { west: 130, south: 15, east: -140, north: 45 };
    expect(isSpotInViewportBounds(tokyo, pacificBounds)).toBe(true);
    expect(isSpotInViewportBounds(honolulu, pacificBounds)).toBe(true);
    expect(isSpotInViewportBounds(boulder, pacificBounds)).toBe(false);
    expect(countSpotsInViewport([boulder, tokyo, honolulu], pacificBounds)).toBe(2);

    // Null bounds treat all spots as visible
    expect(countSpotsInViewport([boulder, tokyo, honolulu], null)).toBe(3);
  });

  it("computes Level-Up Goal Plans with exact run deltas and milestone audit thresholds", () => {
    const zeroToYellow = buildLevelUpGoalPlan(0, 10);
    expect(zeroToYellow.runsNeeded).toBe(10);
    expect(zeroToYellow.currentTier.label).toBe("Zero");
    expect(zeroToYellow.targetTier.label).toBe("Yellow");
    expect(zeroToYellow.milestoneLevels).toEqual([1, 10]);

    const whiteToRed = buildLevelUpGoalPlan(4, 30);
    expect(whiteToRed.runsNeeded).toBe(26);
    expect(whiteToRed.milestoneLevels).toEqual([10, 20, 30]);

    const alreadyAtTarget = buildLevelUpGoalPlan(25, 20);
    expect(alreadyAtTarget.runsNeeded).toBe(0);
    expect(alreadyAtTarget.milestoneLevels).toEqual([]);
  });

  it("partitions Head-to-Head course/setter matrices and computes To Tie / To Pass targets", () => {
    const baseAthlete = (overrides: Partial<Athlete>): Athlete => ({
      id: "a",
      slug: "a",
      name: "Alice Alpha",
      searchKey: "alice alpha",
      gender: "women",
      runs: [],
      audits: [],
      speedRuns: 0,
      skillRuns: 0,
      freeRuns: 0,
      totalRuns: 0,
      level: 0,
      speedLevel: 0,
      skillLevel: 0,
      freeLevel: 0,
      uniqueCities: 0,
      uniqueCountries: 0,
      cities: [],
      countries: [],
      ...overrides,
    });

    const alice = baseAthlete({
      id: "alice",
      slug: "alice",
      name: "Alice Alpha",
      speedLevel: 8,
      skillLevel: 5,
      totalRuns: 13,
      runs: [
        { id: "r1", track: "speed", date: "2026-01-01", timestamp: 1, course: "Central Plaza", location: "Boulder, USA", city: "Boulder", country: "USA" },
        { id: "r2", track: "speed", date: "2026-01-05", timestamp: 2, course: "Central Plaza", location: "Boulder, USA", city: "Boulder", country: "USA" },
        { id: "r3", track: "skill", date: "2026-01-06", timestamp: 3, course: "Rail Line", location: "Denver, USA", city: "Denver", country: "USA" },
      ],
      setterCourses: [
        { spotId: "s1", track: "speed", name: "Civic Sprint", city: "Boulder", country: "USA", flag: "🇺🇸", dateSet: "2026-01-01", role: "lead", timestamp: 1 },
        { spotId: "s2", track: "skill", name: "Alice Rail", city: "Denver", country: "USA", flag: "🇺🇸", dateSet: "2026-01-02", role: "lead", timestamp: 2 },
      ],
      setterStats: {
        totalSets: 2,
        leadSets: 2,
        assistSets: 0,
        speedSets: 1,
        skillSets: 1,
        speedLeadSets: 1,
        skillLeadSets: 1,
        uniqueCities: 2,
        uniqueCountries: 1,
        cities: ["Boulder", "Denver"],
        countries: ["USA"],
      },
    });

    const bob = baseAthlete({
      id: "bob",
      slug: "bob",
      name: "Bob Beta",
      speedLevel: 10,
      skillLevel: 5,
      totalRuns: 15,
      runs: [
        { id: "b1", track: "speed", date: "2026-01-02", timestamp: 1, course: "Central Plaza!", location: "Boulder, USA", city: "Boulder", country: "USA" },
        { id: "b2", track: "free", date: "2026-01-07", timestamp: 2, course: "Paris Flow", location: "Paris, France", city: "Paris", country: "France" },
      ],
      setterCourses: [
        { spotId: "s1", track: "speed", name: "Civic Sprint", city: "Boulder", country: "USA", flag: "🇺🇸", dateSet: "2026-01-01", role: "assist", timestamp: 1 },
        { spotId: "s3", track: "speed", name: "Bob Loop", city: "Paris", country: "France", flag: "🇫🇷", dateSet: "2026-01-03", role: "lead", timestamp: 3 },
      ],
      setterStats: {
        totalSets: 2,
        leadSets: 1,
        assistSets: 1,
        speedSets: 2,
        skillSets: 0,
        speedLeadSets: 1,
        skillLeadSets: 0,
        uniqueCities: 2,
        uniqueCountries: 2,
        cities: ["Boulder", "Paris"],
        countries: ["France", "USA"],
      },
    });

    const courseMatrix = buildHeadToHeadCourseMatrix(alice, bob);
    expect(courseMatrix.shared).toHaveLength(1);
    expect(courseMatrix.shared[0].course).toBe("Central Plaza");
    expect(courseMatrix.shared[0].aCount).toBe(2);
    expect(courseMatrix.shared[0].bCount).toBe(1);
    expect(courseMatrix.onlyA.map((c) => c.course)).toEqual(["Rail Line"]);
    expect(courseMatrix.onlyB.map((c) => c.course)).toEqual(["Paris Flow"]);

    const setterMatrix = buildHeadToHeadSetterMatrix(alice, bob);
    expect(setterMatrix.shared).toHaveLength(1);
    expect(setterMatrix.shared[0].aRole).toBe("lead");
    expect(setterMatrix.shared[0].bRole).toBe("assist");
    expect(setterMatrix.onlyA.map((s) => s.name)).toEqual(["Alice Rail"]);
    expect(setterMatrix.onlyB.map((s) => s.name)).toEqual(["Bob Loop"]);

    const targets = buildPassTargetSummary(alice, bob);
    const totalTarget = targets.find((t) => t.id === "total")!;
    expect(totalTarget.status).toBe("behind");
    expect(totalTarget.toTie).toBe(2);
    expect(totalTarget.toPass).toBe(3);

    const skillTarget = targets.find((t) => t.id === "skill")!;
    expect(skillTarget.status).toBe("tied");
    expect(skillTarget.toPass).toBe(1);
  });

  it("caches Mapbox Spot OG backdrops on disk, deduplicates concurrent co-located spots, recovers from corrupt cache files, prunes orphans, and circuit-breaks on 403", async () => {
    const tmpCache = fs.mkdtempSync(path.join(os.tmpdir(), "apw-og-cache-"));
    try {
      resetMapboxBackdropCacheForTests();
      const fakeJpeg = Buffer.concat([
        Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
        Buffer.alloc(600, 0x42),
      ]);

      let networkCalls = 0;
      const mockFetch: typeof fetch = async () => {
        networkCalls++;
        return new Response(fakeJpeg, {
          status: 200,
          headers: { "content-type": "image/jpeg" },
        });
      };

      const spotA = makeSpot({ lat: 40.015, lng: -105.2705 });
      const spotB = makeSpot({ lat: 40.01501, lng: -105.27051 }); // rounds to same 4-decimal key

      // 1) Concurrent calls for co-located spots deduplicate to 1 network fetch and write disk cache
      const [resA, resB] = await Promise.all([
        fetchMapboxSpotBackdropWithMeta(spotA, {
          cacheDir: tmpCache,
          token: "pk.test_token",
          fetchImpl: mockFetch,
        }),
        fetchMapboxSpotBackdropWithMeta(spotB, {
          cacheDir: tmpCache,
          token: "pk.test_token",
          fetchImpl: mockFetch,
        }),
      ]);
      expect(networkCalls).toBe(1);
      expect(resA.dataUri).toMatch(/^data:image\/jpeg;base64,/);
      expect(resB.dataUri).toBe(resA.dataUri);
      expect([resA.source, resB.source].sort()).toEqual(["memory", "network"]);

      // 2) Simulating next CI run (clear in-memory cache): reads straight from disk with 0 network calls
      resetMapboxBackdropCacheForTests();
      const warmRes = await fetchMapboxSpotBackdropWithMeta(spotA, {
        cacheDir: tmpCache,
        token: "pk.test_token",
        fetchImpl: mockFetch,
      });
      expect(networkCalls).toBe(1);
      expect(warmRes.source).toBe("disk");
      expect(warmRes.dataUri).toBe(resA.dataUri);

      // 3) Corrupted disk file is ignored and cleanly refetched
      const activeFile = getMapboxBackdropCacheFilename(spotA.lat, spotA.lng)!;
      fs.writeFileSync(path.join(tmpCache, activeFile), Buffer.from("not-an-image"));
      resetMapboxBackdropCacheForTests();
      const recovered = await fetchMapboxSpotBackdropWithMeta(spotA, {
        cacheDir: tmpCache,
        token: "pk.test_token",
        fetchImpl: mockFetch,
      });
      expect(networkCalls).toBe(2);
      expect(recovered.source).toBe("network");
      expect(recovered.dataUri).toMatch(/^data:image\/jpeg;base64,/);

      // 4) Orphan pruning removes unused .img/.tmp files while preserving active ones
      const orphanFile = "v1__mapbox__satellite-streets-v12__z14__1200x630__0.0000_0.0000.img";
      fs.writeFileSync(path.join(tmpCache, orphanFile), fakeJpeg);
      const pruned = await pruneUnusedBackdropCacheFiles(tmpCache, new Set([activeFile]));
      expect(pruned).toBe(1);
      expect(fs.existsSync(path.join(tmpCache, orphanFile))).toBe(false);
      expect(fs.existsSync(path.join(tmpCache, activeFile))).toBe(true);

      // 5) 403 auth failure trips circuit breaker so subsequent spots skip doomed HTTP calls
      resetMapboxBackdropCacheForTests();
      let authCalls = 0;
      const forbiddenFetch: typeof fetch = async () => {
        authCalls++;
        return new Response("Forbidden", { status: 403 });
      };
      const firstFail = await fetchMapboxSpotBackdropWithMeta(
        makeSpot({ lat: 35.6762, lng: 139.6503 }),
        { cacheDir: tmpCache, token: "pk.restricted", fetchImpl: forbiddenFetch },
      );
      const secondFail = await fetchMapboxSpotBackdropWithMeta(
        makeSpot({ lat: 48.8566, lng: 2.3522 }),
        { cacheDir: tmpCache, token: "pk.restricted", fetchImpl: forbiddenFetch },
      );
      expect(authCalls).toBe(1);
      expect(firstFail.source).toBe("auth-blocked");
      expect(secondFail.source).toBe("auth-blocked");
    } finally {
      resetMapboxBackdropCacheForTests();
      fs.rmSync(tmpCache, { recursive: true, force: true });
    }
  });

  it("rejects non-raster image/svg+xml backdrop payloads even when >= 512 bytes", async () => {
    resetMapboxBackdropCacheForTests();
    const svgPayload = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg">${"a".repeat(600)}</svg>`);
    const svgFetch: typeof fetch = async () =>
      new Response(svgPayload, {
        status: 200,
        headers: { "content-type": "image/svg+xml" },
      });

    const result = await fetchMapboxSpotBackdropWithMeta(
      makeSpot({ lat: 51.5074, lng: -0.1278 }),
      { token: "pk.test_token", fetchImpl: svgFetch },
    );
    expect(result.dataUri).toBeNull();
    expect(result.source).toBe("none");
    resetMapboxBackdropCacheForTests();
  });
});

describe("Route validation & Skool audit template helpers", () => {
  it("distinguishes known APW routes from unknown 404 paths", () => {
    expect(isKnownAppRoute("/")).toBe(true);
    expect(isKnownAppRoute("/home")).toBe(true);
    expect(isKnownAppRoute("/players/ryan-ford")).toBe(true);
    expect(isKnownAppRoute("/map/central-plaza")).toBe(true);
    expect(isKnownAppRoute("/does-not-exist")).toBe(false);
    expect(isKnownAppRoute("/players/ryan-ford/extra")).toBe(false);

    expect(getStaticRouteTitle("/home")).toBe("APEX PARKOUR WORLD");
    expect(getStaticRouteTitle("/hof")).toBe("Hall of Fame | APEX PARKOUR WORLD");
    expect(getStaticRouteTitle("/does-not-exist")).toBe("Page Not Found | APEX PARKOUR WORLD");
  });

  it("builds formatted Skool audit post templates with optional athlete prefill", () => {
    const speedTpl = buildAuditPostTemplate({
      category: "speed",
      athleteName: "Jordan",
      location: "Boulder, USA",
    });
    expect(speedTpl).toContain("APW Audit — Speed Run");
    expect(speedTpl).toContain("Athlete: Jordan");
    expect(speedTpl).toContain("Location: Boulder, USA");

    const skillTpl = buildAuditPostTemplate({
      category: "skill",
      athleteName: "Jordan",
      targetName: "Boulder Tech Rail",
    });
    expect(skillTpl).toContain("APW Audit — Skill Run");
    expect(skillTpl).toContain("Challenge: Boulder Tech Rail");

    const freeTpl = buildAuditPostTemplate({
      category: "free",
      athleteName: "Jordan",
      targetName: "Summer Jam",
    });
    expect(freeTpl).toContain("APW Audit — Free Run");
    expect(freeTpl).toContain("Line / Spot: Summer Jam");

    const fndTpl = buildAuditPostTemplate({ category: "foundations" });
    expect(fndTpl).toContain("APW Audit — Foundations (24 Assignments)");
    expect(fndTpl).toContain("Athlete: [Your Name]");

    const coachTpl = buildAuditPostTemplate({ category: "coaching", athleteName: "Sam" });
    expect(coachTpl).toContain("APW Audit — Coaching Certification");
    expect(coachTpl).toContain("Coach: Sam");
  });
});

describe("Activity streaks & Foundations momentum milestones", () => {
  it("computes rolling 30d, current year, grace-window current streak, and best monthly streak including Foundations", () => {
    const nowMs = Date.UTC(2026, 4, 15, 12, 0, 0); // 2026-05-15 UTC

    // Active in Feb, Mar, Apr 2026 (3-month streak still alive via Apr grace window), plus 2-month streak in 2025
    const activeGrace = computeActivityStreaks(
      [
        { date: "2025-08-10" },
        { date: "2025-09-12" },
        { date: "2026-02-04" },
        { date: "2026-03-18" },
        { date: "2026-04-25" }, // within 30d of 2026-05-15
      ],
      {
        assignments: [
          { number: 1, title: "Landing", completed: true, date: "2026-04-28" }, // within 30d
          { number: 2, title: "Roll", completed: false, date: "2026-05-10" }, // ignored (incomplete)
        ],
      },
      nowMs,
    );

    expect(activeGrace.clips30d).toBe(2);
    expect(activeGrace.clipsYear).toBe(4);
    expect(activeGrace.activeMonths).toBe(5);
    expect(activeGrace.currentMonthStreak).toBe(3);
    expect(activeGrace.bestMonthStreak).toBe(3);

    // Broken streak: last clip was in Feb 2026 (more than 1 month before May 2026)
    const broken = computeActivityStreaks(
      [
        { date: "2025-11-01" },
        { date: "2025-12-01" },
        { date: "2026-01-01" },
        { date: "2026-02-01" },
      ],
      undefined,
      nowMs,
    );

    expect(broken.clips30d).toBe(0);
    expect(broken.clipsYear).toBe(2);
    expect(broken.activeMonths).toBe(4);
    expect(broken.currentMonthStreak).toBe(0);
    expect(broken.bestMonthStreak).toBe(4);
  });

  it("emits Foundations momentum milestones (5/24, 12/24, 18/24) and preserves streak scalars in directory snapshots", () => {
    const memberCsv = [
      "ColA,Assignment,Done,Video Proof,Date",
      ...Array.from({ length: 24 }, (_, i) =>
        i < 12
          ? `,${i + 1}. Foundations drill ${i + 1},TRUE,https://youtu.be/fndclip${String(i + 1).padStart(4, "0")},2026-04-${String(i + 1).padStart(2, "0")}`
          : `,${i + 1}. Foundations drill ${i + 1},FALSE,,`,
      ),
    ].join("\n");

    const state = computeAPWState(
      emptyPayloads({
        speedLiveFeedCsv: [
          "Course,Player,Time,Division,Date,Flag,Video proof",
          "Central Plaza,Maya Pace,14.2,F,2026-03-10,🇺🇸,https://youtu.be/spdclip0001",
        ].join("\n"),
        memberTabs: [{ name: "Maya Pace", csv: memberCsv }],
      }),
    );

    const fndEvent = state.recentEvents.find(
      (e) => e.athleteSlug === "maya-pace" && e.type === "foundations",
    );
    expect(fndEvent).toBeDefined();
    expect(fndEvent?.title).toContain("12/24");
    expect(fndEvent?.subtitle).toContain("Halfway through Foundations");

    // Directory snapshot preserves streak metrics across serialize/hydrate
    const dirSnap = serializeDirectorySnapshot(state);
    const hydrated = hydrateSnapshot(dirSnap);
    const maya = hydrated.allAthletes.find((a) => a.slug === "maya-pace");
    expect(maya).toBeDefined();
    expect(maya?.activeMonths).toBe(2);
    expect(maya?.bestMonthStreak).toBe(2);
  });
});

describe("APW-015 sister deep-links, Twemoji OG cards, next-tier target rings & contextual verify", () => {
  it("builds exact sister spot and athlete/setter deep-links with theme handoff", () => {
    const speedSpot = makeSpot({ name: "Central Plaza", track: "speed" });
    const skillSpot = makeSpot({ name: "Vault Precision", track: "skill" });

    expect(buildSisterSpotUrl(speedSpot, "dark")).toBe(
      "https://apexspeedrun.com/courses/central-plaza?theme=dark",
    );
    expect(buildSisterSpotUrl(skillSpot, "light")).toBe(
      "https://apexskillrun.com/challenges/vault-precision?theme=light",
    );

    expect(
      buildSisterAthleteUrl("speed", "ryan-ford", { hasRuns: true, hasSets: true, theme: "dark" }),
    ).toEqual({
      url: "https://apexspeedrun.com/players/ryan-ford?theme=dark",
      kind: "player",
    });
    expect(
      buildSisterAthleteUrl("skill", "course-architect", {
        hasRuns: false,
        hasSets: true,
        theme: "light",
      }),
    ).toEqual({
      url: "https://apexskillrun.com/setters/course-architect?theme=light",
      kind: "setter",
    });
    expect(
      buildSisterAthleteUrl("free", "ryan-ford", { hasRuns: true, theme: "dark" }),
    ).toBeNull();
    expect(
      buildSisterAthleteUrl("speed", "coach-only", { hasRuns: false, hasSets: false }),
    ).toBeNull();
  });

  it("converts regional & subdivision flag emojis to Twemoji codepoints and embeds crisp flags without points leaks in OG SVGs", () => {
    expect(emojiToTwemojiCodepoint("🇺🇸 USA")).toBe("1f1fa-1f1f8");
    expect(emojiToTwemojiCodepoint("🇯🇵")).toBe("1f1ef-1f1f5");
    expect(emojiToTwemojiCodepoint("🏴󠁧󠁢󠁥󠁮󠁧󠁿")).toBe("1f3f4-e0067-e0062-e0065-e006e-e0067-e007f");
    expect(emojiToTwemojiCodepoint("not-a-flag")).toBeNull();
    expect(emojiToTwemojiCodepoint("")).toBeNull();

    const flagUri = "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=";
    const skillSpot = makeSpot({
      name: "Precision Wall",
      track: "skill",
      points: 45,
      lengthMeters: undefined,
    });

    const spotSvg = buildSpotOgSvg(skillSpot, "apexparkourworld.com", {
      flagDataUri: flagUri,
      clearerCount: 19,
    });
    expect(spotSvg).not.toContain("45 PTS");
    expect(spotSvg).not.toContain("CHALLENGE VALUE");
    expect(spotSvg).toContain("VERIFIED CLEARERS");
    expect(spotSvg).toContain(">19<");
    expect(spotSvg).toContain(`href="${flagUri}"`);

    const athleteSvg = buildAthleteOgSvg(
      {
        id: "ryan-ford",
        slug: "ryan-ford",
        name: "Ryan Ford",
        gender: "men",
        flag: "🇺🇸",
        speedRuns: 14,
        skillRuns: 11,
        freeRuns: 2,
        totalRuns: 27,
        level: 27,
        speedLevel: 14,
        skillLevel: 11,
        freeLevel: 2,
        uniqueCountries: 3,
        uniqueCities: 5,
        countries: ["USA"],
        cities: ["Boulder"],
        latestActivityDate: "2026-05-01",
        runs: [],
        audits: [],
        searchKey: "ryan ford",
      },
      "player",
      "apexparkourworld.com",
      { flagDataUri: flagUri },
    );
    expect(athleteSvg).toContain(`href="${flagUri}"`);
    expect(athleteSvg).toContain('x="148"');
  });

  it("tags uncleared spots in next-tier target tracks and attaches clearer counts in GeoJSON", () => {
    const s1 = makeSpot({ id: "spd-1", track: "speed", name: "Park Run" });
    const s2 = makeSpot({ id: "spd-2", track: "speed", name: "Plaza Sprint" });
    const s3 = makeSpot({ id: "skl-1", track: "skill", name: "Gap Precision" });

    const geo = buildSpotsGeoJson([s1, s2, s3], new Set(["spd-1"]), {
      clearerCountBySpotId: new Map([
        ["spd-1", 12],
        ["spd-2", 4],
        ["skl-1", 7],
      ]),
      nextTierTargetTracks: new Set<"speed" | "skill">(["speed"]),
    });

    const byId = new Map(geo.features.map((f) => [f.properties.spotId, f.properties]));
    // Already cleared -> never highlighted as next-tier target
    expect(byId.get("spd-1")?.cleared).toBe(1);
    expect(byId.get("spd-1")?.isNextTierTarget).toBe(0);
    expect(byId.get("spd-1")?.clearerCount).toBe(12);
    // Uncleared Speed spot when Speed is a next-tier target -> highlighted
    expect(byId.get("spd-2")?.cleared).toBe(0);
    expect(byId.get("spd-2")?.isNextTierTarget).toBe(1);
    expect(byId.get("spd-2")?.clearerCount).toBe(4);
    // Uncleared Skill spot when only Speed is a next-tier target -> not highlighted
    expect(byId.get("skl-1")?.isNextTierTarget).toBe(0);
    expect(byId.get("skl-1")?.clearerCount).toBe(7);
  });

  it("pre-fills Skool audit template cleanly for contextual spot, foundations, and coaching actions", () => {
    const speedTpl = buildAuditPostTemplate({
      category: "speed",
      athleteName: "Maya Pace",
      targetName: "Central Plaza",
      location: "Denver, USA",
    });
    expect(speedTpl).toContain("APW Audit — Speed Run");
    expect(speedTpl).toContain("Athlete: Maya Pace");
    expect(speedTpl).toContain("Course: Central Plaza");
    expect(speedTpl).toContain("Location: Denver, USA");

    const fndTpl = buildAuditPostTemplate({
      category: "foundations",
      athleteName: "Maya Pace",
      targetName: "#4 — Precision Stick",
    });
    expect(fndTpl).toContain("APW Audit — Foundations (24 Assignments)");
    expect(fndTpl).toContain("Athlete: Maya Pace");
    expect(fndTpl).toContain("Assignment: #4 — Precision Stick");

    const coachTpl = buildAuditPostTemplate({
      category: "coaching",
      athleteName: "Maya Pace",
      targetName: "LVL 1",
    });
    expect(coachTpl).toContain("APW Audit — Coaching Certification");
    expect(coachTpl).toContain("Coach: Maya Pace");
    expect(coachTpl).toContain("Track: LVL 1");
  });

  it("computes spot.clearerCount, spot.clearClipCount, chronological spot.firstClear, collision-safe hasAthleteClearedSpot, and preserves Foundations when memberTabs are skipped", () => {
    const memberCsv = [
      "ColA,Assignment,Done,Video Proof,Date",
      ...Array.from({ length: 24 }, (_, i) =>
        i === 0
          ? `,1. Precision Stick,TRUE,https://youtu.be/fndclip0001,2026-01-05`
          : `,${i + 1}. Foundations drill ${i + 1},FALSE,,`,
      ),
    ].join("\n");

    const payload = emptyPayloads({
      speedCoursesCsv: [
        "Course,City,State,Country,Lead Setter,Coords,Date Set",
        'The Alley,Denver,CO,USA,Maya Pace,"39.7392, -104.9903",2026-01-01',
        'The Alley,London,,UK,Liam Euro,"51.5074, -0.1278",2026-01-02',
      ].join("\n"),
      speedLiveFeedCsv: [
        "Course,Player,City,Country,Time,Division,Date,Flag,Video",
        "The Alley,Maya Pace,Denver,USA,14.2,F,2026-03-15,🇺🇸,https://youtu.be/dQw4w9WgXcQ",
        "The Alley,Alex Stone,Denver,USA,13.8,M,2026-01-10,🇨🇦,https://youtu.be/9bZkp7q19f0",
        "The Alley,Alex Stone,Denver,USA,13.1,M,2026-04-02,🇨🇦,https://youtu.be/3JZ_D3ELwOQ",
        "The Alley,Liam Euro,London,UK,15.0,M,2026-02-01,🇬🇧,https://youtu.be/kJQP7kiw5Fk",
      ].join("\n"),
      memberTabs: [{ name: "Maya Pace", csv: memberCsv }],
    });

    const initial = computeAPWState(payload);
    const denverSpot = initial.spots.find((s) => s.city === "Denver")!;
    const londonSpot = initial.spots.find((s) => s.city === "London")!;
    expect(denverSpot.clearerCount).toBe(2);
    expect(denverSpot.clearClipCount).toBe(3);
    expect(denverSpot.firstClear).toEqual({
      athleteSlug: "alex-stone",
      athleteName: "Alex Stone",
      athleteFlag: "🇨🇦",
      date: "2026-01-10",
      videoUrl: "https://youtu.be/9bZkp7q19f0",
    });
    expect(londonSpot.clearerCount).toBe(1);
    expect(londonSpot.firstClear?.athleteSlug).toBe("liam-euro");

    // Verify collision-safe hasAthleteClearedSpot on both hydrated and lean directory records
    const colliding = getCollidingSpotNameKeys(initial.spots);
    const mayaFull = initial.allAthletes.find((a) => a.slug === "maya-pace")!;
    expect(hasAthleteClearedSpot(mayaFull, denverSpot, colliding)).toBe(true);
    expect(hasAthleteClearedSpot(mayaFull, londonSpot, colliding)).toBe(false);

    const hydratedDir = hydrateSnapshot(serializeDirectorySnapshot(initial));
    const mayaDir = hydratedDir.allAthletes.find((a) => a.slug === "maya-pace")!;
    expect(mayaDir.runs.length).toBe(0);
    expect(hasAthleteClearedSpot(mayaDir, denverSpot, colliding)).toBe(true);
    expect(hasAthleteClearedSpot(mayaDir, londonSpot, colliding)).toBe(false);

    // Simulate skipMemberTabs: true browser fallback refresh and confirm Maya's Foundations survive
    const previousBySlug = new Map(initial.allAthletes.map((a) => [a.slug, a]));
    const fallbackState = computeAPWState({ ...payload, memberTabs: [] }, previousBySlug);
    const mayaAfterFallback = fallbackState.allAthletes.find((a) => a.slug === "maya-pace")!;
    expect(mayaAfterFallback.foundations?.completedCount).toBe(1);
    expect(mayaAfterFallback.foundations?.videoProofCount).toBe(1);
  });

  it("resolves regional globe auto-centering, coarse home anchor rounding/TTL, and soft proximity anchors", () => {
    // 1. IANA timezones & legacy aliases across all 8 macro-regions
    expect(classifyTimeZoneToWorldRegion("America/Denver")).toBe("north_america");
    expect(classifyTimeZoneToWorldRegion("America/Sao_Paulo")).toBe("south_america");
    expect(classifyTimeZoneToWorldRegion("America/Argentina/Buenos_Aires")).toBe("south_america");
    expect(classifyTimeZoneToWorldRegion("Europe/London")).toBe("europe");
    expect(classifyTimeZoneToWorldRegion("Asia/Dubai")).toBe("middle_east");
    expect(classifyTimeZoneToWorldRegion("Asia/Kolkata")).toBe("south_asia");
    expect(classifyTimeZoneToWorldRegion("Asia/Tokyo")).toBe("east_se_asia");
    expect(classifyTimeZoneToWorldRegion("Australia/Sydney")).toBe("oceania");
    expect(classifyTimeZoneToWorldRegion("Africa/Johannesburg")).toBe("africa");
    expect(classifyTimeZoneToWorldRegion("Japan")).toBe("east_se_asia");
    expect(classifyTimeZoneToWorldRegion("CET")).toBe("europe");
    expect(classifyTimeZoneToWorldRegion("UTC")).toBeNull();
    expect(classifyTimeZoneToWorldRegion("Etc/UTC")).toBeNull();

    // 2. Coordinates & BCP-47 language fallback
    expect(classifyCoordsToWorldRegion({ lat: 48.8566, lng: 2.3522 })).toBe("europe");
    expect(classifyCoordsToWorldRegion({ lat: 35.6762, lng: 139.6503 })).toBe("east_se_asia");
    expect(classifyCoordsToWorldRegion({ lat: -33.8688, lng: 151.2093 })).toBe("oceania");
    expect(classifyCoordsToWorldRegion({ lat: -23.5505, lng: -46.6333 })).toBe("south_america");
    expect(classifyLanguagesToWorldRegion(["en-GB", "en"])).toBe("europe");
    expect(classifyLanguagesToWorldRegion(["es-419"])).toBe("south_america");
    expect(classifyLanguagesToWorldRegion(["ja-JP"])).toBe("east_se_asia");
    expect(classifyLanguagesToWorldRegion(["en"])).toBeNull();

    // 3. Resolution cascade: GPS > coarseAnchor > timeZone > languages > north_america
    const fromGps = resolveRegionalWorldView({
      isMobile: false,
      userLocation: { lat: 35.68, lng: 139.76 },
      timeZone: "Europe/London",
    });
    expect(fromGps.regionId).toBe("east_se_asia");
    expect(fromGps.center).toEqual(WORLD_REGION_PRESETS.east_se_asia.center);

    const fromTzMobile = resolveRegionalWorldView({
      isMobile: true,
      userLocation: null,
      coarseAnchor: null,
      timeZone: "Europe/Paris",
    });
    expect(fromTzMobile.regionId).toBe("europe");
    expect(fromTzMobile.zoom).toBe(WORLD_REGION_PRESETS.europe.zoomMobile);

    const fromLangWhenUtc = resolveRegionalWorldView({
      isMobile: false,
      userLocation: null,
      coarseAnchor: null,
      timeZone: "UTC",
      languages: ["en-AU"],
    });
    expect(fromLangWhenUtc.regionId).toBe("oceania");

    const fallbackDesktop = resolveRegionalWorldView({
      isMobile: false,
      userLocation: null,
      coarseAnchor: null,
      timeZone: "UTC",
      languages: ["en"],
    });
    expect(fallbackDesktop.regionId).toBe("north_america");
    expect(fallbackDesktop.center).toEqual(DEFAULT_CENTER);
    expect(fallbackDesktop.zoom).toBe(DEFAULT_ZOOM);

    const fallbackMobile = resolveRegionalWorldView({
      isMobile: true,
      userLocation: null,
      coarseAnchor: null,
      timeZone: "UTC",
      languages: [],
    });
    expect(fallbackMobile.zoom).toBe(DEFAULT_MOBILE_ZOOM);

    // 4. Coarse home anchor 0.05 deg rounding + 30-day TTL + soft proximity fallback
    const storage = new Map<string, string>();
    const localStorage = {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storage.set(k, v);
      },
      removeItem: (k: string) => {
        storage.delete(k);
      },
      clear: () => storage.clear(),
    };

    try {
      vi.stubGlobal("window", { localStorage, innerWidth: 1280 });
      const t0 = 1_700_000_000_000;
      saveCoarseHomeAnchor({ lat: 39.7392, lng: -104.9903 }, t0);
      expect(storage.has(COARSE_HOME_ANCHOR_STORAGE_KEY)).toBe(true);

      const loadedFresh = loadCoarseHomeAnchor(t0 + 1000);
      expect(loadedFresh).toEqual({ lat: 39.75, lng: -105 });

      const loadedExpired = loadCoarseHomeAnchor(t0 + 31 * 24 * 60 * 60 * 1000);
      expect(loadedExpired).toBeNull();

      // Soft proximity anchor: live GPS wins, then coarse anchor
      expect(getSoftProximityAnchor({ lat: 51.5074, lng: -0.1278 })).toEqual({
        coords: { lat: 51.5074, lng: -0.1278 },
        source: "gps",
      });
      saveCoarseHomeAnchor({ lat: 48.8566, lng: 2.3522 }, Date.now());
      expect(getSoftProximityAnchor(null)).toEqual({
        coords: { lat: 48.85, lng: 2.35 },
        source: "anchor",
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});






